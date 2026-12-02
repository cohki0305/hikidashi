import { afterEach, describe, expect, test } from "bun:test";
import type { SkillDb } from "@/server/db";
import { DirectoryShareRepository } from "@/server/repositories/directory-share-repository";
import { SkillRepository } from "@/server/repositories/skill-repository";
import { UploadRepository } from "@/server/repositories/upload-repository";
import { createTestDb, type TestDb } from "@/tests/helpers/test-db";
import { DirectoryRepository, type NewDirectory } from "./index";

const NOW = "2026-11-01T00:00:00.000Z";
const LATER = "2026-11-02T00:00:00.000Z";
const openDbs: TestDb[] = [];

function setup(): { db: SkillDb; repository: DirectoryRepository } {
  const testDb = createTestDb();
  openDbs.push(testDb);
  return { db: testDb.db, repository: new DirectoryRepository(testDb.db) };
}

function dir(id: string, name: string, parentId: string | null, depth: number): NewDirectory {
  return {
    id,
    name,
    description: "",
    parentId,
    depth,
    createdBy: "owner@example.com",
    createdAt: NOW,
    updatedAt: NOW
  };
}

/** d0 > d1 > d2 > d3 > d4 の 5 階層を作る。 */
async function seedChain(repository: DirectoryRepository) {
  let parent: string | null = null;
  for (let depth = 0; depth < 5; depth += 1) {
    const id = `d${depth}`;
    const created = await repository.create(dir(id, `階層${depth}`, parent, depth));
    expect(created.ok).toBe(true);
    parent = id;
  }
}

describe("DirectoryRepository", () => {
  afterEach(() => {
    while (openDbs.length > 0) openDbs.pop()?.close();
  });

  test("既定のフォルダを引け、一覧は浅い順・名前順になる", async () => {
    const { repository } = setup();
    await repository.create(dir("b", "bravo", null, 0));
    await repository.create(dir("a", "Alpha", null, 0));
    await repository.create(dir("c", "child", "a", 1));

    const def = await repository.findDefault();
    expect(def.ok && def.value?.id).toBe("dir_default_shared");
    const all = await repository.listAll();
    expect(all.ok && all.value.map((d) => d.id)).toEqual(["a", "b", "dir_default_shared", "c"]);
  });

  test("5 階層で祖先と子孫をたどれる", async () => {
    const { repository } = setup();
    await seedChain(repository);

    const ancestors = await repository.findAncestors("d4");
    expect(ancestors.ok && ancestors.value.map((d) => d.id)).toEqual(["d0", "d1", "d2", "d3"]);
    const none = await repository.findAncestors("d0");
    expect(none.ok && none.value).toEqual([]);
    const descendants = await repository.findDescendants("d1");
    expect(descendants.ok && descendants.value.map((d) => d.id)).toEqual(["d1", "d2", "d3", "d4"]);
    expect(await repository.hasChildren("d3")).toEqual({ ok: true, value: true });
    expect(await repository.hasChildren("d4")).toEqual({ ok: true, value: false });
  });

  test("6 階層目は作れない", async () => {
    const { repository } = setup();
    await seedChain(repository);

    const result = await repository.create(dir("d5", "6階層目", "d4", 5));
    expect(!result.ok && result.kind).toBe("invalid");
  });

  test("同じ階層に大文字小文字だけ違う名前は作れない", async () => {
    const { repository } = setup();
    await repository.create(dir("a", "Design", null, 0));

    const root = await repository.create(dir("b", "design", null, 0));
    expect(!root.ok && root.kind).toBe("conflict");
    await repository.create(dir("p", "親", null, 0));
    await repository.create(dir("c1", "Notes", "p", 1));
    const child = await repository.create(dir("c2", "NOTES", "p", 1));
    expect(!child.ok && child.kind).toBe("conflict");

    await repository.create(dir("x", "other", null, 0));
    const renamed = await repository.updateMetadata("x", { name: "DESIGN", updatedAt: LATER });
    expect(!renamed.ok && renamed.kind).toBe("conflict");
  });

  test("名前と説明を更新できる", async () => {
    const { repository } = setup();
    await repository.create(dir("a", "Alpha", null, 0));

    const updated = await repository.updateMetadata("a", {
      name: "Beta",
      description: "説明",
      updatedAt: LATER
    });
    expect(updated.ok && updated.value?.name).toBe("Beta");
    expect(updated.ok && updated.value?.updatedAt).toBe(LATER);
    const missing = await repository.updateMetadata("zzz", { name: "X", updatedAt: LATER });
    expect(missing).toEqual({ ok: true, value: null });
  });

  test("子フォルダが残っているものは削除できない", async () => {
    const { repository } = setup();
    await repository.create(dir("a", "親", null, 0));
    await repository.create(dir("b", "子", "a", 1));

    const blocked = await repository.deleteById("a");
    expect(!blocked.ok && blocked.kind).toBe("conflict");
    expect(await repository.deleteById("b")).toEqual({ ok: true, value: true });
    expect(await repository.deleteById("a")).toEqual({ ok: true, value: true });
    expect(await repository.deleteById("a")).toEqual({ ok: true, value: false });
  });

  test("既定のフォルダは削除できない", async () => {
    const { repository } = setup();

    const result = await repository.deleteById("dir_default_shared");
    expect(!result.ok && result.kind).toBe("conflict");
    expect((await repository.findDefault()).ok).toBe(true);
  });

  test("部分木をまとめて移動できる", async () => {
    const { repository } = setup();
    await repository.create(dir("a", "A", null, 0));
    await repository.create(dir("b", "B", null, 0));
    await repository.create(dir("a1", "A1", "a", 1));
    await repository.create(dir("a2", "A2", "a1", 2));

    // a を b の下へ。a は depth 1、a1 は 2、a2 は 3 になる。
    const committed = await repository.commit([
      repository.updateParentAndDepthStatement("a", { parentId: "b", depth: 1, updatedAt: LATER }),
      repository.updateDepthStatement("a1", { depth: 2, updatedAt: LATER }),
      repository.updateDepthStatement("a2", { depth: 3, updatedAt: LATER })
    ]);

    expect(committed.ok).toBe(true);
    const moved = await repository.findDescendants("b");
    expect(moved.ok && moved.value.map((d) => [d.id, d.depth])).toEqual([
      ["b", 0],
      ["a", 1],
      ["a1", 2],
      ["a2", 3]
    ]);
  });

  test("部分木の移動が途中で失敗したら先頭のフォルダも元に戻る", async () => {
    const { repository } = setup();
    await repository.create(dir("a", "A", null, 0));
    await repository.create(dir("b", "B", null, 0));
    await repository.create(dir("a1", "A1", "a", 1));
    await repository.create(dir("a2", "A2", "a1", 2));

    // a2 の depth を誤った値にして途中で失敗させる。
    const committed = await repository.commit([
      repository.updateParentAndDepthStatement("a", { parentId: "b", depth: 1, updatedAt: LATER }),
      repository.updateDepthStatement("a1", { depth: 2, updatedAt: LATER }),
      repository.updateDepthStatement("a2", { depth: 9, updatedAt: LATER })
    ]);

    expect(!committed.ok && committed.kind).toBe("invalid");
    const a = await repository.findById("a");
    expect(a.ok && [a.value?.parentId, a.value?.depth, a.value?.updatedAt]).toEqual([null, 0, NOW]);
    const a1 = await repository.findById("a1");
    expect(a1.ok && a1.value?.depth).toBe(1);
  });

  test("自分の子孫の下へ移そうとすると循環として拒否され、元に戻る", async () => {
    const { repository } = setup();
    await repository.create(dir("a", "A", null, 0));
    await repository.create(dir("a1", "A1", "a", 1));

    const committed = await repository.commit([
      repository.updateParentAndDepthStatement("a", { parentId: "a1", depth: 2, updatedAt: LATER })
    ]);

    expect(!committed.ok && committed.kind).toBe("invalid");
    const a = await repository.findById("a");
    expect(a.ok && a.value?.parentId).toBeNull();
  });

  test("移動先に同じ名前があると conflict になり、全件元に戻る", async () => {
    const { repository } = setup();
    await repository.create(dir("a", "Same", null, 0));
    await repository.create(dir("b", "B", null, 0));
    await repository.create(dir("b1", "same", "b", 1));
    await repository.create(dir("a1", "A1", "a", 1));

    const committed = await repository.commit([
      repository.updateDepthStatement("a1", { depth: 1, updatedAt: LATER }),
      repository.updateParentAndDepthStatement("a", { parentId: "b", depth: 1, updatedAt: LATER })
    ]);

    expect(!committed.ok && committed.kind).toBe("conflict");
    const a1 = await repository.findById("a1");
    expect(a1.ok && a1.value?.updatedAt).toBe(NOW);
  });

  test("createStatement を commit にまとめられる", async () => {
    const { repository } = setup();

    const committed = await repository.commit([
      repository.createStatement(dir("a", "A", null, 0)),
      repository.createStatement(dir("a1", "A1", "a", 1))
    ]);

    expect(committed.ok).toBe(true);
    expect((await repository.findById("a1")).ok).toBe(true);
  });

  test("スキルが残っているフォルダは削除できない", async () => {
    const { db, repository } = setup();
    await repository.create(dir("x", "X", null, 0));
    const skills = new SkillRepository(db);
    await skills
      .insertStatement({
        id: "s1",
        name: "a",
        title: "A",
        description: "d",
        latestVersion: 1,
        createdAt: NOW,
        updatedAt: NOW,
        directoryId: "x"
      })
      .execute();

    const blocked = await repository.deleteById("x");
    expect(!blocked.ok && blocked.kind).toBe("conflict");
    const skill = await skills.findByName("a");
    expect(skill.ok && skill.value?.directoryId).toBe("x");
  });

  test("uploads が参照しているだけのフォルダは削除でき、参照は NULL になる", async () => {
    const { db, repository } = setup();
    await repository.create(dir("y", "Y", null, 0));
    const uploads = new UploadRepository(db);
    await uploads.insertPending({
      id: "u1",
      r2Key: "k",
      createdBy: "owner@example.com",
      expiresAt: NOW,
      createdAt: NOW,
      targetDirectoryId: "y"
    });

    expect(await repository.deleteById("y")).toEqual({ ok: true, value: true });
    const upload = await uploads.findById("u1");
    expect(upload.ok && upload.value?.targetDirectoryId).toBeNull();
  });

  test("スキルと uploads の両方が紐づくフォルダは conflict で、何も変わらない", async () => {
    const { db, repository } = setup();
    await repository.create(dir("z", "Z", null, 0));
    const skills = new SkillRepository(db);
    await skills
      .insertStatement({
        id: "s2",
        name: "b",
        title: "B",
        description: "d",
        latestVersion: 1,
        createdAt: NOW,
        updatedAt: NOW,
        directoryId: "z"
      })
      .execute();
    const uploads = new UploadRepository(db);
    await uploads.insertPending({
      id: "u2",
      r2Key: "k2",
      createdBy: "owner@example.com",
      expiresAt: NOW,
      createdAt: NOW,
      targetDirectoryId: "z"
    });

    const blocked = await repository.deleteById("z");
    expect(!blocked.ok && blocked.kind).toBe("conflict");
    const folder = await repository.findById("z");
    expect(folder.ok && folder.value?.id).toBe("z");
    const skill = await skills.findByName("b");
    expect(skill.ok && skill.value?.directoryId).toBe("z");
    const upload = await uploads.findById("u2");
    expect(upload.ok && upload.value?.targetDirectoryId).toBe("z");
  });

  test("共有設定だけが付いた空フォルダは削除でき、そのフォルダの共有だけが消える", async () => {
    const { db, repository } = setup();
    await repository.create(dir("p", "P", null, 0));
    await repository.create(dir("q", "Q", null, 0));
    const shares = new DirectoryShareRepository(db);
    for (const [id, directoryId] of [
      ["share_p", "p"],
      ["share_q", "q"]
    ] as const) {
      const created = await shares.create({
        id,
        directoryId,
        principalType: "member",
        principalId: "alice@example.com",
        role: "viewer",
        createdBy: "owner@example.com",
        createdAt: NOW,
        updatedAt: NOW
      });
      expect(created.ok).toBe(true);
    }

    expect(await repository.deleteById("p")).toEqual({ ok: true, value: true });
    const removed = await shares.findById("share_p");
    expect(removed.ok && removed.value).toBeNull();
    const kept = await shares.findById("share_q");
    expect(kept.ok && kept.value?.directoryId).toBe("q");
  });
});
