/**
 * HamSaz Project Ledger — independent cash-based settlement engine.
 * Version 0.1.0. No integration with any production system.
 */
export const POOL = '$pool';
const BPS = 10000n;
const MAX = BigInt(Number.MAX_SAFE_INTEGER);
const MIN = -MAX;

export class LedgerValidationError extends Error {
  constructor(message) { super(message); this.name = 'LedgerValidationError'; }
}
const fail = message => { throw new LedgerValidationError(message); };
function record(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(`${label} must be an object`);
  return value;
}
function identifier(value, label) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/.test(value)) {
    fail(`${label} must be an ASCII ID (1–80 characters: letters, digits, dot, underscore or hyphen)`);
  }
  return value;
}
function amount(value, label = 'amount') {
  if (!Number.isSafeInteger(value) || value <= 0) fail(`${label} must be a positive safe integer in minor currency units`);
  return BigInt(value);
}
function asNumber(value) {
  if (value > MAX || value < MIN) fail('report total exceeds JavaScript safe integer range; split the reporting period');
  return Number(value);
}
function positiveAmountOrZero(value) {
  if (!Number.isSafeInteger(value) || value < 0) fail('allocation amount must be a non-negative safe integer');
  return BigInt(value);
}
function uniqueIds(values, label) {
  if (!Array.isArray(values) || values.length === 0) fail(`${label} must be a non-empty array`);
  const ids = values.map(v => identifier(v, label));
  if (new Set(ids).size !== ids.length) fail(`${label} contains duplicate IDs`);
  return ids;
}
function shares(value, members, label) {
  record(value, label);
  const entries = Object.entries(value);
  const set = new Set(members);
  const normalized = new Map(members.map(id => [id, 0n]));
  for (const [member, weight] of entries) {
    if (!set.has(member)) fail(`${label} includes unknown member ${member}`);
    if (!Number.isInteger(weight) || weight < 0 || weight > 10000) fail(`${label}.${member} must be an integer from 0 to 10000`);
    normalized.set(member, BigInt(weight));
  }
  if ([...normalized.values()].reduce((a, b) => a + b, 0n) !== BPS) fail(`${label} must total 10000 basis points`);
  return normalized;
}
function allocateBig(total, weights) {
  const parts = [...weights].map(([id, weight]) => {
    const scaled = total * weight;
    return { id, value: scaled / BPS, remainder: scaled % BPS };
  });
  let residual = total - parts.reduce((s, part) => s + part.value, 0n);
  // Deterministic largest-remainder rounding, independent of input order.
  parts.sort((a, b) => a.remainder === b.remainder ? (a.id < b.id ? -1 : a.id > b.id ? 1 : 0) : a.remainder > b.remainder ? -1 : 1);
  for (let i = 0; residual > 0n; i++, residual--) parts[i].value++;
  return new Map(parts.map(({ id, value }) => [id, value]));
}
/** Allocate a non-negative minor-unit amount exactly, using 10,000 basis points. */
export function allocateMinorUnits(total, weights) {
  record(weights, 'weights');
  const ids = uniqueIds(Object.keys(weights), 'member IDs');
  const allocated = allocateBig(positiveAmountOrZero(total), shares(weights, ids, 'weights'));
  return Object.fromEntries([...allocated].sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0).map(([id, value]) => [id, asNumber(value)]));
}
function emptyHoldings(members) { return new Map([...members, POOL].map(id => [id, 0n])); }
function add(map, id, value) { map.set(id, map.get(id) + value); }
function sum(map) { return [...map.values()].reduce((a,b) => a+b, 0n); }
function publicHoldings(map) { return [...map].map(([holder, balance]) => ({ holder, balance: asNumber(balance) })); }
function memberState(members) { return new Map(members.map(id => [id, { income: 0n, expense: 0n }])); }
function makeProject(project, members) {
  record(project, 'project');
  const id = identifier(project.id, 'project.id');
  const revenueWeights = shares(project.revenueShares, members, `${id}.revenueShares`);
  const expenseWeights = shares(project.expenseShares, members, `${id}.expenseShares`);
  return { id, revenueWeights, expenseWeights, reportMembers: memberState(members), operating: emptyHoldings(members), restricted: new Map(), revenue: 0n, expense: 0n };
}
function checkHolder(holder, known) {
  if (!known.has(holder)) fail(`unknown cash holder: ${String(holder)}`);
  return holder;
}
function checkFunds(map, holder, value, strict) {
  // Members can advance personal funds for operating costs; a shared cash pool cannot overdraft.
  if ((strict || holder === POOL) && map.get(holder) < value) fail(`insufficient ${strict ? 'restricted' : 'operating pool'} cash held by ${holder}`);
}
function getFund(project, fundId, members, create) {
  const id = identifier(fundId, 'fundId');
  if (!project.restricted.has(id)) {
    if (!create) fail(`unknown restricted fund ${id}`);
    project.restricted.set(id, { id, received: 0n, spent: 0n, holdings: emptyHoldings(members) });
  }
  return project.restricted.get(id);
}
function transfer(map, event, value, known, strict) {
  const from = checkHolder(event.from, known), to = checkHolder(event.to, known);
  if (from === to) fail('transfer source and destination must differ');
  checkFunds(map, from, value, strict);
  add(map, from, -value); add(map, to, value);
}
function processEvent(event, project, members, known) {
  const value = amount(event.amount);
  switch (event.kind) {
    case 'operating-income': {
      const holder = checkHolder(event.holder, known);
      add(project.operating, holder, value);
      project.revenue += value;
      for (const [id, allocation] of allocateBig(value, project.revenueWeights)) project.reportMembers.get(id).income += allocation;
      break;
    }
    case 'operating-expense': {
      const holder = checkHolder(event.holder, known);
      checkFunds(project.operating, holder, value, false);
      add(project.operating, holder, -value);
      project.expense += value;
      for (const [id, allocation] of allocateBig(value, project.expenseWeights)) project.reportMembers.get(id).expense += allocation;
      break;
    }
    case 'operating-transfer': transfer(project.operating, event, value, known, false); break;
    case 'restricted-receipt': {
      const holder = checkHolder(event.holder, known), fund = getFund(project, event.fundId, members, true);
      fund.received += value; add(fund.holdings, holder, value); break;
    }
    case 'restricted-payment': {
      const holder = checkHolder(event.holder, known), fund = getFund(project, event.fundId, members, false);
      checkFunds(fund.holdings, holder, value, true);
      fund.spent += value; add(fund.holdings, holder, -value); break;
    }
    case 'restricted-transfer': {
      const fund = getFund(project, event.fundId, members, false);
      transfer(fund.holdings, event, value, known, true); break;
    }
    default: fail(`unknown event kind ${String(event.kind)}`);
  }
}
/**
 * Pure, deterministic report builder. Events are processed in supplied chronological order.
 * Minor currency units are exact integers; client restricted funds cannot fund ordinary expenses.
 * No event, project, or member input is modified.
 */
export function buildLedgerReport(input) {
  record(input, 'input');
  const currency = input.currency;
  if (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) fail('currency must be a three-letter uppercase currency code');
  const members = uniqueIds(input.members, 'members');
  // POOL cannot collide with user IDs, by the ID grammar above.
  const known = new Set([...members, POOL]);
  if (!Array.isArray(input.projects) || input.projects.length === 0) fail('projects must be a non-empty array');
  const projects = new Map();
  for (const config of input.projects) {
    const project = makeProject(config, members);
    if (projects.has(project.id)) fail(`duplicate project ${project.id}`);
    projects.set(project.id, project);
  }
  if (!Array.isArray(input.events)) fail('events must be an array');
  const seen = new Set();
  for (const raw of input.events) {
    const event = record(raw, 'event');
    const id = identifier(event.id, 'event.id');
    if (seen.has(id)) fail(`duplicate event ${id}`);
    seen.add(id);
    const project = projects.get(event.projectId);
    if (!project) fail(`event ${id}: unknown project ${String(event.projectId)}`);
    try { processEvent(event, project, members, known); }
    catch (error) {
      if (error instanceof LedgerValidationError) fail(`event ${id}: ${error.message}`);
      throw error;
    }
  }
  const totals = new Map(members.map(id => [id, { income:0n, expense:0n, operatingCustody:0n, restrictedCustody:0n }]));
  let totalRevenue=0n, totalExpense=0n, totalOperatingPool=0n, totalRestricted=0n;
  const projectReports = [];
  for (const project of projects.values()) {
    const projectRestricted = emptyHoldings(members);
    const funds = [];
    for (const fund of project.restricted.values()) {
      const balance = sum(fund.holdings);
      if (balance !== fund.received - fund.spent) throw new Error('restricted fund invariant violated');
      for (const [holder, held] of fund.holdings) add(projectRestricted, holder, held);
      funds.push({ fundId: fund.id, received: asNumber(fund.received), spent: asNumber(fund.spent), balance: asNumber(balance), holdings: publicHoldings(fund.holdings) });
    }
    const net = project.revenue - project.expense;
    if (sum(project.operating) !== net) throw new Error('operating cash invariant violated');
    totalRevenue += project.revenue; totalExpense += project.expense;
    totalOperatingPool += project.operating.get(POOL); totalRestricted += sum(projectRestricted);
    const positions = members.map(id => {
      const {income, expense} = project.reportMembers.get(id);
      const operatingCustody = project.operating.get(id), restrictedCustody = projectRestricted.get(id);
      const entitlement = income - expense;
      const aggregate = totals.get(id);
      aggregate.income += income; aggregate.expense += expense;
      aggregate.operatingCustody += operatingCustody; aggregate.restrictedCustody += restrictedCustody;
      return { memberId:id, allocatedIncome:asNumber(income), allocatedExpense:asNumber(expense), entitlement:asNumber(entitlement), operatingCustody:asNumber(operatingCustody), settlementDue:asNumber(entitlement-operatingCustody), restrictedCustody:asNumber(restrictedCustody) };
    });
    projectReports.push({ projectId:project.id, operatingRevenue:asNumber(project.revenue), operatingExpense:asNumber(project.expense), operatingNet:asNumber(net), operatingPoolCash:asNumber(project.operating.get(POOL)), restrictedBalance:asNumber(sum(projectRestricted)), restrictedPoolCash:asNumber(projectRestricted.get(POOL)), restrictedFunds:funds, members:positions });
  }
  const memberReports = members.map(id => {
    const {income, expense, operatingCustody, restrictedCustody} = totals.get(id), entitlement = income-expense;
    return { memberId:id, allocatedIncome:asNumber(income), allocatedExpense:asNumber(expense), entitlement:asNumber(entitlement), operatingCustody:asNumber(operatingCustody), settlementDue:asNumber(entitlement-operatingCustody), restrictedCustody:asNumber(restrictedCustody) };
  });
  return { currency, eventCount:input.events.length, operatingRevenue:asNumber(totalRevenue), operatingExpense:asNumber(totalExpense), operatingNet:asNumber(totalRevenue-totalExpense), operatingPoolCash:asNumber(totalOperatingPool), restrictedBalance:asNumber(totalRestricted), members:memberReports, projects:projectReports };
}
