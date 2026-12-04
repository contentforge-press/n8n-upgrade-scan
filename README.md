# n8n pre-upgrade scan

Static checks and drill sheets for self-hosted n8n, run **before** (or right after) moving from 1.x to 2.x / 3.x.

Everything reads local files on your machine. No network, no credentials, no instance access.

## Why this exists

- n8n 1.x stops getting fixes on **2026-12-31**. Self-hosted instances still on 1.x have to decide within weeks.
- **3.4.1 was tagged stable on 2026-12-01 with no announcement.** If your container follows `:latest` / `:stable`, you may already be on 3.x and believe you are on 2.x.
- Most of the breakage is silent. A workflow can upgrade, turn green, and quietly stop writing rows.

Three tools, in the order you need them.

## 1. Scan what will break — `upgrade_scan.py`

```bash
python3 upgrade_scan.py path/to/exported-workflows/
```

Flags nodes removed in 3.0 (`Function`, `Function Item`, `Item Lists`, legacy `Cron`, `Start`, `HTTP Request Tool`), nodes disabled by default (`Execute Command`, `Local File Trigger`), and code patterns inside Code nodes: `$env` / `process.env`, `$evaluateExpression`, `$getPairedItem`, `require(`, and `fetch` / `httpRequest` calls that hit the 60 s task timeout 3.x defaults to.

Strings and comments are stripped before matching. The first version reported `require('crypto')` **inside a comment** as a defect, which is exactly the kind of false positive that makes a report worthless.

## 2. See what actually changed — `upgrade_diff.py`

```bash
python3 upgrade_diff.py before.json after.json
```

For anyone who already upgraded: diff two exports. Nodes survive upgrades, behaviour does not. Reports nodes gone, nodes added, **type changes** (most dangerous: parameter meaning changes with them), `typeVersion` bumps, changed parameter keys, connection changes, and active-state flips.

Read it in that order. Type and version changes alter behaviour; parameter changes are configuration.

## 3. Drill the rollback — `rollback_kit.sh`

```bash
./rollback_kit.sh backup            # encryption key + database + image tag
./rollback_kit.sh unpublish <name>  # before starting any restored copy
./rollback_kit.sh verify
./rollback_kit.sh rollback-plan
```

Dry-run by default; state-changing actions need `--yes`. A restored copy with the same credentials is a second production the moment it starts, which is why the unpublish step exists.

## What none of this can see

A workflow export does not contain any of the following:

1. **Database type.** MySQL / MariaDB unsupported from 2.0. Migrate on 1.x first.
2. **Install method.** npm / npx unsupported in 3.0. Move to Docker first.
3. **`N8N_ENCRYPTION_KEY`.** Back it up first; without it restored credentials are unusable.
4. **Version pinning.** Pin an explicit tag. Never `:latest` / `:stable`.
5. **Active workflows in a restored copy.** `n8n unpublish:workflow --all` first, then confirm in the UI (`list --active` has been reported unreliable).
6. **Queue mode worker version.** Workers must match the main instance.

The scanner prints these six on every run, because a clean scan is not a safe upgrade.

## How this is verified

```bash
./test_scan.sh   # 7 assertions
./test_diff.sh   # 7 assertions
```

`test_scan.sh`: a synthetic legacy workflow yields `critical=5 / high=5 / medium=1`; a clean workflow whose **comments** mention `require('crypto')` and `process.env` yields `0 / 0 / 0`; the manual checklist has 6 items.

`test_diff.sh`: a before/after pair yields exactly `1 workflow changed / 1 node gone / 1 added / 1 type change / 2 typeVersion / 3 param changes`, and **a file diffed against itself yields zero** — a diff that invents changes is worse than no diff.

## Boundary

Read-only and offline. No logins, no keys, no promise that an upgrade will be safe. The promise is that you will know which parts fail silently before you start.

## Related work

Free, and worth reading if you want importable patterns rather than a pre-upgrade check:

- `wwwaang3/n8n-production-patterns` — MIT, idempotent upserts, bounded retries, DLQ, LLM JSON guards, Python tests.
- `z121245017-ai/workflow-sync-audit-kit` — MIT, offline blueprint auditor for payment-sync workflows.

Neither knows your fields and neither covers the upgrade path.

---

Maintained by [`contentforge-press`](https://community.n8n.io/u/contentforge-press) on the n8n community forum. If you need this applied to your own exports and your own instance, that is the paid part; the tools above are not.
