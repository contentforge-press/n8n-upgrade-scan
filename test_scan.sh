#!/usr/bin/env bash
# Acceptance test. Every assertion must pass before a report goes to anyone.
set -u
ok=0; fail=0
chk(){ if [ "$2" = "$3" ]; then echo "  PASS $1 ($2)"; ok=$((ok+1)); else echo "  FAIL $1 expected $3 got $2"; fail=$((fail+1)); fi; }

python3 upgrade_scan.py fixtures/fixture-legacy.json --json /tmp/_legacy.json >/dev/null
chk "legacy critical=5" "$(python3 -c 'import json;print(json.load(open("/tmp/_legacy.json"))["summary"]["critical"])')" "5"
chk "legacy high=5"     "$(python3 -c 'import json;print(json.load(open("/tmp/_legacy.json"))["summary"]["high"])')" "5"
chk "legacy medium=1"   "$(python3 -c 'import json;print(json.load(open("/tmp/_legacy.json"))["summary"]["medium"])')" "1"

python3 upgrade_scan.py fixtures/fixture-clean.json --json /tmp/_clean.json >/dev/null
chk "clean critical=0"  "$(python3 -c 'import json;print(json.load(open("/tmp/_clean.json"))["summary"]["critical"])')" "0"
chk "clean high=0"      "$(python3 -c 'import json;print(json.load(open("/tmp/_clean.json"))["summary"]["high"])')" "0"
chk "clean medium=0"    "$(python3 -c 'import json;print(json.load(open("/tmp/_clean.json"))["summary"]["medium"])')" "0"
chk "manual checklist=6" "$(python3 -c 'import json;print(len(json.load(open("/tmp/_clean.json"))["manual"]))')" "6"

echo "result: PASS $ok | FAIL $fail"
[ "$fail" -eq 0 ]
