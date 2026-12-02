import { describe, expect, test } from "bun:test";
import type { McpToolContext, SkillCatalog } from "@/server/lib/mcp/json-rpc";
import { notFound, ok, upstream } from "@/server/lib/result";
import type { SkillSummary } from "@/shared/schemas/skills";
import { listSkillsTool } from "./list-skills";

const summaries: SkillSummary[] = [
  {
    name: "invoice-entry",
    title: "請求書の入力",
    description: "請求書を入力する手順",
    latestVersion: 3,
    updatedAt: "2026-10-20T00:00:00.000Z",
    author: "hanako@example.test",
    sizeBytes: 120,
    claudeCodeOnly: false,
    directoryId: "dir-1",
    directoryPath: "全体",
    directoryRole: "viewer"
  }
];

function context(skills: Pick<SkillCatalog, "listForMember">): McpToolContext {
  return {
    email: "member@example.test",
    skills: {
      listForMember: skills.listForMember,
      showForMember: async () => notFound("スキルが見つかりません"),
      latestByNamesForMember: async () => ok([])
    },
    install: { installInfoForMember: async () => notFound("使いません") }
  };
}

describe("list_skills", () => {
  test("query を一覧にそのまま渡し、返す欄だけを写す", async () => {
    const calls: unknown[][] = [];
    const skills = {
      listForMember: async (email: string, query: string, directoryId?: string) => {
        calls.push([email, query, directoryId]);
        return ok(summaries);
      }
    };

    const result = await listSkillsTool.call(context(skills), {
      query: "請求書",
      directoryId: "dir-1"
    });
    expect(result).toEqual({
      ok: true,
      value: {
        skills: [
          {
            name: "invoice-entry",
            title: "請求書の入力",
            description: "請求書を入力する手順",
            latestVersion: 3,
            updatedAt: "2026-10-20T00:00:00.000Z",
            claudeCodeOnly: false,
            directoryId: "dir-1",
            directoryPath: "全体"
          }
        ]
      }
    });
    expect(calls).toEqual([["member@example.test", "請求書", "dir-1"]]);
  });

  test("query が無ければ空の言葉で一覧を引く", async () => {
    const calls: unknown[][] = [];
    const skills = {
      listForMember: async (email: string, query: string, directoryId?: string) => {
        calls.push([email, query, directoryId]);
        return ok([]);
      }
    };

    expect(await listSkillsTool.call(context(skills), {})).toEqual({
      ok: true,
      value: { skills: [] }
    });
    expect(calls).toEqual([["member@example.test", "", undefined]]);
  });

  test("一覧を読めないときは失敗をそのまま返す", async () => {
    const failure = upstream("スキル一覧を読めませんでした");
    const skills = { listForMember: async () => failure };
    expect(await listSkillsTool.call(context(skills), {})).toEqual(failure);
  });
});
