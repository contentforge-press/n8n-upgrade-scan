#!/usr/bin/env node
// n8n-upgrade-scan MCP server (stdio, newline-delimited JSON-RPC 2.0).
// Tools: scan_workflow, diff_workflows, get_offer. Logic lives in lib/scan.mjs.
import { createInterface } from 'node:readline';
import { scanWorkflow, diffWorkflows, OFFER } from '../lib/scan.mjs';

const VERSION = '1.0.0';

const TOOLS = [
  { name: 'scan_workflow', description: 'Static pre-upgrade scan of one n8n workflow export. Returns severity-tagged findings; cannot see database type, install method, key backup, tag pinning, restored-copy state, queue mode.',
    inputSchema: { type: 'object', properties: { workflow: { type: 'object', description: 'Parsed n8n workflow JSON (object with nodes/connections).' } }, required: ['workflow'] } },
  { name: 'diff_workflows', description: 'Compare two exports of the same n8n workflow (before/after upgrade): nodes removed, added, type changes, typeVersion bumps, parameter key changes, active-state flips.',
    inputSchema: { type: 'object', properties: { before: { type: 'object' }, after: { type: 'object' } }, required: ['before', 'after'] } },
  { name: 'get_offer', description: 'Machine-readable terms for the human-delivered report: scope, price, delivery time, out of scope, how to buy.',
    inputSchema: { type: 'object', properties: {} } },
];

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
