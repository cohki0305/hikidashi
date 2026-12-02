import { describe, expect, test } from "bun:test";
import type { SkillSummary } from "@/shared/schemas/skills";
import { toDetail } from "./to-detail";

describe("toDetail", () => {
  test("ファイルと版から必要な項目だけを写す", () => {
    const skill = { name: "one" } as SkillSummary;
    const detail = toDetail(
      skill,
      [{ id: "f", versionId: "v", path: "SKILL.md", sizeBytes: 3, isText: true }] as never,
      [
        {
          id: "v",
          skillId: "s",
          version: 1,
          note: null,
          publishedBy: "a@example.com",
          createdAt: "2026-01-01T00:00:00.000Z",
          fingerprint: "fp",
          sizeBytes: 9,
          fileCount: 1,
          r2Key: "secret-key"
        }
      ] as never
    );
    expect(detail.skill).toBe(skill);
    expect(detail.files).toEqual([{ path: "SKILL.md", sizeBytes: 3, isText: true }]);
    expect(detail.versions[0]).not.toHaveProperty("r2Key");
    expect(detail.versions[0]).toMatchObject({ version: 1, fingerprint: "fp", fileCount: 1 });
  });
});
