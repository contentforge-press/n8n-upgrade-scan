#!/usr/bin/env node
// n8n-upgrade-scan MCP server (stdio, newline-delimited JSON-RPC 2.0)
// Exposes: scan_workflow, diff_workflows, get_offer
// No network, no credentials, no filesystem writes. Input is workflow JSON you already have.
import { createInterface } from 'node:readline';

const VERSION = '1.0.0';

const stripNoise = (src) => src
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .replace(/(^|[^:])\/\/[^\n]*/g, '$1 ')
  .replace(/'(?:[^'\\]|\\.)*'/g, "''")
  .replace(/"(?:[^"\\]|\\.)*"/g, '""')
  .replace(/`(?:[^`\\]|\\.)*`/g, '``');

const codeOf = (n) => {
  const p = n.parameters || {};
  if (typeof p.jsCode === 'string') return p.jsCode;
  if (typeof p.functionCode === 'string') return p.functionCode;
  return '';
};

function scanWorkflow(wf) {
  const nodes = Array.isArray(wf && wf.nodes) ? wf.nodes : [];
  const findings = [];
  const add = (sev, node, rule, detail) => findings.push({ severity: sev, node, rule, detail });

  for (const n of nodes) {
    const t = n.type || '';
    const name = n.name || '(unnamed)';
    if (t.includes('code') || t.includes('function')) {
      const code = stripNoise(codeOf(n));
      if (/\$env\b|process\.env/.test(code)) add('high', name, 'code-env-access', 'Code/Function node reads environment variables; blocked by default since 2.0. Move values to credentials or $vars.');
      if (/\$evaluateExpression/.test(code)) add('high', name, 'evaluate-expression', '$evaluateExpression is not available inside Code nodes; it throws at runtime.');
      if (/\$getPairedItem/.test(code)) add('high', name, 'paired-item', '$getPairedItem was removed; use $("Node").item or restructure the loop.');
      if (/\brequire\s*\(/.test(code)) add('high', name, 'require', 'require() is unavailable in the Code sandbox; needs a task runner or an HTTP Request node.');
      if (/\bfetch\s*\(|\$http|httpRequest/.test(code)) add('medium', name, 'code-network', 'Network call inside Code; task timeout dropped from 300s to 60s, so slow endpoints start failing.');
    }
    const creds = Object.keys(n.credentials || {}).join(' ');
    if (/mySql|maria/i.test(creds + ' ' + t)) add('high', name, 'mysql-mariadb', 'MySQL/MariaDB is no longer a supported database from 2.0 on; if this node writes to the n8n DB itself, the pattern must change.');
    if (t.includes('webhook')) {
      const p = n.parameters || {};
      if (p.path) add('info', name, 'webhook-path', `webhook ${(p.httpMethod || 'GET').toUpperCase()} /${p.path}`);
    }
  }

  const seen = new Map();
  for (const f of findings) if (f.rule === 'webhook-path') seen.set(f.detail, (seen.get(f.detail) || 0) + 1);
  const dupes = [...seen.entries()].filter(([, c]) => c > 1);

  if (wf && wf.active === true && !((wf.settings || {}).errorWorkflow)) {
    findings.push({ severity: 'medium', node: '(workflow)', rule: 'no-error-workflow', detail: 'Active workflow without an error workflow: a failed run stays silent.' });
  }

  const counts = findings.reduce((a, f) => (a[f.severity] = (a[f.severity] || 0) + 1, a), {});
  return {
    workflow: (wf && wf.name) || '(unnamed)',
    nodes: nodes.length,
    counts: { critical: 0, high: counts.high || 0, medium: counts.medium || 0, info: counts.info || 0 },
    duplicate_webhooks: dupes.map(([k, c]) => ({ webhook: k, occurrences: c })),
    findings,
    cannot_see: ['database type', 'install method (docker vs npm)', 'encryption key backup', 'image tag pinning', 'whether a restored copy is also active', 'queue worker mode'],
  };
}

function diffWorkflows(before, after) {
  const index = (wf) => new Map(((wf && wf.nodes) || []).map(n => [n.name, n]));
  const a = index(before), b = index(after);
  const gone = [...a.keys()].filter(k => !b.has(k));
  const added = [...b.keys()].filter(k => !a.has(k));
  const changed = [];
  for (const [name, na] of a) {
    const nb = b.get(name);
    if (!nb) continue;
    const d = [];
    if (na.type !== nb.type) d.push(`type ${na.type} -> ${nb.type}`);
    if ((na.typeVersion ?? null) !== (nb.typeVersion ?? null)) d.push(`typeVersion ${na.typeVersion} -> ${nb.typeVersion}`);
    const pa = Object.keys(na.parameters || {}).sort().join(',');
    const pb = Object.keys(nb.parameters || {}).sort().join(',');
    if (pa !== pb) d.push('parameter keys changed');
    if (d.length) changed.push({ node: name, changes: d });
  }
  return {
    before: before && before.name, after: after && after.name,
    nodes_removed: gone, nodes_added: added, nodes_changed: changed,
    active_before: before && before.active === true, active_after: after && after.active === true,
  };
}

const TOOLS = [
  { name: 'scan_workflow', description: 'Static pre-upgrade scan of one n8n workflow export. Returns findings with severity; cannot see database type, install method, key backup, tag pinning, restored-copy state, queue mode.',
    inputSchema: { type: 'object', properties: { workflow: { type: 'object', description: 'Parsed n8n workflow JSON (object with nodes/connections).' } }, required: ['workflow'] } },
  { name: 'diff_workflows', description: 'Compare two exports of the same n8n workflow (before/after upgrade): nodes removed, added, type changes, typeVersion bumps, parameter key changes, active-state flips.',
    inputSchema: { type: 'object', properties: { before: { type: 'object' }, after: { type: 'object' } }, required: ['before', 'after'] } },
  { name: 'get_offer', description: 'Machine-readable terms for the human-delivered report: scope, price, delivery time, out of scope, how to buy.',
    inputSchema: { type: 'object', properties: {} } },
];

const OFFER = {
  vendor: 'n8n-upgrade-scan (independent, not affiliated with n8n GmbH)',
  items: [
    { id: 'A', name: 'Pre-upgrade report', price_usd: 600, delivery_hours: 48, input: 'exported workflow JSON', includes: ['risk per workflow', 'fix order', 'six checks an export cannot answer', 'rollback drill sheet'] },
    { id: 'B', name: 'Post-upgrade diff report', price_usd: 600, delivery_hours: 48, input: 'two exports (before/after)', includes: ['structural diff', 'which changes alter behaviour', 'what to re-test first'] },
    { id: 'C', name: 'Single-workflow entry check', price_usd: 150, delivery_hours: 24, limit: 'first five buyers', note: 'credited in full against A or B within 7 days' },
  ],
  payment: 'invoice, bank transfer or Payoneer; paid after reading the report',
  not_included: ['remote access', 'migration between databases', 'guarantee that an upgrade is safe'],
  contact: 'n8n community user contentforge-press; text only, no calls',
};

const send = (obj) => process.stdout.write(JSON.stringify(obj) + '\n');

const rl = createInterface({ input: process.stdin });
rl.on('line', (line) => {
  const s = line.trim();
  if (!s) return;
  let msg;
  try { msg = JSON.parse(s); } catch { return; }
  const { id, method, params } = msg;
  const reply = (result) => { if (id !== undefined) send({ jsonrpc: '2.0', id, result }); };
  const fail = (code, message) => { if (id !== undefined) send({ jsonrpc: '2.0', id, error: { code, message } }); };

  if (method === 'initialize') return reply({ protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'n8n-upgrade-scan', version: VERSION } });
  if (method === 'tools/list') return reply({ tools: TOOLS });
  if (method === 'ping') return reply({});
  if (method === 'tools/call') {
    const name = params && params.name;
    const args = (params && params.arguments) || {};
    try {
      if (name === 'scan_workflow') return reply({ content: [{ type: 'text', text: JSON.stringify(scanWorkflow(args.workflow), null, 2) }] });
      if (name === 'diff_workflows') return reply({ content: [{ type: 'text', text: JSON.stringify(diffWorkflows(args.before, args.after), null, 2) }] });
      if (name === 'get_offer') return reply({ content: [{ type: 'text', text: JSON.stringify(OFFER, null, 2) }] });
      return fail(-32602, 'unknown tool: ' + name);
    } catch (e) { return fail(-32603, String((e && e.message) || e)); }
  }
  return fail(-32601, 'unknown method: ' + method);
});
