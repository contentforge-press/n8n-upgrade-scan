# What the paid part is

The tools in this repo are free and will stay free. They tell you **what** will break and **what** changed. The paid part is applying them to your exports and telling you what to do about it.

## Three fixed-scope jobs

**A. Pre-upgrade report — USD 600, 48 h**

You send: your exported workflows (JSON, no credentials, no access to your instance) and which version you run today.
You get back:
- every workflow scored by what breaks on 2.0 / 3.0, with the exact node and the line of code that causes it
- the fix for each one, in the order that keeps your production running
- the six items an export cannot answer (database type, install method, key backup, tag pinning, restored-copy activation, queue workers), each with the command to check it on your box
- a rollback drill sheet timed to 15 minutes

**B. Post-upgrade diff report — USD 600, 48 h**

You send: one export from before the upgrade and one from after.
You get back: nodes gone, nodes added, type changes, typeVersion bumps, changed parameter keys, connection changes, active-state flips — plus which of them change behaviour versus configuration, and what to re-test first.

This one exists because a green workflow after an upgrade proves nothing. The node survived; the meaning may not have.

**C. Single-workflow entry check — USD 150, 24 h, first five buyers only**

Same method, one workflow, one page of output: what breaks, what is already broken silently, and whether the rest of your instance is worth a full report.

Why this exists: A and B assume you already believe the method works. Most people do not, and should not, from a stranger's README. C is the cheap way to find out. It is not a discount and not a teaser — it is one workflow done properly.

If you go on to A or B within 7 days, the 150 is credited in full. Five buyers, because one person doing this has five slots, not fifty. When they are gone the price goes back to 600.

## How it works

1. You send the files. No login, no keys, no access.
2. I confirm scope in one message: how many workflows, what matters most.
3. You get the report. **You pay after you have read it**, not before.
4. If the report says your setup is fine, that is what it says, and it is still the same price — the value is knowing, not being told you have a problem.

Payment: invoice, bank transfer or Payoneer. No card, no subscription, no auto-renewal.

## What this is not

- Not remote access. I never log into your instance.
- Not a promise that an upgrade will be safe.
- Not a migration. Moving MySQL to Postgres is a separate job and I will say so.
- Not a retainer unless you want one: USD 700/month for one monthly review of what actually failed in your instance in the previous 30 days.

## Contact

Reply in the thread where you found this, or message [`contentforge-press`](https://community.n8n.io/u/contentforge-press) on the n8n community forum. Text only — I do not take calls.
