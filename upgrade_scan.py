#!/usr/bin/env python3
"""n8n pre-upgrade static scan (v1)

Input: workflow exports (single workflow, array of workflows, or {"workflows": [...]}).
Output: terminal report, optional JSON. Flags what breaks silently on 2.0 / 3.0.

Reads local files only. No network, no credentials, no instance access.
"""
import argparse
import json
import os
import re
import sys

# Node types removed in 3.0 (per official 2.0 / 3.0 breaking changes)
REMOVED_NODES = {
    "n8n-nodes-base.function": ("Legacy Function node removed in 3.0", "Rewrite as a Code node (minor jsCode syntax changes)"),
    "n8n-nodes-base.functionItem": ("Legacy Function Item node removed in 3.0", "Rewrite as Code node + Run Once for Each Item"),
    "n8n-nodes-base.itemLists": ("Item Lists node removed in 3.0", "Use Code, or Split Out / Aggregate"),
    "n8n-nodes-base.cron": ("Legacy Cron node removed in 3.0", "Use Schedule Trigger"),
    "n8n-nodes-base.start": ("Legacy Start node removed in 3.0", "Delete it; triggers are built in"),
    "n8n-nodes-base.httpRequestTool": ("HTTP Request Tool removed in 3.0", "Use the HTTP Request Tool inside AI Agent"),
}

DISABLED_BY_DEFAULT = {
    "n8n-nodes-base.executeCommand": ("Execute Command disabled by default in 3.0", "Enable explicitly, or use another approach"),
    "n8n-nodes-base.localFileTrigger": ("Local File Trigger disabled by default in 3.0", "Enable explicitly, or poll + Read/Write Files"),
}

CODE_PATTERNS = [
    (r"process\.env\b|\$env\b", "high",
     "Code node reads environment variables: blocked by default from 2.0",
     "Move values into credentials or workflow static data, or enable env access explicitly"),
    (r"\$evaluateExpression\b", "high",
     "$evaluateExpression no longer works inside Code",
     "Use an expression directly, or this.helpers"),
    (r"\$getPairedItem\b", "high",
     "$getPairedItem removed in 3.0",
     "Pair by explicit index, or merge both sides into one item first"),
    (r"\bfetch\s*\(|\baxios\b|httpRequest\s*\(|this\.helpers\.httpRequest", "medium",
     "HTTP call inside Code: subject to the 60 s task timeout that 3.x defaults to (was 300 s)",
     "Use an HTTP Request node, or set N8N_RUNNERS_TASK_TIMEOUT=300 and batch the work"),
    (r"require\s*\(", "medium",
     "require() inside Code: the isolated runner has no module system; this fails from 1.x on",
     "Use plain JS, or the dedicated node for that job"),
]

MANUAL_CHECKS = [
    ("Database type", "MySQL / MariaDB unsupported from 2.0. Migrate to Postgres or SQLite on 1.x first, and test there", "critical"),
    ("Install method", "npm / npx installs unsupported in 3.0. Move to Docker first", "critical"),
    ("Encryption key backup", "Back up N8N_ENCRYPTION_KEY (or ~/.n8n/config) first; without it restored credentials are unusable", "critical"),
    ("Version pinning", "Pin an explicit tag for self-hosting. Do not follow :latest / :stable (3.4.1 was tagged stable silently)", "high"),
    ("Test copy activation", "A copy with the same credentials is a second production the moment it starts: run unpublish:workflow --all before starting", "critical"),
    ("Queue mode workers", "Worker version must match the main instance, otherwise job claiming is unpredictable", "high"),
]


def iter_workflows(raw, fname):
    if isinstance(raw, list):
        for w in raw:
            if isinstance(w, dict) and "nodes" in w:
                yield w
        return
    if isinstance(raw, dict):
        if isinstance(raw.get("workflows"), list):
            for w in raw["workflows"]:
                if isinstance(w, dict) and "nodes" in w:
                    yield w
            return
        if "nodes" in raw:
            yield raw
            return
    print(f"  ! {fname}: not a recognisable workflow export, skipped", file=sys.stderr)


def strip_noise(code):
    """Drop string literals and comments before matching.

    A comment that mentions require('crypto') is documentation, not a defect.
    Reporting it once was enough to make the whole report untrustworthy.
    """
    out, i, n = [], 0, len(code)
    while i < n:
        c = code[i]
        nxt = code[i + 1] if i + 1 < n else ""
        if c in "'\"`":
            q, i = c, i + 1
            while i < n:
                if code[i] == "\\":
                    i += 2
                    continue
                if code[i] == q:
                    i += 1
                    break
                i += 1
            out.append("''")
            continue
        if c == "/" and nxt == "/":
            while i < n and code[i] != "\n":
                i += 1
            continue
        if c == "/" and nxt == "*":
            i += 2
            while i + 1 < n and not (code[i] == "*" and code[i + 1] == "/"):
                i += 1
            i += 2
            continue
        out.append(c)
        i += 1
    return "".join(out)


CODE_KEYS = {"jsCode", "functionCode", "code", "pythonCode"}


def collect_code(obj):
    parts = []
    if isinstance(obj, dict):
        for k, v in obj.items():
            if k in CODE_KEYS and isinstance(v, str):
                parts.append(strip_noise(v))
            elif isinstance(v, (dict, list)):
                parts.append(collect_code(v))
    elif isinstance(obj, list):
        for v in obj:
            parts.append(collect_code(v))
    return "\n".join(p for p in parts if p)


def scan_workflow(wf):
    findings = []
    name = wf.get("name") or wf.get("id") or "(unnamed)"
    for node in wf.get("nodes", []):
        ntype = node.get("type", "")
        nname = node.get("name", "(unnamed node)")
        params = node.get("parameters", {}) or {}

        if ntype in REMOVED_NODES:
            why, fix = REMOVED_NODES[ntype]
            findings.append(dict(severity="critical", node=nname, kind="node_removed",
                                 evidence=ntype, issue=why, fix=fix))
        if ntype in DISABLED_BY_DEFAULT:
            why, fix = DISABLED_BY_DEFAULT[ntype]
            findings.append(dict(severity="high", node=nname, kind="node_disabled",
                                 evidence=ntype, issue=why, fix=fix))

        code = collect_code(params)
        if code:
            for pat, sev, issue, fix in CODE_PATTERNS:
                m = re.search(pat, code)
                if m:
                    findings.append(dict(severity=sev, node=nname, kind="code_pattern",
                                         evidence=m.group(0), issue=issue, fix=fix))
    return name, findings


def main():
    ap = argparse.ArgumentParser(description="n8n pre-upgrade static scan of workflow exports")
    ap.add_argument("paths", nargs="+", help="exported .json files or directories")
    ap.add_argument("--json", dest="json_out", default="", help="also write the result as JSON")
    args = ap.parse_args()

    files = []
    for p in args.paths:
        if os.path.isdir(p):
            for root, _, names in os.walk(p):
                files += [os.path.join(root, n) for n in names if n.endswith(".json")]
        else:
            files.append(p)

    results, total = [], {"critical": 0, "high": 0, "medium": 0}
    wf_count = 0
    for f in sorted(files):
        try:
            raw = json.load(open(f, encoding="utf-8"))
        except Exception as e:
            print(f"  ! {f}: parse failed {e}", file=sys.stderr)
            continue
        for wf in iter_workflows(raw, f):
            wf_count += 1
            name, findings = scan_workflow(wf)
            order = {"critical": 0, "high": 1, "medium": 2}
            findings.sort(key=lambda x: order[x["severity"]])
            for fd in findings:
                total[fd["severity"]] += 1
            results.append(dict(file=f, workflow=name, nodes=len(wf.get("nodes", [])), findings=findings))

    print(f"scanned {len(files)} file(s) / {wf_count} workflow(s)")
    print(f"hits: critical {total['critical']} | high {total['high']} | medium {total['medium']}")
    for r in results:
        if not r["findings"]:
            continue
        print(f"\n[{r['workflow']}]  {os.path.basename(r['file'])}  · {r['nodes']} nodes · {len(r['findings'])} finding(s)")
        for fd in r["findings"]:
            print(f"  - {fd['severity'].upper():8} {fd['node']}: {fd['issue']}")
            print(f"           evidence {fd['evidence']!r} -> {fd['fix']}")
    clean = [r["workflow"] for r in results if not r["findings"]]
    if clean:
        print(f"\nno hits (still confirm the manual items below): {', '.join(clean)}")

    print("\nnot visible in an export, must be confirmed on the instance:")
    for title, why, sev in MANUAL_CHECKS:
        print(f"  - {sev.upper():8} {title}: {why}")

    if args.json_out:
        json.dump(dict(summary=total, workflows=results,
                       manual=[dict(item=t, why=w, severity=s) for t, w, s in MANUAL_CHECKS]),
                  open(args.json_out, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
        print(f"\nwritten to {args.json_out}")


if __name__ == "__main__":
    sys.exit(main())
