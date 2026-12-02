import { type McpTool, MISSING_CONFIG_MESSAGE } from "@/server/lib/mcp/json-rpc";
import { ok, upstream } from "@/server/lib/result";
import { type ListDirectoriesInput, listDirectoriesInputSchema } from "@/shared/schemas/mcp";

/** 呼び出した人が見られるフォルダと、公開できるかどうかを返す。 */
export const listDirectoriesTool: McpTool<ListDirectoriesInput> = {
  name: "list_directories",
  description:
    "自分が見られるフォルダの一覧と、スキルを公開できるかどうかを調べます。新しくスキルを公開する前に、公開先のフォルダを確認するときにも使います。",
  input: listDirectoriesInputSchema,
  async call(ctx) {
    if (ctx.directories === undefined) return upstream(MISSING_CONFIG_MESSAGE);
    const result = await ctx.directories.listForMember(ctx.email);
    if (!result.ok) return result;
    return ok({
      directories: result.value.map((directory) => ({
        id: directory.id,
        name: directory.name,
        path: directory.path,
        depth: directory.depth,
        isDefault: directory.isDefault,
        role: directory.role,
        canPublish: directory.role !== "viewer",
        skillCount: directory.skillCount
      }))
    });
  }
};
