import { zValidator } from "@hono/zod-validator";
import { createFactory } from "hono/factory";
import {
  type DirectoriesEnv,
  invalidOnBadBody,
  notFoundOnBadParam
} from "@/server/api/protected/directories/context";
import { failure, ok } from "@/server/lib/http";
import type { DirectoriesResponse } from "@/shared/schemas/directories";
import {
  createDirectorySchema,
  directoryIdParamsSchema,
  updateDirectorySchema
} from "@/shared/schemas/directories/request/directory";

const factory = createFactory<DirectoriesEnv>();

/** 見られるフォルダの一覧。 */
export const index = factory.createHandlers(async (c) => {
  const result = await c.get("directoryService").listForMember(c.var.email);
  if (!result.ok) return failure(c, result);
  const body: DirectoriesResponse = { directories: result.value };
  return ok(c, body);
});

/** フォルダを作る。 */
export const create = factory.createHandlers(
  zValidator("json", createDirectorySchema, invalidOnBadBody),
  async (c) => {
    const result = await c.get("directoryService").create(c.var.email, c.req.valid("json"));
    return result.ok ? ok(c, result.value) : failure(c, result);
  }
);

/** フォルダの名前・説明・場所を変える。 */
export const update = factory.createHandlers(
  zValidator("param", directoryIdParamsSchema, notFoundOnBadParam),
  zValidator("json", updateDirectorySchema, invalidOnBadBody),
  async (c) => {
    const { id } = c.req.valid("param");
    const result = await c.get("directoryService").update(c.var.email, id, c.req.valid("json"));
    return result.ok ? ok(c, result.value) : failure(c, result);
  }
);

/** フォルダを消す。 */
export const destroy = factory.createHandlers(
  zValidator("param", directoryIdParamsSchema, notFoundOnBadParam),
  async (c) => {
    const { id } = c.req.valid("param");
    const result = await c.get("directoryService").destroy(c.var.email, id);
    return result.ok ? ok(c, { ok: true }) : failure(c, result);
  }
);
