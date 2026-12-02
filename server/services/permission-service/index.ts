import { forbidden, invalid, notFound, ok, type Result } from "@/server/lib/result";
import type { DirectoryRepository, DirectoryRow } from "@/server/repositories/directory-repository";
import type { DirectoryShareRepository } from "@/server/repositories/directory-share-repository";
import type { MemberRepository } from "@/server/repositories/member-repository";
import type { DirectoryRole } from "@/shared/schemas/directories";
import type { MemberRole } from "@/shared/schemas/members";
import {
  hasAtLeastRole,
  normalizeEmail,
  normalizeOwnerEmails,
  type ResolvedDirectory,
  resolveDirectoryTreeRoles,
  resolveMemberRole
} from "./roles";

/** フォルダの深さの上限（0 始まり。5 階層 = depth 4 まで）。 */
const MAX_DEPTH = 4;

export type PermissionServiceDeps = {
  directories: Pick<
    DirectoryRepository,
    "listAll" | "findById" | "findAncestors" | "findDescendants"
  >;
  shares: Pick<DirectoryShareRepository, "listByDirectoryIds" | "listForMember">;
  members: Pick<MemberRepository, "find">;
  ownerEmails: readonly string[];
};

/** フォルダの権限を評価する。読めないときは許可せず、閉じる側に倒す。 */
export class PermissionService {
  private readonly owners: ReadonlySet<string>;

  constructor(private readonly deps: PermissionServiceDeps) {
    this.owners = normalizeOwnerEmails(deps.ownerEmails);
  }

  private memberRole(email: string): Promise<Result<MemberRole | null>> {
    return resolveMemberRole(this.deps.members, this.owners, email);
  }

  async isMember(email: string): Promise<boolean> {
    const role = await this.memberRole(email);
    return role.ok && role.value !== null;
  }

  async isAdmin(email: string): Promise<boolean> {
    return (await this.getMemberRole(email)) === "admin";
  }

  async getMemberRole(email: string): Promise<MemberRole | null> {
    const role = await this.memberRole(email);
    return role.ok ? role.value : null;
  }

  async effectiveDirectoryRole(
    email: string,
    directoryId: string
  ): Promise<Result<DirectoryRole | null>> {
    const memberRole = await this.memberRole(email);
    if (!memberRole.ok) return memberRole;
    if (memberRole.value === null) return ok(null);

    const target = await this.deps.directories.findById(directoryId);
    if (!target.ok) return target;
    if (target.value === null) return ok(null);
    if (memberRole.value === "admin") return ok("manager");

    const ancestors = await this.deps.directories.findAncestors(directoryId);
    if (!ancestors.ok) return ancestors;
    const shares = await this.deps.shares.listForMember(normalizeEmail(email));
    if (!shares.ok) return shares;

    const resolved = resolveDirectoryTreeRoles([...ancestors.value, target.value], shares.value, {
      isAdmin: false
    });
    return ok(resolved.find((d) => d.id === directoryId)?.role ?? null);
  }

  async listAccessibleDirectories(
    email: string,
    minRole: DirectoryRole = "viewer"
  ): Promise<Result<ResolvedDirectory[]>> {
    const memberRole = await this.memberRole(email);
    if (!memberRole.ok) return memberRole;
    if (memberRole.value === null) return ok([]);

    const all = await this.deps.directories.listAll();
    if (!all.ok) return all;
    const isAdmin = memberRole.value === "admin";
    const shares = isAdmin ? ok([]) : await this.deps.shares.listForMember(normalizeEmail(email));
    if (!shares.ok) return shares;
    const resolved = resolveDirectoryTreeRoles(all.value, shares.value, { isAdmin });
    return ok(resolved.filter((d) => hasAtLeastRole(d.role, minRole)));
  }

  listWritableDirectories(email: string): Promise<Result<ResolvedDirectory[]>> {
    return this.listAccessibleDirectories(email, "editor");
  }

  async requireDirectoryRole(
    email: string,
    directoryId: string,
    minRole: DirectoryRole,
    options: { hideWhenInvisible?: boolean } = {}
  ): Promise<Result<DirectoryRole>> {
    const role = await this.effectiveDirectoryRole(email, directoryId);
    if (!role.ok) return role;
    if (role.value === null) {
      return options.hideWhenInvisible
        ? notFound("フォルダが見つかりません")
        : forbidden("このフォルダを使う権限がありません");
    }
    if (!hasAtLeastRole(role.value, minRole)) {
      return forbidden("このフォルダを使う権限がありません");
    }
    return ok(role.value);
  }

  /** スキルの置き場の権限を確かめる。見えない場合は存在を明かさず notFound。 */
  async requireSkillRole(
    email: string,
    skillDirectoryId: string,
    minRole: DirectoryRole
  ): Promise<Result<DirectoryRole>> {
    return this.requireDirectoryRole(email, skillDirectoryId, minRole, {
      hideWhenInvisible: true
    });
  }

  async assertCanCreateChildDirectory(parentId: string | null): Promise<Result<{ depth: number }>> {
    if (parentId === null) return ok({ depth: 0 });
    const parent = await this.deps.directories.findById(parentId);
    if (!parent.ok) return parent;
    if (parent.value === null) return notFound("親のフォルダが見つかりません");
    const depth = parent.value.depth + 1;
    if (depth > MAX_DEPTH) return invalid("フォルダは 5 階層までしか作れません");
    return ok({ depth });
  }

  async assertCanMoveDirectory(
    directoryId: string,
    newParentId: string | null
  ): Promise<
    Result<{
      target: DirectoryRow;
      newDepth: number;
      depthDelta: number;
      descendants: DirectoryRow[];
    }>
  > {
    const target = await this.deps.directories.findById(directoryId);
    if (!target.ok) return target;
    if (target.value === null) return notFound("フォルダが見つかりません");
    if (target.value.isDefault) return invalid("既定のフォルダは移せません");

    const descendants = await this.deps.directories.findDescendants(directoryId);
    if (!descendants.ok) return descendants;

    let newDepth = 0;
    if (newParentId !== null) {
      if (descendants.value.some((d) => d.id === newParentId)) {
        return invalid("自分自身やその中には移せません");
      }
      const parent = await this.deps.directories.findById(newParentId);
      if (!parent.ok) return parent;
      if (parent.value === null) return notFound("移動先のフォルダが見つかりません");
      newDepth = parent.value.depth + 1;
    }

    const depthDelta = newDepth - target.value.depth;
    const maxDepth = Math.max(...descendants.value.map((d) => d.depth), target.value.depth);
    if (maxDepth + depthDelta > MAX_DEPTH) {
      return invalid("フォルダは 5 階層までしか作れません");
    }
    return ok({
      target: target.value,
      newDepth,
      depthDelta,
      descendants: descendants.value
    });
  }
}
