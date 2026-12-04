# Code node: task timeout dropped from 300s to 60s

**Symptom.** A workflow that used to finish now fails inside a Code node, often only on the slowest item. Sometimes the execution shows as running and then dies with no useful message. Nothing in the workflow changed.

**Why.** In 3.x the Code node runs in an isolated task runner with a shorter per-task budget than 1.x used. Work that took two to four minutes before now exceeds it.

**Check it yourself.** Log elapsed time around the slow section:

```js
const t0 = Date.now();
// your work
console.log('elapsed ms', Date.now() - t0);
```

If the number is near 60,000 — or the run dies before that line prints — this is your cause.

**Fix, in order of preference.**
1. Move the network call out of Code into an HTTP Request node. The Code sandbox is not a good place for slow I/O and never was.
2. Chunk the work: process items in batches across separate executions instead of one long loop.
3. If you control the instance and must keep it, `N8N_RUNNERS_TASK_TIMEOUT=300` on the task runner restores the old budget. That is a parameter, not a fix: it buys time, it does not make a five-minute Code node a good design.

**What this check cannot tell you.** Whether other nodes have the same problem, or whether a node type you depend on still exists. Those need a structural scan of the export — `upgrade_scan.py` in this repo does that offline.
