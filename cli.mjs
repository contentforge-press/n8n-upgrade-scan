#!/usr/bin/env node
// n8n-upgrade-scan — free static checks for self-hosted n8n upgrades.
// Usage:
//   n8n-upgrade-scan scan workflow.json
//   n8n-upgrade-scan diff before.json after.json
//   n8n-upgrade-scan offer
// Exit codes: 0 ok, 1 high/critical findings present, 2 usage or IO error.
import { readFileSync } from 'node:fs';
import { scanWorkflow, diffWorkflows, OFFER } from './lib/scan.mjs';

const load = (p) => {
  try { return JSON.parse(readFileSync(p, 'utf8')); }
  catch (e) { console.error(`cannot read ${p}: ${e.message}`); process.exit(2); }
};

const [, , cmd, ...rest] = process.argv;
const out = (o) => console.log(JSON.stringify(o, null, 2));

if (cmd === 'scan') {
  if (!rest[0]) { console.error('usage: scan <workflow.json>'); process.exit(2); }
  const raw = load(rest[0]);
  const list = Array.isArray(raw) ? raw : (Array.isArray(raw.workflows) ? raw.workflows : [raw]);
  const results = list.map(scanWorkflow);
  out({ workflows: results.length, results });
  const high = results.reduce((a, r) => a + r.counts.high + r.counts.critical, 0);
  process.exit(high > 0 ? 1 : 0);
}

if (cmd === 'diff') {
  if (!rest[1]) { console.error('usage: diff <before.json> <after.json>'); process.exit(2); }
  out(diffWorkflows(load(rest[0]), load(rest[1])));
  process.exit(0);
}

if (cmd === 'offer') { out(OFFER); process.exit(0); }

console.error('usage: n8n-upgrade-scan <scan|diff|offer> ...');
process.exit(2);
