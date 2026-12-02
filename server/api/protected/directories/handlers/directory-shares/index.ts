import { zValidator } from "@hono/zod-validator";
import { createFactory } from "hono/factory";
import {
  type DirectoriesEnv,
  invalidOnBadBody,
  notFoundOnBadParam
} from "@/server/api/protected/directories/context";
import { failure, ok } from "@/server/lib/http";
import {
  createDirectoryShareSchema,
  directoryIdParamsSchema,
  directoryShareParamsSchema,
  updateDirectoryShareSchema
} from "@/shared/schemas/directories/request/directory";

const factory = createFactory<DirectoriesEnv>();

/** フォルダの共有一覧（直接の共有と引き継いだ共有）。 */
export const index = factory.createHandlers(
  zValidator("param", directoryIdParamsSchema, notFoundOnBadParam),
  async (c) => {
    const { id } = c.req.valid("param");
    const result = await c.get("directoryService").listShares(c.var.email, id);
    return result.ok ? ok(c, result.value) : failure(c, result);
  }
);

/** フォルダを共有する。 */
export const create = factory.createHandlers(
  zValidator("param", directoryIdParamsSchema, notFoundOnBadParam),
  zValidator("json", createDirectoryShareSchema, invalidOnBadBody),
  async (c) => {
    const { id } = c.req.valid("param");
    const result = await c
      .get("directoryService")
      .createShare(c.var.email, id, c.req.valid("json"));
    return result.ok ? ok(c, result.value) : failure(c, result);
  }
);

/** 共有の権限を変える。 */
export const update = factory.createHandlers(
  zValidator("param", directoryShareParamsSchema, notFoundOnBadParam),
  zValidator("json", updateDirectoryShareSchema, invalidOnBadBody),
  async (c) => {
    const { id, shareId } = c.req.valid("param");
    const result = await c
      .get("directoryService")
      .updateShare(c.var.email, id, shareId, c.req.valid("json"));
    return result.ok ? ok(c, result.value) : failure(c, result);
  }
);

/** 共有をやめる。 */
export const destroy = factory.createHandlers(
  zValidator("param", directoryShareParamsSchema, notFoundOnBadParam),
  async (c) => {
    const { id, shareId } = c.req.valid("param");
    const result = await c.get("directoryService").deleteShare(c.var.email, id, shareId);
    return result.ok ? ok(c, { ok: true }) : failure(c, result);
  }
);
