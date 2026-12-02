import { Database } from "bun:sqlite";
import { afterEach, describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { directories, members, skillFiles, skills, skillVersions } from "@/server/db/schema";
import { createTestDb } from "./test-db";

const NOW = "2026-01-01T00:00:00.000Z";

const MIGRATIONS = join(import.meta.dir, "../../drizzle");
const migrationFiles = () =>
  readdirSync(MIGRATIONS)
    .filter((name) => name.endsWith(".sql"))
    .sort();
const openSqlites: Database[] = [];

const openDbs: ReturnType<typeof createTestDb>[] = [];

function setup() {
  const testDb = createTestDb();
  openDbs.push(testDb);
  return testDb;
}

function insertSkill(db: ReturnType<typeof createTestDb>["db"], id: string, name: string) {
  return db.insert(skills).values({
    id,
    name,
    title: "見本のスキル",
    description: "説明",
    latestVersion: 1,
    createdAt: NOW,
    updatedAt: NOW
  });
}

function insertSkillRun(db: ReturnType<typeof createTestDb>["db"], id: string, name: string) {
  insertSkill(db, id, name).run();
}

describe("createTestDb", () => {
  afterEach(() => {
    while (openDbs.length > 0) openDbs.pop()?.close();
    while (openSqlites.length > 0) openSqlites.pop()?.close();
  });

  test("マイグレーションを流すと 13 個のテーブルがある", () => {
    const { sqlite } = setup();
    const tables = sqlite
      .query("select name from sqlite_master where type = 'table' and name not like 'sqlite_%'")
      .all()
      .map((row) => (row as { name: string }).name)
      .sort();
    expect(tables).toEqual([
      "directories",
      "directory_shares",
      "invite_links",
      "members",
      "oauth_access_tokens",
      "oauth_clients",
      "oauth_grants",
      "oauth_requests",
      "oauth_used_refresh_tokens",
      "skill_files",
      "skill_versions",
      "skills",
      "uploads"
    ]);
  });

  test("skills.name は重複できない", () => {
    const { db } = setup();
    insertSkillRun(db, "skill-1", "same-name");
    expect(() => insertSkillRun(db, "skill-2", "same-name")).toThrow();
  });

  test("skill_versions の (skill_id, version) は重複できない", () => {
    const { db } = setup();
    insertSkillRun(db, "skill-1", "alpha");
    const version = (id: string) => ({
      id,
      skillId: "skill-1",
      version: 1,
      fingerprint: "fingerprint",
      sizeBytes: 10,
      fileCount: 1,
      publishedBy: "dev@example.com",
      r2Key: `versions/skill-1/${id}.zip`,
      createdAt: NOW
    });
    db.insert(skillVersions).values(version("version-1")).run();
    expect(() => db.insert(skillVersions).values(version("version-2")).run()).toThrow();
  });

  test("skills を消すと版とファイルも消える", async () => {
    const { db } = setup();
    insertSkillRun(db, "skill-1", "alpha");
    db.insert(skillVersions)
      .values({
        id: "version-1",
        skillId: "skill-1",
        version: 1,
        fingerprint: "fingerprint",
        sizeBytes: 10,
        fileCount: 1,
        publishedBy: "dev@example.com",
        r2Key: "versions/skill-1/1.zip",
        createdAt: NOW
      })
      .run();
    db.insert(skillFiles)
      .values({
        versionId: "version-1",
        path: "SKILL.md",
        sizeBytes: 10,
        isText: true,
        zipOffset: 0
      })
      .run();

    db.delete(skills).run();

    expect(db.select().from(skillVersions).all()).toEqual([]);
    expect(db.select().from(skillFiles).all()).toEqual([]);
  });

  test("既定ディレクトリと全メンバー共有があり、必須トリガー 7 本が残っている", () => {
    const { sqlite } = setup();
    expect(sqlite.query("select id, name, is_default from directories").all()).toEqual([
      { id: "dir_default_shared", name: "チーム共有", is_default: 1 }
    ]);
    expect(
      sqlite
        .query("select directory_id, principal_type, principal_id, role from directory_shares")
        .all()
    ).toEqual([
      {
        directory_id: "dir_default_shared",
        principal_type: "all_members",
        principal_id: "*",
        role: "editor"
      }
    ]);
    const triggers = sqlite
      .query("select name from sqlite_master where type = 'trigger'")
      .all()
      .map((row) => (row as { name: string }).name)
      .sort();
    expect(triggers).toEqual([
      "directories_depth_insert",
      "directories_parent_depth_update",
      "directories_protect_default_delete",
      "directories_protect_default_update",
      "skills_directory_id_default_insert",
      "skills_directory_id_not_null_update",
      "uploads_expire_on_directory_delete"
    ]);
  });

  test("0003 まで適用済みの既存データを、外部キー有効・トランザクション内の 0004 で 1 件も失わず移行する", () => {
    const sqlite = new Database(":memory:");
    openSqlites.push(sqlite);
    sqlite.exec("PRAGMA foreign_keys = ON");
    for (const file of migrationFiles()) {
      if (file < "0004_") sqlite.exec(readFileSync(join(MIGRATIONS, file), "utf8"));
    }
    sqlite.exec(`
      insert into skills (id, name, title, description, latest_version, created_at, updated_at)
        values ('s1', 'alpha', 'A', 'd', 1, '${NOW}', '${NOW}'), ('s2', 'beta', 'B', 'd', 1, '${NOW}', '${NOW}');
      insert into skill_versions (id, skill_id, version, fingerprint, size_bytes, file_count, published_by, r2_key, created_at)
        values ('v1', 's1', 1, 'f', 1, 1, 'dev@example.com', 'k1', '${NOW}'), ('v2', 's2', 1, 'f', 1, 1, 'dev@example.com', 'k2', '${NOW}');
      insert into skill_files (version_id, path, size_bytes, is_text, zip_offset)
        values ('v1', 'SKILL.md', 1, 1, 0), ('v2', 'SKILL.md', 1, 1, 0);
      insert into uploads (id, r2_key, created_by, status, expires_at, created_at)
        values ('u1', 'uploads/u1', 'dev@example.com', 'pending', '${NOW}', '${NOW}');
      insert into members (email, joined_at, invite_link_id) values ('a@example.com', '${NOW}', null);
    `);
    const file = migrationFiles().find((name) => name.startsWith("0004_")) as string;
    sqlite.exec("BEGIN");
    sqlite.exec(readFileSync(join(MIGRATIONS, file), "utf8"));
    sqlite.exec("COMMIT");

    expect(sqlite.query("select count(*) as n from skill_versions").get()).toEqual({ n: 2 });
    expect(sqlite.query("select count(*) as n from skill_files").get()).toEqual({ n: 2 });
    expect(sqlite.query("select distinct directory_id from skills").all()).toEqual([
      { directory_id: "dir_default_shared" }
    ]);
    expect(sqlite.query("select role from members").all()).toEqual([{ role: "member" }]);
    expect(sqlite.query("select count(*) as n from uploads").get()).toEqual({ n: 1 });
    expect(() =>
      sqlite.exec(
        "insert into skills (id, name, title, description, latest_version, created_at, updated_at) values ('s3', 'alpha', 'x', 'd', 1, 'a', 'a')"
      )
    ).toThrow();
  });

  test("旧コードが directory_id を省略して公開しても既定へ補完され、NULL への更新は拒否される", () => {
    const { db, sqlite } = setup();
    insertSkillRun(db, "skill-1", "alpha");
    expect(sqlite.query("select directory_id from skills").get()).toEqual({
      directory_id: "dir_default_shared"
    });
    sqlite.exec(
      `insert into skills (id, name, title, description, latest_version, created_at, updated_at) values ('s2', 'old', 't', 'd', 1, '${NOW}', '${NOW}')`
    );
    expect(sqlite.query("select directory_id from skills where id = 's2'").get()).toEqual({
      directory_id: "dir_default_shared"
    });
    expect(() => sqlite.exec("update skills set directory_id = null")).toThrow();
  });

  test("members.role の既定は member で、不正な値は拒否される", () => {
    const { db, sqlite } = setup();
    db.insert(members).values({ email: "a@example.com", joinedAt: NOW }).run();
    expect(sqlite.query("select role from members").get()).toEqual({ role: "member" });
    expect(() =>
      db
        .update(members)
        .set({ role: "owner" as "admin" })
        .where(eq(members.email, "a@example.com"))
        .run()
    ).toThrow();
  });

  describe("ディレクトリの制約", () => {
    function addDir(
      sqlite: Database,
      id: string,
      name: string,
      parentId: string | null,
      depth: number
    ) {
      sqlite
        .query(
          "insert into directories (id, name, parent_id, depth, created_by, created_at, updated_at) values (?, ?, ?, ?, 'a@example.com', ?, ?)"
        )
        .run(id, name, parentId, depth, NOW, NOW);
    }

    test("親子の depth がずれた INSERT / UPDATE は拒否される", () => {
      const { sqlite } = setup();
      addDir(sqlite, "a", "A", null, 0);
      expect(() => addDir(sqlite, "b", "B", "a", 2)).toThrow();
      addDir(sqlite, "b", "B", "a", 1);
      expect(() => sqlite.exec("update directories set depth = 3 where id = 'b'")).toThrow();
    });

    test("2〜3 ホップの循環と自己参照は拒否される", () => {
      const { sqlite } = setup();
      addDir(sqlite, "a", "A", null, 0);
      addDir(sqlite, "b", "B", "a", 1);
      addDir(sqlite, "c", "C", "b", 2);
      expect(() =>
        sqlite.exec("update directories set parent_id = 'b', depth = 2 where id = 'a'")
      ).toThrow();
      expect(() =>
        sqlite.exec("update directories set parent_id = 'c', depth = 3 where id = 'a'")
      ).toThrow();
      expect(() => sqlite.exec("update directories set parent_id = 'a' where id = 'a'")).toThrow();
    });

    test("depth 5 以上は拒否される", () => {
      const { sqlite } = setup();
      addDir(sqlite, "d0", "0", null, 0);
      addDir(sqlite, "d1", "1", "d0", 1);
      addDir(sqlite, "d2", "2", "d1", 2);
      addDir(sqlite, "d3", "3", "d2", 3);
      addDir(sqlite, "d4", "4", "d3", 4);
      expect(() => addDir(sqlite, "d5", "5", "d4", 5)).toThrow();
    });

    test("同じ階層の大文字小文字違いの同名と、2 つ目の既定は拒否される", () => {
      const { sqlite } = setup();
      addDir(sqlite, "a", "Docs", null, 0);
      expect(() => addDir(sqlite, "b", "dOCS", null, 0)).toThrow();
      addDir(sqlite, "c", "Sub", "a", 1);
      expect(() => addDir(sqlite, "d", "SUB", "a", 1)).toThrow();
      expect(() => sqlite.exec("update directories set is_default = 1 where id = 'a'")).toThrow();
    });

    test("既定ディレクトリの削除・解除・移動は拒否される", () => {
      const { sqlite } = setup();
      addDir(sqlite, "a", "A", null, 0);
      expect(() =>
        sqlite.exec("delete from directories where id = 'dir_default_shared'")
      ).toThrow();
      expect(() =>
        sqlite.exec("update directories set is_default = 0 where id = 'dir_default_shared'")
      ).toThrow();
      expect(() =>
        sqlite.exec(
          "update directories set parent_id = 'a', depth = 1 where id = 'dir_default_shared'"
        )
      ).toThrow();
    });

    test("共有の種類・相手・ロールの不正な値は拒否される", () => {
      const { sqlite } = setup();
      const add = (type: string, principal: string, role: string) =>
        sqlite
          .query(
            "insert into directory_shares (id, directory_id, principal_type, principal_id, role, created_by, created_at, updated_at) values (?, 'dir_default_shared', ?, ?, ?, 'a@example.com', ?, ?)"
          )
          .run(`s-${type}-${principal}-${role}`, type, principal, role, NOW, NOW);
      expect(() => add("group", "x@example.com", "viewer")).toThrow();
      expect(() => add("member", "*", "viewer")).toThrow();
      expect(() => add("member", "X@example.com", "viewer")).toThrow();
      expect(() => add("all_members", "x@example.com", "viewer")).toThrow();
      expect(() => add("member", "x@example.com", "owner")).toThrow();
      add("member", "x@example.com", "viewer");
    });
  });

  test("batch は途中で失敗すると先頭の変更も巻き戻す", async () => {
    const { db } = setup();
    const now = { createdBy: "a@example.com", createdAt: NOW, updatedAt: NOW };
    db.insert(directories)
      .values({ id: "a", name: "A", parentId: null, depth: 0, ...now })
      .run();
    db.insert(directories)
      .values({ id: "b", name: "B", parentId: null, depth: 0, ...now })
      .run();
    db.insert(directories)
      .values({ id: "c", name: "C", parentId: "a", depth: 1, ...now })
      .run();
    const batch = (db as unknown as { batch: (q: unknown[]) => Promise<unknown> }).batch;
    await expect(
      batch([
        db.update(directories).set({ parentId: "b", depth: 1 }).where(eq(directories.id, "c")),
        db.update(directories).set({ name: "x/y" }).where(eq(directories.id, "a")),
        db.update(directories).set({ depth: 9 }).where(eq(directories.id, "b"))
      ])
    ).rejects.toThrow();
    expect(db.select().from(directories).where(eq(directories.id, "c")).get()).toMatchObject({
      parentId: "a",
      depth: 1
    });
  });
});
