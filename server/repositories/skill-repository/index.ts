import { desc, eq, inArray, sql } from "drizzle-orm";
import { createDb, type SkillDb } from "@/server/db";
import { skills } from "@/server/db/schema";
import { ok, type Result, upstream } from "@/server/lib/result";
import { DEFAULT_DIRECTORY_ID } from "@/shared/schemas/directories";

/** D1 が 1 回の問い合わせで束縛できる値の上限。 */
const MAX_NAMES_PER_QUERY = 100;

/** skills テーブルの 1 行。 */
export type SkillRow = typeof skills.$inferSelect;

/** 新しく作るスキル。directoryId を省くと既定ディレクトリに入る。 */
export type NewSkillRow = Omit<SkillRow, "directoryId"> & { directoryId?: string };

/** batch にまとめる書き込み 1 文。 */
type BatchStatement = { execute: () => Promise<unknown> };

/** D1 の束縛からスキル API が使う DB ハンドルを作る。 */
export function createSkillDb(d1: D1Database): SkillDb {
  return createDb(d1);
}

/** skills テーブルの読み書き。 */
export class SkillRepository {
  constructor(private readonly db: SkillDb) {}

  /** 一覧は updated_at の新しい順。 */
  async list(): Promise<Result<SkillRow[]>> {
    try {
      return ok(await this.db.select().from(skills).orderBy(desc(skills.updatedAt)).all());
    } catch {
      return upstream("スキル一覧を読めませんでした");
    }
  }

  /** 名前で 1 件引く。無ければ null。 */
  async findByName(name: string): Promise<Result<SkillRow | null>> {
    try {
      const row = await this.db.select().from(skills).where(eq(skills.name, name)).get();
      return ok(row ?? null);
    } catch {
      return upstream("スキルを読めませんでした");
    }
  }

  /** 複数の名前のスキルをまとめて返す。無い名前は結果に含めない。 */
  async findByNames(names: readonly string[]): Promise<Result<SkillRow[]>> {
    if (names.length === 0) return ok([]);
    try {
      const rows: SkillRow[] = [];
      for (let start = 0; start < names.length; start += MAX_NAMES_PER_QUERY) {
        const batch = names.slice(start, start + MAX_NAMES_PER_QUERY);
        rows.push(
          ...(await this.db
            .select()
            .from(skills)
            .where(inArray(skills.name, [...batch]))
            .all())
        );
      }
      return ok(rows);
    } catch {
      return upstream("スキルを読めませんでした");
    }
  }

  /** 新しいスキルを作る文。 */
  insertStatement(row: NewSkillRow): BatchStatement {
    return this.db
      .insert(skills)
      .values({ ...row, directoryId: row.directoryId ?? DEFAULT_DIRECTORY_ID });
  }

  /** 指定ディレクトリ直下のスキルを updated_at の新しい順（同時刻は名前順）に返す。 */
  async listByDirectoryIds(directoryIds: readonly string[]): Promise<Result<SkillRow[]>> {
    if (directoryIds.length === 0) return ok([]);
    try {
      const rows: SkillRow[] = [];
      for (let start = 0; start < directoryIds.length; start += MAX_NAMES_PER_QUERY) {
        const chunk = directoryIds.slice(start, start + MAX_NAMES_PER_QUERY);
        rows.push(
          ...(await this.db
            .select()
            .from(skills)
            .where(inArray(skills.directoryId, [...chunk]))
            .all())
        );
      }
      rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.name.localeCompare(b.name));
      return ok(rows);
    } catch {
      return upstream("スキル一覧を読めませんでした");
    }
  }

  /** ディレクトリ直下のスキル数。 */
  async countByDirectoryId(directoryId: string): Promise<Result<number>> {
    try {
      const row = await this.db
        .select({ count: sql<number>`count(*)` })
        .from(skills)
        .where(eq(skills.directoryId, directoryId))
        .get();
      return ok(Number(row?.count ?? 0));
    } catch {
      return upstream("スキル数を読めませんでした");
    }
  }

  /** ディレクトリごとのスキル数。スキルが無いディレクトリは含めない。 */
  async countGroupedByDirectory(): Promise<Result<Map<string, number>>> {
    try {
      const rows = await this.db
        .select({ directoryId: skills.directoryId, count: sql<number>`count(*)` })
        .from(skills)
        .groupBy(skills.directoryId)
        .all();
      return ok(new Map(rows.map((row) => [row.directoryId, Number(row.count)])));
    } catch {
      return upstream("スキル数を読めませんでした");
    }
  }

  /** スキルを別のディレクトリへ移す。実際に更新できたら true。 */
  async updateDirectoryId(
    id: string,
    fields: { directoryId: string; updatedAt: string }
  ): Promise<Result<boolean>> {
    try {
      const rows = await this.db
        .update(skills)
        .set(fields)
        .where(eq(skills.id, id))
        .returning({ id: skills.id })
        .all();
      return ok(rows.length > 0);
    } catch {
      return upstream("スキルを移せませんでした");
    }
  }

  /** スキルを消す。版とファイルは DB の連鎖削除で消える。実際に消せたら true。 */
  async deleteById(id: string): Promise<Result<boolean>> {
    try {
      const rows = await this.db
        .delete(skills)
        .where(eq(skills.id, id))
        .returning({ id: skills.id })
        .all();
      return ok(rows.length > 0);
    } catch {
      return upstream("スキルを消せませんでした");
    }
  }

  /** スキルの表示と最新版を更新する文。 */
  updateStatement(
    id: string,
    fields: Pick<SkillRow, "title" | "description" | "latestVersion" | "updatedAt">
  ): BatchStatement {
    return this.db.update(skills).set(fields).where(eq(skills.id, id));
  }
}
