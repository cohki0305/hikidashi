import { z } from "zod";

/** 既定ディレクトリ（全スキルの初期の所属先）の id。 */
export const DEFAULT_DIRECTORY_ID = "dir_default_shared";
/** 既定ディレクトリの名前。 */
export const DEFAULT_DIRECTORY_NAME = "チーム共有";
/** 既定ディレクトリの「全メンバー」共有の id。 */
export const DEFAULT_DIRECTORY_SHARE_ID = "share_default_all_members";
/** 0 始まりの最大の深さ（0〜4 = 最大 5 階層）。 */
export const MAX_DIRECTORY_DEPTH = 4;

/** ディレクトリ共有のロール。左ほど権限が弱い。 */
export const DIRECTORY_ROLES = ["viewer", "editor", "manager"] as const;
export const directoryRoleSchema = z.enum(DIRECTORY_ROLES);
export type DirectoryRole = z.infer<typeof directoryRoleSchema>;

/** 共有相手の種類。個別メンバーか、チーム全体。 */
export const PRINCIPAL_TYPES = ["member", "all_members"] as const;
export const principalTypeSchema = z.enum(PRINCIPAL_TYPES);
export type PrincipalType = z.infer<typeof principalTypeSchema>;

/** ディレクトリ名: 前後に空白なし・1〜80 字・`/` 禁止。 */
export const directoryNameSchema = z
  .string()
  .min(1)
  .max(80)
  .refine((value) => value === value.trim() && !value.includes("/"), {
    message: "フォルダ名の先頭と末尾の空白、/ は使えません"
  });

/** フォルダ一覧の 1 件。role は呼び出したメンバーの実効ロール。 */
export const directoryItemSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  description: z.string(),
  parentId: z.string().nullable(),
  depth: z.number().int().min(0).max(MAX_DIRECTORY_DEPTH),
  isDefault: z.boolean(),
  path: z.string(),
  role: directoryRoleSchema,
  skillCount: z.number().int().nonnegative(),
  /** 直接の個別メンバー共有があるか。自分が管理できるフォルダだけ true になりうる。 */
  hasMemberShares: z.boolean().optional()
});
export type DirectoryItem = z.infer<typeof directoryItemSchema>;

/** フォルダ一覧の応答。 */
export const directoriesResponseSchema = z.object({
  directories: z.array(directoryItemSchema)
});
export type DirectoriesResponse = z.infer<typeof directoriesResponseSchema>;

/** フォルダに直接付けた共有 1 件。 */
export const directoryShareItemSchema = z.object({
  id: z.string().min(1),
  directoryId: z.string().min(1),
  principalType: principalTypeSchema,
  principalId: z.string(),
  role: directoryRoleSchema,
  createdAt: z.string(),
  updatedAt: z.string()
});
export type DirectoryShareItem = z.infer<typeof directoryShareItemSchema>;

/** 親フォルダから引き継いだ共有 1 件。 */
export const inheritedShareItemSchema = z.object({
  sourceDirectoryId: z.string().min(1),
  sourceDirectoryName: z.string(),
  sourceDirectoryPath: z.string(),
  principalType: principalTypeSchema,
  principalId: z.string(),
  role: directoryRoleSchema
});
export type InheritedShareItem = z.infer<typeof inheritedShareItemSchema>;

/** フォルダの共有一覧の応答。 */
export const directorySharesResponseSchema = z.object({
  direct: z.array(directoryShareItemSchema),
  inherited: z.array(inheritedShareItemSchema)
});
export type DirectorySharesResponse = z.infer<typeof directorySharesResponseSchema>;
