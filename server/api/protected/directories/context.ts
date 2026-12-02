import type { Context } from "hono";
import { createMiddleware } from "hono/factory";
import { failure } from "@/server/lib/http";
import { invalid, notFound } from "@/server/lib/result";
import type { DirectoryService } from "@/server/services/directory-service";

/** フォルダとフォルダ共有の入口が使う Service の口。実体は bootstrap が組み立てて注入する。 */
export type DirectoryServicePort = Pick<
  DirectoryService,
  | "listForMember"
  | "create"
  | "update"
  | "destroy"
  | "listShares"
  | "createShare"
  | "updateShare"
  | "deleteShare"
>;

export type DirectoriesEnv = { Variables: { directoryService: DirectoryServicePort } };

/** Service を c.var に載せる。無ければ入口を塞ぐ（fail closed）。 */
export function provideDirectoryService(service?: DirectoryServicePort) {
  return createMiddleware<DirectoriesEnv>(async (c, next) => {
    if (!service) return failure(c, notFound("Not found"));
    c.set("directoryService", service);
    await next();
  });
}

/** パスの検証失敗を 404 に写す（存在しない資源として扱う）。 */
export function notFoundOnBadParam(result: { success: boolean }, c: Context) {
  if (result.success) return;
  return failure(c, notFound("入力が正しくありません"));
}

/** 本文の検証失敗を 400 に写す。 */
export function invalidOnBadBody(result: { success: boolean }, c: Context) {
  if (result.success) return;
  return failure(c, invalid("入力が正しくありません"));
}
