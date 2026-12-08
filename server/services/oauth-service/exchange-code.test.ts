import { afterEach, describe, expect, test } from "bun:test";
import type { SkillDb } from "@/server/db";
import { oauthAccessTokens, oauthGrants, oauthRequests } from "@/server/db/schema";
import { type Result, upstream } from "@/server/lib/result";
import { OauthAccessTokenRepository } from "@/server/repositories/oauth-access-token-repository";
import { OauthClientRepository } from "@/server/repositories/oauth-client-repository";
import { OauthGrantRepository } from "@/server/repositories/oauth-grant-repository";
import { OauthRequestRepository } from "@/server/repositories/oauth-request-repository";
import { OauthUsedRefreshTokenRepository } from "@/server/repositories/oauth-used-refresh-token-repository";
import { createTestDb, type TestDb } from "@/tests/helpers/test-db";
import { OauthService } from "./index";

// RFC 7636 付録 B の組
const VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
const REDIRECT = "https://claude.ai/api/mcp/auth_callback";
const MINUTE_MS = 60_000;
const openDbs: TestDb[] = [];

function setup() {
  const testDb = createTestDb();
  openDbs.push(testDb);
  let clock = new Date("2026-10-20T00:00:00.000Z");
  const requests = new OauthRequestRepository(testDb.db);
  const grants = new OauthGrantRepository(testDb.db);
  const logs: [string, Record<string, unknown>][] = [];
  const service = new OauthService({
    db: testDb.db,
    clients: new OauthClientRepository(testDb.db),
    requests,
    grants,
    accessTokens: new OauthAccessTokenRepository(testDb.db),
    usedRefreshTokens: new OauthUsedRefreshTokenRepository(testDb.db),
    issuer: "https://hikidashi.example.test",
    now: () => clock,
    logError: (message, context) => {
      logs.push([message, context]);
    }
  });
  return {
    db: testDb.db,
    service,
    requests,
    grants,
    logs,
    advance: (ms: number) => {
      clock = new Date(clock.getTime() + ms);
    }
  };
}

function must<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(result.message);
  return result.value;
}

function expectInvalidGrant(result: Result<unknown>) {
  expect(result).toMatchObject({ ok: false, kind: "invalid", message: "invalid_grant" });
}

/** 登録から許可まで進めて、引き換えられるコードを作る。 */
async function allowed(service: OauthService) {
  const client = must(await service.register({ redirect_uris: [REDIRECT] }));
  const started = must(
    await service.startAuthorization({
      responseType: "code",
      clientId: client.client_id,
      redirectUri: REDIRECT,
      codeChallenge: CHALLENGE,
      codeChallengeMethod: "S256"
    })
  );
  if (started.kind !== "pending") throw new Error(`pending ではありません: ${started.kind}`);
  const { redirectTo } = must(await service.approve(started.requestId, "hanako@example.test"));
  const code = new URL(redirectTo).searchParams.get("code") ?? "";
  return { clientId: client.client_id, requestId: started.requestId, code };
}

function exchange(
  service: OauthService,
  code: string,
  clientId: string,
  over: { codeVerifier?: string; redirectUri?: string; resource?: string } = {}
) {
  return service.exchangeCode({
    code,
    codeVerifier: over.codeVerifier ?? VERIFIER,
    clientId,
    redirectUri: over.redirectUri ?? REDIRECT,
    resource: over.resource
  });
}

describe("コードの再使用", () => {
  afterEach(() => {
    while (openDbs.length > 0) openDbs.pop()?.close();
  });

  const revokedAts = async (db: SkillDb) =>
    (await db.select().from(oauthGrants).all()).map((row) => row.revokedAt);

  test("引き換えた頼みに、作ったつながりの id を記録する", async () => {
    const { service, db } = setup();
    const { code, clientId, requestId } = await allowed(service);
    must(await exchange(service, code, clientId));

    const grant = (await db.select().from(oauthGrants))[0];
    const request = (await db.select().from(oauthRequests))[0];
    expect(request?.id).toBe(requestId);
    expect(grant?.id).toBeString();
    expect(request?.grantId).toBe(grant?.id as string);
  });

  test("2 回目はそのつながりだけを取り消し、1 回目のトークンは使えなくなる", async () => {
    const { service } = setup();
    const first = await allowed(service);
    const other = await allowed(service);
    const tokens = must(await exchange(service, first.code, first.clientId));
    const others = must(await exchange(service, other.code, other.clientId));

    expectInvalidGrant(await exchange(service, first.code, first.clientId));

    expect(await service.authenticate(tokens.accessToken)).toBeNull();
    expectInvalidGrant(
      await service.refresh({ refreshToken: tokens.refreshToken, clientId: first.clientId })
    );
    expect(await service.authenticate(others.accessToken)).not.toBeNull();
    expect(
      (await service.refresh({ refreshToken: others.refreshToken, clientId: other.clientId })).ok
    ).toBe(true);
  });

  test("2 回目の verifier・client_id・戻り先・resource が違っても、期限が過ぎていても取り消す", async () => {
    for (const { over, wait } of [
      { over: { codeVerifier: "wrong" }, wait: 0 },
      { over: { clientId: "other-client" }, wait: 0 },
      { over: { redirectUri: "https://claude.ai/api/mcp/other" }, wait: 0 },
      { over: { resource: "https://other.example.test/mcp" }, wait: 0 },
      { over: {}, wait: 10 * MINUTE_MS + 1 }
    ] as {
      over: { codeVerifier?: string; clientId?: string; redirectUri?: string; resource?: string };
      wait: number;
    }[]) {
      const { service, db, advance } = setup();
      const { code, clientId } = await allowed(service);
      must(await exchange(service, code, clientId));
      advance(wait);

      expectInvalidGrant(await exchange(service, code, over.clientId ?? clientId, over));

      expect(await revokedAts(db)).toEqual([expect.any(String)]);
    }
  });

  test("まだ使っていないコードの失敗・期限切れ・知らないコードでは取り消さない", async () => {
    const { service, db, advance, logs } = setup();
    const used = await allowed(service);
    must(await exchange(service, used.code, used.clientId));
    const { code, clientId } = await allowed(service);

    expectInvalidGrant(await exchange(service, code, clientId, { codeVerifier: "wrong" }));
    expectInvalidGrant(await exchange(service, "hkd_cd_unknown", clientId));
    advance(10 * MINUTE_MS + 1);
    expectInvalidGrant(await exchange(service, code, clientId));

    expect(await revokedAts(db)).toEqual([null]);
    expect(logs).toEqual([]);
  });

  test("取り消しに失敗しても invalid_grant を返し、失敗をログに残す", async () => {
    const { service, grants, requests, logs } = setup();
    const { code, clientId, requestId } = await allowed(service);
    must(await exchange(service, code, clientId));
    const grantId = must(await requests.findById(requestId))?.grantId;
    grants.revoke = async () => upstream("つながりを取り消せませんでした");

    expectInvalidGrant(await exchange(service, code, clientId));

    expect(logs).toContainEqual(["oauth_code_reuse_revoke_failed", { requestId, grantId }]);
  });

  test("再使用のログは要求と grant の id だけで、コードやトークンを残さない", async () => {
    const { service, requests, logs } = setup();
    const { code, clientId, requestId } = await allowed(service);
    must(await exchange(service, code, clientId));
    const grantId = must(await requests.findById(requestId))?.grantId;

    expectInvalidGrant(await exchange(service, code, clientId));

    expect(logs).toEqual([["oauth_code_reused", { requestId, grantId }]]);
  });

  test("引き換えが競って consumeCode で負けた側も、記録済みのつながりを取り消す", async () => {
    const { service, db, requests } = setup();
    const { code, clientId, requestId } = await allowed(service);
    // 2 回目が、1 回目の前に読んだ「未使用」の姿を持ったまま進む状況を作る
    const stale = must(await requests.findById(requestId));
    must(await exchange(service, code, clientId));
    const findByCodeHash = requests.findByCodeHash.bind(requests);
    let reads = 0;
    requests.findByCodeHash = async (hash) => {
      reads += 1;
      return reads === 1 ? { ok: true, value: stale } : findByCodeHash(hash);
    };

    expectInvalidGrant(await exchange(service, code, clientId));

    expect(await revokedAts(db)).toEqual([expect.any(String)]);
  });

  test("1 回目がつながりを作る前に来た 2 回目は、取り消さずに invalid_grant（許容する隙間）", async () => {
    const { service, db, grants, logs, requests } = setup();
    const { code, clientId, requestId } = await allowed(service);
    const create = grants.create.bind(grants);
    let second: Result<unknown> | undefined;
    grants.create = async (input) => {
      second = await exchange(service, code, clientId);
      return create(input);
    };

    const tokens = must(await exchange(service, code, clientId));

    if (!second) throw new Error("2 回目が走っていません");
    expectInvalidGrant(second);
    expect(await revokedAts(db)).toEqual([null]);
    expect(await service.authenticate(tokens.accessToken)).not.toBeNull();
    expect(logs).toEqual([["oauth_code_reused", { requestId, grantId: null }]]);
    expect(must(await requests.findById(requestId))?.grantId).toBeString();
  });

  test("つながりを記録できなければ、トークンを出さない", async () => {
    const { service, db, requests } = setup();
    const { code, clientId } = await allowed(service);
    requests.setGrantId = async () => upstream("記録できませんでした");

    expect(await exchange(service, code, clientId)).toMatchObject({
      ok: false,
      kind: "upstream"
    });

    expect(await db.select().from(oauthAccessTokens)).toHaveLength(0);
  });
});
