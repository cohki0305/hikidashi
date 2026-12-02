import { asc, eq, sql } from "drizzle-orm";
import type { SkillDb } from "@/server/db";
import { directories } from "@/server/db/schema";
import { conflict, invalid, ok, type Result, upstream } from "@/server/lib/result";

/** directories テーブルの 1 行。 */
export type DirectoryRow = typeof directories.$inferSelect;

/** 新しいディレクトリの入力。 */
export type NewDirectory = {
  id: string;
  name: string;
  description: string;
  parentId: string | null;
  depth: number;
  isDefault?: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

/** batch にまとめる書き込み 1 文。 */
export type DirectoryBatchStatement = { execute: () => Promise<unknown> };

/** D1 の DB は batch を持つが、テストの bun:sqlite は持たない。 */
type BatchCapableDb = { batch?: (queries: readonly unknown[]) => Promise<readonly unknown[]> };

/** WITH RECURSIVE の生の結果（列名は SQL のまま）。 */
type RawDirectoryRow = {
  id: string;
  name: string;
  description: string;
  parent_id: string | null;
  depth: number;
  is_default: number;
  created_by: string;
  created_at: string;
  updated_at: string;
};

function fromRaw(raw: RawDirectoryRow): DirectoryRow {
  return {
    id: raw.id,
    name: raw.name,
    description: raw.description,
    parentId: raw.parent_id,
    depth: raw.depth,
    isDefault: raw.is_default === 1,
    createdBy: raw.created_by,
    createdAt: raw.created_at,
    updatedAt: raw.updated_at
  };
}

/** エラーと原因の連なりのメッセージを 1 つの文字列にする。 */
function errorText(err: unknown): string {
  const parts: string[] = [];
  let current: unknown = err;
  for (let i = 0; i < 5 && current instanceof Error; i += 1) {
    parts.push(current.message);
    current = current.cause;
  }
  return parts.join(" / ");
}

type Violation = "unique" | "foreign_key" | "rule" | "other";

function classify(err: unknown): Violation {
  const text = errorText(err);
  if (text.includes("UNIQUE constraint failed")) return "unique";
  if (text.includes("FOREIGN KEY constraint failed")) return "foreign_key";
  if (
    text.includes("CHECK constraint failed") ||
    text.includes("directories.depth") ||
    text.includes("directories が循環") ||
    text.includes("既定のディレクトリ")
  ) {
    return "rule";
  }
  return "other";
}

const NAME_TAKEN = "同じ名前のフォルダがすでにあります";

/** directories テーブルの読み書き。 */
export class DirectoryRepository {
  constructor(private readonly db: SkillDb) {}

  /** 浅い順、同じ深さでは名前の大文字小文字を無視した順。 */
  async listAll(): Promise<Result<DirectoryRow[]>> {
    try {
      const rows = await this.db
        .select()
        .from(directories)
        .orderBy(asc(directories.depth), sql`lower(${directories.name})`)
        .all();
      return ok(rows);
    } catch {
      return upstream("フォルダ一覧を読めませんでした");
    }
  }

  async findById(id: string): Promise<Result<DirectoryRow | null>> {
    try {
      const row = await this.db.select().from(directories).where(eq(directories.id, id)).get();
      return ok(row ?? null);
    } catch {
      return upstream("フォルダを読めませんでした");
    }
  }

  async findDefault(): Promise<Result<DirectoryRow | null>> {
    try {
      const row = await this.db
        .select()
        .from(directories)
        .where(eq(directories.isDefault, true))
        .get();
      return ok(row ?? null);
    } catch {
      return upstream("既定のフォルダを読めませんでした");
    }
  }

  /** 対象の親をたどった祖先（対象自身は含まない）。ルートから対象の手前まで。 */
  async findAncestors(id: string): Promise<Result<DirectoryRow[]>> {
    try {
      const rows = await this.db.all<RawDirectoryRow>(sql`
        WITH RECURSIVE chain(id, parent_id) AS (
          SELECT id, parent_id FROM directories WHERE id = ${id}
          UNION ALL
          SELECT d.id, d.parent_id FROM directories d JOIN chain c ON d.id = c.parent_id
        )
        SELECT d.* FROM directories d
        JOIN chain c ON d.id = c.id
        WHERE d.id <> ${id}
        ORDER BY d.depth ASC
      `);
      return ok(rows.map(fromRaw));
    } catch {
      return upstream("フォルダの階層を読めませんでした");
    }
  }

  /** 対象自身を含む子孫。浅い順。 */
  async findDescendants(id: string): Promise<Result<DirectoryRow[]>> {
    try {
      const rows = await this.db.all<RawDirectoryRow>(sql`
        WITH RECURSIVE tree(id) AS (
          SELECT id FROM directories WHERE id = ${id}
          UNION ALL
          SELECT d.id FROM directories d JOIN tree t ON d.parent_id = t.id
        )
        SELECT d.* FROM directories d
        JOIN tree t ON d.id = t.id
        ORDER BY d.depth ASC, lower(d.name) ASC
      `);
      return ok(rows.map(fromRaw));
    } catch {
      return upstream("フォルダの階層を読めませんでした");
    }
  }

  async hasChildren(id: string): Promise<Result<boolean>> {
    try {
      const row = await this.db
        .select({ id: directories.id })
        .from(directories)
        .where(eq(directories.parentId, id))
        .limit(1)
        .get();
      return ok(row !== undefined);
    } catch {
      return upstream("フォルダを読めませんでした");
    }
  }

  async create(input: NewDirectory): Promise<Result<DirectoryRow>> {
    try {
      const row = await this.insertQuery(input).returning().get();
      return ok(row);
    } catch (err) {
      switch (classify(err)) {
        case "unique":
          return conflict(NAME_TAKEN);
        case "foreign_key":
        case "rule":
          return invalid("このフォルダは作れません");
        default:
          return upstream("フォルダを作れませんでした");
      }
    }
  }

  /** 新しいディレクトリを作る文。batch に混ぜるときに使う。 */
  createStatement(input: NewDirectory): DirectoryBatchStatement {
    return this.insertQuery(input);
  }

  async updateMetadata(
    id: string,
    fields: { name?: string; description?: string; updatedAt: string }
  ): Promise<Result<DirectoryRow | null>> {
    try {
      const row = await this.db
        .update(directories)
        .set(fields)
        .where(eq(directories.id, id))
        .returning()
        .get();
      return ok(row ?? null);
    } catch (err) {
      switch (classify(err)) {
        case "unique":
          return conflict(NAME_TAKEN);
        case "rule":
          return invalid("このフォルダは変更できません");
        default:
          return upstream("フォルダを更新できませんでした");
      }
    }
  }

  /** 親・深さ・名前・説明をまとめて付け替える文。 */
  updateParentAndDepthStatement(
    id: string,
    fields: {
      parentId: string | null;
      depth: number;
      name?: string;
      description?: string;
      updatedAt: string;
    }
  ): DirectoryBatchStatement {
    return this.db.update(directories).set(fields).where(eq(directories.id, id));
  }

  /** 深さだけを付け替える文（移動した部分木の子孫用）。 */
  updateDepthStatement(
    id: string,
    fields: { depth: number; updatedAt: string }
  ): DirectoryBatchStatement {
    return this.db.update(directories).set(fields).where(eq(directories.id, id));
  }

  /** 削除する。既定・子・スキルが残るものは conflict。消した行があれば true。 */
  async deleteById(id: string): Promise<Result<boolean>> {
    try {
      const row = await this.db
        .delete(directories)
        .where(eq(directories.id, id))
        .returning({ id: directories.id })
        .get();
      return ok(row !== undefined);
    } catch (err) {
      const kind = classify(err);
      if (kind === "foreign_key" || kind === "rule") {
        return conflict("中身が残っているか既定のフォルダなので削除できません");
      }
      return upstream("フォルダを削除できませんでした");
    }
  }

  /** 書き込みを 1 回の batch（トランザクション）で実行する。 */
  async commit(statements: readonly DirectoryBatchStatement[]): Promise<Result<void>> {
    try {
      const batch = (this.db as BatchCapableDb).batch;
      if (typeof batch === "function") {
        await batch.call(this.db, statements);
      } else {
        for (const statement of statements) await statement.execute();
      }
      return ok(undefined);
    } catch (err) {
      switch (classify(err)) {
        case "unique":
          return conflict(NAME_TAKEN);
        case "foreign_key":
        case "rule":
          return invalid("この場所には移せません");
        default:
          return upstream("フォルダを保存できませんでした");
      }
    }
  }

  private insertQuery(input: NewDirectory) {
    return this.db.insert(directories).values({ ...input, isDefault: input.isDefault ?? false });
  }
}
