import { ok, type Result } from "@/server/lib/result";
import type { DirectoryRow } from "@/server/repositories/directory-repository";
import type { DirectoryShareRow } from "@/server/repositories/directory-share-repository";
import { type DirectoryRole, directoryRoleSchema } from "@/shared/schemas/directories";
import type { MemberRole } from "@/shared/schemas/members";

/** メールアドレスの前後の空白を除き、小文字にそろえる。 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** オーナーのメールアドレス一覧を正規化する。空の要素は除く。 */
export function normalizeOwnerEmails(emails: readonly string[]): ReadonlySet<string> {
  const normalized = new Set<string>();
  for (const email of emails) {
    const value = normalizeEmail(email);
    if (value.length > 0) normalized.add(value);
  }
  return normalized;
}

/** カンマ区切りの OWNER_EMAILS を、正規化した重複なしの配列にする。 */
export function parseOwnerEmails(raw: string | undefined): string[] {
  return [...normalizeOwnerEmails((raw ?? "").split(","))];
}

/** メンバーの記録を 1 件引ける入口。 */
export type MemberRoleLookup = {
  find(email: string): Promise<Result<{ role: MemberRole; removedAt: string | null } | null>>;
};

/**
 * メンバーのロールを決める。オーナーは常に admin（DB を見ない）。
 * 未登録・外した人は null。読めないときは失敗をそのまま返す。
 */
export async function resolveMemberRole(
  members: MemberRoleLookup,
  owners: ReadonlySet<string>,
  email: string
): Promise<Result<MemberRole | null>> {
  const normalized = normalizeEmail(email);
  if (normalized.length === 0) return ok(null);
  if (owners.has(normalized)) return ok("admin");
  const found = await members.find(normalized);
  if (!found.ok) return found;
  if (found.value === null || found.value.removedAt !== null) return ok(null);
  return ok(found.value.role);
}

/** ロールの強さ。大きいほど強い。 */
export const ROLE_RANK: Readonly<Record<DirectoryRole, number>> = {
  viewer: 1,
  editor: 2,
  manager: 3
};

/** 強い方のロールを返す。null は「権限なし」。 */
export function maxDirectoryRole(
  a: DirectoryRole | null,
  b: DirectoryRole | null
): DirectoryRole | null {
  if (a === null) return b;
  if (b === null) return a;
  return ROLE_RANK[a] >= ROLE_RANK[b] ? a : b;
}

/** 実際のロールが、必要なロール以上か。 */
export function hasAtLeastRole(actual: DirectoryRole | null, required: DirectoryRole): boolean {
  return actual !== null && ROLE_RANK[actual] >= ROLE_RANK[required];
}

/** 実効権限つきのディレクトリ。path は見えている範囲で組み立てる。 */
export type ResolvedDirectory = {
  id: string;
  name: string;
  description: string;
  parentId: string | null;
  depth: number;
  isDefault: boolean;
  path: string;
  role: DirectoryRole;
};

/**
 * 親→子の順に権限を加算継承して、見えるディレクトリだけを返す。
 * shares は呼び出すメンバーに効くもの（個別・全員）だけを渡す。
 * 実効権限 = max(親の実効権限, このフォルダへの共有の最大)。isAdmin なら全部 manager。
 */
export function resolveDirectoryTreeRoles(
  directories: readonly DirectoryRow[],
  shares: readonly DirectoryShareRow[],
  options: { isAdmin: boolean }
): ResolvedDirectory[] {
  const direct = new Map<string, DirectoryRole>();
  for (const share of shares) {
    const parsed = directoryRoleSchema.safeParse(share.role);
    if (!parsed.success) continue;
    direct.set(
      share.directoryId,
      maxDirectoryRole(direct.get(share.directoryId) ?? null, parsed.data) as DirectoryRole
    );
  }

  const sorted = [...directories].sort((a, b) => a.depth - b.depth);
  const resolved = new Map<string, ResolvedDirectory>();
  for (const d of sorted) {
    const parent = d.parentId === null ? undefined : resolved.get(d.parentId);
    const role = options.isAdmin
      ? "manager"
      : maxDirectoryRole(parent?.role ?? null, direct.get(d.id) ?? null);
    if (role === null) continue;
    resolved.set(d.id, {
      id: d.id,
      name: d.name,
      description: d.description,
      parentId: d.parentId,
      depth: d.depth,
      isDefault: d.isDefault,
      path: parent ? `${parent.path}/${d.name}` : d.name,
      role
    });
  }
  return [...resolved.values()];
}
