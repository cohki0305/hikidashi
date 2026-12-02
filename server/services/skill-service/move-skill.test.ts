import { describe, expect, test } from "bun:test";
import { forbidden, notFound, ok } from "@/server/lib/result";
import type { SkillRow } from "@/server/repositories/skill-repository";
import type { SkillVersionRow } from "@/server/repositories/skill-version-repository";
import type { SkillSummary } from "@/shared/schemas/skills";
import { moveSkill } from "./move-skill";

const skill = { id: "s1", name: "alpha", directoryId: "d1", latestVersion: 1 } as SkillRow;
const toSummary = (row: SkillRow) =>
  ({ name: row.name, directoryId: row.directoryId }) as SkillSummary;

function build(roles: Record<string, "ok" | "hidden" | "viewer">) {
  const updates: string[] = [];
  const deps = {
    skills: {
      findByName: async () => ok(skill),
      updateDirectoryId: async (_id: string, f: { directoryId: string }) => {
        updates.push(f.directoryId);
        return ok(true);
      }
    },
    versions: { findBySkillIdAndVersion: async () => ok({ version: 1 } as SkillVersionRow) },
    permissions: {
      listAccessibleDirectories: async () => ok([]),
      effectiveDirectoryRole: async () => ok(null),
      requireSkillRole: async (_e: string, id: string) =>
        roles[id] === "hidden"
          ? notFound("x")
          : roles[id] === "viewer"
            ? forbidden("x")
            : ok("editor" as const)
    }
  };
  return { deps, updates };
}

describe("moveSkill", () => {
  test("移動元・先とも editor なら移す", async () => {
    const { deps, updates } = build({ d1: "ok", d2: "ok" });
    const result = await moveSkill(deps, toSummary, "a@example.com", "alpha", "d2");
    expect(result.ok && result.value.directoryId).toBe("d2");
    expect(updates).toEqual(["d2"]);
  });

  test("移動先が閲覧のみなら forbidden で、移さない", async () => {
    const { deps, updates } = build({ d1: "ok", d2: "viewer" });
    const result = await moveSkill(deps, toSummary, "a@example.com", "alpha", "d2");
    expect(result).toMatchObject({ ok: false, kind: "forbidden" });
    expect(updates).toEqual([]);
  });

  test("移動元が見えなければ notFound", async () => {
    const { deps } = build({ d1: "hidden", d2: "ok" });
    const result = await moveSkill(deps, toSummary, "a@example.com", "alpha", "d2");
    expect(result).toMatchObject({ ok: false, kind: "not_found" });
  });

  test("権限の評価が無ければ forbidden", async () => {
    const { deps } = build({});
    const result = await moveSkill(
      { ...deps, permissions: undefined },
      toSummary,
      "a@example.com",
      "alpha",
      "d2"
    );
    expect(result).toMatchObject({ ok: false, kind: "forbidden" });
  });
});
