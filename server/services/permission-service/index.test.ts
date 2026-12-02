import { afterEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { members } from "@/server/db/schema";
import { upstream } from "@/server/lib/result";
import { DirectoryRepository } from "@/server/repositories/directory-repository";
import { DirectoryShareRepository } from "@/server/repositories/directory-share-repository";
import { MemberRepository } from "@/server/repositories/member-repository";
import type { DirectoryRole } from "@/shared/schemas/directories";
import { createTestDb, type TestDb } from "@/tests/helpers/test-db";
import { PermissionService, type PermissionServiceDeps } from "./index";

const OWNER = "owner@example.test";
const ALICE = "alice@example.test";
const NOW = "2026-11-01T00:00:00.000Z";
const openDbs: TestDb[] = [];

afterEach(() => {
  for (const d of openDbs.splice(0)) d.close();
});

function setup(ownerEmails: string[] = [OWNER]) {
  const testDb = createTestDb();
  openDbs.push(testDb);
  const directories = new DirectoryRepository(testDb.db);
  const shares = new DirectoryShareRepository(testDb.db);
  const memberRepo = new MemberRepository(testDb.db);
  const service = new PermissionService({ directories, shares, members: memberRepo, ownerEmails });
  let serial = 0;
  return {
    testDb,
    service,
    directories,
    shares,
    memberRepo,
    async addMember(email: string, role: "admin" | "member" = "member") {
      await memberRepo.upsertJoined({ email, joinedAt: NOW, inviteLinkId: null });
      if (role === "admin")
        await testDb.db.update(members).set({ role }).where(eq(members.email, email)).run();
    },
    async dir(id: string, parentId: string | null, depth: number, isDefault = false) {
      const r = await directories.create({
        id,
        name: id,
        description: "",
        parentId,
        depth,
        isDefault,
        createdBy: OWNER,
        createdAt: NOW,
        updatedAt: NOW
      });
      if (!r.ok) throw new Error(r.message);
    },
    async share(directoryId: string, principal: string | "*", role: DirectoryRole) {
      serial += 1;
      const r = await shares.create({
        id: `s${serial}`,
        directoryId,
        principalType: principal === "*" ? "all_members" : "member",
        principalId: principal,
        role,
        createdBy: OWNER,
        createdAt: NOW,
        updatedAt: NOW
      });
      if (!r.ok) throw new Error(r.message);
    }
  };
}

const failing = () => Promise.resolve(upstream("読めません"));

function stubService(overrides: Partial<PermissionServiceDeps>) {
  const base: PermissionServiceDeps = {
    directories: {
      listAll: failing,
      findById: failing,
      findAncestors: failing,
      findDescendants: failing
    },
    shares: { listByDirectoryIds: failing, listForMember: failing },
    members: { find: failing },
    ownerEmails: [],
    ...overrides
  };
  return new PermissionService(base);
}

describe("メンバーとロール", () => {
  test("OWNER_EMAILS は DB に無くても admin", async () => {
    const { service } = setup();
    expect(await service.isAdmin("OWNER@example.test")).toBe(true);
    expect(await service.isMember(OWNER)).toBe(true);
    expect(await service.getMemberRole(OWNER)).toBe("admin");
  });

  test("アクティブな member / admin と外した人・未参加", async () => {
    const t = setup();
    await t.addMember(ALICE);
    await t.addMember("bob@example.test", "admin");
    expect(await t.service.getMemberRole(ALICE)).toBe("member");
    expect(await t.service.isAdmin(ALICE)).toBe(false);
    expect(await t.service.isAdmin("bob@example.test")).toBe(true);
    await t.memberRepo.markRemoved({ email: ALICE, removedAt: NOW, removedBy: OWNER });
    expect(await t.service.isMember(ALICE)).toBe(false);
    expect(await t.service.getMemberRole("nobody@example.test")).toBeNull();
  });

  test("DB 読取失敗は fail-closed", async () => {
    const service = stubService({});
    expect(await service.isAdmin(ALICE)).toBe(false);
    expect(await service.isMember(ALICE)).toBe(false);
    expect(await service.getMemberRole(ALICE)).toBeNull();
    const r = await service.effectiveDirectoryRole(ALICE, "d");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.kind).toBe("upstream");
  });

  test("共有の読取失敗は許可せず upstream", async () => {
    const t = setup();
    await t.addMember(ALICE);
    await t.dir("a", null, 0);
    const service = stubService({
      directories: t.directories,
      members: t.memberRepo,
      shares: { listByDirectoryIds: failing, listForMember: failing }
    });
    const r = await service.effectiveDirectoryRole(ALICE, "a");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.kind).toBe("upstream");
    const list = await service.listAccessibleDirectories(ALICE);
    expect(list.ok).toBe(false);
  });
});

describe("加算継承と最大権限", () => {
  test("親 viewer は子・孫へ継承される", async () => {
    const t = setup();
    await t.addMember(ALICE);
    await t.dir("a", null, 0);
    await t.dir("b", "a", 1);
    await t.dir("c", "b", 2);
    await t.share("a", ALICE, "viewer");
    for (const id of ["a", "b", "c"]) {
      expect(await t.service.effectiveDirectoryRole(ALICE, id)).toEqual({
        ok: true,
        value: "viewer"
      });
    }
  });

  test("親 editor + 子 viewer → editor", async () => {
    const t = setup();
    await t.addMember(ALICE);
    await t.dir("a", null, 0);
    await t.dir("b", "a", 1);
    await t.share("a", ALICE, "editor");
    await t.share("b", ALICE, "viewer");
    expect(await t.service.effectiveDirectoryRole(ALICE, "b")).toEqual({
      ok: true,
      value: "editor"
    });
  });

  test("親 all_members editor + 子 個別 viewer → editor", async () => {
    const t = setup();
    await t.addMember(ALICE);
    await t.dir("a", null, 0);
    await t.dir("b", "a", 1);
    await t.share("a", "*", "editor");
    await t.share("b", ALICE, "viewer");
    expect(await t.service.effectiveDirectoryRole(ALICE, "b")).toEqual({
      ok: true,
      value: "editor"
    });
  });

  test("親 viewer + 子 manager → manager、親には効かない", async () => {
    const t = setup();
    await t.addMember(ALICE);
    await t.dir("a", null, 0);
    await t.dir("b", "a", 1);
    await t.share("a", ALICE, "viewer");
    await t.share("b", ALICE, "manager");
    expect(await t.service.effectiveDirectoryRole(ALICE, "b")).toEqual({
      ok: true,
      value: "manager"
    });
    expect(await t.service.effectiveDirectoryRole(ALICE, "a")).toEqual({
      ok: true,
      value: "viewer"
    });
  });

  test("共有が無ければ null、admin は常に manager、存在しないフォルダは null", async () => {
    const t = setup();
    await t.addMember(ALICE);
    await t.dir("a", null, 0);
    expect(await t.service.effectiveDirectoryRole(ALICE, "a")).toEqual({ ok: true, value: null });
    expect(await t.service.effectiveDirectoryRole(OWNER, "a")).toEqual({
      ok: true,
      value: "manager"
    });
    expect(await t.service.effectiveDirectoryRole(OWNER, "none")).toEqual({
      ok: true,
      value: null
    });
  });

  test("一覧は見えるものだけ、minRole で絞れる", async () => {
    const t = setup();
    await t.addMember(ALICE);
    await t.dir("a", null, 0);
    await t.dir("b", null, 0);
    await t.dir("c", "b", 1);
    await t.share("a", ALICE, "viewer");
    await t.share("b", ALICE, "editor");
    const all = await t.service.listAccessibleDirectories(ALICE);
    expect(all.ok && all.value.map((d) => d.id).sort()).toEqual([
      "a",
      "b",
      "c",
      "dir_default_shared"
    ]);
    const writable = await t.service.listWritableDirectories(ALICE);
    expect(writable.ok && writable.value.map((d) => d.id).sort()).toEqual([
      "b",
      "c",
      "dir_default_shared"
    ]);
    const admin = await t.service.listAccessibleDirectories(OWNER, "manager");
    expect(admin.ok && admin.value.length).toBe(4);
  });
});

describe("退会者", () => {
  test("外した直後は all_members 共有でも null、再参加しても個別共有は戻らない前提で削除済みなら null", async () => {
    const t = setup();
    await t.addMember(ALICE);
    await t.dir("a", null, 0);
    await t.share("a", "*", "viewer");
    expect(await t.service.effectiveDirectoryRole(ALICE, "a")).toEqual({
      ok: true,
      value: "viewer"
    });
    await t.memberRepo.markRemoved({ email: ALICE, removedAt: NOW, removedBy: OWNER });
    expect(await t.service.effectiveDirectoryRole(ALICE, "a")).toEqual({ ok: true, value: null });
    const list = await t.service.listAccessibleDirectories(ALICE);
    expect(list).toEqual({ ok: true, value: [] });
  });

  test("個別共有が消えていれば再参加後も権限は戻らない", async () => {
    const t = setup();
    await t.addMember(ALICE);
    await t.dir("a", null, 0);
    await t.share("a", ALICE, "manager");
    await t.testDb.sqlite.exec("DELETE FROM directory_shares");
    await t.memberRepo.markRemoved({ email: ALICE, removedAt: NOW, removedBy: OWNER });
    await t.addMember(ALICE);
    expect(await t.service.effectiveDirectoryRole(ALICE, "a")).toEqual({ ok: true, value: null });
  });
});

describe("requireDirectoryRole / requireSkillRole", () => {
  test("見えない: hideWhenInvisible なら notFound、無ければ forbidden", async () => {
    const t = setup();
    await t.addMember(ALICE);
    await t.dir("a", null, 0);
    const hidden = await t.service.requireDirectoryRole(ALICE, "a", "viewer", {
      hideWhenInvisible: true
    });
    expect(!hidden.ok && hidden.kind).toBe("not_found");
    const shown = await t.service.requireDirectoryRole(ALICE, "a", "viewer");
    expect(!shown.ok && shown.kind).toBe("forbidden");
  });

  test("権限不足は forbidden、足りていれば役割を返す", async () => {
    const t = setup();
    await t.addMember(ALICE);
    await t.dir("a", null, 0);
    await t.share("a", ALICE, "viewer");
    const low = await t.service.requireSkillRole(ALICE, "a", "editor");
    expect(!low.ok && low.kind).toBe("forbidden");
    expect(await t.service.requireSkillRole(ALICE, "a", "viewer")).toEqual({
      ok: true,
      value: "viewer"
    });
  });

  test("スキルは見えなければ常に notFound、DB 失敗は upstream", async () => {
    const t = setup();
    await t.addMember(ALICE);
    await t.dir("a", null, 0);
    const r = await t.service.requireSkillRole(ALICE, "a", "viewer");
    expect(!r.ok && r.kind).toBe("not_found");
    const failed = await stubService({}).requireSkillRole(ALICE, "a", "viewer");
    expect(!failed.ok && failed.kind).toBe("upstream");
  });
});

describe("深さと移動", () => {
  async function chain(t: ReturnType<typeof setup>, n: number) {
    for (let i = 0; i < n; i += 1) await t.dir(`d${i}`, i === 0 ? null : `d${i - 1}`, i);
  }

  test("作成: 5 階層 OK、6 階層 invalid", async () => {
    const t = setup();
    await chain(t, 5);
    expect(await t.service.assertCanCreateChildDirectory(null)).toEqual({
      ok: true,
      value: { depth: 0 }
    });
    expect(await t.service.assertCanCreateChildDirectory("d3")).toEqual({
      ok: true,
      value: { depth: 4 }
    });
    const r = await t.service.assertCanCreateChildDirectory("d4");
    expect(!r.ok && r.kind).toBe("invalid");
    const missing = await t.service.assertCanCreateChildDirectory("zz");
    expect(!missing.ok && missing.kind).toBe("not_found");
  });

  test("部分木移動: 高さ 2 は depth 1 配下へ OK、depth 2 配下は invalid", async () => {
    const t = setup();
    await t.dir("p0", null, 0);
    await t.dir("p1", "p0", 1);
    await t.dir("p2", "p1", 2);
    await t.dir("s", null, 0);
    await t.dir("s1", "s", 1);
    await t.dir("s2", "s1", 2);
    const ok1 = await t.service.assertCanMoveDirectory("s", "p0");
    expect(ok1.ok && ok1.value.newDepth).toBe(1);
    expect(ok1.ok && ok1.value.depthDelta).toBe(1);
    expect(ok1.ok && ok1.value.descendants.length).toBe(3);
    const okMax = await t.service.assertCanMoveDirectory("s", "p1");
    expect(okMax.ok && okMax.value.newDepth).toBe(2);
    const ng = await t.service.assertCanMoveDirectory("s", "p2");
    expect(!ng.ok && ng.kind).toBe("invalid");
  });

  test("ルートへの移動は depth 0", async () => {
    const t = setup();
    await chain(t, 3);
    const r = await t.service.assertCanMoveDirectory("d2", null);
    expect(r.ok && r.value.newDepth).toBe(0);
    expect(r.ok && r.value.depthDelta).toBe(-2);
  });

  test("自己参照・2 ホップ・3 ホップ循環は invalid", async () => {
    const t = setup();
    await chain(t, 3);
    for (const [id, to] of [
      ["d0", "d0"],
      ["d0", "d1"],
      ["d0", "d2"]
    ] as const) {
      const r = await t.service.assertCanMoveDirectory(id, to);
      expect(!r.ok && r.kind).toBe("invalid");
    }
  });

  test("既定フォルダは移動できない、対象・移動先が無ければ notFound", async () => {
    const t = setup();
    await t.dir("x", null, 0);
    const r = await t.service.assertCanMoveDirectory("dir_default_shared", "x");
    expect(!r.ok && r.kind).toBe("invalid");
    const m1 = await t.service.assertCanMoveDirectory("none", "x");
    expect(!m1.ok && m1.kind).toBe("not_found");
    const m2 = await t.service.assertCanMoveDirectory("x", "none");
    expect(!m2.ok && m2.kind).toBe("not_found");
  });
});
