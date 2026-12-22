#!/usr/bin/env bash
# Runs every automatic test that does not need a phone. Used by the cloud build too.
set -euo pipefail
cd "$(dirname "$0")/.."
node --test tests/logic.test.js tests/sync.test.js
OUT=$(mktemp -d)
javac -d "$OUT" app/src/main/java/dev/cezar/wallet/Parser.java app/src/main/java/dev/cezar/wallet/BudgetMath.java tests/java/*.java
java -cp "$OUT" dev.cezar.wallet.ParserTest
java -cp "$OUT" dev.cezar.wallet.BudgetMathTest
