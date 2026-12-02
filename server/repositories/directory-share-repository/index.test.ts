import { afterEach, describe, expect, test } from "bun:test";
import { DirectoryRepository } from "@/server/repositories/directory-repository";
import { DEFAULT_DIRECTORY_ID } from "@/shared/schemas/directories";
import { createTestDb, type TestDb } from "@/tests/helpers/test-db";
import { DirectoryShareRepository, type NewDirectoryShare } from "./index";

const NOW = "2026-11-01T00:00:00.000Z";
const openDbs: TestDb[] = [];

function setup() {
  const testDb = createTestDb();
  openDbs.push(testDb);
  return {
    directories: new DirectoryRepository(testDb.db),
    repository: new DirectoryShareRepository(testDb.db)
  };
}

function share(
  id: string,
  directoryId: string,
  principalId: string,
  overrides: Partial<NewDirectoryShare> = {}
): NewDirectoryShare {
  return {
    id,
    directoryId,
    principalType: "member",
    principalId,
    role: "viewer",
    createdBy: "owner@example.com",
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides
  };
}

async function makeDirectory(directories: DirectoryRepository, id: string) {
  const created = await directories.create({
    id,
    name: id,
    description: "",
    parentId: null,
    depth: 0,
    createdBy: "owner@example.com",
    createdAt: NOW,
    updatedAt: NOW
  });
  expect(created.ok).toBe(true);
}

describe("DirectoryShareRepository", () => {
  afterEach(() => {
    while (openDbs.length > 0) openDbs.pop()?.close();
  });

  test("listForMember はメールの大文字小文字を無視し、全メンバー宛も返す", async () => {
    const { directories, repository } = setup();
    await makeDirectory(directories, "d1");
    await makeDirectory(directories, "d2");
    await repository.create(share("s1", "d1", "alice@example.com"));
    await repository.create(share("s2", "d2", "bob@example.com"));

    const result = await repository.listForMember("Alice@Example.com");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const ids = result.value.map((row) => row.id).sort();
    expect(ids).toEqual(["s1", "share_default_all_members"]);
  });

  test("同じ相手への重複は conflict、存在しないフォルダは invalid", async () => {
    const { directories, repository } = setup();
    await makeDirectory(directories, "d1");
    expect((await repository.create(share("s1", "d1", "alice@example.com"))).ok).toBe(true);

    const dup = await repository.create(share("s2", "d1", "alice@example.com"));
    expect(!dup.ok && dup.kind).toBe("conflict");

    const missing = await repository.create(share("s3", "nope", "alice@example.com"));
    expect(!missing.ok && missing.kind).toBe("invalid");
  });

  test("deleteByMemberEmailStatement は対象メンバーの共有だけを消す", async () => {
    const { directories, repository } = setup();
    await makeDirectory(directories, "d1");
    await repository.create(share("s1", "d1", "alice@example.com"));
    await repository.create(share("s2", "d1", "bob@example.com"));

    await repository.deleteByMemberEmailStatement("ALICE@example.com").execute();

    const list = await repository.listByDirectoryIds(["d1", DEFAULT_DIRECTORY_ID]);
    expect(list.ok && list.value.map((row) => row.id).sort()).toEqual([
      "s2",
      "share_default_all_members"
    ]);
  });

  test("親フォルダを削除すると共有も消える", async () => {
    const { directories, repository } = setup();
    await makeDirectory(directories, "d1");
    await repository.create(share("s1", "d1", "alice@example.com"));

    const removed = await directories.deleteById("d1");
    expect(removed.ok && removed.value).toBe(true);
    const found = await repository.findById("s1");
    expect(found.ok && found.value).toBeNull();
  });

  test("検索・ロール更新・削除ができる", async () => {
    const { directories, repository } = setup();
    await makeDirectory(directories, "d1");
    await repository.create(share("s1", "d1", "alice@example.com"));

    const found = await repository.findByDirectoryAndPrincipal("d1", "member", "alice@example.com");
    expect(found.ok && found.value?.id).toBe("s1");

    const updated = await repository.updateRole("s1", { role: "manager", updatedAt: "2026-11-03" });
    expect(updated.ok && updated.value?.role).toBe("manager");
    const none = await repository.updateRole("zzz", { role: "editor", updatedAt: NOW });
    expect(none.ok && none.value).toBeNull();

    const listed = await repository.listByDirectoryId("d1");
    expect(listed.ok && listed.value.length).toBe(1);

    const del = await repository.deleteById("s1");
    expect(del.ok && del.value).toBe(true);
    const again = await repository.deleteById("s1");
    expect(again.ok && again.value).toBe(false);
  });

  test("listByDirectoryIds は 100 件を超えても全部返す", async () => {
    const { directories, repository } = setup();
    const ids: string[] = [];
    for (let i = 0; i < 105; i += 1) {
      const id = `d${String(i).padStart(3, "0")}`;
      ids.push(id);
      await makeDirectory(directories, id);
      await repository.create(share(`s${id}`, id, "alice@example.com"));
    }
    const result = await repository.listByDirectoryIds(ids);
    expect(result.ok && result.value.length).toBe(105);
  });
});
