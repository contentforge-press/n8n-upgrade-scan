// Pure functions. No network, no filesystem, no credentials.
export const stripNoise = (src) => src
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

export const CANNOT_SEE = ['database type', 'install method (docker vs npm)', 'encryption key backup', 'image tag pinning', 'whether a restored copy is also active', 'queue worker mode'];

export function scanWorkflow(wf) {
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
    cannot_see: CANNOT_SEE,
  };
}

export function diffWorkflows(before, after) {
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

export const OFFER = {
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
