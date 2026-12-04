# `$env` and `process.env` are blocked inside Code nodes since 2.0

**Symptom.** Workflows that read configuration from environment variables stopped working after the upgrade. Sometimes the node throws; sometimes it returns `undefined` and the workflow continues with an empty value, which is worse.

**Why.** Direct process access from user code was closed for security. The Code node no longer sees the process environment by default.

**Check it yourself.** Search the exports for the pattern instead of reading workflows one by one:

```bash
grep -rl '\$env\|process\.env' --include='*.json' .
```

Anything that comes back is a candidate. Then open the node and confirm: does it *read* the value, or only mention the variable in a comment? A comment is not a defect — `grep` will lie to you here, which is exactly the mistake a scanner has to avoid. Our scanner strips strings and comments before matching for this reason.

**Fix, in order of preference.**
1. Put the value in a credential and read it through the node's credential field.
2. Put it in `$vars` if your plan and setup provide them.
3. If it is not a secret, pass it as an input from the trigger.

**What this check cannot tell you.** Whether the same value is also hardcoded elsewhere, or whether it was ever set on the new host. An export cannot answer host-level questions; any honest report has to name the command that checks each one.
