import { describe, expect, test } from "bun:test";
import { notFound, ok, upstream } from "@/server/lib/result";
import type { SkillRow } from "@/server/repositories/skill-repository";
import type { ResolvedDirectory } from "@/server/services/permission-service/roles";
import type { SkillSummary } from "@/shared/schemas/skills";
import {
  accessibleDirectories,
  gateSkill,
  requireSkillAccess,
  type SkillPermissions,
  scopeSummaries
} from "./access";

const dir = (id: string): ResolvedDirectory => ({
  id,
  name: id,
  description: "",
  parentId: null,
  depth: 0,
  isDefault: false,
  path: `/${id}`,
  role: "viewer"
});

const permissionsOf = (ids: string[]) =>
  ({ listAccessibleDirectories: async () => ok(ids.map(dir)) }) as unknown as SkillPermissions;

describe("accessibleDirectories", () => {
  test("権限の評価が無ければ拒否する", async () => {
    expect(await accessibleDirectories(undefined, "a@example.com")).toMatchObject({
      ok: false,
      kind: "not_found"
    });
  });

  test("評価が失敗したらそのまま返す", async () => {
    const failing = {
      listAccessibleDirectories: async () => notFound("x")
    } as unknown as SkillPermissions;
    expect((await accessibleDirectories(failing, "a@example.com")).ok).toBe(false);
  });

  test("見えるフォルダを id で引ける", async () => {
    const result = await accessibleDirectories(permissionsOf(["d1"]), "a@example.com");
    expect(result.ok && result.value.get("d1")?.path).toBe("/d1");
  });
});

describe("gateSkill", () => {
  const skills = (row: Partial<SkillRow> | null) => ({
    findByName: async () => ok(row as SkillRow | null)
  });

  test("見えるフォルダのスキルは通す", async () => {
    const result = await gateSkill(
      permissionsOf(["d1"]),
      skills({ name: "s", directoryId: "d1" }),
      "a@example.com",
      "s"
    );
    expect(result.ok && result.value.dir.id).toBe("d1");
  });

  test("見えない・存在しないスキルはどちらも notFound", async () => {
    const hidden = await gateSkill(
      permissionsOf(["d1"]),
      skills({ name: "s", directoryId: "d2" }),
      "a@example.com",
      "s"
    );
    const missing = await gateSkill(permissionsOf(["d1"]), skills(null), "a@example.com", "s");
    expect(hidden).toMatchObject({ ok: false, kind: "not_found" });
    expect(missing).toEqual(hidden);
  });
});

describe("scopeSummaries", () => {
  const summary = (name: string, directoryId: string) =>
    ({ name, directoryId, directoryPath: "", directoryRole: "viewer" }) as SkillSummary;
  const dirs = new Map([["d1", dir("d1")]]);

  test("見えないフォルダのスキルを除き、道筋を付ける", () => {
    const result = scopeSummaries([summary("a", "d1"), summary("b", "d2")], dirs);
    expect(result.map((s) => [s.name, s.directoryPath])).toEqual([["a", "/d1"]]);
  });

  test("directoryId を指定すると直下だけに絞る", () => {
    expect(scopeSummaries([summary("a", "d1")], dirs, "d2")).toEqual([]);
  });
});

describe("requireSkillAccess", () => {
  const skills = (row: Partial<SkillRow> | null) => ({
    findByName: async () => ok(row as SkillRow | null)
  });

  test("権限外の not_found は不存在スキルと同一のエラーに揃える", async () => {
    const perms = {
      requireSkillRole: async () => notFound("フォルダが見つかりません")
    } as unknown as SkillPermissions;
    const hidden = await requireSkillAccess(
      perms,
      skills({ name: "s", directoryId: "d2" }),
      "a@example.com",
      "s"
    );
    const missing = await requireSkillAccess(perms, skills(null), "a@example.com", "s");
    expect(hidden).toEqual(missing);
    expect(hidden).toEqual(notFound("スキルが見つかりません"));
  });

  test("not_found 以外のエラーはそのまま返す", async () => {
    const err = upstream("DB 接続に失敗しました");
    const perms = {
      requireSkillRole: async () => err
    } as unknown as SkillPermissions;
    const result = await requireSkillAccess(
      perms,
      skills({ name: "s", directoryId: "d2" }),
      "a@example.com",
      "s"
    );
    expect(result).toEqual(err);
  });
});
