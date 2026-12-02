import { z } from "zod";
import { directoryNameSchema, directoryRoleSchema } from "@/shared/schemas/directories";

export const directoryIdParamsSchema = z.object({
  id: z.string().min(1).max(64)
});

export const directoryShareParamsSchema = z.object({
  id: z.string().min(1).max(64),
  shareId: z.string().min(1).max(64)
});

export const createDirectorySchema = z.object({
  name: directoryNameSchema,
  description: z.string().max(500).optional(),
  parentId: z.string().min(1).max(64).nullable().default(null)
});

export const updateDirectorySchema = z
  .object({
    name: directoryNameSchema.optional(),
    description: z.string().max(500).optional(),
    parentId: z.string().min(1).max(64).nullable().optional()
  })
  .refine((v) => v.name !== undefined || v.description !== undefined || v.parentId !== undefined, {
    message: "更新項目を指定してください"
  });

export const createDirectoryShareSchema = z.discriminatedUnion("principalType", [
  z.object({
    principalType: z.literal("member"),
    principalId: z.email(),
    role: directoryRoleSchema
  }),
  z.object({
    principalType: z.literal("all_members"),
    principalId: z.literal("*").default("*"),
    role: directoryRoleSchema
  })
]);

export const updateDirectoryShareSchema = z.object({
  role: directoryRoleSchema
});
