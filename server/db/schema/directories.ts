import { sql } from "drizzle-orm";
import {
  type AnySQLiteColumn,
  check,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex
} from "drizzle-orm/sqlite-core";

/**
 * ディレクトリ（フォルダ）。parent_id で最大 5 階層（depth 0〜4）の木になる。
 * depth = 親の depth + 1・循環の禁止・既定ディレクトリの保護は DB のトリガーで守る。
 */
export const directories = sqliteTable(
  "directories",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    parentId: text("parent_id").references((): AnySQLiteColumn => directories.id, {
      onDelete: "restrict"
    }),
    depth: integer("depth").notNull(),
    isDefault: integer("is_default", { mode: "boolean" }).notNull().default(false),
    createdBy: text("created_by").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    index("directories_parent_id_idx").on(table.parentId),
    index("directories_depth_name_idx").on(table.depth, sql`lower(${table.name})`),
    uniqueIndex("directories_root_name_uidx")
      .on(sql`lower(${table.name})`)
      .where(sql`${table.parentId} is null`),
    uniqueIndex("directories_parent_name_uidx")
      .on(table.parentId, sql`lower(${table.name})`)
      .where(sql`${table.parentId} is not null`),
    uniqueIndex("directories_single_default_uidx")
      .on(table.isDefault)
      .where(sql`${table.isDefault} = 1`),
    check(
      "directories_name_check",
      sql`length(trim(${table.name})) between 1 and 80 and ${table.name} = trim(${table.name}) and instr(${table.name}, '/') = 0`
    ),
    check("directories_description_check", sql`length(${table.description}) <= 500`),
    check(
      "directories_parent_not_self",
      sql`${table.parentId} is null or ${table.parentId} <> ${table.id}`
    ),
    check(
      "directories_depth_check",
      sql`${table.depth} between 0 and 4 and (${table.parentId} is null) = (${table.depth} = 0)`
    ),
    check(
      "directories_is_default_check",
      sql`${table.isDefault} in (0, 1) and (${table.isDefault} = 0 or ${table.parentId} is null)`
    ),
    check(
      "directories_created_by_check",
      sql`${table.createdBy} = lower(${table.createdBy}) and length(${table.createdBy}) > 0`
    )
  ]
);

/** ディレクトリの共有。個別メンバーかチーム全体（principal_id = '*'）に、ロールを 1 つ与える。 */
export const directoryShares = sqliteTable(
  "directory_shares",
  {
    id: text("id").primaryKey(),
    directoryId: text("directory_id")
      .notNull()
      .references(() => directories.id, { onDelete: "cascade" }),
    principalType: text("principal_type").notNull(),
    principalId: text("principal_id").notNull(),
    role: text("role").notNull(),
    createdBy: text("created_by").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    uniqueIndex("directory_shares_dir_principal_uidx").on(
      table.directoryId,
      table.principalType,
      table.principalId
    ),
    index("directory_shares_principal_idx").on(table.principalType, table.principalId),
    check(
      "directory_shares_principal_type_check",
      sql`${table.principalType} in ('member', 'all_members')`
    ),
    check(
      "directory_shares_principal_id_check",
      sql`(${table.principalType} = 'all_members' and ${table.principalId} = '*') or (${table.principalType} = 'member' and ${table.principalId} = lower(${table.principalId}) and length(${table.principalId}) > 0 and ${table.principalId} <> '*')`
    ),
    check("directory_shares_role_check", sql`${table.role} in ('viewer', 'editor', 'manager')`),
    check(
      "directory_shares_created_by_check",
      sql`${table.createdBy} = lower(${table.createdBy}) and length(${table.createdBy}) > 0`
    )
  ]
);
