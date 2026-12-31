import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { allocateMinorUnits, buildLedgerReport, LedgerValidationError, POOL } from '../src/index.js';
const demo = JSON.parse(readFileSync(new URL('../examples/demo.json', import.meta.url), 'utf8'));
const clone = x => structuredClone(x);
const fresh = () => ({ currency:'USD', members:['a','b'], projects:[{id:'p',revenueShares:{a:6000,b:4000},expenseShares:{a:5000,b:5000}}],events:[] });
const ev = (kind, fields) => ({id:'e1',projectId:'p',kind,amount:10,...fields});
const rejects = (change, message) => {const x=fresh(); change(x); assert.throws(()=>buildLedgerReport(x), {name:'LedgerValidationError',message});};

test('demo separates operating income and entrusted client funds', () => {
  const r = buildLedgerReport(demo); assert.equal(r.operatingRevenue,100000); assert.equal(r.operatingExpense,20000);
  assert.equal(r.operatingNet,80000); assert.equal(r.restrictedBalance,380000);
  assert.equal(r.projects[0].restrictedPoolCash,370000);
  assert.deepEqual(r.members.map(x=>[x.memberId,x.entitlement,x.settlementDue,x.restrictedCustody]), [['design',50000,-50000,10000],['build',30000,50000,0]]);
});
test('operating transfer settles the partners without changing profit', () => {
  const x = clone(demo); x.events.push({id:'s01',kind:'operating-transfer',projectId:'demo-project',from:'design',to:'build',amount:50000});
  const r=buildLedgerReport(x); assert.equal(r.operatingNet,80000); assert.deepEqual(r.members.map(m=>m.settlementDue),[0,0]);
});
test('shared pool cash matches total members’ remaining claims', () => {
  const x=fresh(); x.events=[ev('operating-income',{holder:POOL,amount:100}),ev('operating-expense',{id:'e2',holder:POOL,amount:20})];
  const r=buildLedgerReport(x); assert.equal(r.operatingPoolCash,80); assert.equal(r.members.reduce((a,b)=>a+b.settlementDue,0),80);
});
test('pool distribution reduces claims but not operating net', () => {
  const x=fresh(); x.events=[ev('operating-income',{holder:POOL,amount:100}),ev('operating-transfer',{id:'e2',from:POOL,to:'a',amount:60})];
  const r=buildLedgerReport(x); assert.equal(r.operatingPoolCash,40); assert.deepEqual(r.members.map(m=>m.settlementDue),[0,40]);
});
test('personal advance is allowed and creates a receivable', () => {
  const x=fresh(); x.events=[ev('operating-expense',{holder:'a',amount:100})];
  const r=buildLedgerReport(x); assert.equal(r.operatingNet,-100); assert.deepEqual(r.members.map(m=>m.settlementDue),[50,-50]);
});
test('pool operating cash cannot be overdrawn', () => rejects(x=>{x.events=[ev('operating-expense',{holder:POOL})]},/insufficient operating pool/));
test('restricted money cannot pay a normal expense', () => rejects(x=>{x.events=[ev('restricted-receipt',{holder:POOL,fundId:'materials',amount:100}),ev('operating-expense',{id:'e2',holder:POOL,amount:50})]},/insufficient operating pool/));
test('unknown restricted funds cannot be spent', () => rejects(x=>{x.events=[ev('restricted-payment',{holder:'a',fundId:'missing'})]},/unknown restricted fund/));
test('restricted cash cannot be overdrawn', () => rejects(x=>{x.events=[ev('restricted-receipt',{holder:'a',fundId:'materials'}),ev('restricted-payment',{id:'e2',holder:'a',fundId:'materials',amount:11})]},/insufficient restricted/));
test('restricted funds are isolated per fund', () => rejects(x=>{x.events=[ev('restricted-receipt',{holder:'a',fundId:'a',amount:100}),ev('restricted-receipt',{id:'e2',holder:'a',fundId:'b',amount:10}),ev('restricted-payment',{id:'e3',holder:'a',fundId:'b',amount:20})]},/insufficient restricted/));
test('restricted transfer preserves total and changes custody only', () => {
  const x=fresh(); x.events=[ev('restricted-receipt',{holder:POOL,fundId:'f',amount:100}),ev('restricted-transfer',{id:'e2',from:POOL,to:'b',fundId:'f',amount:40})];
  const r=buildLedgerReport(x); assert.equal(r.operatingNet,0); assert.equal(r.restrictedBalance,100); assert.equal(r.members[1].restrictedCustody,40); assert.equal(r.projects[0].restrictedPoolCash,60);
});
test('restricted transfer cannot exceed holder funds', () => rejects(x=>{x.events=[ev('restricted-receipt',{holder:'a',fundId:'f',amount:100}),ev('restricted-transfer',{id:'e2',from:'b',to:'a',fundId:'f',amount:10})]},/insufficient restricted/));
test('projects are separated and roll up correctly', () => {
  const x=fresh(); x.projects.push({id:'q',revenueShares:{a:0,b:10000},expenseShares:{a:10000,b:0}});
  x.events=[ev('operating-income',{holder:'a',amount:100}),ev('operating-income',{id:'e2',projectId:'q',holder:'b',amount:50}),ev('restricted-receipt',{id:'e3',projectId:'q',holder:'a',fundId:'f',amount:80})];
  const r=buildLedgerReport(x); assert.equal(r.operatingNet,150); assert.equal(r.restrictedBalance,80); assert.equal(r.projects[0].restrictedBalance,0); assert.equal(r.projects[1].restrictedBalance,80); assert.deepEqual(r.members.map(m=>m.allocatedIncome),[60,90]);
});
test('duplicate event IDs are rejected', () => rejects(x=>{x.events=[ev('operating-income',{holder:'a'}),ev('operating-income',{holder:'b'})]},/duplicate event/));
test('unknown member is rejected', () => rejects(x=>{x.events=[ev('operating-income',{holder:'nobody'})]},/unknown cash holder/));
test('unknown project is rejected', () => rejects(x=>{x.events=[ev('operating-income',{holder:'a',projectId:'unknown'})]},/unknown project/));
test('unknown event kind is rejected', () => rejects(x=>{x.events=[ev('typo',{holder:'a'})]},/unknown event kind/));
test('noninteger amounts are rejected', () => rejects(x=>{x.events=[ev('operating-income',{holder:'a',amount:10.01})]},/positive safe integer/));
test('zero and negative event amounts are rejected', () => {for(const amount of [0,-1]) rejects(x=>{x.events=[ev('operating-income',{holder:'a',amount})]},/positive safe integer/);});
test('non-integer and invalid shares are rejected', () => {rejects(x=>{x.projects[0].revenueShares={a:5000,b:4999}},/must total 10000/); rejects(x=>{x.projects[0].revenueShares={a:5000.5,b:4999.5}},/must be an integer/);});
test('shares cannot refer to unknown members', () => rejects(x=>{x.projects[0].revenueShares={a:5000,c:5000}},/unknown member/));
test('invalid IDs, duplicate members and duplicate projects are rejected',()=>{rejects(x=>{x.members=['a','a']},/duplicate IDs/); rejects(x=>{x.projects.push(x.projects[0])},/duplicate project/); rejects(x=>{x.members=['$pool','b']},/ASCII ID/);});
test('self-transfers are rejected',()=>rejects(x=>{x.events=[ev('operating-transfer',{from:'a',to:'a'})]},/must differ/));
test('largest remainder allocation is stable on ties',()=> assert.deepEqual(allocateMinorUnits(1,{b:5000,a:5000}),{a:1,b:0}));
test('zero allocation and a single member are supported',()=>{assert.deepEqual(allocateMinorUnits(0,{a:2000,b:8000}),{a:0,b:0}); assert.deepEqual(allocateMinorUnits(17,{a:10000}),{a:17});});
test('max safe integer allocation conserves every unit',()=>{const max=Number.MAX_SAFE_INTEGER,r=allocateMinorUnits(max,{a:6667,b:3333}); assert.equal(BigInt(r.a)+BigInt(r.b),BigInt(max));});
test('unsafe aggregate totals fail rather than rounding',()=>rejects(x=>{x.events=[ev('operating-income',{holder:'a',amount:Number.MAX_SAFE_INTEGER}),ev('operating-income',{id:'e2',holder:'b',amount:1})]},/safe integer range/));
test('deterministic randomized allocation conservation, 1000 cases',()=>{
 let seed=39627; const next=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed;};
 for(let i=0;i<1000;i++){const a=next()%10001,b=next()%(10001-a),c=10000-a-b, n=next()%1000000;const r=allocateMinorUnits(n,{c,b,a}); assert.equal(r.a+r.b+r.c,n); for(const key of ['a','b','c']) assert.ok(r[key]>=0);}
});
test('report inputs are not mutated',()=>{const x=clone(demo); const before=JSON.stringify(x); buildLedgerReport(x); assert.equal(JSON.stringify(x),before);});
test('CLI returns valid JSON and the expected amount',()=>{
 const p=spawnSync(process.execPath,['bin/hamsaz-ledger.mjs','examples/demo.json'],{encoding:'utf8'});assert.equal(p.status,0,p.stderr);assert.equal(JSON.parse(p.stdout).restrictedBalance,380000);
});
test('CLI returns error status for invalid input',()=>{const p=spawnSync(process.execPath,['bin/hamsaz-ledger.mjs','-'],{input:'{"currency":"USD"}',encoding:'utf8'});assert.equal(p.status,1);assert.match(p.stderr,/LedgerValidationError/);});
test('empty events produce zero totals',()=>{const r=buildLedgerReport(fresh()); assert.equal(r.operatingNet,0);assert.equal(r.eventCount,0);assert.equal(r.restrictedBalance,0);});
