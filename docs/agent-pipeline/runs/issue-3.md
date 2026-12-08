# issue #3 パイプライン実行レポート

日付: 2026-12-09

## メモリ

cgroup memory.peak: 1011302400 bytes (0.94 GiB)
anon ピーク（5 秒間隔の観測値）: 813867008 bytes (0.76 GiB)
anon ピーク時の file: 143028224 bytes (0.13 GiB)
oom_kill: 0
上限到達回数 (max): 0

同じ cgroup の累積値（共有 cgroup では他ジョブも含む）。anon はサンプリングのため短いピークを見逃す場合があります。
合計が上限でも anon が小さく oom_kill が 0 なら、ページキャッシュが回収されただけで問題ないと考えられます。

## 工程計測

```text
- design: 0.003s / 待ち 0s / heavy 実行 0s / その他 0.003s / passed
- precheck: 38.064s / 待ち 0s / heavy 実行 0s / その他 38.064s / passed
- implement: 401.832s / 待ち 9.847s / heavy 実行 269.509s / その他 122.476s / passed
- heavy:test: 2.035s / 待ち 0.34s / heavy 実行 1.695s / その他 0s / failed (exit 1)
- heavy:test: 8.821s / 待ち 0.323s / heavy 実行 8.498s / その他 0s / failed (exit 1)
- heavy:test: 2.742s / 待ち 0.303s / heavy 実行 2.439s / その他 0s / failed (exit 1)
- heavy:test: 2.809s / 待ち 0.409s / heavy 実行 2.4s / その他 0s / passed
- heavy:lint: 2.597s / 待ち 0.4s / heavy 実行 2.197s / その他 0s / failed (exit 1)
- heavy:typecheck: 29.158s / 待ち 0.321s / heavy 実行 28.837s / その他 0s / passed
- heavy:lint: 3.186s / 待ち 0.54s / heavy 実行 2.646s / その他 0s / passed
- heavy:lint: 10.899s / 待ち 0.467s / heavy 実行 10.432s / その他 0s / failed (exit 1)
- heavy:typecheck: 39.138s / 待ち 0.448s / heavy 実行 38.69s / その他 0s / passed
- heavy:test: 4.289s / 待ち 0.303s / heavy 実行 3.986s / その他 0s / passed
- heavy:lint: 3.466s / 待ち 0.485s / heavy 実行 2.981s / その他 0s / failed (exit 1)
- heavy:lint: 3.777s / 待ち 0.507s / heavy 実行 3.27s / その他 0s / passed
- heavy:lint: 5.895s / 待ち 0.535s / heavy 実行 5.36s / その他 0s / failed (exit 1)
- heavy:lint: 3.007s / 待ち 0.372s / heavy 実行 2.635s / その他 0s / passed
- heavy:lint: 14.512s / 待ち 0.305s / heavy 実行 14.207s / その他 0s / failed (exit 1)
- heavy:typecheck: 66.561s / 待ち 0.59s / heavy 実行 65.971s / その他 0s / passed
- heavy:test: 8.111s / 待ち 0.515s / heavy 実行 7.596s / その他 0s / passed
- heavy:lint: 3.931s / 待ち 0.436s / heavy 実行 3.495s / その他 0s / passed
- heavy:lint: 12.191s / 待ち 0.422s / heavy 実行 11.769s / その他 0s / passed
- heavy:typecheck: 40.984s / 待ち 0.489s / heavy 実行 40.495s / その他 0s / passed
- heavy:test: 4.919s / 待ち 0.394s / heavy 実行 4.525s / その他 0s / passed
- heavy:test: 3.097s / 待ち 0.394s / heavy 実行 2.703s / その他 0s / failed (exit 1)
- heavy:test: 3.231s / 待ち 0.549s / heavy 実行 2.682s / その他 0s / passed
- quality-gate: 115.462s / 待ち 1.505s / heavy 実行 113.159s / その他 0.798s / passed
- wait:capacity: 0.001s / 待ち 0.001s / heavy 実行 0s / その他 0s / passed
- gate:lint: 11.37s / 待ち 0.543s / heavy 実行 10.736s / その他 0.091s / passed
- check:quality: 11.362s / 待ち 0.543s / heavy 実行 10.736s / その他 0.083s / passed
- heavy:quality: 11.279s / 待ち 0.543s / heavy 実行 10.736s / その他 0s / passed
- wait:capacity: 0.003s / 待ち 0.003s / heavy 実行 0s / その他 0s / passed
- gate:typecheck: 37.844s / 待ち 0.462s / heavy 実行 37.004s / その他 0.378s / passed
- check:quality: 37.839s / 待ち 0.462s / heavy 実行 37.004s / その他 0.373s / passed
- heavy:quality: 37.466s / 待ち 0.462s / heavy 実行 37.004s / その他 0s / passed
- wait:capacity: 0.003s / 待ち 0.003s / heavy 実行 0s / その他 0s / passed
- gate:test: 66.024s / 待ち 0.5s / heavy 実行 65.419s / その他 0.105s / passed
- check:quality: 66.021s / 待ち 0.5s / heavy 実行 65.419s / その他 0.102s / passed
- heavy:quality: 65.919s / 待ち 0.5s / heavy 実行 65.419s / その他 0s / passed
- review: 40.977s / 待ち 0s / heavy 実行 0s / その他 40.977s / passed (medium findings: 2)
- reproduce: 467.323s / 待ち 1.464s / heavy 実行 121.53s / その他 344.329s / passed
- check:quality: 65.028s / 待ち 0.631s / heavy 実行 64.202s / その他 0.195s / failed (exit 1: 2 回目の応答: {"error":"invalid_target"} / REPRO_CHECK grant_revoked: FAIL 別の resource を付けた再使用の後も oauth_grants.revoked_at が null (件数 取消数: 1 0) / REPRO_CHECK access_token_rejected: FAIL 再使用の後も 1 回目のアクセストークンで /mcp が使える (HTTP 200) / [pipeline] scope-stop {"at":"2026-12-08T16:41:51.330Z","pid":3801085,"kind":"heavy","token":"805c9be4-33c4-40dc-bed4-b5bd819aa480","source":"runScope.finally","reason":"scope-command-exited","waiter":"pid.3799451.2bb95140-e51f-4b1b-8887-4259b487046f.51180619"})
- heavy:quality: 64.833s / 待ち 0.631s / heavy 実行 64.202s / その他 0s / failed (exit 1)
- check:quality: 58.276s / 待ち 0.833s / heavy 実行 57.328s / その他 0.115s / failed (exit 1: 2 回目の応答: {"error":"invalid_target"} / REPRO_CHECK grant_revoked: FAIL 別の resource を付けた再使用の後も oauth_grants.revoked_at が null (件数 取消数: 1 0) / REPRO_CHECK access_token_rejected: FAIL 再使用の後も 1 回目のアクセストークンで /mcp が使える (HTTP 200) / [pipeline] scope-stop {"at":"2026-12-08T16:42:50.039Z","pid":3954769,"kind":"heavy","token":"a6bd223e-cfc4-4059-8599-61745b92bc5b","source":"runScope.finally","reason":"scope-command-exited","waiter":"pid.3953013.2bb95140-e51f-4b1b-8887-4259b487046f.51187122"})
- heavy:quality: 58.161s / 待ち 0.833s / heavy 実行 57.328s / その他 0s / failed (exit 1)
- implement-revision: 349.782s / 待ち 101.421s / heavy 実行 189.424s / その他 58.937s / passed
- heavy:test: 71.908s / 待ち 65.816s / heavy 実行 6.092s / その他 0s / failed (exit 1)
- heavy:test: 4.608s / 待ち 0.396s / heavy 実行 4.212s / その他 0s / passed
- heavy:lint: 4.541s / 待ち 0.335s / heavy 実行 4.206s / その他 0s / failed (exit 1)
- heavy:typecheck: 53.321s / 待ち 0.464s / heavy 実行 52.857s / その他 0s / passed
- heavy:lint: 6.947s / 待ち 0.546s / heavy 実行 6.401s / その他 0s / failed (exit 1)
- heavy:typecheck: 83.382s / 待ち 0.849s / heavy 実行 82.533s / その他 0s / passed
- heavy:lint: 34.005s / 待ち 27.862s / heavy 実行 6.143s / その他 0s / passed
- heavy:lint: 32.133s / 待ち 5.153s / heavy 実行 26.98s / その他 0s / passed
- quality-gate: 252.861s / 待ち 24.506s / heavy 実行 226.911s / その他 1.444s / passed
- wait:capacity: 0.076s / 待ち 0.076s / heavy 実行 0s / その他 0s / passed
- gate:lint: 48.87s / 待ち 22.98s / heavy 実行 25.681s / その他 0.209s / passed
- check:quality: 48.805s / 待ち 22.98s / heavy 実行 25.681s / その他 0.144s / passed
- heavy:quality: 48.661s / 待ち 22.98s / heavy 実行 25.681s / その他 0s / passed
- wait:capacity: 0.007s / 待ち 0.007s / heavy 実行 0s / その他 0s / passed
- gate:typecheck: 95.74s / 待ち 1.044s / heavy 実行 94.409s / その他 0.287s / passed
- check:quality: 95.727s / 待ち 1.044s / heavy 実行 94.409s / その他 0.274s / passed
- heavy:quality: 95.453s / 待ち 1.044s / heavy 実行 94.409s / その他 0s / passed
- wait:capacity: 0.002s / 待ち 0.002s / heavy 実行 0s / その他 0s / passed
- gate:test: 107.508s / 待ち 0.482s / heavy 実行 106.821s / その他 0.205s / passed
- check:quality: 107.498s / 待ち 0.482s / heavy 実行 106.821s / その他 0.195s / passed
- heavy:quality: 107.303s / 待ち 0.482s / heavy 実行 106.821s / その他 0s / passed
- check:quality: 69.279s / 待ち 7.974s / heavy 実行 61.156s / その他 0.149s / passed
- heavy:quality: 69.13s / 待ち 7.974s / heavy 実行 61.156s / その他 0s / passed
- verify: 31.591s / 待ち 0s / heavy 実行 0s / その他 31.591s / passed (PASS+NOTES)
- mutation: 1444.599s / 待ち 772.684s / heavy 実行 644.69s / その他 27.225s / passed
- check:mutation: 98.78s / 待ち 0.706s / heavy 実行 97.885s / その他 0.189s / passed
- heavy:mutation: 98.591s / 待ち 0.706s / heavy 実行 97.885s / その他 0s / passed
- check:mutation: 102.733s / 待ち 0.81s / heavy 実行 101.697s / その他 0.226s / failed (exit 1: t(await service.authenticate(tokens.accessToken)).not.toBeNull(); / 227 |     expect(logs).toEqual([["oauth_code_reused", { requestId, grantId: null }]]); / ^ / error: expect(received).toEqual(expected) / - [ / -   [ / -     "oauth_code_reused", / -     { / -       "grantId": null, / -       "requestId": "a45aa3e5-56a4-4cc4-ae0e-d4e4605d6373", / -     }, / -   ], / - ] / + [] / - Expected  - 9 / + Received  + 1 / at <anonymous> (/home/koki/pipeline-worktrees/issue-3-grant/server/services/oauth-service/exchange-code.test.ts:227:18) / (fail) コードの再使用 > 1 回目がつながりを作る前に来た 2 回目は、取り消さずに invalid_grant（許容する隙間） [42.36ms] / 1352 pass / 6 fail / 3975 expect() calls / Ran 1358 tests across 189 files. [94.16s] / error: script "test" exited with code 1 / [pipeline] scope-stop {"at":"2026-12-08T16:58:22.648Z","pid":1725135,"kind":"heavy","token":"42be8a18-408a-4a69-8764-b3c7619a9aef","source":"runScope.finally","reason":"scope-command-exited","waiter":"pid.1723144.2bb95140-e51f-4b1b-8887-4259b487046f.51276123"})
- heavy:mutation: 102.507s / 待ち 0.81s / heavy 実行 101.697s / その他 0s / failed (exit 1)
- check:mutation: 114.03s / 待ち 0.462s / heavy 実行 113.331s / その他 0.237s / failed (exit 1: d, 0 files parsed / ✅ lint:custom: 1 rules, 0 files read, 0 files parsed / ✅ lint:custom: 1 rules, 1 files read, 1 files parsed / scripts/lib/lint-registry.test.ts: / (fail) LINT_REGISTRY > 実リポジトリで必須ルールの対象が 0 件にならない [5327.89ms] / ^ this test timed out after 5000ms. / server/services/oauth-service/index.test.ts: / oauth_code_reused { / requestId: "2a50607d-59e4-49c1-8ee6-fb3ca531f042", / grantId: null, / } / oauth_code_reused { / requestId: "6d563720-d0d0-4890-8d59-c7609b3e377e", / grantId: "cfe3dce9-0771-4917-b3a3-728545550660", / } / oauth_code_reused { / requestId: "d7a37d49-3ad1-404e-b906-c4d4daff28c9", / grantId: null, / } / 1357 pass / 1 fail / 3987 expect() calls / Ran 1358 tests across 189 files. [108.34s] / error: script "test" exited with code 1 / [pipeline] scope-stop {"at":"2026-12-08T17:00:19.795Z","pid":1948354,"kind":"heavy","token":"a4ec5d70-f220-45ff-a550-33ba2686b25d","source":"runScope.finally","reason":"scope-command-exited","waiter":"pid.1947543.2bb95140-e51f-4b1b-8887-4259b487046f.51286434"})
- heavy:mutation: 113.793s / 待ち 0.462s / heavy 実行 113.331s / その他 0s / failed (exit 1)
- check:mutation: 90.727s / 待ち 0.867s / heavy 実行 89.774s / その他 0.086s / passed
- heavy:mutation: 90.641s / 待ち 0.867s / heavy 実行 89.774s / その他 0s / passed
- check:mutation: 166.706s / 待ち 126.858s / heavy 実行 39.735s / その他 0.113s / failed (exit 1: [pipeline] heavy キューで待機中（前に 7 本、#61452） / [pipeline] heavy キューで待機中（前に 6 本、#61452） / [pipeline] heavy キューで待機中（前に 5 本、#61452） / [pipeline] heavy キューで待機中（前に 3 本、#61452）)
- heavy:mutation: 166.593s / 待ち 126.858s / heavy 実行 39.735s / その他 0s / failed (exit 1)
- check:mutation: 229.779s / 待ち 192.97s / heavy 実行 36.746s / その他 0.063s / passed
- heavy:mutation: 229.716s / 待ち 192.97s / heavy 実行 36.746s / その他 0s / passed
- check:mutation: 236.928s / 待ち 184.666s / heavy 実行 52.1s / その他 0.162s / failed (exit 1: [pipeline] heavy キューで待機中（前に 13 本、#61481） / [pipeline] heavy キューで待機中（前に 12 本、#61481） / [pipeline] heavy キューで待機中（前に 11 本、#61481） / [pipeline] heavy キューで待機中（前に 10 本、#61481） / [pipeline] heavy キューで待機中（前に 9 本、#61481） / [pipeline] heavy キューで待機中（前に 8 本、#61481） / [pipeline] heavy キューで待機中（前に 7 本、#61481） / [pipeline] heavy キューで待機中（前に 5 本、#61481）)
- heavy:mutation: 236.766s / 待ち 184.666s / heavy 実行 52.1s / その他 0s / failed (exit 1)
- check:mutation: 208.936s / 待ち 167.551s / heavy 実行 41.323s / その他 0.062s / passed
- heavy:mutation: 208.874s / 待ち 167.551s / heavy 実行 41.323s / その他 0s / passed
- check:mutation: 169.985s / 待ち 97.794s / heavy 実行 72.099s / その他 0.092s / failed (exit 1: [pipeline] heavy キューで待機中（前に 11 本、#61507） / [pipeline] heavy キューで待機中（前に 9 本、#61507） / [pipeline] heavy キューで待機中（前に 7 本、#61507） / [pipeline] heavy キューで待機中（前に 6 本、#61507） / [pipeline] heavy キューで待機中（前に 7 本、#61507） / [pipeline] heavy キューで待機中（前に 6 本、#61507） / [pipeline] heavy キューで待機中（前に 3 本、#61507）)
- heavy:mutation: 169.893s / 待ち 97.794s / heavy 実行 72.099s / その他 0s / failed (exit 1)
```

## 品質ゲートの通過記録

```text
全件 lint: 流した（通過の記録が無い）
全件 typecheck: 流した（通過の記録が無い）
全件 test: 流した（通過の記録が無い）
全件 lint: 流した（前回通過したときとツリーが違う）
  docs/agent-pipeline/evidence/issue-3.review-R1-1.sh
  server/services/oauth-service/exchange-code.test.ts
  server/services/oauth-service/exchange-code.ts
全件 typecheck: 流した（前回通過したときとツリーが違う）
  docs/agent-pipeline/evidence/issue-3.review-R1-1.sh
  server/services/oauth-service/exchange-code.test.ts
  server/services/oauth-service/exchange-code.ts
全件 test: 流した（前回通過したときとツリーが違う）
  docs/agent-pipeline/evidence/issue-3.review-R1-1.sh
  server/services/oauth-service/exchange-code.test.ts
  server/services/oauth-service/exchange-code.ts
```

## 設計

complexity: complex / docs/agent-pipeline/plans/2026-12-09-issue-3.md

## 実装

担当: claudeSonnet

## 品質ゲート

0 回の修正で通過

## レビュー指摘の再現

high 以上 0 件・中程度（再現手順つき）1 件のうち、再現できた 1 件 / できなかった 0 件
- 再現: [medium] server/services/oauth-service/exchange-code.ts:56 `resource` の確認（`invalid_target`）が、コードを引いて再使用を見つける処理より前にあります。そのため、使い済みのコードに違う `resource` を付けて送ると、つながりが取り消されません。設計の決めたこと 2 と RFC 6749 §4.1.2 は、コードが再使用されたら他の値に関係なく取り消すことを求めています。設計は verifier・client_id・戻り先しか例に挙げていませんが、resource だけを抜け道として残す理由はありません。再現手順: allowed() でコードを作り、exchangeCode を 1 回成功させる。続けて同じコードで exchangeCode({..., resource: "https://other.example.test/mcp"}) を呼ぶと invalid_target が返り、oauth_grants.revokedAt は null のまま、1 回目のアクセストークンも authenticate で使えたままになります。修正方針: findByCodeHash で再使用（usedAt !== null）を確かめてから resource を確認する順に変え、テストの表に resource 違いの組を足す。（docs/agent-pipeline/evidence/issue-3.review-R1-1.sh）

## レビュー

再現できた 1 件を直し、同じ再現スクリプトが通ることを確かめた（未確認の懸念 0 件）

## Claude トークン（今回の実行分）

agyReader: 入力 18716 / 出力 2687 / キャッシュ読 26574 / キャッシュ書 0
claudeSonnet: 入力 62 / 出力 31146 / キャッシュ読 1184592 / キャッシュ書 139140 / 費用 $0.99
claude: 入力 12 / 出力 4000 / キャッシュ読 143108 / キャッシュ書 31193 / 費用 $0.36

## 独立検証

- 判定: PASS+NOTES（合格（注記あり））
- 検証役: claudeOpus
- 囲い: あり（bwrap の囲いの中で実行。ローカルのファイルと他プロセスへの書き込み・操作を防ぐ。ネットワークは切っていない）
- 要約: exchangeCode では、grant を作った直後に setGrantId で要求に grant を記録している。findByCodeHash で usedAt が入っていたら、resource・verifier・client_id・戻り先・期限を確かめる前に grants.revoke を呼び、invalid_grant を返す。同時に 2 回来て consumeCode で負けた側も、要求を引き直して取り消す。取り消しに失敗しても invalid_grant を返し、失敗はログに残す。6 件の受け入れ条件はコードとテストの両面ですべて満たしている。テストの skip・削除・常に通るだけの検査は見つからなかった。

### 受け入れ条件ごとの結果

| 条件 | 判定 | 根拠 |
| --- | --- | --- |
| AC-1 | PASS | exchange-code.ts は grant を作った直後に deps.requests.setGrantId(request.id, grant.value.id) を呼ぶ。記録に失敗したら、トークンを出さずにそのエラーを返す。setGrantId は oauth-request-repository/index.ts に追加され、id が一致する行だけを更新する。テストは 3 つで確かめている。exchange-code.test.ts の『引き換えた頼みに、作ったつながりの id を記録する』は request.grantId と grant.id の一致を見る。repository のテストは、指定した要求だけに記録されることを見る。『つながりを記録できなければ、トークンを出さない』は、記録に失敗した場合を見る。 |
| AC-2 | PASS | request.usedAt !== null のとき、revokeReused が grants.revoke(request.grantId, now) を呼び、grantError() を返す。grants.revoke は revokedAt を入れる。テスト『2 回目はそのつながりだけを取り消し…』は 3 点を確かめている。2 回目が invalid_grant になること。1 回目の authenticate が null になり、refresh が invalid_grant になること。別のコードで作った grant は、authenticate と refresh がまだ使えること。 |
| AC-3 | PASS | 再使用の判定は、resource・verifier・client_id・redirect・期限を確かめる前に行われる。レビュー指摘 R1-1（resource の確認が先にある）も、この順番で直っている。テーブルテストは 5 組を回し、どの組でも revokedAt が文字列になることを確かめている。5 組は、verifier 違い、client_id 違い、redirect 違い、resource 違い、期限切れ後の再使用。 |
| AC-4 | PASS | 取り消しは request が存在し、かつ usedAt !== null のときだけ行われる。revokeReused の中でも usedAt === null なら何もしない。テスト『まだ使っていないコードの失敗・期限切れ・知らないコードでは取り消さない』は、次の 3 つの後で revokedAt が [null] のまま、ログが空であることを確かめている。未使用コードに誤った verifier を送ったとき、知らないコードを送ったとき、未使用のまま期限が切れたとき。 |
| AC-5 | PASS | revokeReused は revoke の Result が失敗でもログを残すだけで、呼び出し側は必ず grantError() を返す。テスト『取り消しに失敗しても invalid_grant を返し…』は、grants.revoke を upstream を返すものに差し替えている。そのうえで invalid_grant が返り、oauth_code_reuse_revoke_failed がログに残ることを確かめている。 |
| AC-6 | PASS | pipeline の記録では、lint:all・typecheck・test がどれも終了コード 0 で通っている。exchange-code.ts への切り出しで、サービスの 300 行制限の lint にも収まっている。 |

### 注記

- server/bootstrap.ts:114 の oauthServiceFromDb / oauthServiceFromEnv は、bootstrap の logError を OauthService に渡していない。そのため本番では exchange-code.ts の console.error の予備の経路に落ちる。いまは中身が同じなので動きは変わらないが、ログの出口が二重になる。設計の『既存の logger があれば使う』とも完全には合っていない（独立レビューの指摘と同じ）。
- 1 回目が grant を作る前に 2 回目が来た場合は、取り消されない。これは設計の決めたこと 3 で許容した隙間で、テストでも振る舞いを固定している。
- 再使用のログに入るのは requestId と grantId だけで、コードやトークンの値は残さない。これはテストで確かめている。


## 変異テスト

変異 5 件: 捕まった 4、生存 0、対象外 1
- server/services/oauth-service/exchange-code.ts: 元のテストが通らない

## レビュー指摘（修正した分）

### round 1

- [medium] server/services/oauth-service/exchange-code.ts:56 `resource` の確認（`invalid_target`）が、コードを引いて再使用を見つける処理より前にあります。そのため、使い済みのコードに違う `resource` を付けて送ると、つながりが取り消されません。設計の決めたこと 2 と RFC 6749 §4.1.2 は、コードが再使用されたら他の値に関係なく取り消すことを求めています。設計は verifier・client_id・戻り先しか例に挙げていませんが、resource だけを抜け道として残す理由はありません。再現手順: allowed() でコードを作り、exchangeCode を 1 回成功させる。続けて同じコードで exchangeCode({..., resource: "https://other.example.test/mcp"}) を呼ぶと invalid_target が返り、oauth_grants.revokedAt は null のまま、1 回目のアクセストークンも authenticate で使えたままになります。修正方針: findByCodeHash で再使用（usedAt !== null）を確かめてから resource を確認する順に変え、テストの表に resource 違いの組を足す。
再現スクリプト: docs/agent-pipeline/evidence/issue-3.review-R1-1.sh（正しい挙動なら終了コード 0。今は落ちる。実装を直して通す。スクリプトの期待を弱めて通さない。同じ不具合を捕まえる回帰テストも足す）

## レビューの中程度の指摘

一部の指摘（印が付いたもの）は再現して直す対象にした。【直した】と付いたものだけ、直して同じ再現スクリプトが通ることを確かめた。それ以外（【直せなかった】【再現できず未修正】、印なし）は直していない。人が見る:

- server/bootstrap.ts:115 設計の決めたこと 4・5 は「既存の logger があれば使う」です。ところが oauthServiceFromDb は、bootstrap で createApp に渡している `logError` を OauthService に渡していません。本番では exchange-code.ts の `console.error` の予備の経路に落ちます。いまは中身が同じなので動きは変わりませんが、ログの出口が二重になり、createApp 側の logError を差し替えても OAuth のログは追えません。修正方針: oauthServiceFromDb / oauthServiceFromEnv で logError を受け取り、OauthService に渡す。そのうえで、`deps.logError` を省いたときに console.error へ落とす予備の経路をやめるかどうか決める。
- server/services/oauth-service/exchange-code.ts:56 【直した】`resource` の確認（`invalid_target`）が、コードを引いて再使用を見つける処理より前にあります。そのため、使い済みのコードに違う `resource` を付けて送ると、つながりが取り消されません。設計の決めたこと 2 と RFC 6749 §4.1.2 は、コードが再使用されたら他の値に関係なく取り消すことを求めています。設計は verifier・client_id・戻り先しか例に挙げていませんが、resource だけを抜け道として残す理由はありません。再現手順: allowed() でコードを作り、exchangeCode を 1 回成功させる。続けて同じコードで exchangeCode({..., resource: "https://other.example.test/mcp"}) を呼ぶと invalid_target が返り、oauth_grants.revokedAt は null のまま、1 回目のアクセストークンも authenticate で使えたままになります。修正方針: findByCodeHash で再使用（usedAt !== null）を確かめてから resource を確認する順に変え、テストの表に resource 違いの組を足す。

## 未対応の low 指摘

- server/services/oauth-service/exchange-code.ts: [low] 再使用を見つけたこと（oauth_code_reused）は想定内の安全上の出来事ですが、`logError`（本番は console.error）にエラーとして出しています。監視でエラーとして数えられてしまいます。取り消しの失敗（oauth_code_reuse_revoke_failed）とは重さが違うので、warn 相当の出口に分けるか、名前と出し先をそろえるかを検討してください。
- server/services/oauth-service/exchange-code.ts: [low] setGrantId が失敗すると upstream を返します。この時点でコードは使い済みになり、grant は作られて取り消されていない行として残ります。トークンは返していないので悪用はできませんが、取り消されていない grant が「接続中」の一覧（MemberService など grants を数える側）に出るおそれがあります。設計の『エラーの返し方は変えない』に対しても、新しく upstream を返す経路が増えています。修正方針: 失敗したら作った grant を grants.revoke で取り消してから返す。または grant の作成と grant_id の記録を 1 つの batch にまとめる。
- server/repositories/oauth-request-repository/index.ts: [low] setGrantId は、更新した行が 0 件（requestId が無い）でも ok を返します。そうなると exchangeCode は grant_id が記録されないままトークンを出し、あとの再使用では取り消せません。いまの呼び出し元は直前に引いた request.id を渡すので起きにくいですが、同じ repository の consumeCode や invite の revoke のように returning で件数を確かめ、0 件なら notFound を返すと記録漏れを見つけられます。
- server/services/oauth-service/exchange-code.test.ts: [low] AC-6 のゲート（`bun run lint:all`・`bun run typecheck`・`bun run test`）は、このレビューの環境ではコマンドの実行が許可されず、確かめられませんでした。追加したテストが直す前のコードで落ちること（Global Constraints）も、レビューでは確かめていません。マージ前に、手元でゲートが緑になることと、直す前の exchangeCode に戻したとき再使用のテストが落ちることを確かめてください。
