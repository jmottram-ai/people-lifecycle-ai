#!/usr/bin/env bash
# Run before every push: scans tracked and proposed files, file names and commit messages.
set -u
cd "$(git rev-parse --show-toplevel)" || exit 2

join() { local IFS=; printf '%s' "$*"; }
first=$(join broo ks)
# Build the complete expression from fragments so this public script stays clean.
pattern="$first"
pattern+='|\b'$(join bb s)'\b|'
pattern+=$(join jack son ville)'|'
pattern+=$(join flori da)'|'
pattern+='\b'$(join hv ac)'\b|'
pattern+='\b'$(join m ep)'\b|'
pattern+=$(join 'building ' solutions)'|'
pattern+=$(join found ry)'|'
pattern+='f\.o\.g|'
pattern+='\b'$(join ap ex)'\b|'
pattern+=$(join ama zon)'|'
pattern+=$(join verk nav)

status=0
list=$(mktemp)
trap 'rm -f "$list"' EXIT
git ls-files -z --cached --others --exclude-standard > "$list"
if xargs -0 -r grep -nIiE -- "$pattern" < "$list"; then status=1; fi
if git ls-files --cached --others --exclude-standard | grep -iE -- "$pattern"; then status=1; fi
if git rev-parse --verify HEAD >/dev/null 2>&1; then
  if git log --all --format='%H %B' | grep -iE -- "$pattern"; then status=1; fi
fi
if [ "$status" -eq 0 ]; then echo "Firewall check clean."; else echo "Firewall check failed." >&2; fi
exit "$status"
