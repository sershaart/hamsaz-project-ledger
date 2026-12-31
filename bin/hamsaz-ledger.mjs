#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { buildLedgerReport } from '../src/index.js';
const args = process.argv.slice(2);
if (args.length === 1 && ['--help','-h'].includes(args[0])) {
  console.log('Usage: hamsaz-ledger <input.json | ->\nReads a ledger JSON file (or stdin with -), writes a JSON report.');
} else if (args.length !== 1) {
  console.error('Usage: hamsaz-ledger <input.json | ->'); process.exitCode = 2;
} else {
  try { console.log(JSON.stringify(buildLedgerReport(JSON.parse(readFileSync(args[0] === '-' ? 0 : args[0], 'utf8'))), null, 2)); }
  catch (error) { console.error(`${error.name}: ${error.message}`); process.exitCode = 1; }
}
