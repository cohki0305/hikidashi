import { afterEach, describe, expect, test } from "bun:test";
import type { MemberServicePort } from "@/server/api/protected/members";
import { createApp } from "@/server/app";
import { memberServiceFromDb, permissionServiceFromDb } from "@/server/bootstrap";
import type { AccessVerifier } from "@/server/lib/access/verify-access-jwt";
import { forbidden, notFound, ok, type Result } from "@/server/lib/result";
import type { MemberItem } from "@/shared/schemas/members";
import { createTestDb, type TestDb } from "@/tests/helpers/test-db";

const OWNER = "owner@example.test";
const HANAKO = "hanako@example.test";
const NOW = "2026-11-01T00:00:00.000Z";

const verify: AccessVerifier = async (jwt) =>
  jwt ? ok({ email: jwt }) : forbidden("検証に失敗しました");

const access = (email: string) => ({ "Cf-Access-Jwt-Assertion": email });

type MemberCall =
  | { method: "list" }
  | { method: "remove"; actor: string; target: string }
  | { method: "updateRole"; actor: string; target: string; role: string };

function fakeMemberService(
  options: {
    members?: MemberItem[];
    removeResult?: (actor: string, target: string) => Result<void>;
    updateRoleResult?: (actor: string, target: string, role: string) => Result<void>;
  } = {}
) {
  const calls: MemberCall[] = [];
  const service: MemberServicePort = {
    list: async () => {
      calls.push({ method: "list" });
      return ok(
        options.members ?? [
          { email: HANAKO, joinedAt: NOW, isOwner: false, role: "member" },
          { email: OWNER, joinedAt: NOW, isOwner: true, role: "admin" }
        ]
      );
    },
    remove: async (actor, target) => {
      calls.push({ method: "remove", actor, target });
      return options.removeResult?.(actor, target) ?? ok(undefined);
    },
    updateRole: async (actor, target, role) => {
      calls.push({ method: "updateRole", actor, target, role });
      return options.updateRoleResult?.(actor, target, role) ?? ok(undefined);
    },
    redeem: async () => ok({ joined: true }),
    createInvite: async () =>
      ok({ id: "invite-1", url: "https://example.test/join", expiresAt: NOW }),
    listInvites: async () => ok([]),
    revokeInvite: async () => ok(undefined)
  };
  return { calls, service };
}

function build(service?: MemberServicePort) {
  return createApp({
    logError: () => {},
    accessVerifier: verify,
    isMember: async (email) => email === OWNER || email === HANAKO,
    memberService: service ?? fakeMemberService().service
  });
}

const listMembers = (app: ReturnType<typeof build>, email = OWNER) =>
  app.request("/api/members", { headers: access(email) });
const removeMember = (app: ReturnType<typeof build>, email: string, actor = OWNER) =>
  app.request(`/api/members/${email}`, { method: "DELETE", headers: access(actor) });

describe("GET /api/members", () => {
  test("有効なメンバーを返し、自分に isMe を付ける", async () => {
    const { service, calls } = fakeMemberService();

    const response = await listMembers(build(service), OWNER);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      members: [
        { email: HANAKO, joinedAt: NOW, isOwner: false, role: "member", isMe: false },
        { email: OWNER, joinedAt: NOW, isOwner: true, role: "admin", isMe: true }
      ]
    });
    expect(calls).toEqual([{ method: "list" }]);
  });

  test("見ている人によって isMe が変わる", async () => {
    const { service } = fakeMemberService();

    const body = (await (await listMembers(build(service), HANAKO)).json()) as {
      members: { email: string; joinedAt: string; isOwner: boolean; role: string; isMe: boolean }[];
    };

    expect(body.members).toEqual([
      { email: HANAKO, joinedAt: NOW, isOwner: false, role: "member", isMe: true },
      { email: OWNER, joinedAt: NOW, isOwner: true, role: "admin", isMe: false }
    ]);
  });

  test("Service の失敗をそのまま返す", async () => {
    const service: MemberServicePort = {
      ...fakeMemberService().service,
      list: async () => notFound("読めません")
    };

    const response = await listMembers(build(service));

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ kind: "not_found" });
  });

  test("メンバーでない人は 403、JWT が無ければ 401", async () => {
    const app = build();

    expect((await listMembers(app, "nobody@example.test")).status).toBe(403);
    expect((await app.request("/api/members")).status).toBe(401);
  });

  test("Service が無ければ 404 で塞ぐ（fail closed）", async () => {
    const app = createApp({
      logError: () => {},
      accessVerifier: verify,
      isMember: async () => true
    });

    expect((await listMembers(app)).status).toBe(404);
  });
});

const updateMember = (app: ReturnType<typeof build>, email: string, body: unknown, actor = OWNER) =>
  app.request(`/api/members/${email}`, {
    method: "PATCH",
    headers: { ...access(actor), "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });

describe("PATCH /api/members/:email", () => {
  test("管理者なら 200 で、見ている人・相手・ロールを Service に渡す", async () => {
    const { service, calls } = fakeMemberService();

    const response = await updateMember(build(service), HANAKO, { role: "admin" });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(calls).toEqual([{ method: "updateRole", actor: OWNER, target: HANAKO, role: "admin" }]);
  });

  test("管理者でない人が自分を昇格しようとして Service が断れば 403", async () => {
    const { service } = fakeMemberService({
      updateRoleResult: (actor) => (actor === HANAKO ? forbidden("管理者だけです") : ok(undefined))
    });

    const response = await updateMember(build(service), HANAKO, { role: "admin" }, HANAKO);

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ kind: "forbidden" });
  });

  test("相手が見つからなければ 404", async () => {
    const { service } = fakeMemberService({
      updateRoleResult: () => notFound("そのメンバーは見つかりません")
    });

    const response = await updateMember(build(service), "nobody@example.test", { role: "admin" });

    expect(response.status).toBe(404);
  });

  test("不正なロールは 400 で、Service を呼ばない", async () => {
    const { service, calls } = fakeMemberService();

    const response = await updateMember(build(service), HANAKO, { role: "root" });

    expect(response.status).toBe(400);
    expect(calls).toEqual([]);
  });

  test("不正なボディは 400 と統一した形のエラーを返し、Service を呼ばない", async () => {
    for (const body of [{ role: "root" }, {}]) {
      const { service, calls } = fakeMemberService();

      const response = await updateMember(build(service), HANAKO, body);

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: "入力が正しくありません",
        kind: "invalid",
        details: null
      });
      expect(calls).toEqual([]);
    }
  });

  test("メールアドレスの形でなければ 404 で、Service を呼ばない", async () => {
    const { service, calls } = fakeMemberService();

    expect((await updateMember(build(service), "hanako", { role: "admin" })).status).toBe(404);
    expect(calls).toEqual([]);
  });

  test("メンバーでない人は 403、JWT が無ければ 401、Service が無ければ 404", async () => {
    const app = build();

    expect((await updateMember(app, HANAKO, { role: "admin" }, "nobody@example.test")).status).toBe(
      403
    );
    expect(
      (
        await app.request(`/api/members/${HANAKO}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role: "admin" })
        })
      ).status
    ).toBe(401);
    const closed = createApp({
      logError: () => {},
      accessVerifier: verify,
      isMember: async () => true
    });
    expect((await updateMember(closed, HANAKO, { role: "admin" })).status).toBe(404);
  });
});

describe("DELETE /api/members/:email", () => {
  test("オーナーや自分を外そうとして Service が断れば 403", async () => {
    const { service } = fakeMemberService({
      removeResult: () => forbidden("自分は外せません")
    });

    const response = await removeMember(build(service), HANAKO, HANAKO);

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ kind: "forbidden" });
  });

  test("存在しない人を Service が返さなければ 404", async () => {
    const { service } = fakeMemberService({
      removeResult: () => notFound("そのメンバーは見つかりません")
    });

    const response = await removeMember(build(service), "nobody@example.test");

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ kind: "not_found" });
  });

  test("メールアドレスの形でなければ 404 で、Service を呼ばない", async () => {
    const { service, calls } = fakeMemberService();

    expect((await removeMember(build(service), "hanako")).status).toBe(404);
    expect(calls).toEqual([]);
  });

  test("外せたら 200 で、見ている人と相手を Service に渡す", async () => {
    const { service, calls } = fakeMemberService();

    const response = await removeMember(build(service), HANAKO, OWNER);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(calls).toEqual([{ method: "remove", actor: OWNER, target: HANAKO }]);
  });

  test("メンバーでない人は 403、JWT が無ければ 401", async () => {
    const app = build();

    expect((await removeMember(app, HANAKO, "nobody@example.test")).status).toBe(403);
    expect((await app.request(`/api/members/${HANAKO}`, { method: "DELETE" })).status).toBe(401);
  });
});

describe("実 DB でのメンバー管理", () => {
  const TARO = "taro@example.test";
  const dbs: TestDb[] = [];
  afterEach(() => {
    while (dbs.length > 0) dbs.pop()?.close();
  });

  /** seedOwners: 参加の手続きに使うオーナー。ownerEmails: アプリが見るオーナー（ずらすと「オーナー不在」を作れる）。 */
  async function setup(ownerEmails: string[] = [OWNER], seedOwners: string[] = [OWNER]) {
    const testDb = createTestDb();
    dbs.push(testDb);
    const url = "https://hikidashi.example.test";
    const seeder = memberServiceFromDb(testDb.db, seedOwners, url);
    const memberService = memberServiceFromDb(testDb.db, ownerEmails, url);
    const permissions = permissionServiceFromDb(testDb.db, ownerEmails);
    const app = createApp({
      logError: () => {},
      accessVerifier: verify,
      isMember: (email) => permissions.isMember(email),
      getMemberRole: (email) => permissions.getMemberRole(email),
      memberService
    });
    const join = async (email: string, admin = false) => {
      const invite = await seeder.createInvite(OWNER);
      if (!invite.ok) throw new Error(invite.message);
      const key = new URL(invite.value.url).searchParams.get("key") ?? "";
      const redeemed = await seeder.redeem(email, key);
      if (!redeemed.ok) throw new Error(redeemed.message);
      if (admin) await seeder.updateRole(OWNER, email, "admin");
    };
    return { app, join };
  }
  const roles = async (app: ReturnType<typeof build>) =>
    ((await (await listMembers(app)).json()) as { members: { email: string; role: string }[] })
      .members;

  test("一般メンバーは自分を昇格できず、人も外せない（403）", async () => {
    const { app, join } = await setup();
    await join(HANAKO);

    expect((await updateMember(app, HANAKO, { role: "admin" }, HANAKO)).status).toBe(403);
    expect((await removeMember(app, OWNER, HANAKO)).status).toBe(403);
    expect((await removeMember(app, HANAKO, HANAKO)).status).toBe(403);
    expect((await roles(app)).find((m) => m.email === HANAKO)?.role).toBe("member");
  });

  test("管理者は昇格・降格でき（200）、オーナーは降格も削除もできない（403）", async () => {
    const { app, join } = await setup();
    await join(HANAKO);
    await join(TARO);

    expect((await updateMember(app, HANAKO, { role: "admin" })).status).toBe(200);
    expect((await roles(app)).find((m) => m.email === HANAKO)?.role).toBe("admin");

    // 昇格した管理者から見ても、オーナーは降格も削除もできない。
    expect((await updateMember(app, OWNER, { role: "member" }, HANAKO)).status).toBe(403);
    expect((await removeMember(app, OWNER, HANAKO)).status).toBe(403);

    expect((await updateMember(app, HANAKO, { role: "member" })).status).toBe(200);
    expect((await roles(app)).find((m) => m.email === HANAKO)?.role).toBe("member");
  });

  test("オーナーが居ないとき、最後の管理者は降格も削除もできない（403）", async () => {
    const { app, join } = await setup([], [OWNER]);
    await join(HANAKO, true);

    expect((await updateMember(app, HANAKO, { role: "member" }, HANAKO)).status).toBe(403);
    expect((await removeMember(app, HANAKO, HANAKO)).status).toBe(403);
    expect((await listMembers(app, HANAKO)).status).toBe(200);
    // 管理者が 2 名になれば、1 名は降格できる。
    await join(TARO, true);
    expect((await updateMember(app, TARO, { role: "member" }, HANAKO)).status).toBe(200);
  });

  test("外された直後のメンバーは /api/members に入れない（403）", async () => {
    const { app, join } = await setup();
    await join(HANAKO);
    expect((await listMembers(app, HANAKO)).status).toBe(200);

    expect((await removeMember(app, HANAKO)).status).toBe(200);

    expect((await listMembers(app, HANAKO)).status).toBe(403);
  });
});
