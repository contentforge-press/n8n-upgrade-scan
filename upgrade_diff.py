#!/usr/bin/env python3
"""n8n diff between two workflow exports (upgrade_diff)

Use case: you already upgraded (or you have an export from another instance) and
want to know what actually changed. Nodes usually survive an upgrade; behaviour
does not. Comparing two exports is the only way to see that without a stack trace.

Usage:
  python3 upgrade_diff.py before.json after.json
  python3 upgrade_diff.py before/ after/ --json diff.json

Reads local files only.
"""
import argparse
import json
import os
import sys

IGNORE_PARAM_KEYS = {"position", "id", "webhookId", "notes", "notesInFlow", "color"}


def load_workflows(path):
    raw = json.load(open(path, encoding="utf-8"))
    if isinstance(raw, list):
        items = raw
    elif isinstance(raw, dict) and isinstance(raw.get("workflows"), list):
        items = raw["workflows"]
    elif isinstance(raw, dict) and "nodes" in raw:
        items = [raw]
    else:
        items = []
    out = []
    for i, w in enumerate(items):
        if isinstance(w, dict) and "nodes" in w:
            out.append((w.get("name") or w.get("id") or f"workflow#{i}", w))
    return out


def collect_files(paths):
    files = []
    for p in paths:
        if os.path.isdir(p):
            for root, _, names in os.walk(p):
                files += [os.path.join(root, n) for n in sorted(names) if n.endswith(".json")]
        else:
            files.append(p)
    return files


def index_nodes(wf):
    return {(n.get("name") or n.get("id") or "?"): n for n in wf.get("nodes", [])}


def param_diff(a, b):
    changed = []
    for k in sorted(set(a or {}) | set(b or {})):
        if k in IGNORE_PARAM_KEYS:
            continue
        va, vb = (a or {}).get(k), (b or {}).get(k)
        if json.dumps(va, sort_keys=True, ensure_ascii=False) != json.dumps(vb, sort_keys=True, ensure_ascii=False):
            changed.append(k)
    return changed


def diff_workflow(before, after):
    ib, ia = index_nodes(before), index_nodes(after)
    removed = [n for n in ib if n not in ia]
    added = [n for n in ia if n not in ib]
    type_changed, ver_changed, param_changed = [], [], []
    for name in ib:
        if name not in ia:
            continue
        nb, na = ib[name], ia[name]
        if nb.get("type") != na.get("type"):
            type_changed.append((name, nb.get("type"), na.get("type")))
        if nb.get("typeVersion") != na.get("typeVersion"):
            ver_changed.append((name, nb.get("typeVersion"), na.get("typeVersion")))
        keys = param_diff(nb.get("parameters"), na.get("parameters"))
        if keys:
            param_changed.append((name, keys))
    return dict(
        removed=removed, added=added,
        type_changed=type_changed, typeversion_changed=ver_changed, params_changed=param_changed,
        connections_changed=json.dumps(before.get("connections", {}), sort_keys=True)
        != json.dumps(after.get("connections", {}), sort_keys=True),
        active_before=before.get("active"), active_after=after.get("active"),
    )


def main():
    ap = argparse.ArgumentParser(description="Diff two n8n workflow exports (before / after upgrade)")
    ap.add_argument("baseline")
    ap.add_argument("current")
    ap.add_argument("--json", dest="json_out", default="")
    args = ap.parse_args()

    b_files, c_files = collect_files([args.baseline]), collect_files([args.current])
    if not b_files or not c_files:
        print("error: no .json input", file=sys.stderr)
        return 2

    before, after = {}, {}
    for f in b_files:
        try:
            for name, wf in load_workflows(f):
                before[name] = wf
        except Exception as e:
            print(f"  ! skip {f}: {e}", file=sys.stderr)
    for f in c_files:
        try:
            for name, wf in load_workflows(f):
                after[name] = wf
        except Exception as e:
            print(f"  ! skip {f}: {e}", file=sys.stderr)

    only_b = [n for n in before if n not in after]
    only_a = [n for n in after if n not in before]
    both = [n for n in before if n in after]

    print(f"baseline {len(before)} workflow(s) | current {len(after)} | shared {len(both)}")
    totals = dict(removed=0, added=0, type_changed=0, typeversion_changed=0, params_changed=0, workflows_changed=0)

    for name in only_b:
        print(f"\n[-] workflow only in baseline: {name}")
    for name in only_a:
        print(f"\n[+] workflow only in current: {name}")

    for name in both:
        d = diff_workflow(before[name], after[name])
        if not any([d["removed"], d["added"], d["type_changed"], d["typeversion_changed"],
                    d["params_changed"], d["connections_changed"]]):
            continue
        totals["workflows_changed"] += 1
        totals["removed"] += len(d["removed"])
        totals["added"] += len(d["added"])
        totals["type_changed"] += len(d["type_changed"])
        totals["typeversion_changed"] += len(d["typeversion_changed"])
        totals["params_changed"] += len(d["params_changed"])
        print(f"\n[~] {name}")
        for n in d["removed"]:
            print(f"    node gone: {n}")
        for n in d["added"]:
            print(f"    node added: {n}")
        for n, t1, t2 in d["type_changed"]:
            print(f"    type changed: {n}  {t1} -> {t2}   <- most dangerous: parameter meaning usually changes with it")
        for n, v1, v2 in d["typeversion_changed"]:
            print(f"    typeVersion: {n}  {v1} -> {v2}")
        for n, keys in d["params_changed"]:
            print(f"    params: {n}  keys {', '.join(keys)}")
        if d["connections_changed"]:
            print("    connections changed")
        if d["active_before"] != d["active_after"]:
            print(f"    active: {d['active_before']} -> {d['active_after']}")

    print("\nsummary: workflows changed {workflows_changed} | nodes gone {removed} | added {added} | "
          "type changes {type_changed} | typeVersion {typeversion_changed} | params {params_changed}".format(**totals))
    print("read it in this order: type changes > typeVersion > params. The first two change behaviour, the third is configuration.")

    if args.json_out:
        json.dump(dict(summary=totals, only_in_baseline=only_b, only_in_current=only_a),
                  open(args.json_out, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
        print(f"written to {args.json_out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
