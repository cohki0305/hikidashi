import { afterEach, describe, expect, test } from "bun:test";
import type { SkillDb } from "@/server/db";
import { directories, skills } from "@/server/db/schema";
import { DEFAULT_DIRECTORY_ID } from "@/shared/schemas/directories";
import { createTestDb, type TestDb } from "@/tests/helpers/test-db";
import { SkillRepository } from "./index";

const openDbs: TestDb[] = [];

function setup(): { db: SkillDb; repository: SkillRepository } {
  const testDb = createTestDb();
  openDbs.push(testDb);
  return { db: testDb.db, repository: new SkillRepository(testDb.db) };
}

function insertDirectory(db: SkillDb, id: string) {
  return db.insert(directories).values({
    id,
    name: id,
    parentId: null,
    depth: 0,
    createdBy: "owner@example.com",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z"
  });
}

function insertSkill(
  db: SkillDb,
  id: string,
  name: string,
  updatedAt: string,
  directoryId?: string
) {
  return db.insert(skills).values({
    ...(directoryId === undefined ? {} : { directoryId }),
    id,
    name,
    title: `${name} の見出し`,
    description: `${name} の説明`,
    latestVersion: 1,
    createdAt: updatedAt,
    updatedAt
  });
}

describe("SkillRepository", () => {
  afterEach(() => {
    while (openDbs.length > 0) openDbs.pop()?.close();
  });

  test("updated_at の新しい順に返す", async () => {
    const { db, repository } = setup();
    await insertSkill(db, "skill-1", "alpha", "2026-01-01T00:00:00.000Z").run();
    await insertSkill(db, "skill-2", "beta", "2026-03-01T00:00:00.000Z").run();
    await insertSkill(db, "skill-3", "gamma", "2026-02-01T00:00:00.000Z").run();

    const result = await repository.list();

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.map((skill) => skill.name)).toEqual(["beta", "gamma", "alpha"]);
  });

  test("名前で 1 件を引き、無ければ null", async () => {
    const { db, repository } = setup();
    await insertSkill(db, "skill-1", "alpha", "2026-01-01T00:00:00.000Z").run();

    const found = await repository.findByName("alpha");
    expect(found.ok).toBe(true);
    if (!found.ok) return;
    expect(found.value).toMatchObject({ id: "skill-1", name: "alpha", latestVersion: 1 });

    const missing = await repository.findByName("missing");
    expect(missing).toEqual({ ok: true, value: null });
  });

  test("複数の名前をまとめて引き、無い名前は含めない", async () => {
    const { db, repository } = setup();
    await insertSkill(db, "skill-1", "alpha", "2026-01-01T00:00:00.000Z").run();
    await insertSkill(db, "skill-2", "beta", "2026-02-01T00:00:00.000Z").run();

    const result = await repository.findByNames(["alpha", "beta", "missing"]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.map((skill) => skill.name).sort()).toEqual(["alpha", "beta"]);
    expect(await repository.findByNames([])).toEqual({ ok: true, value: [] });
  });

  test("insertStatement は directoryId を省くと既定ディレクトリに入れる", async () => {
    const { db, repository } = setup();
    await insertDirectory(db, "dir-a").run();
    const base = {
      title: "見出し",
      description: "説明",
      latestVersion: 1,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z"
    };
    await repository.insertStatement({ id: "s1", name: "one", ...base }).execute();
    await repository
      .insertStatement({ id: "s2", name: "two", ...base, directoryId: "dir-a" })
      .execute();

    expect((await repository.findByName("one")).ok).toBe(true);
    const one = await repository.findByName("one");
    const two = await repository.findByName("two");
    expect(one.ok && one.value?.directoryId).toBe(DEFAULT_DIRECTORY_ID);
    expect(two.ok && two.value?.directoryId).toBe("dir-a");
  });

  test("105 ディレクトリに跨るスキルを全体で updated_at の新しい順に返す", async () => {
    const { db, repository } = setup();
    const ids: string[] = [];
    for (let i = 0; i < 105; i++) {
      const dirId = `dir-${String(i).padStart(3, "0")}`;
      ids.push(dirId);
      await insertDirectory(db, dirId).run();
      // 後ろのインデックスほど新しくする（第 2 チャンクが第 1 チャンクより新しい）。
      // dir-010 と dir-102 はチャンクをまたぐ同時刻にして、名前の昇順で並ぶことを確かめる。
      const tick = i === 102 ? 10 : i;
      const updatedAt = new Date(Date.UTC(2026, 0, 1) + tick * 1000).toISOString();
      await insertSkill(db, `s-${i}`, `skill-${i}`, updatedAt, dirId).run();
    }

    const result = await repository.listByDirectoryIds(ids);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toHaveLength(105);
    // 新しい順（skill-104 → …）。同時刻の skill-10 と skill-102 は名前の昇順。
    const expected = Array.from({ length: 105 }, (_, i) => ({
      name: `skill-${i}`,
      tick: i === 102 ? 10 : i
    }))
      .sort((a, b) => b.tick - a.tick || a.name.localeCompare(b.name))
      .map((x) => x.name);
    expect(result.value.map((row) => row.name)).toEqual(expected);
    expect(expected[0]).toBe("skill-104");
    expect(expected.at(-1)).toBe("skill-0");
    const pairAt = expected.indexOf("skill-10");
    expect(expected.slice(pairAt, pairAt + 2)).toEqual(["skill-10", "skill-102"]);
    expect(await repository.listByDirectoryIds([])).toEqual({ ok: true, value: [] });
  });

  test("ディレクトリごとのスキル数を数える", async () => {
    const { db, repository } = setup();
    await insertDirectory(db, "dir-a").run();
    await insertSkill(db, "s1", "one", "2026-01-01T00:00:00.000Z", "dir-a").run();
    await insertSkill(db, "s2", "two", "2026-01-01T00:00:00.000Z", "dir-a").run();
    await insertSkill(db, "s3", "three", "2026-01-01T00:00:00.000Z").run();

    expect(await repository.countByDirectoryId("dir-a")).toEqual({ ok: true, value: 2 });
    expect(await repository.countByDirectoryId("none")).toEqual({ ok: true, value: 0 });
    const grouped = await repository.countGroupedByDirectory();
    expect(grouped.ok).toBe(true);
    if (!grouped.ok) return;
    expect(grouped.value.get("dir-a")).toBe(2);
    expect(grouped.value.get(DEFAULT_DIRECTORY_ID)).toBe(1);
  });

  test("updateDirectoryId は移動できと、不存在のスキルは false", async () => {
    const { db, repository } = setup();
    await insertDirectory(db, "dir-a").run();
    await insertSkill(db, "s1", "one", "2026-01-01T00:00:00.000Z").run();

    const moved = await repository.updateDirectoryId("s1", {
      directoryId: "dir-a",
      updatedAt: "2026-02-01T00:00:00.000Z"
    });
    expect(moved).toEqual({ ok: true, value: true });
    const row = await repository.findByName("one");
    expect(row.ok && row.value).toMatchObject({
      directoryId: "dir-a",
      updatedAt: "2026-02-01T00:00:00.000Z"
    });

    expect(
      await repository.updateDirectoryId("missing", {
        directoryId: "dir-a",
        updatedAt: "2026-02-01T00:00:00.000Z"
      })
    ).toEqual({ ok: true, value: false });
  });

  test("存在しない directoryId への移動は拒否される", async () => {
    const { db, repository } = setup();
    await insertSkill(db, "s1", "one", "2026-01-01T00:00:00.000Z").run();

    const moved = await repository.updateDirectoryId("s1", {
      directoryId: "nope",
      updatedAt: "2026-02-01T00:00:00.000Z"
    });
    expect(moved.ok).toBe(false);
    const row = await repository.findByName("one");
    expect(row.ok && row.value?.directoryId).toBe(DEFAULT_DIRECTORY_ID);
  });

  test("deleteById は行を消し、不存在なら false", async () => {
    const { db, repository } = setup();
    await insertSkill(db, "s1", "one", "2026-01-01T00:00:00.000Z").run();

    expect(await repository.deleteById("s1")).toEqual({ ok: true, value: true });
    const row = await repository.findByName("one");
    expect(row.ok && row.value).toBeNull();
    expect(await repository.deleteById("s1")).toEqual({ ok: true, value: false });
  });
});
