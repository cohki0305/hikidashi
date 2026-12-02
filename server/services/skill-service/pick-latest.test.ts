import { describe, expect, test } from "bun:test";
import type { SkillRow } from "@/server/repositories/skill-repository";
import type { SkillVersionRow } from "@/server/repositories/skill-version-repository";
import { pickLatest } from "./pick-latest";

const skill = (id: string, name: string, latestVersion: number) =>
  ({ id, name, latestVersion }) as SkillRow;
const version = (skillId: string, v: number, fingerprint: string) =>
  ({ skillId, version: v, fingerprint }) as SkillVersionRow;

describe("pickLatest", () => {
  test("最新版の版番号と指紋を選ぶ", () => {
    const result = pickLatest(
      [skill("a", "alpha", 2)],
      [version("a", 1, "f1"), version("a", 2, "f2")]
    );
    expect(result).toEqual([{ name: "alpha", latestVersion: 2, fingerprint: "f2" }]);
  });

  test("最新版が見つからなければ先頭の版にする", () => {
    const result = pickLatest([skill("a", "alpha", 9)], [version("a", 3, "f3")]);
    expect(result).toEqual([{ name: "alpha", latestVersion: 3, fingerprint: "f3" }]);
  });

  test("版が無いスキルは含めない", () => {
    expect(pickLatest([skill("a", "alpha", 1)], [])).toEqual([]);
  });
});
