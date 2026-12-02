import { afterEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import type { SkillDb } from "@/server/db";
import {
  directories,
  directoryShares,
  inviteLinks,
  members,
  oauthClients,
  oauthGrants
} from "@/server/db/schema";
import { hashToken } from "@/server/lib/oauth/token";
import { ok, upstream } from "@/server/lib/result";
import { DirectoryRepository } from "@/server/repositories/directory-repository";
import { DirectoryShareRepository } from "@/server/repositories/directory-share-repository";
import { InviteLinkRepository } from "@/server/repositories/invite-link-repository";
import { MemberRepository } from "@/server/repositories/member-repository";
import { OauthGrantRepository } from "@/server/repositories/oauth-grant-repository";
import { SkillRepository } from "@/server/repositories/skill-repository";
import { DirectoryService } from "@/server/services/directory-service";
import { PermissionService } from "@/server/services/permission-service";
import { createTestDb, type TestDb } from "@/tests/helpers/test-db";
import { MemberService } from "./index";

const OWNER = "owner@example.test";
const NOW = new Date("2026-11-01T00:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;
const APP_URL = "https://hikidashi.example.test";
const INVALID_LINK = {
  ok: false,
  kind: "invalid",
  message: "このリンクは使えません"
} as const;
const openDbs: TestDb[] = [];

function setup(options: { ownerEmails?: string[] } = {}): {
  db: SkillDb;
  service: MemberService;
  setClock: (date: Date) => void;
} {
  const testDb = createTestDb();
  openDbs.push(testDb);
  let clock = NOW;
  let serial = 0;
  const service = new MemberService({
    members: new MemberRepository(testDb.db),
    inviteLinks: new InviteLinkRepository(testDb.db),
    grants: new OauthGrantRepository(testDb.db),
    directoryShares: new DirectoryShareRepository(testDb.db),
    ownerEmails: options.ownerEmails ?? [OWNER],
    now: () => clock,
    randomKey: () => `hkd_iv_test${String(++serial).padStart(3, "0")}`,
    appUrl: APP_URL
  });
  return {
    db: testDb.db,
    service,
    setClock: (date) => {
      clock = date;
    }
  };
}

async function seedGrant(db: SkillDb, email: string, id = "grant-1") {
  await db
    .insert(oauthClients)
    .values({
      id: "client-1",
      clientName: "架空の連携",
      redirectUris: ["https://claude.ai/api/mcp/auth_callback"],
      createdAt: NOW.toISOString()
    })
    .onConflictDoNothing()
    .run();
  await db
    .insert(oauthGrants)
    .values({
      id,
      email: email.toLowerCase(),
      clientId: "client-1",
      refreshTokenHash: "a".repeat(64),
      refreshExpiresAt: new Date(NOW.getTime() + DAY_MS).toISOString(),
      createdAt: NOW.toISOString()
    })
    .run();
}

async function grantRow(db: SkillDb, id = "grant-1") {
  return await db.select().from(oauthGrants).where(eq(oauthGrants.id, id)).get();
}

function failBatch(db: SkillDb) {
  const target = db as unknown as {
    batch: (queries: readonly unknown[]) => Promise<readonly unknown[]>;
  };
  target.batch = async () => {
    throw new Error("batch failed");
  };
}

function keyOf(url: string): string {
  return new URL(url).searchParams.get("key") ?? "";
}

async function createInvite(service: MemberService, byEmail = OWNER) {
  const created = await service.createInvite(byEmail);
  if (!created.ok) throw new Error(created.message);
  return created.value;
}

async function joinedMember(service: MemberService, email: string): Promise<string> {
  const invite = await createInvite(service);
  const redeemed = await service.redeem(email, keyOf(invite.url));
  if (!redeemed.ok) throw new Error(redeemed.message);
  return invite.id;
}

async function joinedAdmin(service: MemberService, email: string) {
  await joinedMember(service, email);
  const promoted = await service.updateRole(OWNER, email, "admin");
  if (!promoted.ok) throw new Error(promoted.message);
}

async function seedShare(db: SkillDb, directoryId: string, principalType: string, id: string) {
  const at = NOW.toISOString();
  await db
    .insert(directories)
    .values({
      id: directoryId,
      name: `架空フォルダ ${directoryId}`,
      parentId: null,
      depth: 0,
      createdBy: OWNER,
      createdAt: at,
      updatedAt: at
    })
    .onConflictDoNothing()
    .run();
  await db
    .insert(directoryShares)
    .values({
      id,
      directoryId,
      principalType,
      principalId: principalType === "member" ? "hanako@example.test" : "*",
      role: "viewer",
      createdBy: OWNER,
      createdAt: at,
      updatedAt: at
    })
    .run();
}

async function seedAdmin(db: SkillDb, email: string) {
  await db
    .insert(members)
    .values({ email, joinedAt: NOW.toISOString(), inviteLinkId: null, role: "admin" })
    .run();
}

async function memberShares(db: SkillDb) {
  return await db
    .select()
    .from(directoryShares)
    .where(eq(directoryShares.principalType, "member"))
    .all();
}

async function memberRow(db: SkillDb, email: string) {
  return await db.select().from(members).where(eq(members.email, email)).get();
}

describe("MemberService.isMember", () => {
  afterEach(() => {
    while (openDbs.length > 0) openDbs.pop()?.close();
  });

  test("オーナーは members に行が無くても大文字小文字を問わずメンバー", async () => {
    const { service } = setup();

    expect(await service.isMember(OWNER)).toBe(true);
    expect(await service.isMember("OWNER@Example.TEST")).toBe(true);
  });

  test("有効なメンバーはメンバー、外した人と知らない人はメンバーでない", async () => {
    const { db, service } = setup();
    await joinedMember(service, "hanako@example.test");

    expect(await service.isMember("HANAKO@example.test")).toBe(true);

    await new MemberRepository(db).markRemoved({
      email: "hanako@example.test",
      removedAt: NOW.toISOString(),
      removedBy: OWNER
    });

    expect(await service.isMember("hanako@example.test")).toBe(false);
    expect(await service.isMember("nobody@example.test")).toBe(false);
  });

  test("オーナーもメンバーも居なければ誰もメンバーでない（fail closed）", async () => {
    const { service } = setup({ ownerEmails: [] });

    expect(await service.isMember(OWNER)).toBe(false);
    expect(await service.isMember("hanako@example.test")).toBe(false);
  });
});

describe("MemberService.createInvite", () => {
  afterEach(() => {
    while (openDbs.length > 0) openDbs.pop()?.close();
  });

  test("7 日有効のリンクを作り、保存するのは鍵の SHA-256 だけ", async () => {
    const { db, service } = setup();

    const created = await createInvite(service);
    const key = keyOf(created.url);

    expect(created.url).toBe(`${APP_URL}/join?key=${key}`);
    expect(key).toMatch(/^hkd_iv_test/);
    expect(created.expiresAt).toBe("2026-11-08T00:00:00.000Z");

    const row = await db.select().from(inviteLinks).get();
    expect(row).toMatchObject({
      id: created.id,
      keyHash: await hashToken(key),
      createdBy: OWNER,
      createdAt: NOW.toISOString(),
      expiresAt: "2026-11-08T00:00:00.000Z",
      revokedAt: null
    });
    expect(JSON.stringify(row)).not.toContain(key);
  });

  test("メンバーでない人はリンクを作れない", async () => {
    const { db, service } = setup();

    expect(await service.createInvite("nobody@example.test")).toMatchObject({
      ok: false,
      kind: "forbidden"
    });
    expect(await db.select().from(inviteLinks).all()).toEqual([]);
  });

  test("大文字まじりの管理者でも作れる", async () => {
    const { service } = setup();
    await joinedAdmin(service, "hanako@example.test");

    expect((await service.createInvite("Hanako@Example.Test")).ok).toBe(true);
  });

  test("管理者でない一般メンバーは作れない", async () => {
    const { service } = setup();
    await joinedMember(service, "hanako@example.test");

    expect(await service.createInvite("hanako@example.test")).toMatchObject({
      ok: false,
      kind: "forbidden"
    });
  });
});

describe("MemberService.redeem", () => {
  afterEach(() => {
    while (openDbs.length > 0) openDbs.pop()?.close();
  });

  test("リンクを開いた人がメンバーになり、小文字で保存される", async () => {
    const { db, service } = setup();
    const invite = await createInvite(service);

    const redeemed = await service.redeem("Hanako@Example.Test", keyOf(invite.url));

    expect(redeemed).toEqual({ ok: true, value: { joined: true } });
    expect(await memberRow(db, "hanako@example.test")).toMatchObject({
      email: "hanako@example.test",
      joinedAt: NOW.toISOString(),
      inviteLinkId: invite.id,
      removedAt: null,
      removedBy: null
    });
  });

  test("すでにメンバーの人はエラーにせず joined false を返す", async () => {
    const { db, service } = setup();
    await joinedMember(service, "hanako@example.test");
    const other = await createInvite(service);

    const redeemed = await service.redeem("HANAKO@example.test", keyOf(other.url));

    expect(redeemed).toEqual({ ok: true, value: { joined: false } });
    expect((await memberRow(db, "hanako@example.test"))?.inviteLinkId).not.toBe(other.id);
  });

  test("オーナーがリンクを開いても joined false", async () => {
    const { service } = setup();
    const invite = await createInvite(service);

    expect(await service.redeem(OWNER, keyOf(invite.url))).toEqual({
      ok: true,
      value: { joined: false }
    });
  });

  test("知らない鍵・形の崩れた鍵はどれも同じ文言で断る", async () => {
    const { db, service } = setup();

    expect(await service.redeem("hanako@example.test", "hkd_iv_missing")).toEqual(INVALID_LINK);
    expect(await service.redeem("hanako@example.test", "broken")).toEqual(INVALID_LINK);
    expect(await db.select().from(members).all()).toEqual([]);
  });

  test("取り消したリンクは使えない", async () => {
    const { service } = setup();
    const invite = await createInvite(service);
    expect(await service.revokeInvite(OWNER, invite.id)).toEqual({ ok: true, value: undefined });

    expect(await service.redeem("hanako@example.test", keyOf(invite.url))).toEqual(INVALID_LINK);
  });

  test("期限は 7 日ちょうどで切れ、7 日より前なら使える", async () => {
    const first = setup();
    const firstInvite = await createInvite(first.service);
    first.setClock(new Date(NOW.getTime() + 7 * DAY_MS));
    expect(await first.service.redeem("hanako@example.test", keyOf(firstInvite.url))).toEqual(
      INVALID_LINK
    );

    const second = setup();
    const secondInvite = await createInvite(second.service);
    second.setClock(new Date(NOW.getTime() + 7 * DAY_MS - 1));
    expect(await second.service.redeem("hanako@example.test", keyOf(secondInvite.url))).toEqual({
      ok: true,
      value: { joined: true }
    });
  });

  test("外された人は新しいリンクで戻れ、取り消した古いリンクでは戻れない", async () => {
    const { db, service, setClock } = setup();
    const oldInvite = await createInvite(service);
    await service.redeem("hanako@example.test", keyOf(oldInvite.url));
    await service.remove(OWNER, "hanako@example.test");
    await service.revokeInvite(OWNER, oldInvite.id);
    const later = new Date(NOW.getTime() + DAY_MS);
    setClock(later);
    const newInvite = await createInvite(service);

    expect(await service.redeem("hanako@example.test", keyOf(oldInvite.url))).toEqual(INVALID_LINK);

    expect(await service.redeem("hanako@example.test", keyOf(newInvite.url))).toEqual({
      ok: true,
      value: { joined: true }
    });
    expect(await memberRow(db, "hanako@example.test")).toMatchObject({
      joinedAt: later.toISOString(),
      inviteLinkId: newInvite.id,
      removedAt: null,
      removedBy: null
    });
  });
});

describe("MemberService.list", () => {
  afterEach(() => {
    while (openDbs.length > 0) openDbs.pop()?.close();
  });

  test("有効なメンバーとオーナーを返し、外した人は含めない", async () => {
    const { service } = setup();
    await joinedMember(service, "hanako@example.test");
    await joinedMember(service, "taro@example.test");
    await service.remove(OWNER, "taro@example.test");

    const listed = await service.list(OWNER);

    expect(listed.ok).toBe(true);
    if (!listed.ok) return;
    expect(listed.value).toEqual([
      { email: "hanako@example.test", joinedAt: NOW.toISOString(), isOwner: false, role: "member" },
      { email: OWNER, joinedAt: NOW.toISOString(), isOwner: true, role: "admin" }
    ]);
  });

  test("メンバーでない人は一覧を見られない", async () => {
    const { service } = setup();

    expect(await service.list("nobody@example.test")).toMatchObject({
      ok: false,
      kind: "forbidden"
    });
  });
});

describe("MemberService.listInvites", () => {
  afterEach(() => {
    while (openDbs.length > 0) openDbs.pop()?.close();
  });

  test("自分が作った有効なリンクだけを、鍵と url を除いて返す", async () => {
    const { service } = setup();
    const joinInviteId = await joinedMember(service, "hanako@example.test");
    await service.updateRole(OWNER, "hanako@example.test", "admin");
    await service.revokeInvite(OWNER, joinInviteId);
    const ownerInvite = await createInvite(service);
    const hanakoInvite = await createInvite(service, "hanako@example.test");

    const listed = await service.listInvites("OWNER@example.test");

    expect(listed.ok).toBe(true);
    if (!listed.ok) return;
    expect(listed.value.map((invite) => invite.id).sort()).toEqual([ownerInvite.id]);
    expect(listed.value[0]).toEqual({
      id: ownerInvite.id,
      createdAt: NOW.toISOString(),
      expiresAt: "2026-11-08T00:00:00.000Z"
    });
    expect(JSON.stringify(listed.value)).not.toContain(keyOf(ownerInvite.url));
    expect(JSON.stringify(listed.value)).not.toContain(keyOf(hanakoInvite.url));
  });

  test("止めたリンクと期限が切れたリンクは含めない", async () => {
    const first = setup();
    const active = await createInvite(first.service);
    const revoked = await createInvite(first.service);
    await first.service.revokeInvite(OWNER, revoked.id);

    const listed = await first.service.listInvites(OWNER);

    expect(listed.ok).toBe(true);
    if (!listed.ok) return;
    expect(listed.value.map((invite) => invite.id)).toEqual([active.id]);

    first.setClock(new Date(NOW.getTime() + 7 * DAY_MS));
    expect(await first.service.listInvites(OWNER)).toEqual({ ok: true, value: [] });
  });

  test("メンバーでない人は見られない", async () => {
    const { service } = setup();

    expect(await service.listInvites("nobody@example.test")).toMatchObject({
      ok: false,
      kind: "forbidden"
    });
  });
});

describe("MemberService.remove", () => {
  afterEach(() => {
    while (openDbs.length > 0) openDbs.pop()?.close();
  });

  test("オーナーは大文字小文字を問わず外せない", async () => {
    const { service } = setup();

    expect(await service.remove(OWNER, "OWNER@Example.Test")).toMatchObject({
      ok: false,
      kind: "forbidden"
    });
  });

  test("自分は外せない", async () => {
    const { service } = setup();
    await joinedMember(service, "hanako@example.test");

    expect(await service.remove("hanako@example.test", "Hanako@Example.Test")).toMatchObject({
      ok: false,
      kind: "forbidden"
    });
  });

  test("メンバーでない人は notFound", async () => {
    const { service } = setup();

    expect(await service.remove(OWNER, "nobody@example.test")).toMatchObject({
      ok: false,
      kind: "not_found"
    });
  });

  test("外すとメンバーでなくなり、大文字小文字を問わず grant を取り消す", async () => {
    const { db, service } = setup();
    await joinedMember(service, "hanako@example.test");
    await seedGrant(db, "hanako@example.test");

    const removed = await service.remove(OWNER, "Hanako@Example.Test");

    expect(removed).toEqual({ ok: true, value: undefined });
    expect(await service.isMember("hanako@example.test")).toBe(false);
    expect(await grantRow(db)).toMatchObject({
      email: "hanako@example.test",
      revokedAt: NOW.toISOString()
    });
    expect(await memberRow(db, "hanako@example.test")).toMatchObject({
      removedAt: NOW.toISOString(),
      removedBy: OWNER
    });
  });

  test("一般メンバーは一覧も招待一覧も見られず、人を外せない", async () => {
    const { service } = setup();
    await joinedMember(service, "hanako@example.test");
    await joinedMember(service, "taro@example.test");

    expect(await service.listInvites("hanako@example.test")).toMatchObject({ kind: "forbidden" });
    expect(await service.remove("hanako@example.test", "taro@example.test")).toMatchObject({
      ok: false,
      kind: "forbidden"
    });
    expect(await service.isMember("taro@example.test")).toBe(true);
  });

  test("外すと同じ batch で本人宛の共有だけが消え、全メンバー宛は残る", async () => {
    const { db, service } = setup();
    await joinedMember(service, "hanako@example.test");
    await seedShare(db, "dir-1", "member", "share-1");
    await seedShare(db, "dir-2", "all_members", "share-2");

    expect(await service.remove(OWNER, "hanako@example.test")).toEqual({
      ok: true,
      value: undefined
    });

    const left = await db.select().from(directoryShares).all();
    expect(left.map((row) => row.id).sort()).toEqual(["share-2", "share_default_all_members"]);
  });

  test("外す batch が失敗したら共有も残る", async () => {
    const { db, service } = setup();
    await joinedMember(service, "hanako@example.test");
    await seedShare(db, "dir-1", "member", "share-1");
    failBatch(db);

    expect(await service.remove(OWNER, "hanako@example.test")).toMatchObject({ kind: "upstream" });
    expect(await memberShares(db)).toHaveLength(1);
  });

  test("オーナーが居ないとき、最後の 1 名の管理者は外せないが 2 名なら外せる", async () => {
    const { db, service } = setup({ ownerEmails: [] });
    await seedAdmin(db, "admin1@example.test");
    await seedAdmin(db, "admin2@example.test");

    expect(await service.remove("admin1@example.test", "admin2@example.test")).toEqual({
      ok: true,
      value: undefined
    });
    await seedAdmin(db, "admin3@example.test");
    await service.remove("admin1@example.test", "admin3@example.test");
    expect(await service.remove("admin1@example.test", "admin1@example.test")).toMatchObject({
      kind: "forbidden"
    });
    expect(await service.isAdmin("admin1@example.test")).toBe(true);
  });

  test("メンバーでない人は人を外せない", async () => {
    const { service } = setup();
    await joinedMember(service, "hanako@example.test");

    expect(await service.remove("nobody@example.test", "hanako@example.test")).toMatchObject({
      ok: false,
      kind: "forbidden"
    });
    expect(await service.isMember("hanako@example.test")).toBe(true);
  });

  test("外された人が自分で作ったリンクで戻れない", async () => {
    const { db, service } = setup();
    await joinedAdmin(service, "hanako@example.test");
    const ownInvite = await createInvite(service, "hanako@example.test");

    await service.remove(OWNER, "hanako@example.test");

    const linkRow = await db
      .select()
      .from(inviteLinks)
      .where(eq(inviteLinks.id, ownInvite.id))
      .get();
    expect(linkRow?.revokedAt).toBe(NOW.toISOString());
    expect(await service.redeem("hanako@example.test", keyOf(ownInvite.url))).toEqual(INVALID_LINK);
    expect(await service.isMember("hanako@example.test")).toBe(false);
  });

  test("まとめて外すのに失敗したら、メンバーも grant も元のまま", async () => {
    const { db, service } = setup();
    await joinedMember(service, "hanako@example.test");
    await seedGrant(db, "hanako@example.test");
    failBatch(db);

    expect(await service.remove(OWNER, "hanako@example.test")).toMatchObject({
      ok: false,
      kind: "upstream"
    });
    expect(await memberRow(db, "hanako@example.test")).toMatchObject({
      removedAt: null,
      removedBy: null
    });
    expect(await grantRow(db)).toMatchObject({ revokedAt: null });
  });
});

describe("MemberService.revokeInvite", () => {
  afterEach(() => {
    while (openDbs.length > 0) openDbs.pop()?.close();
  });

  test("一般メンバーはリンクを止められない", async () => {
    const { service } = setup();
    await joinedMember(service, "hanako@example.test");
    const invite = await createInvite(service);

    expect(await service.revokeInvite("hanako@example.test", invite.id)).toMatchObject({
      ok: false,
      kind: "forbidden"
    });
  });

  test("管理者はリンクを止められる", async () => {
    const { service } = setup();
    await joinedAdmin(service, "hanako@example.test");
    const invite = await createInvite(service);

    expect(await service.revokeInvite("Hanako@Example.Test", invite.id)).toEqual({
      ok: true,
      value: undefined
    });
  });

  test("メンバーでない人は止められない", async () => {
    const { service } = setup();
    const invite = await createInvite(service);

    expect(await service.revokeInvite("nobody@example.test", invite.id)).toMatchObject({
      ok: false,
      kind: "forbidden"
    });
  });

  test("知らないリンクは notFound", async () => {
    const { service } = setup();

    expect(await service.revokeInvite(OWNER, "missing")).toMatchObject({
      ok: false,
      kind: "not_found"
    });
  });
});

describe("MemberService.getRole / isAdmin / updateRole", () => {
  afterEach(() => {
    while (openDbs.length > 0) openDbs.pop()?.close();
  });

  test("オーナーは常に admin、一般は member、外した人と知らない人は null", async () => {
    const { service } = setup();
    await joinedMember(service, "hanako@example.test");

    expect(await service.getRole("OWNER@example.test")).toBe("admin");
    expect(await service.getRole("hanako@example.test")).toBe("member");
    expect(await service.isAdmin("hanako@example.test")).toBe(false);
    await service.remove(OWNER, "hanako@example.test");
    expect(await service.getRole("hanako@example.test")).toBeNull();
    expect(await service.getRole("nobody@example.test")).toBeNull();
  });

  test("管理者はロールを変えられる", async () => {
    const { service } = setup();
    await joinedMember(service, "hanako@example.test");

    expect(await service.updateRole(OWNER, "Hanako@Example.Test", "admin")).toEqual({
      ok: true,
      value: undefined
    });
    expect(await service.getRole("hanako@example.test")).toBe("admin");
    expect(
      await service.updateRole("hanako@example.test", "hanako@example.test", "member")
    ).toEqual({ ok: true, value: undefined });
  });

  test("一般メンバーはロールを変えられない", async () => {
    const { service } = setup();
    await joinedMember(service, "hanako@example.test");
    await joinedMember(service, "taro@example.test");

    expect(
      await service.updateRole("hanako@example.test", "taro@example.test", "admin")
    ).toMatchObject({ ok: false, kind: "forbidden" });
    expect(await service.getRole("taro@example.test")).toBe("member");
  });

  test("オーナーは降格できない", async () => {
    const { service } = setup();
    await joinedAdmin(service, "hanako@example.test");

    expect(
      await service.updateRole("hanako@example.test", "OWNER@example.test", "member")
    ).toMatchObject({ ok: false, kind: "forbidden" });
  });

  test("オーナーが居ないとき、最後の管理者は降格できず、2 名なら降格できる", async () => {
    const { db, service } = setup({ ownerEmails: [] });
    await seedAdmin(db, "admin1@example.test");

    expect(
      await service.updateRole("admin1@example.test", "admin1@example.test", "member")
    ).toMatchObject({ ok: false, kind: "forbidden" });
    expect(await service.isAdmin("admin1@example.test")).toBe(true);

    await seedAdmin(db, "admin2@example.test");
    expect(
      await service.updateRole("admin1@example.test", "admin2@example.test", "member")
    ).toEqual({
      ok: true,
      value: undefined
    });
  });

  test("外した人と知らない人は notFound", async () => {
    const { service } = setup();
    await joinedMember(service, "hanako@example.test");
    await service.remove(OWNER, "hanako@example.test");

    expect(await service.updateRole(OWNER, "hanako@example.test", "admin")).toMatchObject({
      kind: "not_found"
    });
    expect(await service.updateRole(OWNER, "nobody@example.test", "admin")).toMatchObject({
      kind: "not_found"
    });
  });

  test("外して再参加しても旧ロールと個別共有は戻らない", async () => {
    const { db, service } = setup();
    await joinedAdmin(service, "hanako@example.test");
    await seedShare(db, "dir-1", "member", "share-1");
    await service.remove(OWNER, "hanako@example.test");
    const invite = await createInvite(service);
    await service.redeem("hanako@example.test", keyOf(invite.url));

    expect(await service.getRole("hanako@example.test")).toBe("member");
    expect(await memberShares(db)).toEqual([]);
  });
});

describe("最後の管理者の境界とオーナー表記のゆれ", () => {
  afterEach(() => {
    while (openDbs.length > 0) openDbs.pop()?.close();
  });

  for (const ownerEmails of [[], ["  "]]) {
    test(`ownerEmails が ${JSON.stringify(ownerEmails)} のとき、最後の 1 名は降格できず、2 名→1 名の後の残り 1 名も降格できない`, async () => {
      const { db, service } = setup({ ownerEmails });
      await seedAdmin(db, "admin1@example.test");
      await seedAdmin(db, "admin2@example.test");

      expect(
        await service.updateRole("admin1@example.test", "admin2@example.test", "member")
      ).toEqual(ok(undefined));
      const last = await service.updateRole("admin1@example.test", "admin1@example.test", "member");
      expect(last).toMatchObject({ ok: false, kind: "forbidden" });
      expect(last.ok ? "" : last.message).toContain("最後の管理者");
      expect(await service.isAdmin("admin1@example.test")).toBe(true);
    });
  }

  for (const [label, count] of [
    ["管理者が 1 名", ok(1)],
    ["DB の読み取り失敗", upstream("読めません")]
  ] as const) {
    test(`remove は countActiveAdmins が ${label}のとき、最後の管理者として断る（fail closed）`, async () => {
      const testDb = createTestDb();
      openDbs.push(testDb);
      const memberRepo = new MemberRepository(testDb.db);
      memberRepo.countActiveAdmins = async () => count;
      const service = new MemberService({
        members: memberRepo,
        inviteLinks: new InviteLinkRepository(testDb.db),
        grants: new OauthGrantRepository(testDb.db),
        directoryShares: new DirectoryShareRepository(testDb.db),
        ownerEmails: [],
        appUrl: APP_URL
      });
      await seedAdmin(testDb.db, "admin1@example.test");
      await seedAdmin(testDb.db, "admin2@example.test");

      const result = await service.remove("admin1@example.test", "admin2@example.test");

      expect(result).toMatchObject({ ok: false, kind: "forbidden" });
      expect(result.ok ? "" : result.message).toContain("最後の管理者");
      expect(await service.isMember("admin2@example.test")).toBe(true);
    });
  }

  test("前後空白・大文字まじりの ownerEmails でも、オーナーとして一貫して扱う", async () => {
    const { service } = setup({ ownerEmails: [" Owner@Example.Test "] });
    await joinedMember(service, "hanako@example.test");

    expect(await service.isMember(OWNER)).toBe(true);
    expect(await service.getRole("OWNER@example.test")).toBe("admin");
    expect(await service.isAdmin(OWNER)).toBe(true);
    expect(await service.remove("hanako@example.test", OWNER)).toMatchObject({ kind: "forbidden" });
    expect(await service.remove(OWNER, " owner@example.test ")).toMatchObject({
      kind: "forbidden"
    });
    expect(await service.updateRole(OWNER, "Owner@Example.Test", "member")).toMatchObject({
      kind: "forbidden"
    });
  });
});

describe("退会から再参加までの通し経路", () => {
  afterEach(() => {
    while (openDbs.length > 0) openDbs.pop()?.close();
  });

  test("旧ロールも旧個別共有も、再参加では復活しない", async () => {
    const HANAKO = "hanako@example.test";
    const { db, service } = setup();
    const directoriesRepo = new DirectoryRepository(db);
    const shares = new DirectoryShareRepository(db);
    const members = new MemberRepository(db);
    const permissions = new PermissionService({
      directories: directoriesRepo,
      shares,
      members,
      ownerEmails: [OWNER]
    });
    const directoryService = new DirectoryService({
      directories: directoriesRepo,
      shares,
      skills: new SkillRepository(db),
      members,
      permissions
    });

    await joinedMember(service, HANAKO);
    expect(await service.updateRole(OWNER, HANAKO, "admin")).toEqual(ok(undefined));
    const at = NOW.toISOString();
    await db
      .insert(directories)
      .values({
        id: "dir-secret",
        name: "非公開",
        parentId: null,
        depth: 0,
        createdBy: OWNER,
        createdAt: at,
        updatedAt: at
      })
      .run();
    await db
      .insert(directoryShares)
      .values({
        id: "share-hanako",
        directoryId: "dir-secret",
        principalType: "member",
        principalId: HANAKO,
        role: "manager",
        createdBy: OWNER,
        createdAt: at,
        updatedAt: at
      })
      .run();
    expect(await permissions.effectiveDirectoryRole(HANAKO, "dir-secret")).toEqual(ok("manager"));

    expect(await service.remove(OWNER, HANAKO)).toEqual(ok(undefined));
    expect(await permissions.isMember(HANAKO)).toBe(false);
    expect(await permissions.effectiveDirectoryRole(HANAKO, "dir-secret")).toEqual(ok(null));
    expect(await permissions.effectiveDirectoryRole(HANAKO, "dir_default_shared")).toEqual(
      ok(null)
    );

    const invite = await createInvite(service);
    expect(await service.redeem(HANAKO, keyOf(invite.url))).toEqual(ok({ joined: true }));

    expect(await service.getRole(HANAKO)).toBe("member");
    expect(await permissions.isAdmin(HANAKO)).toBe(false);
    expect(await permissions.effectiveDirectoryRole(HANAKO, "dir-secret")).toEqual(ok(null));
    expect(await directoryService.listShares(HANAKO, "dir-secret")).toMatchObject({
      ok: false,
      kind: "not_found"
    });
  });
});
