# n8n pre-upgrade scan

Static check for self-hosted n8n workflow exports, run **before** moving from 1.x to 2.x or 3.x.

It reads your exported workflow JSON on your own machine. No network, no credentials, no instance access.

## Why this exists

Three things are true at once right now:

- n8n 1.x stops getting fixes on **2026-12-31**. Self-hosted instances still on 1.x have to decide within weeks.
- **3.4.1 was tagged stable on 2026-12-01 with no announcement.** If your container follows `:latest` or `:stable`, you may already be on 3.x and believe you are on 2.x.
- Most of the breakage is silent. A workflow can upgrade, turn green, and quietly stop writing rows. A missing node is loud; a changed default is not.

## Usage

```bash
python3 upgrade_scan.py path/to/exported-workflows/
python3 upgrade_scan.py one-workflow.json --json report.json
```

Accepts a single workflow object, an array of workflows, or a full export containing `workflows: [...]`. Directory input is walked recursively.

Output is grouped per workflow: severity, node name, the evidence string that matched, and the fix.

## What it checks

**Nodes removed in 3.0** — `Function`, `Function Item`, `Item Lists`, legacy `Cron`, `Start`, `HTTP Request Tool`.

**Nodes disabled by default in 3.0** — `Execute Command`, `Local File Trigger`.

**Code patterns inside Code nodes** — `$env` / `process.env` (blocked by default from 2.0), `$evaluateExpression` (no longer works in Code), `$getPairedItem` (removed in 3.0), `require(` (no module system in the isolated runner), and `fetch` / `httpRequest` calls (these hit the 60 s task timeout that 3.x defaults to, down from 300 s).

Strings and comments are stripped before matching. This matters: the first version reported `require('crypto')` inside a comment as a defect, which is exactly the kind of false positive that makes a report worthless.

## What it cannot see

A workflow export does not contain any of the following, and none of them are optional:

1. **Database type.** MySQL and MariaDB are unsupported from 2.0. Migrate to Postgres or SQLite on 1.x first, and test there.
2. **Install method.** npm / npx installs are unsupported in 3.0. Move to Docker first.
3. **`N8N_ENCRYPTION_KEY`.** Back it up (or `~/.n8n/config`) before anything else. Without it, restored credentials are unusable.
4. **Version pinning.** Pin an explicit tag. Do not follow `:latest` / `:stable`.
5. **Active workflows in a test copy.** A restored copy with the same credentials is a second production the moment it starts. Run `n8n unpublish:workflow --all` before starting it, and confirm in the UI — `n8n list:workflow --active=true` has been reported to return nothing on 2.42.5.
6. **Queue mode worker version.** Workers must match the main instance version.

The tool prints these six as a fixed reminder on every run, because a clean scan does not mean a safe upgrade.

## How it is verified

```bash
./test_scan.sh
```

Seven assertions, all must pass:

- a synthetic legacy workflow (`fixtures/fixture-legacy.json`) yields `critical=5 / high=5 / medium=1`
- a clean workflow (`fixtures/fixture-clean.json`) whose **comments** mention `require('crypto')` and `process.env` yields `0 / 0 / 0`
- the manual checklist has exactly 6 items

The second one is the anti-noise assertion. A scanner that reports the example inside a comment as a defect is not usable, and that is exactly what the first version did.

## Boundary

Read-only and offline. It does not log in anywhere, does not take your keys, and does not claim an upgrade will be safe. It claims you will know which parts will fail silently before you start.

## Related work

If you want free importable reliability patterns rather than a pre-upgrade check, these exist and are worth reading:

- `wwwaang3/n8n-production-patterns` — MIT, idempotent upserts, bounded retries, DLQ, LLM JSON guards, Python test suite.
- `z121245017-ai/workflow-sync-audit-kit` — MIT, offline blueprint auditor for payment-sync workflows.

Neither of them knows your fields, and neither covers the upgrade path. That gap is the only reason this repo exists.

---

Maintained by [`contentforge-press`](https://community.n8n.io/u/contentforge-press) on the n8n community forum.
