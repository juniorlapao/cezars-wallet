#!/usr/bin/env bash
# Makes the hosted web copy of the app in /home/claude/web (same files, page header adjusted for the web host).
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=${1:-/home/claude/web}
rm -rf "$OUT"; mkdir -p "$OUT"
cp -r app/src/main/assets/www/. "$OUT/"
python3 - "$OUT/index.html" <<'PY'
import re,sys
p=sys.argv[1]; s=open(p).read()
s=re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>\n','',s)
s=s.replace(',viewport-fit=cover','')
s=s.replace("<title>Cezar's Wallet</title>","<title>Cezar's Wallet</title>\n<meta name=\"claude:search\" content=\"A personal expense tracker. Import bank statements as CSV, Excel, PDF or backup files, see spending by category, budgets, recurring payments and smart alerts. Dark and light themes, built for phones. Wallet or budget app.\">")
open(p,'w').write(s)
PY
find "$OUT" -type f | wc -l
