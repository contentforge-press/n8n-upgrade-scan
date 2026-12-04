#!/usr/bin/env bash
# n8n backup / rollback drill helper. Runs on your machine, dry-run by default.
#
#   ./rollback_kit.sh backup             # encryption key + database + image tag
#   ./rollback_kit.sh unpublish <container>
#   ./rollback_kit.sh verify             # backup integrity (existence and size only)
#   ./rollback_kit.sh rollback-plan      # print the steps, execute nothing
#
# Anything that changes state requires --yes.
set -uo pipefail
MODE="${1:-help}"; shift || true
TARGET="${1:-}"
YES=0; for a in "$@"; do [ "$a" = "--yes" ] && YES=1; done
STAMP="$(date +%Y%m%d-%H%M%S)"
OUT="${N8N_BACKUP_DIR:-./n8n-backup}/$STAMP"

say(){ printf '%s\n' "$*"; }
run(){ if [ "$YES" = "1" ]; then say "+ $*"; eval "$@"; else say "[dry-run] $*"; fi; }
need(){ command -v "$1" >/dev/null 2>&1 || { say "missing command: $1"; exit 1; }; }

case "$MODE" in
  backup)
    need docker
    mkdir -p "$OUT"
    say "backup dir: $OUT"
    # 1) encryption key: without it, restored credentials are unusable
    if [ -f "$HOME/.n8n/config" ]; then
      run "cp '$HOME/.n8n/config' '$OUT/n8n-config.json'"
    else
      say "! ~/.n8n/config not found. If you use N8N_ENCRYPTION_KEY, store it in a password manager by hand (never in a project file)"
    fi
    # 2) database: sqlite is a file copy, postgres needs pg_dump
    if [ -f "$HOME/.n8n/database.sqlite" ]; then
      run "cp '$HOME/.n8n/database.sqlite' '$OUT/database.sqlite'"
    else
      say "+ postgres: (inside the container) pg_dump -U \$POSTGRES_USER \$POSTGRES_DB > $OUT/db.sql"
    fi
    # 3) image tag: rollback relies on this, not on memory
    run "docker ps --format '{{.Names}} {{.Image}} {{.Label \"org.opencontainers.image.version\"}}' > '$OUT/containers.txt'"
    say "done. next: copy $OUT off this machine"
    ;;
  unpublish)
    [ -n "${TARGET:-}" ] || { say "usage: ./rollback_kit.sh unpublish <container> [--yes]"; exit 2; }
    say "goal: an unpublish first, so a restored copy does not become a second production"
    run "docker exec '$TARGET' n8n unpublish:workflow --all"
    say "do not trust n8n list:workflow --active=true to confirm it; check the UI"
    ;;
  verify)
    LATEST="$(ls -1d "${N8N_BACKUP_DIR:-./n8n-backup}"/* 2>/dev/null | sort | tail -1)"
    [ -n "$LATEST" ] || { say "no backup directory"; exit 1; }
    say "checking: $LATEST"
    for f in n8n-config.json database.sqlite containers.txt; do
      if [ -s "$LATEST/$f" ]; then say "  ok $f  $(wc -c < "$LATEST/$f") bytes"; else say "  MISSING $f"; fi
    done
    ;;
  rollback-plan)
    cat <<'PLAN'
rollback, target 15 minutes back to the pre-upgrade state:
 1. stop the container, do not delete the volume: docker stop <name>
 2. restore database.sqlite (or psql restore db.sql), fix ownership
 3. confirm N8N_ENCRYPTION_KEY matches the backup, otherwise credentials cannot be decrypted
 4. start the pinned old tag, never :latest: docker run ... n8nio/n8n:<old version>
 5. after start: workflows present? triggers active? credentials readable?
 6. hit one webhook with a known payload, confirm 200 and exactly one row downstream
 7. record the time it took, put it in the next drill sheet
PLAN
    ;;
  *)
    sed -n '2,10p' "$0"; exit 0;;
esac
