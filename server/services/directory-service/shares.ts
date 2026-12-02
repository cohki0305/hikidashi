import { invalid, notFound, ok, type Result, upstream } from "@/server/lib/result";
import type { DirectoryRepository } from "@/server/repositories/directory-repository";
import type {
  DirectoryShareRepository,
  DirectoryShareRow
} from "@/server/repositories/directory-share-repository";
import type { MemberRepository } from "@/server/repositories/member-repository";
import type { PermissionService } from "@/server/services/permission-service";
import {
  type DirectoryRole,
  type DirectoryShareItem,
  type DirectorySharesResponse,
  directoryShareItemSchema,
  type PrincipalType
} from "@/shared/schemas/directories";

export type DirectorySharesDeps = {
  directories: Pick<DirectoryRepository, "findAncestors">;
  shares: DirectoryShareRepository;
  members: Pick<MemberRepository, "find">;
  permissions: Pick<PermissionService, "requireDirectoryRole" | "listAccessibleDirectories">;
  now: () => string;
  newId: (prefix: string) => string;
};

function toShareItem(row: DirectoryShareRow): Result<DirectoryShareItem> {
  const parsed = directoryShareItemSchema.safeParse(row);
  return parsed.success ? ok(parsed.data) : upstream("共有の設定を読めませんでした");
}

function requireManager(deps: DirectorySharesDeps, email: string, directoryId: string) {
  return deps.permissions.requireDirectoryRole(email, directoryId, "manager", {
    hideWhenInvisible: true
  });
}

/** manager であり、共有がこのフォルダのものであることを確かめる（別フォルダの共有は見せない）。 */
async function ownShare(
  deps: DirectorySharesDeps,
  email: string,
  directoryId: string,
  shareId: string
) {
  const role = await requireManager(deps, email, directoryId);
  if (!role.ok) return role;
  const found = await deps.shares.findById(shareId);
  if (!found.ok) return found;
  if (found.value?.directoryId !== directoryId) return notFound("共有の設定が見つかりません");
  return ok(found.value);
}

/** フォルダの直接共有と上位フォルダからの引き継ぎ共有を返す。 */
export async function listDirectoryShares(
  deps: DirectorySharesDeps,
  email: string,
  directoryId: string
): Promise<Result<DirectorySharesResponse>> {
  const role = await requireManager(deps, email, directoryId);
  if (!role.ok) return role;
  const rows = await deps.shares.listByDirectoryId(directoryId);
  if (!rows.ok) return rows;
  const ancestors = await deps.directories.findAncestors(directoryId);
  if (!ancestors.ok) return ancestors;
  const accessible = await deps.permissions.listAccessibleDirectories(email);
  if (!accessible.ok) return accessible;
  const visible = new Map(accessible.value.map((d) => [d.id, d]));
  const visibleAncestors = ancestors.value.flatMap((a) => visible.get(a.id) ?? []);
  const up = await deps.shares.listByDirectoryIds(visibleAncestors.map((a) => a.id));
  if (!up.ok) return up;

  const parse = (list: DirectoryShareRow[]) =>
    list.flatMap((r) => {
      const p = directoryShareItemSchema.safeParse(r);
      return p.success ? [p.data] : [];
    });
  const inherited = visibleAncestors.flatMap((a) =>
    parse(up.value.filter((r) => r.directoryId === a.id)).map((s) => ({
      sourceDirectoryId: a.id,
      sourceDirectoryName: a.name,
      sourceDirectoryPath: a.path,
      principalType: s.principalType,
      principalId: s.principalId,
      role: s.role
    }))
  );
  const direct = parse(rows.value);
  return ok({ direct, inherited });
}

/** フォルダの共有を追加する。 */
export async function createDirectoryShare(
  deps: DirectorySharesDeps,
  email: string,
  directoryId: string,
  input: { principalType: PrincipalType; principalId: string; role: DirectoryRole }
): Promise<Result<DirectoryShareItem>> {
  const role = await requireManager(deps, email, directoryId);
  if (!role.ok) return role;

  let principalId = "*";
  if (input.principalType === "member") {
    principalId = input.principalId.trim().toLowerCase();
    if (principalId === "") return invalid("共有する相手を指定してください");
    const member = await deps.members.find(principalId);
    if (!member.ok) return member;
    if (!member.value || member.value.removedAt) return notFound("メンバーが見つかりません");
  }
  const now = deps.now();
  const created = await deps.shares.create({
    id: deps.newId("share"),
    directoryId,
    principalId,
    role: input.role,
    principalType: input.principalType,
    createdBy: email.toLowerCase(),
    createdAt: now,
    updatedAt: now
  });
  return created.ok ? toShareItem(created.value) : created;
}

/** フォルダの共有ロールを変更する。 */
export async function updateDirectoryShare(
  deps: DirectorySharesDeps,
  email: string,
  directoryId: string,
  shareId: string,
  input: { role: DirectoryRole }
): Promise<Result<DirectoryShareItem>> {
  const share = await ownShare(deps, email, directoryId, shareId);
  if (!share.ok) return share;
  const updated = await deps.shares.updateRole(shareId, { ...input, updatedAt: deps.now() });
  if (!updated.ok) return updated;
  return updated.value ? toShareItem(updated.value) : notFound("共有の設定が見つかりません");
}

/** フォルダの共有を削除する。 */
export async function deleteDirectoryShare(
  deps: DirectorySharesDeps,
  email: string,
  directoryId: string,
  shareId: string
): Promise<Result<void>> {
  const share = await ownShare(deps, email, directoryId, shareId);
  if (!share.ok) return share;
  const removed = await deps.shares.deleteById(shareId);
  if (!removed.ok) return removed;
  return removed.value ? ok(undefined) : notFound("共有の設定が見つかりません");
}
