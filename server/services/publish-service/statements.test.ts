import { describe, expect, test } from "bun:test";
import type { SkillFileRepository } from "@/server/repositories/skill-file-repository";
import type { SkillRepository } from "@/server/repositories/skill-repository";
import type { SkillVersionRepository } from "@/server/repositories/skill-version-repository";
import type { BatchStatement } from "@/server/repositories/upload-repository";
import { buildStatements, type StatementRepos } from "./statements";

function fakeRepos() {
  const calls: { kind: string; arg: unknown }[] = [];
  const stmt = (label: string): BatchStatement => ({
    execute: async () => label
  });
  const repos: StatementRepos = {
    skills: {
      insertStatement: (row: unknown) => {
        calls.push({ kind: "skill-insert", arg: row });
        return stmt("skill-insert");
      },
      updateStatement: (id: string, fields: unknown) => {
        calls.push({ kind: "skill-update", arg: { id, fields } });
        return stmt("skill-update");
      }
    } as unknown as Pick<SkillRepository, "insertStatement" | "updateStatement">,
    versions: {
      insertStatement: (row: unknown) => {
        calls.push({ kind: "version-insert", arg: row });
        return stmt("version-insert");
      }
    } as unknown as Pick<SkillVersionRepository, "insertStatement">,
    files: {
      insertStatements: (rows: unknown[]) => {
        calls.push({ kind: "files-insert", arg: rows });
        return rows.map(() => stmt("file-insert"));
      }
    } as unknown as Pick<SkillFileRepository, "insertStatements">
  };
  return { repos, calls };
}

const SKILL = {
  name: "alpha",
  title: "アルファ",
  description: "見本",
  fingerprint: "fp",
  fileCount: 2,
  sizeBytes: 10,
  files: [
    { path: "SKILL.md", sizeBytes: 5, isText: true, zipOffset: 0 },
    { path: "a.md", sizeBytes: 5, isText: true, zipOffset: 40 }
  ]
};

const BASE = {
  skillId: "s1",
  versionId: "v1",
  version: 1,
  versionKey: "versions/v1.zip",
  createdAt: "2026-01-01T00:00:00.000Z",
  publishedBy: "dev@example.test",
  note: null,
  directoryId: "dir-a",
  skill: SKILL
};

describe("buildStatements", () => {
  test("新規スキルは指定フォルダに入れる文・版・ファイルの順に作る", () => {
    const { repos, calls } = fakeRepos();

    const statements = buildStatements(repos, { ...BASE, existing: null });

    expect(statements).toHaveLength(4);
    expect(calls.map((c) => c.kind)).toEqual(["skill-insert", "version-insert", "files-insert"]);
    expect(calls[0]?.arg).toMatchObject({ id: "s1", name: "alpha", directoryId: "dir-a" });
  });

  test("既存スキルは所属フォルダを変えずに表示と最新版だけ更新する", () => {
    const { repos, calls } = fakeRepos();

    buildStatements(repos, { ...BASE, version: 2, existing: { id: "s0" } });

    expect(calls[0]).toEqual({
      kind: "skill-update",
      arg: {
        id: "s0",
        fields: {
          title: "アルファ",
          description: "見本",
          latestVersion: 2,
          updatedAt: BASE.createdAt
        }
      }
    });
    expect(calls.some((c) => c.kind === "skill-insert")).toBe(false);
  });
});
