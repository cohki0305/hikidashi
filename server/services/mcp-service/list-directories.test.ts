import { describe, expect, test } from "bun:test";
import {
  type DirectoryCatalog,
  type McpToolContext,
  MISSING_CONFIG_MESSAGE
} from "@/server/lib/mcp/json-rpc";
import { notFound, ok, upstream } from "@/server/lib/result";
import type { DirectoryItem } from "@/shared/schemas/directories";
import { listDirectoriesTool } from "./list-directories";

const items: DirectoryItem[] = [
  {
    id: "dir-1",
    name: "全体",
    description: "みんなのフォルダ",
    parentId: null,
    depth: 0,
    isDefault: true,
    path: "全体",
    role: "viewer",
    skillCount: 3
  },
  {
    id: "dir-2",
    name: "経理",
    description: "経理チーム",
    parentId: "dir-1",
    depth: 1,
    isDefault: false,
    path: "全体/経理",
    role: "editor",
    skillCount: 5
  }
];

function context(directories?: DirectoryCatalog): McpToolContext {
  return {
    email: "member@example.test",
    skills: {
      listForMember: async () => ok([]),
      showForMember: async () => notFound("使いません"),
      latestByNamesForMember: async () => ok([])
    },
    install: { installInfoForMember: async () => notFound("使いません") },
    directories
  };
}

describe("list_directories", () => {
  test("名前と説明は非エンジニア向けの言葉で、ツール名が固定されている", () => {
    expect(listDirectoriesTool.name).toBe("list_directories");
    expect(listDirectoriesTool.description).toBe(
      "自分が見られるフォルダの一覧と、スキルを公開できるかどうかを調べます。新しくスキルを公開する前に、公開先のフォルダを確認するときにも使います。"
    );
  });

  test("呼んだ人のメールで一覧を引き、canPublish と skillCount を付けて返す", async () => {
    const emails: string[] = [];
    const result = await listDirectoriesTool.call(
      context({
        listForMember: async (email) => {
          emails.push(email);
          return ok(items);
        }
      }),
      {}
    );
    expect(emails).toEqual(["member@example.test"]);
    expect(result).toEqual({
      ok: true,
      value: {
        directories: [
          {
            id: "dir-1",
            name: "全体",
            path: "全体",
            depth: 0,
            isDefault: true,
            role: "viewer",
            canPublish: false,
            skillCount: 3
          },
          {
            id: "dir-2",
            name: "経理",
            path: "全体/経理",
            depth: 1,
            isDefault: false,
            role: "editor",
            canPublish: true,
            skillCount: 5
          }
        ]
      }
    });
  });

  test("一覧の失敗はそのまま返す", async () => {
    const result = await listDirectoriesTool.call(
      context({ listForMember: async () => upstream("失敗") }),
      {}
    );
    expect(result).toEqual(upstream("失敗"));
  });

  test("directories が未設定なら設定未完了を返す", async () => {
    const result = await listDirectoriesTool.call(context(), {});
    expect(result).toEqual(upstream(MISSING_CONFIG_MESSAGE));
  });
});
