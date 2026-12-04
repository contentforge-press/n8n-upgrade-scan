# Guides: what breaks in an n8n upgrade, and how to check it yourself

These pages exist for one reason: the specific symptoms people hit after moving from n8n 1.x to 2.x/3.x, written so you can verify each one on your own box in a few minutes. No signup, no sales call, no credentials.

- [Code node: task timeout dropped from 300s to 60s](code-node-60s-timeout.md)
- [`$env` and `process.env` are blocked inside Code nodes since 2.0](env-blocked-in-code.md)

Every check here is read-only.

Free tools that automate the checks: [`upgrade_scan.py`](../upgrade_scan.py), [`upgrade_diff.py`](../upgrade_diff.py), [`rollback_kit.sh`](../rollback_kit.sh), or the MCP server in [`mcp/server.mjs`](../mcp/server.mjs). Run without installing: `npx -y github:contentforge-press/n8n-upgrade-scan scan workflow.json`.

If you would rather have someone apply them to your exports and tell you the order to fix things in, that is the paid part: [OFFER.md](../OFFER.md).
