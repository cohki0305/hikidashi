import { and, desc, eq, inArray, or } from "drizzle-orm";
import type { SkillDb } from "@/server/db";
import { directoryShares } from "@/server/db/schema";
import { conflict, invalid, ok, type Result, upstream } from "@/server/lib/result";
import type { DirectoryRole, PrincipalType } from "@/shared/schemas/directories";

/** directory_shares テーブルの 1 行。 */
export type DirectoryShareRow = typeof directoryShares.$inferSelect;

/** 新しい共有の入力。 */
export type NewDirectoryShare = {
  id: string;
  directoryId: string;
  principalType: PrincipalType;
  principalId: string;
  role: DirectoryRole;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

/** batch にまとめる書き込み 1 文。 */
export type DirectoryShareBatchStatement = { execute: () => Promise<unknown> };

/** D1 の 1 クエリあたりのバインド変数上限（100）に収める件数。 */
const CHUNK_SIZE = 100;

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

/** directory_shares テーブルの読み書き。 */
export class DirectoryShareRepository {
  constructor(private readonly db: SkillDb) {}

  async findById(id: string): Promise<Result<DirectoryShareRow | null>> {
    try {
      const row = await this.db
        .select()
        .from(directoryShares)
        .where(eq(directoryShares.id, id))
        .get();
      return ok(row ?? null);
    } catch {
      return upstream("共有の設定を読めませんでした");
    }
  }

  async findByDirectoryAndPrincipal(
    directoryId: string,
    principalType: PrincipalType,
    principalId: string
  ): Promise<Result<DirectoryShareRow | null>> {
    try {
      const row = await this.db
        .select()
        .from(directoryShares)
        .where(
          and(
            eq(directoryShares.directoryId, directoryId),
            eq(directoryShares.principalType, principalType),
            eq(directoryShares.principalId, principalId)
          )
        )
        .get();
      return ok(row ?? null);
    } catch {
      return upstream("共有の設定を読めませんでした");
    }
  }

  async listByDirectoryId(directoryId: string): Promise<Result<DirectoryShareRow[]>> {
    try {
      const rows = await this.db
        .select()
        .from(directoryShares)
        .where(eq(directoryShares.directoryId, directoryId))
        .orderBy(directoryShares.createdAt, directoryShares.id)
        .all();
      return ok(rows);
    } catch {
      return upstream("共有の設定を読めませんでした");
    }
  }

  /** 複数フォルダの共有をまとめて読む。100 件ずつ分けて引き、結合後に並べ直す。 */
  async listByDirectoryIds(directoryIds: readonly string[]): Promise<Result<DirectoryShareRow[]>> {
    try {
      const all: DirectoryShareRow[] = [];
      for (let i = 0; i < directoryIds.length; i += CHUNK_SIZE) {
        const chunk = directoryIds.slice(i, i + CHUNK_SIZE);
        const rows = await this.db
          .select()
          .from(directoryShares)
          .where(inArray(directoryShares.directoryId, chunk))
          .all();
        all.push(...rows);
      }
      all.sort((a, b) =>
        a.createdAt === b.createdAt
          ? a.id.localeCompare(b.id)
          : a.createdAt.localeCompare(b.createdAt)
      );
      return ok(all);
    } catch {
      return upstream("共有の設定を読めませんでした");
    }
  }

  /** そのメンバー本人宛と、全メンバー宛の共有。メールは小文字にそろえて探す。 */
  async listForMember(email: string): Promise<Result<DirectoryShareRow[]>> {
    try {
      const rows = await this.db
        .select()
        .from(directoryShares)
        .where(
          or(
            and(
              eq(directoryShares.principalType, "member"),
              eq(directoryShares.principalId, email.toLowerCase())
            ),
            and(
              eq(directoryShares.principalType, "all_members"),
              eq(directoryShares.principalId, "*")
            )
          )
        )
        .orderBy(desc(directoryShares.updatedAt), directoryShares.id)
        .all();
      return ok(rows);
    } catch {
      return upstream("共有の設定を読めませんでした");
    }
  }

  async create(input: NewDirectoryShare): Promise<Result<DirectoryShareRow>> {
    try {
      const row = await this.db.insert(directoryShares).values(input).returning().get();
      return ok(row);
    } catch (err) {
      const text = errorText(err);
      if (text.includes("UNIQUE constraint failed")) {
        return conflict("すでにこの相手と共有しています");
      }
      if (text.includes("FOREIGN KEY constraint failed") || text.includes("CHECK constraint")) {
        return invalid("この共有は設定できません");
      }
      return upstream("共有を設定できませんでした");
    }
  }

  /** 共有を作る文。batch に混ぜるときに使う。 */
  createStatement(input: NewDirectoryShare): DirectoryShareBatchStatement {
    return this.db.insert(directoryShares).values(input);
  }

  async updateRole(
    id: string,
    fields: { role: DirectoryRole; updatedAt: string }
  ): Promise<Result<DirectoryShareRow | null>> {
    try {
      const row = await this.db
        .update(directoryShares)
        .set(fields)
        .where(eq(directoryShares.id, id))
        .returning()
        .get();
      return ok(row ?? null);
    } catch {
      return upstream("共有を更新できませんでした");
    }
  }

  /** 消した行があれば true。 */
  async deleteById(id: string): Promise<Result<boolean>> {
    try {
      const row = await this.db
        .delete(directoryShares)
        .where(eq(directoryShares.id, id))
        .returning({ id: directoryShares.id })
        .get();
      return ok(row !== undefined);
    } catch {
      return upstream("共有を削除できませんでした");
    }
  }

  /** そのメンバー本人宛の共有だけを消す文（全メンバー宛は消さない）。 */
  deleteByMemberEmailStatement(email: string): DirectoryShareBatchStatement {
    return this.db
      .delete(directoryShares)
      .where(
        and(
          eq(directoryShares.principalType, "member"),
          eq(directoryShares.principalId, email.toLowerCase())
        )
      );
  }
}
