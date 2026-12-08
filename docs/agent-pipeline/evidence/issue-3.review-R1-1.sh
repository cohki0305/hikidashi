#!/usr/bin/env bash
set -euo pipefail

# R1-1: 使い済みの認可コードに別の resource を付けて送っても、つながりが取り消されること。
# wrangler dev（手元の D1）を起動し、実際の HTTP と DB で確かめる。本番は呼ばない。

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/r1-1.XXXXXX")"
SERVER_PID=""
cleanup() {
  if [ -n "$SERVER_PID" ]; then
    kill -TERM -- "-$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
  fi
  rm -rf "$WORK"
}
trap cleanup EXIT

CHECKS=(grant_revoked access_token_rejected)
abort() {
  for name in "${CHECKS[@]}"; do
    echo "REPRO_CHECK $name: FAIL 準備に失敗して確かめられない: $1"
  done
  tail -n 30 "$WORK/server.log" >&2 2>/dev/null || true
  exit 2
}

export CI=1 WRANGLER_SEND_METRICS=false
WRANGLER="$ROOT/node_modules/.bin/wrangler"
PORT="$(bun -e 'const s=Bun.serve({port:0,fetch:()=>new Response()});console.log(s.port);s.stop(true)')" ||
  abort "空きポートが取れない"
BASE="http://127.0.0.1:$PORT"

# 画面のビルド（assets）に依存しないよう、一時の設定を使う
cat >"$WORK/wrangler.json" <<JSON
{
  "name": "hikidashi-repro",
  "main": "$ROOT/server/entry/worker.ts",
  "compatibility_date": "2026-09-01",
  "compatibility_flags": ["nodejs_compat"],
  "vars": {
    "OWNER_EMAILS": "hanako@example.test",
    "APP_URL": "$BASE"
  },
  "d1_databases": [{ "binding": "DB", "database_name": "hikidashi", "database_id": "local-repro", "migrations_dir": "$ROOT/drizzle" }],
  "r2_buckets": [{ "binding": "SKILLS", "bucket_name": "hikidashi-skills" }]
}
JSON

"$WRANGLER" d1 migrations apply hikidashi --local --config "$WORK/wrangler.json" \
  --persist-to "$WORK/state" >"$WORK/server.log" 2>&1 || abort "migration"

setsid "$WRANGLER" dev --config "$WORK/wrangler.json" --persist-to "$WORK/state" \
  --ip 127.0.0.1 --port "$PORT" --inspector-port 0 >>"$WORK/server.log" 2>&1 </dev/null &
SERVER_PID=$!

ready=""
for _ in $(seq 1 120); do
  if curl -fsS "$BASE/api/health" >/dev/null 2>&1; then ready=1; break; fi
  read -r -t 0.5 <> <(:) || true
done
[ -n "$ready" ] || abort "サーバが起動しない"

json() { bun -e 'const o=JSON.parse(await Bun.stdin.text());console.log(o[process.argv[1]]??"")' "$1"; }

# RFC 7636 付録 B の組
VERIFIER="dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
CHALLENGE="E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
REDIRECT="https://claude.ai/api/mcp/auth_callback"

CLIENT_ID="$(curl -fsS "$BASE/oauth/register" -H 'content-type: application/json' \
  -d "{\"redirect_uris\":[\"$REDIRECT\"]}" | json client_id)" || abort "register"
# 「許可する」の画面は Cloudflare Access のログインが要るので、許可済みの頼みを手元の D1 に直接入れる
CODE="hkd_cd_repro_r1_1"
CODE_HASH="$(printf '%s' "$CODE" | sha256sum | cut -d' ' -f1)"
"$WRANGLER" d1 execute hikidashi --local --config "$WORK/wrangler.json" --persist-to "$WORK/state" \
  --command "insert into oauth_requests (id, client_id, redirect_uri, code_challenge, resource, expires_at, email, code_hash) values ('repro-request', '$CLIENT_ID', '$REDIRECT', '$CHALLENGE', '$BASE/mcp', '$(date -u -d '+10 minutes' +%Y-%m-%dT%H:%M:%S.000Z)', 'hanako@example.test', '$CODE_HASH')" \
  >>"$WORK/server.log" 2>&1 || abort "許可済みの頼みを入れられない"

token() {
  curl -sS "$BASE/oauth/token" -d grant_type=authorization_code -d "code=$CODE" \
    -d "code_verifier=$VERIFIER" -d "client_id=$CLIENT_ID" \
    --data-urlencode "redirect_uri=$REDIRECT" "$@"
}
mcp_status() {
  curl -sS -o /dev/null -w '%{http_code}' "$BASE/mcp" -H "authorization: Bearer $ACCESS" \
    -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' \
    -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
}
revoked_count() {
  "$WRANGLER" d1 execute hikidashi --local --config "$WORK/wrangler.json" --persist-to "$WORK/state" \
    --json --command "select count(*) as total, count(revoked_at) as revoked from oauth_grants" |
    bun -e 'const r=JSON.parse(await Bun.stdin.text())[0].results[0];console.log(`${r.total} ${r.revoked}`)'
}

ACCESS="$(token | json access_token)" || abort "1 回目の引き換え"
[ -n "$ACCESS" ] || abort "1 回目の引き換えでトークンが出ない"
BEFORE="$(mcp_status)" || abort "mcp"
[ "$BEFORE" = "200" ] || abort "再使用の前からトークンが使えない (HTTP $BEFORE)"
STATE="$(revoked_count)" || abort "DB が読めない"
[ "$STATE" = "1 0" ] || abort "再使用の前の oauth_grants が想定と違う ($STATE)"

REUSE="$(token --data-urlencode "resource=https://other.example.test/mcp")" || abort "2 回目の引き換え"
echo "2 回目の応答: $REUSE" >&2

STATE="$(revoked_count)" || abort "DB が読めない"
AFTER="$(mcp_status)" || abort "mcp"
status=0
if [ "$STATE" = "1 1" ]; then
  echo "REPRO_CHECK grant_revoked: PASS"
else
  echo "REPRO_CHECK grant_revoked: FAIL 別の resource を付けた再使用の後も oauth_grants.revoked_at が null (件数 取消数: $STATE)"
  status=1
fi
if [ "$AFTER" = "401" ]; then
  echo "REPRO_CHECK access_token_rejected: PASS"
else
  echo "REPRO_CHECK access_token_rejected: FAIL 再使用の後も 1 回目のアクセストークンで /mcp が使える (HTTP $AFTER)"
  status=1
fi
exit "$status"
