import { zValidator } from "@hono/zod-validator";
import { createFactory } from "hono/factory";
import {
  invalidOnBadBody,
  notFoundOnInvalid,
  type SkillsEnv
} from "@/server/api/protected/skills/context";
import { failure, ok } from "@/server/lib/http";
import {
  skillListQuerySchema,
  skillNameParamsSchema,
  updateSkillSchema
} from "@/shared/schemas/skills/request/skill";

const factory = createFactory<SkillsEnv>();

export const index = factory.createHandlers(
  zValidator("query", skillListQuerySchema, notFoundOnInvalid),
  async (c) => {
    const { query, directoryId } = c.req.valid("query");

    const result = await c.get("skillService").listForMember(c.var.email, query, directoryId);
    return result.ok ? ok(c, { skills: result.value }) : failure(c, result);
  }
);

export const show = factory.createHandlers(
  zValidator("param", skillNameParamsSchema, notFoundOnInvalid),
  async (c) => {
    const { skillName } = c.req.valid("param");

    const result = await c.get("skillService").showForMember(c.var.email, skillName);
    return result.ok ? ok(c, result.value) : failure(c, result);
  }
);

/** スキルを別のフォルダへ移す。 */
export const update = factory.createHandlers(
  zValidator("param", skillNameParamsSchema, notFoundOnInvalid),
  zValidator("json", updateSkillSchema, invalidOnBadBody),
  async (c) => {
    const { skillName } = c.req.valid("param");
    const { directoryId } = c.req.valid("json");

    const result = await c.get("skillService").moveDirectory(c.var.email, skillName, directoryId);
    return result.ok ? ok(c, result.value) : failure(c, result);
  }
);

/** スキルを消す。 */
export const destroy = factory.createHandlers(
  zValidator("param", skillNameParamsSchema, notFoundOnInvalid),
  async (c) => {
    const { skillName } = c.req.valid("param");

    const result = await c.get("skillService").deleteForMember(c.var.email, skillName);
    return result.ok ? ok(c, { ok: true }) : failure(c, result);
  }
);
