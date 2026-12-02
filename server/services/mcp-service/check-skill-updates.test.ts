import { describe, expect, test } from "bun:test";
import type { McpToolContext, SkillCatalog } from "@/server/lib/mcp/json-rpc";
import { notFound, ok } from "@/server/lib/result";
import { checkSkillUpdatesTool } from "./check-skill-updates";

function buildCatalog() {
  // 呼び出しごとに作り直し、削除するテストが他のテストを壊さないようにする。
  const latest: Record<string, { latestVersion: number; fingerprint: string }> = {
    "same-skill": { latestVersion: 3, fingerprint: "fp-same" },
    "new-skill": { latestVersion: 4, fingerprint: "fp-new" }
  };
  const calls: string[][] = [];
  const emails: string[] = [];
  const skills: SkillCatalog = {
    listForMember: async () => ok([]),
    showForMember: async () => notFound("スキルが見つかりません"),
    latestByNamesForMember: async (email, names) => {
      emails.push(email);
      calls.push([...names]);
      return ok(
        names.flatMap((name) => {
          const found = latest[name];
          return found === undefined ? [] : [{ name, ...found }];
        })
      );
    }
  };
  const context: McpToolContext = {
    email: "member@example.test",
    skills,
    install: { installInfoForMember: async () => notFound("使いません") }
  };
  return { calls, emails, context, latest };
}

describe("check_skill_updates", () => {
  test("指紋が同じなら版番号が違っても up_to_date", async () => {
    const { calls, context } = buildCatalog();
    const result = await checkSkillUpdatesTool.call(context, {
      installed: [{ name: "same-skill", version: 1, fingerprint: "fp-same" }]
    });
    expect(result).toEqual({
      ok: true,
      value: {
        results: [
          {
            name: "same-skill",
            status: "up_to_date",
            installedVersion: 1,
            latestVersion: 3
          }
        ]
      }
    });
    expect(calls).toEqual([["same-skill"]]);
  });

  test("指紋が違えば update_available、無いスキルは not_found", async () => {
    const { calls, context } = buildCatalog();
    const result = await checkSkillUpdatesTool.call(context, {
      installed: [
        { name: "new-skill", version: 2, fingerprint: "fp-old" },
        { name: "missing-skill", version: 1, fingerprint: "fp-missing" }
      ]
    });
    expect(result).toEqual({
      ok: true,
      value: {
        results: [
          {
            name: "new-skill",
            status: "update_available",
            installedVersion: 2,
            latestVersion: 4
          },
          { name: "missing-skill", status: "not_found", installedVersion: 1 }
        ]
      }
    });
    expect(calls).toEqual([["new-skill", "missing-skill"]]);
  });

  test("呼び出した人のメールで引き、権限外のスキルは latestVersion なしの not_found", async () => {
    const { emails, context, latest } = buildCatalog();
    delete latest["new-skill"];
    const result = await checkSkillUpdatesTool.call(context, {
      installed: [{ name: "new-skill", version: 2, fingerprint: "fp-old" }]
    });
    expect(result).toEqual({
      ok: true,
      value: { results: [{ name: "new-skill", status: "not_found", installedVersion: 2 }] }
    });
    expect(emails).toEqual(["member@example.test"]);
  });

  test("削除したあとに作り直したカタログには new-skill が残っている", async () => {
    const first = buildCatalog();
    delete first.latest["new-skill"];

    const second = buildCatalog();
    expect(second.latest["new-skill"]).toEqual({ latestVersion: 4, fingerprint: "fp-new" });
    const result = await checkSkillUpdatesTool.call(second.context, {
      installed: [{ name: "new-skill", version: 2, fingerprint: "fp-old" }]
    });
    expect(result).toEqual({
      ok: true,
      value: {
        results: [
          {
            name: "new-skill",
            status: "update_available",
            installedVersion: 2,
            latestVersion: 4
          }
        ]
      }
    });
  });
});
