import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { skills } from "@/server/db/schema";
import { DirectoryRepository } from "@/server/repositories/directory-repository";
import { DirectoryShareRepository } from "@/server/repositories/directory-share-repository";
import { MemberRepository } from "@/server/repositories/member-repository";
import { SkillRepository } from "@/server/repositories/skill-repository";
import { PermissionService } from "@/server/services/permission-service";
import { DEFAULT_DIRECTORY_ID, type DirectoryRole } from "@/shared/schemas/directories";
import { createTestDb, type TestDb } from "@/tests/helpers/test-db";
import { DirectoryService } from "./index";

const OWNER = "owner@example.test";
const ALICE = "alice@example.test";
const BOB = "bob@example.test";
const NOW = "2026-11-01T00:00:00.000Z";
const openDbs: TestDb[] = [];

afterEach(() => {
  for (const d of openDbs.splice(0)) d.close();
});

async function setup() {
  const testDb = createTestDb();
  openDbs.push(testDb);
  const directories = new DirectoryRepository(testDb.db);
  const shares = new DirectoryShareRepository(testDb.db);
  const members = new MemberRepository(testDb.db);
  const skillRepo = new SkillRepository(testDb.db);
  const permissions = new PermissionService({ directories, shares, members, ownerEmails: [OWNER] });
  let serial = 0;
  const service = new DirectoryService({
    directories,
    shares,
    skills: skillRepo,
    members,
    permissions,
    now: () => new Date(NOW),
    newId: () => `gen${++serial}`
  });
  for (const email of [ALICE, BOB]) {
    await members.upsertJoined({ email, joinedAt: NOW, inviteLinkId: null });
  }
  const dir = async (id: string, parentId: string | null, depth: number) => {
    const r = await directories.create({
      id,
      name: id,
      description: "",
      parentId,
      depth,
      createdBy: OWNER,
      createdAt: NOW,
      updatedAt: NOW
    });
    if (!r.ok) throw new Error(r.message);
  };
  const share = async (directoryId: string, principal: string, role: DirectoryRole) => {
    const r = await shares.create({
      id: `sh_${directoryId}_${principal}`,
      directoryId,
      principalType: principal === "*" ? "all_members" : "member",
      principalId: principal,
      role,
      createdBy: OWNER,
      createdAt: NOW,
      updatedAt: NOW
    });
    if (!r.ok) throw new Error(r.message);
    return r.value.id;
  };
  const skill = async (directoryId: string) => {
    await testDb.db
      .insert(skills)
      .values({
        id: "sk1",
        name: "sk",
        title: "t",
        description: "d",
        latestVersion: 1,
        directoryId,
        createdAt: NOW,
        updatedAt: NOW
      })
      .run();
  };
  return { service, directories, shares, dir, share, skill };
}

describe("一覧", () => {
  test("権限のあるフォルダだけを、スキル数つきで返す", async () => {
    const t = await setup();
    await t.dir("a", null, 0);
    await t.dir("b", null, 0);
    await t.share("a", ALICE, "viewer");
    await t.skill("a");
    const r = await t.service.listForMember(ALICE);
    expect(r.ok && r.value.find((d) => d.id === "a")).toMatchObject({
      role: "viewer",
      skillCount: 1
    });
    expect(r.ok && r.value.some((d) => d.id === "b")).toBe(false);
  });

  test("minRole で絞れる", async () => {
    const t = await setup();
    await t.dir("a", null, 0);
    await t.share("a", ALICE, "viewer");
    const r = await t.service.listForMember(ALICE, "editor");
    expect(r.ok && r.value.some((d) => d.id === "a")).toBe(false);
  });
});

describe("個別共有ありフラグ", () => {
  test("個別共有ありのフォルダは manager からは true、viewer からは false", async () => {
    const t = await setup();
    await t.dir("a", null, 0);
    await t.share("a", ALICE, "manager");
    await t.share("a", BOB, "viewer");
    const asManager = await t.service.listForMember(ALICE);
    const asViewer = await t.service.listForMember(BOB);
    expect(asManager.ok && asManager.value.find((d) => d.id === "a")?.hasMemberShares).toBe(true);
    expect(asViewer.ok && asViewer.value.find((d) => d.id === "a")?.hasMemberShares).toBe(false);
  });

  test("全員共有だけのフォルダは manager でも false", async () => {
    const t = await setup();
    await t.dir("a", null, 0);
    await t.share("a", "*", "manager");
    const r = await t.service.listForMember(ALICE);
    expect(r.ok && r.value.find((d) => d.id === "a")?.hasMemberShares).toBe(false);
  });

  test("共有の問い合わせは manager のフォルダ分を 1 回だけ行う", async () => {
    const t = await setup();
    await t.dir("a", null, 0);
    await t.dir("b", null, 0);
    await t.share("a", ALICE, "manager");
    await t.share("b", ALICE, "manager");
    const spy = spyOn(t.shares, "listByDirectoryIds");
    const r = await t.service.listForMember(ALICE);
    expect(r.ok).toBe(true);
    const own = spy.mock.calls.filter(
      ([ids]) => ids.length === 2 && ids.includes("a") && ids.includes("b")
    );
    expect(own.length).toBe(1);
  });

  test("manager のフォルダが無ければ共有を問い合わせない", async () => {
    const t = await setup();
    await t.dir("a", null, 0);
    await t.share("a", BOB, "viewer");
    const spy = spyOn(t.shares, "listByDirectoryIds");
    const r = await t.service.listForMember(BOB);
    expect(r.ok && r.value.find((d) => d.id === "a")?.hasMemberShares).toBe(false);
    expect(spy.mock.calls.filter(([ids]) => ids.includes("a") && ids.length === 1).length).toBe(0);
  });

  test("共有の取得に失敗したら失敗の Result を返す", async () => {
    const t = await setup();
    await t.dir("a", null, 0);
    await t.share("a", ALICE, "manager");
    const original = t.shares.listByDirectoryIds.bind(t.shares);
    spyOn(t.shares, "listByDirectoryIds").mockImplementation(async (ids) =>
      ids.length === 1 && ids[0] === "a"
        ? { ok: false, kind: "upstream", message: "壊れました" }
        : original(ids)
    );
    const r = await t.service.listForMember(ALICE);
    expect(r.ok).toBe(false);
  });
});

describe("作成", () => {
  test("ルート作成は管理者だけ。作成者に manager 共有が付く", async () => {
    const t = await setup();
    const denied = await t.service.create(ALICE, { name: "x", parentId: null });
    expect(!denied.ok && denied.kind).toBe("forbidden");
    const r = await t.service.create(OWNER, { name: "x", parentId: null });
    expect(r.ok && r.value).toMatchObject({ depth: 0, role: "manager", path: "x" });
    const shares = await t.shares.listByDirectoryId("gen1");
    expect(shares.ok && shares.value.map((s) => [s.principalId, s.role])).toEqual([
      [OWNER, "manager"]
    ]);
  });

  test("サブフォルダは親の manager だけ", async () => {
    const t = await setup();
    await t.dir("p", null, 0);
    await t.share("p", ALICE, "editor");
    await t.share("p", BOB, "manager");
    const denied = await t.service.create(ALICE, { name: "c", parentId: "p" });
    expect(!denied.ok && denied.kind).toBe("forbidden");
    const r = await t.service.create(BOB, { name: "c", parentId: "p" });
    expect(r.ok && r.value).toMatchObject({ depth: 1, path: "p/c" });
  });

  test("見えない親は notFound、6 階層目は invalid、同名は conflict", async () => {
    const t = await setup();
    await t.dir("p", null, 0);
    const hidden = await t.service.create(ALICE, { name: "c", parentId: "p" });
    expect(!hidden.ok && hidden.kind).toBe("not_found");
    await t.dir("d1", "p", 1);
    await t.dir("d2", "d1", 2);
    await t.dir("d3", "d2", 3);
    await t.dir("d4", "d3", 4);
    const deep = await t.service.create(OWNER, { name: "z", parentId: "d4" });
    expect(!deep.ok && deep.kind).toBe("invalid");
    const dup = await t.service.create(OWNER, { name: "d1", parentId: "p" });
    expect(!dup.ok && dup.kind).toBe("conflict");
  });
});

describe("更新・移動", () => {
  test("名前変更は manager だけ。editor は forbidden", async () => {
    const t = await setup();
    await t.dir("a", null, 0);
    await t.share("a", ALICE, "editor");
    await t.share("a", BOB, "manager");
    const denied = await t.service.update(ALICE, "a", { name: "n" });
    expect(!denied.ok && denied.kind).toBe("forbidden");
    const r = await t.service.update(BOB, "a", { name: "n", description: "メモ" });
    expect(r.ok && r.value).toMatchObject({ name: "n", description: "メモ" });
  });

  test("部分木を移すと子孫の深さも付け替わる。移動先の manager が必要", async () => {
    const t = await setup();
    await t.dir("r1", null, 0);
    await t.dir("r2", null, 0);
    await t.dir("a", "r1", 1);
    await t.dir("b", "a", 2);
    await t.share("r1", ALICE, "manager");
    const noDest = await t.service.update(ALICE, "a", { parentId: "r2" });
    expect(!noDest.ok && noDest.kind).toBe("not_found");
    await t.share("r2", ALICE, "viewer");
    const viewerDest = await t.service.update(ALICE, "a", { parentId: "r2" });
    expect(!viewerDest.ok && viewerDest.kind).toBe("forbidden");
    const toRoot = await t.service.update(ALICE, "a", { parentId: null });
    expect(!toRoot.ok && toRoot.kind).toBe("forbidden");

    const r = await t.service.update(OWNER, "a", { parentId: "r2" });
    expect(r.ok && r.value.path).toBe("r2/a");
    const b = await t.directories.findById("b");
    expect(b.ok && b.value?.depth).toBe(2);
    const root = await t.service.update(OWNER, "a", { parentId: null });
    expect(root.ok && root.value.depth).toBe(0);
    const b2 = await t.directories.findById("b");
    expect(b2.ok && b2.value?.depth).toBe(1);
  });

  test("移動と改名は 1 回で行い、名前が衝突したら移動も残らない", async () => {
    const t = await setup();
    const mk = async (id: string, name: string, parentId: string | null, depth: number) => {
      const r = await t.directories.create({
        id,
        name,
        description: "",
        parentId,
        depth,
        createdBy: OWNER,
        createdAt: NOW,
        updatedAt: NOW
      });
      if (!r.ok) throw new Error(r.message);
    };
    await mk("P1", "p1", null, 0);
    await mk("P2", "p2", null, 0);
    await mk("X", "a", "P1", 1);
    await mk("Y", "b", "P2", 1);
    await t.share("P1", ALICE, "manager");
    await t.share("P2", ALICE, "manager");

    const r = await t.service.update(ALICE, "X", { parentId: "P2", name: "b" });
    expect(!r.ok && r.kind).toBe("conflict");
    const x = await t.directories.findById("X");
    expect(x.ok && x.value?.parentId).toBe("P1");
    expect(x.ok && x.value?.name).toBe("a");
  });

  test("移動先に同名があっても、改名を伴う移動は通る", async () => {
    const t = await setup();
    const mk = async (id: string, name: string, parentId: string | null, depth: number) => {
      const r = await t.directories.create({
        id,
        name,
        description: "",
        parentId,
        depth,
        createdBy: OWNER,
        createdAt: NOW,
        updatedAt: NOW
      });
      if (!r.ok) throw new Error(r.message);
    };
    await mk("P1", "p1", null, 0);
    await mk("P2", "p2", null, 0);
    await mk("X", "a", "P1", 1);
    await mk("Y", "a", "P2", 1);
    await t.share("P1", ALICE, "manager");
    await t.share("P2", ALICE, "manager");

    const r = await t.service.update(ALICE, "X", { parentId: "P2", name: "c" });
    expect(r.ok && r.value).toMatchObject({ name: "c", parentId: "P2" });
  });

  test("循環・既定フォルダ・深さ超過は invalid", async () => {
    const t = await setup();
    await t.dir("a", null, 0);
    await t.dir("b", "a", 1);
    await t.dir("c", "b", 2);
    const cycle = await t.service.update(OWNER, "a", { parentId: "c" });
    expect(!cycle.ok && cycle.kind).toBe("invalid");
    const self = await t.service.update(OWNER, "a", { parentId: "a" });
    expect(!self.ok && self.kind).toBe("invalid");
    await t.dir("x", null, 0);
    await t.dir("x1", "x", 1);
    await t.dir("x2", "x1", 2);
    const deep = await t.service.update(OWNER, "a", { parentId: "x2" });
    expect(!deep.ok && deep.kind).toBe("invalid");
    const def = await t.service.update(OWNER, DEFAULT_DIRECTORY_ID, { parentId: "x" });
    expect(!def.ok && def.kind).toBe("invalid");
  });
});

describe("削除", () => {
  test("manager だけが空のフォルダを消せる", async () => {
    const t = await setup();
    await t.dir("a", null, 0);
    await t.share("a", ALICE, "editor");
    await t.share("a", BOB, "manager");
    const denied = await t.service.destroy(ALICE, "a");
    expect(!denied.ok && denied.kind).toBe("forbidden");
    expect((await t.service.destroy(BOB, "a")).ok).toBe(true);
    const gone = await t.directories.findById("a");
    expect(gone.ok && gone.value).toBeNull();
  });

  test("子フォルダやスキルが残ると conflict", async () => {
    const t = await setup();
    await t.dir("a", null, 0);
    await t.dir("b", "a", 1);
    const withChild = await t.service.destroy(OWNER, "a");
    expect(!withChild.ok && withChild.kind).toBe("conflict");
    await t.dir("c", null, 0);
    await t.skill("c");
    const withSkill = await t.service.destroy(OWNER, "c");
    expect(!withSkill.ok && withSkill.kind).toBe("conflict");
  });

  test("既定フォルダは管理者でも forbidden", async () => {
    const t = await setup();
    const r = await t.service.destroy(OWNER, DEFAULT_DIRECTORY_ID);
    expect(!r.ok && r.kind).toBe("forbidden");
  });
});

describe("共有", () => {
  test("一覧は直接共有と、閲覧できる先祖からの継承共有を返す", async () => {
    const t = await setup();
    await t.dir("p", null, 0);
    await t.dir("c", "p", 1);
    await t.dir("g", "c", 2);
    await t.share("p", BOB, "viewer");
    await t.share("c", ALICE, "manager");
    await t.share("g", BOB, "editor");
    const r = await t.service.listShares(ALICE, "g");
    expect(r.ok && r.value.direct.map((s) => s.principalId)).toEqual([BOB]);
    expect(r.ok && r.value.inherited).toEqual([
      {
        sourceDirectoryId: "c",
        sourceDirectoryName: "c",
        sourceDirectoryPath: "c",
        principalType: "member",
        principalId: ALICE,
        role: "manager"
      }
    ]);
    expect(JSON.stringify(r.ok && r.value.inherited)).not.toContain(BOB);
  });

  test("先祖の閲覧権があるメンバーと管理者には先祖の共有も全部返る", async () => {
    const t = await setup();
    await t.dir("p", null, 0);
    await t.dir("c", "p", 1);
    await t.dir("g", "c", 2);
    await t.share("p", BOB, "viewer");
    await t.share("p", ALICE, "viewer");
    await t.share("c", ALICE, "manager");
    for (const who of [ALICE, OWNER]) {
      const r = await t.service.listShares(who, "g");
      expect(r.ok && r.value.inherited.map((s) => s.sourceDirectoryId)).toEqual(["p", "p", "c"]);
      expect(r.ok && r.value.inherited.at(-1)?.sourceDirectoryPath).toBe("p/c");
    }
  });

  test("viewer・editor は共有を見られない、見えない人は notFound", async () => {
    const t = await setup();
    await t.dir("a", null, 0);
    await t.share("a", ALICE, "editor");
    const editor = await t.service.listShares(ALICE, "a");
    expect(!editor.ok && editor.kind).toBe("forbidden");
    const none = await t.service.listShares(BOB, "a");
    expect(!none.ok && none.kind).toBe("not_found");
    const create = await t.service.createShare(ALICE, "a", {
      principalType: "all_members",
      principalId: "*",
      role: "viewer"
    });
    expect(!create.ok && create.kind).toBe("forbidden");
  });

  test("作成: メンバー存在確認・全員宛は * 固定・重複は conflict", async () => {
    const t = await setup();
    await t.dir("a", null, 0);
    const unknown = await t.service.createShare(OWNER, "a", {
      principalType: "member",
      principalId: "nobody@example.test",
      role: "viewer"
    });
    expect(!unknown.ok && unknown.kind).toBe("not_found");
    const r = await t.service.createShare(OWNER, "a", {
      principalType: "member",
      principalId: "ALICE@example.test",
      role: "editor"
    });
    expect(r.ok && r.value).toMatchObject({ principalId: ALICE, role: "editor" });
    const dup = await t.service.createShare(OWNER, "a", {
      principalType: "member",
      principalId: ALICE,
      role: "viewer"
    });
    expect(!dup.ok && dup.kind).toBe("conflict");
    const all = await t.service.createShare(OWNER, "a", {
      principalType: "all_members",
      principalId: "ignored",
      role: "viewer"
    });
    expect(all.ok && all.value.principalId).toBe("*");
  });

  test("更新・削除: 別フォルダの shareId は notFound（IDOR 防止）", async () => {
    const t = await setup();
    await t.dir("a", null, 0);
    await t.dir("b", null, 0);
    await t.share("a", BOB, "manager");
    const other = await t.share("b", ALICE, "viewer");
    const upd = await t.service.updateShare(BOB, "a", other, { role: "manager" });
    expect(!upd.ok && upd.kind).toBe("not_found");
    const del = await t.service.deleteShare(BOB, "a", other);
    expect(!del.ok && del.kind).toBe("not_found");
    const still = await t.shares.findById(other);
    expect(still.ok && still.value?.role).toBe("viewer");
  });

  test("manager は自分のフォルダの共有を更新・削除できる", async () => {
    const t = await setup();
    await t.dir("a", null, 0);
    await t.share("a", BOB, "manager");
    const id = await t.share("a", ALICE, "viewer");
    const upd = await t.service.updateShare(BOB, "a", id, { role: "editor" });
    expect(upd.ok && upd.value.role).toBe("editor");
    expect((await t.service.deleteShare(BOB, "a", id)).ok).toBe(true);
    const gone = await t.shares.findById(id);
    expect(gone.ok && gone.value).toBeNull();
  });
});
