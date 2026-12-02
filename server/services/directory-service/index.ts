import { conflict, forbidden, notFound, ok, type Result } from "@/server/lib/result";
import type { DirectoryRepository, DirectoryRow } from "@/server/repositories/directory-repository";
import type { DirectoryShareRepository } from "@/server/repositories/directory-share-repository";
import type { MemberRepository } from "@/server/repositories/member-repository";
import type { SkillRepository } from "@/server/repositories/skill-repository";
import type { PermissionService } from "@/server/services/permission-service";
import type {
  DirectoryItem,
  DirectoryRole,
  DirectoryShareItem,
  DirectorySharesResponse,
  PrincipalType
} from "@/shared/schemas/directories";
import {
  createDirectoryShare,
  type DirectorySharesDeps,
  deleteDirectoryShare,
  listDirectoryShares,
  updateDirectoryShare
} from "./shares";

export type DirectoryServiceDeps = {
  directories: DirectoryRepository;
  shares: DirectoryShareRepository;
  skills: Pick<SkillRepository, "countGroupedByDirectory" | "countByDirectoryId">;
  members: Pick<MemberRepository, "find">;
  permissions: PermissionService;
  now?: () => Date;
  newId?: () => string;
};

/** フォルダの作成・変更・削除と、フォルダごとの共有を受け持つ。 */
export class DirectoryService {
  constructor(private readonly deps: DirectoryServiceDeps) {}

  private now(): string {
    return (this.deps.now?.() ?? new Date()).toISOString();
  }

  private newId(prefix: string): string {
    return this.deps.newId?.() ?? `${prefix}_${crypto.randomUUID()}`;
  }

  private requireManager(email: string, id: string) {
    return this.deps.permissions.requireDirectoryRole(email, id, "manager", {
      hideWhenInvisible: true
    });
  }

  async listForMember(
    email: string,
    minRole: DirectoryRole = "viewer"
  ): Promise<Result<DirectoryItem[]>> {
    const resolved = await this.deps.permissions.listAccessibleDirectories(email, minRole);
    if (!resolved.ok) return resolved;
    const counts = await this.deps.skills.countGroupedByDirectory();
    if (!counts.ok) return counts;
    const managerIds = resolved.value.filter((d) => d.role === "manager").map((d) => d.id);
    const withMemberShares = new Set<string>();
    if (managerIds.length > 0) {
      const rows = await this.deps.shares.listByDirectoryIds(managerIds);
      if (!rows.ok) return rows;
      for (const row of rows.value) {
        if (row.principalType === "member") withMemberShares.add(row.directoryId);
      }
    }
    return ok(
      resolved.value.map((d) => ({
        ...d,
        skillCount: counts.value.get(d.id) ?? 0,
        hasMemberShares: withMemberShares.has(d.id)
      }))
    );
  }

  private async itemFor(email: string, id: string): Promise<Result<DirectoryItem>> {
    const items = await this.listForMember(email);
    if (!items.ok) return items;
    const item = items.value.find((d) => d.id === id);
    return item ? ok(item) : notFound("フォルダが見つかりません");
  }

  /** 親（ルートなら管理者）に対して manager 以上かを確かめる。 */
  private async requireParentAccess(email: string, parentId: string | null): Promise<Result<void>> {
    if (parentId === null) {
      return (await this.deps.permissions.isAdmin(email))
        ? ok(undefined)
        : forbidden("いちばん上のフォルダは管理者だけが扱えます");
    }
    const role = await this.requireManager(email, parentId);
    return role.ok ? ok(undefined) : role;
  }

  async create(
    email: string,
    input: { name: string; description?: string; parentId: string | null }
  ): Promise<Result<DirectoryItem>> {
    const access = await this.requireParentAccess(email, input.parentId);
    if (!access.ok) return access;
    const placed = await this.deps.permissions.assertCanCreateChildDirectory(input.parentId);
    if (!placed.ok) return placed;

    const now = this.now();
    const id = this.newId("dir");
    const statements = [
      this.deps.directories.createStatement({
        id,
        name: input.name,
        description: input.description ?? "",
        parentId: input.parentId,
        depth: placed.value.depth,
        createdBy: email.toLowerCase(),
        createdAt: now,
        updatedAt: now
      })
    ];
    if (input.parentId === null) {
      statements.push(
        this.deps.shares.createStatement({
          id: this.newId("share"),
          directoryId: id,
          principalType: "member",
          principalId: email.toLowerCase(),
          role: "manager",
          createdBy: email.toLowerCase(),
          createdAt: now,
          updatedAt: now
        })
      );
    }
    const committed = await this.deps.directories.commit(statements);
    return committed.ok ? this.itemFor(email, id) : committed;
  }

  async update(
    email: string,
    id: string,
    input: { name?: string; description?: string; parentId?: string | null }
  ): Promise<Result<DirectoryItem>> {
    const role = await this.requireManager(email, id);
    if (!role.ok) return role;
    const current = await this.deps.directories.findById(id);
    if (!current.ok) return current;
    if (current.value === null) return notFound("フォルダが見つかりません");

    if (input.parentId !== undefined && input.parentId !== current.value.parentId) {
      const moved = await this.move(email, current.value, input.parentId, {
        ...(input.name === undefined ? {} : { name: input.name }),
        ...(input.description === undefined ? {} : { description: input.description })
      });
      if (!moved.ok) return moved;
    } else if (input.name !== undefined || input.description !== undefined) {
      const updated = await this.deps.directories.updateMetadata(id, {
        ...(input.name === undefined ? {} : { name: input.name }),
        ...(input.description === undefined ? {} : { description: input.description }),
        updatedAt: this.now()
      });
      if (!updated.ok) return updated;
      if (updated.value === null) return notFound("フォルダが見つかりません");
    }
    return this.itemFor(email, id);
  }

  /** 部分木ごと付け替える。名前・説明も含め浅い順に 1 回の batch で更新する。 */
  private async move(
    email: string,
    target: DirectoryRow,
    newParentId: string | null,
    metadata: { name?: string; description?: string }
  ): Promise<Result<void>> {
    const access = await this.requireParentAccess(email, newParentId);
    if (!access.ok) return access;
    const plan = await this.deps.permissions.assertCanMoveDirectory(target.id, newParentId);
    if (!plan.ok) return plan;

    const { newDepth, depthDelta, descendants } = plan.value;
    const updatedAt = this.now();
    const statements = [
      this.deps.directories.updateParentAndDepthStatement(target.id, {
        parentId: newParentId,
        depth: newDepth,
        ...metadata,
        updatedAt
      }),
      ...descendants
        .filter((d) => d.id !== target.id)
        .map((d) =>
          this.deps.directories.updateDepthStatement(d.id, {
            depth: d.depth + depthDelta,
            updatedAt
          })
        )
    ];
    return this.deps.directories.commit(statements);
  }

  async destroy(email: string, id: string): Promise<Result<void>> {
    const role = await this.requireManager(email, id);
    if (!role.ok) return role;
    const found = await this.deps.directories.findById(id);
    if (!found.ok) return found;
    if (found.value?.isDefault) return forbidden("既定のフォルダは削除できません");

    const children = await this.deps.directories.hasChildren(id);
    if (!children.ok) return children;
    const count = await this.deps.skills.countByDirectoryId(id);
    if (!count.ok) return count;
    if (children.value || count.value > 0)
      return conflict("中身を移すか消してから削除してください");
    const removed = await this.deps.directories.deleteById(id);
    if (!removed.ok) return removed;
    return removed.value ? ok(undefined) : notFound("フォルダが見つかりません");
  }

  private shareDeps(): DirectorySharesDeps {
    return {
      directories: this.deps.directories,
      shares: this.deps.shares,
      members: this.deps.members,
      permissions: this.deps.permissions,
      now: () => this.now(),
      newId: (prefix) => this.newId(prefix)
    };
  }

  listShares(email: string, directoryId: string): Promise<Result<DirectorySharesResponse>> {
    return listDirectoryShares(this.shareDeps(), email, directoryId);
  }

  createShare(
    email: string,
    directoryId: string,
    input: { principalType: PrincipalType; principalId: string; role: DirectoryRole }
  ): Promise<Result<DirectoryShareItem>> {
    return createDirectoryShare(this.shareDeps(), email, directoryId, input);
  }

  updateShare(
    email: string,
    directoryId: string,
    shareId: string,
    input: { role: DirectoryRole }
  ): Promise<Result<DirectoryShareItem>> {
    return updateDirectoryShare(this.shareDeps(), email, directoryId, shareId, input);
  }

  deleteShare(email: string, directoryId: string, shareId: string): Promise<Result<void>> {
    return deleteDirectoryShare(this.shareDeps(), email, directoryId, shareId);
  }
}
