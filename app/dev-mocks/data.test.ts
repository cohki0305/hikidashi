import { describe, expect, test } from "bun:test";
import { skillDetailResponseSchema, skillListResponseSchema } from "@/shared/schemas/skills";
import { mockDetail, mockFileBody, mockSkills } from "./data";

describe("偽のデータ", () => {
  test("7 件で、スキーマに合う", () => {
    expect(mockSkills).toHaveLength(7);
    expect(skillListResponseSchema.safeParse({ skills: mockSkills }).success).toBe(true);
  });

  test("動画の字幕入れは Claude Code 専用で 95MB", () => {
    const detail = mockDetail("video-subtitles");
    expect(detail?.skill.claudeCodeOnly).toBe(true);
    expect(detail?.skill.sizeBytes).toBe(95 * 1024 * 1024);
    expect(detail?.files.some((f) => f.path.endsWith(".mp4"))).toBe(true);
    expect(skillDetailResponseSchema.safeParse(detail).success).toBe(true);
  });

  test("既存スキルのファイル構成は変わらない", () => {
    expect(mockDetail("minutes-summary")?.files.map((f) => f.path)).toEqual([
      "SKILL.md",
      "template.md"
    ]);
    expect(mockDetail("video-subtitles")?.files).toHaveLength(2);
  });

  test("提案書の見直しは 40 件以上の大規模ケース", () => {
    const detail = mockDetail("proposal-review");
    expect(skillDetailResponseSchema.safeParse(detail).success).toBe(true);
    const files = detail?.files ?? [];
    expect(files.length).toBeGreaterThanOrEqual(40);
    expect(files.some((f) => f.path === "SKILL.md")).toBe(true);
    expect(files.some((f) => f.path.startsWith("shared/cases/"))).toBe(true);
    expect(files.some((f) => (f.path.split("/").pop() ?? "").length > 40)).toBe(true);
    expect(files.some((f) => f.path === "assets/overview-diagram.png" && !f.isText)).toBe(true);
    expect(detail?.versions[0]?.fileCount).toBe(files.length);
  });

  test("大規模スキルの本文と取得失敗", () => {
    expect(typeof mockFileBody("references/guide-intro.md")).toBe("string");
    expect(mockFileBody("references/missing-note.md")).toBeNull();
  });

  test("無い名前は null", () => {
    expect(mockDetail("nothing")).toBeNull();
  });
});
