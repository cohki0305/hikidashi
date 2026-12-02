import { hashToken, toBase64Url } from "@/server/lib/oauth/token";
import { forbidden, invalid, notFound, ok, type Result } from "@/server/lib/result";
import type { DirectoryShareRepository } from "@/server/repositories/directory-share-repository";
import type { InviteLinkRepository } from "@/server/repositories/invite-link-repository";
import type { MemberRepository } from "@/server/repositories/member-repository";
import type { OauthGrantRepository } from "@/server/repositories/oauth-grant-repository";
import {
  normalizeEmail,
  normalizeOwnerEmails,
  resolveMemberRole
} from "@/server/services/permission-service/roles";
import type { CreatedInvite, InviteItem, MemberItem, MemberRole } from "@/shared/schemas/members";

const DAY_MS = 24 * 60 * 60 * 1000;
/** 招待リンクの有効期間（7 日）。 */
const INVITE_TTL_MS = 7 * DAY_MS;
/** 使えない理由は区別せず、どれも同じ文言にする。 */
const UNUSABLE_INVITE_MESSAGE = "このリンクは使えません";

/** 招待の鍵。`hkd_iv_` + 32 バイトの base64url。 */
const generateInviteKey = () => `hkd_iv_${toBase64Url(crypto.getRandomValues(new Uint8Array(32)))}`;

export type MemberServiceDeps = {
  members: Pick<
    MemberRepository,
    | "find"
    | "listActive"
    | "upsertJoined"
    | "markRemoved"
    | "markRemovedStatement"
    | "commit"
    | "updateRole"
    | "countActiveAdmins"
  >;
  /** 外した人の個別共有をまとめて消す文を作る。 */
  directoryShares: Pick<DirectoryShareRepository, "deleteByMemberEmailStatement">;
  inviteLinks: Pick<
    InviteLinkRepository,
    "create" | "findByKeyHash" | "listByCreator" | "revoke" | "revokeByCreatorStatement"
  >;
  /** 外した人の OAuth のつながりをすべて取り消す文を作る。 */
  grants: Pick<OauthGrantRepository, "revokeByEmailStatement">;
  /** 常にメンバーとみなす人。外せない。 */
  ownerEmails: readonly string[];
  now?: () => Date;
  randomKey?: () => string;
  /** 招待リンクの URL に使う自分の URL。無ければ `/join?key=...` を返す。 */
  appUrl?: string;
};

/** メンバーの判定・招待リンク・一覧・外すを受け持つ。 */
export class MemberService {
  private readonly owners: ReadonlySet<string>;

  constructor(private readonly deps: MemberServiceDeps) {
    this.owners = normalizeOwnerEmails(deps.ownerEmails);
  }

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  /** オーナーか、外していないメンバーなら true。読めないときは入れない（fail closed）。 */
  async isMember(email: string): Promise<boolean> {
    return (await this.getRole(email)) !== null;
  }

  /** メンバーのロール。オーナーは常に admin。外した人・知らない人・読めないときは null。 */
  async getRole(email: string): Promise<MemberRole | null> {
    const role = await resolveMemberRole(this.deps.members, this.owners, email);
    return role.ok ? role.value : null;
  }

  /** 管理者なら true。読めないときは false（fail closed）。 */
  async isAdmin(email: string): Promise<boolean> {
    return (await this.getRole(email)) === "admin";
  }

  /** 招待リンクを作る。管理者だけが作れる。 */
  async createInvite(byEmail: string): Promise<Result<CreatedInvite>> {
    if (!(await this.isAdmin(byEmail))) return forbidden("招待リンクを作れるのは管理者だけです");

    const key = (this.deps.randomKey ?? generateInviteKey)();
    const now = this.now();
    const createdAt = now.toISOString();
    const expiresAt = new Date(now.getTime() + INVITE_TTL_MS).toISOString();
    const id = crypto.randomUUID();
    const created = await this.deps.inviteLinks.create({
      id,
      keyHash: await hashToken(key),
      createdBy: normalizeEmail(byEmail),
      createdAt,
      expiresAt,
      revokedAt: null
    });
    if (!created.ok) return created;

    const base = (this.deps.appUrl ?? "").replace(/\/+$/, "");
    return ok({ id, url: `${base}/join?key=${key}`, expiresAt });
  }

  /** 自分が作った、まだ使える招待リンクを新しい順に返す。鍵と url は返さない。 */
  async listInvites(byEmail: string): Promise<Result<InviteItem[]>> {
    if (!(await this.isAdmin(byEmail))) return forbidden("招待リンクを見られるのは管理者だけです");

    const listed = await this.deps.inviteLinks.listByCreator(normalizeEmail(byEmail));
    if (!listed.ok) return listed;

    const now = this.now().toISOString();
    return ok(
      listed.value
        .filter((link) => link.revokedAt === null && link.expiresAt > now)
        .map((link) => ({
          id: link.id,
          createdAt: link.createdAt,
          expiresAt: link.expiresAt
        }))
    );
  }

  /** リンクを開いた人をメンバーにする。すでにメンバーなら何もしない。 */
  async redeem(email: string, key: string): Promise<Result<{ joined: boolean }>> {
    const normalized = normalizeEmail(email);
    if (await this.isMember(normalized)) return ok({ joined: false });

    const now = this.now();
    const found = await this.deps.inviteLinks.findByKeyHash(await hashToken(key));
    if (!found.ok) return found;
    const link = found.value;
    if (link === null || link.revokedAt !== null || link.expiresAt <= now.toISOString())
      return invalid(UNUSABLE_INVITE_MESSAGE);

    const saved = await this.deps.members.upsertJoined({
      email: normalized,
      joinedAt: now.toISOString(),
      inviteLinkId: link.id
    });
    if (!saved.ok) return saved;
    return ok({ joined: true });
  }

  /** 有効なメンバーとオーナーを、入った日の新しい順に返す。メンバーだけが見られる。 */
  async list(byEmail: string): Promise<Result<MemberItem[]>> {
    if (!(await this.isMember(byEmail)))
      return forbidden("メンバー一覧を見られるのはメンバーだけです");

    const active = await this.deps.members.listActive();
    if (!active.ok) return active;

    const items = new Map<string, MemberItem>();
    for (const row of active.value) {
      items.set(row.email, {
        email: row.email,
        joinedAt: row.joinedAt,
        isOwner: false,
        role: row.role
      });
    }
    const fallbackJoinedAt = this.now().toISOString();
    for (const owner of this.owners) {
      const existing = items.get(owner);
      if (existing) items.set(owner, { ...existing, isOwner: true, role: "admin" });
      else
        items.set(owner, {
          email: owner,
          joinedAt: fallbackJoinedAt,
          isOwner: true,
          role: "admin"
        });
    }

    return ok(
      [...items.values()].sort(
        (a, b) => b.joinedAt.localeCompare(a.joinedAt) || a.email.localeCompare(b.email)
      )
    );
  }

  /** オーナーが居ないとき、最後の 1 名の有効な管理者なら true。読めないときも true（守る側に倒す）。 */
  private async isLastAdmin(target: { role: MemberRole }): Promise<boolean> {
    if (this.owners.size > 0 || target.role !== "admin") return false;
    const count = await this.deps.members.countActiveAdmins();
    return !count.ok || count.value <= 1;
  }

  /** メンバーを外す。管理者だけができる。オーナー・自分・最後の管理者は外せない。 */
  async remove(byEmail: string, target: string): Promise<Result<void>> {
    const actor = normalizeEmail(byEmail);
    if (!(await this.isAdmin(actor))) return forbidden("メンバーを外せるのは管理者だけです");

    const email = normalizeEmail(target);
    if (this.owners.has(email)) return forbidden("最初のメンバーは外せません");
    if (email === actor) return forbidden("自分は外せません");

    const found = await this.deps.members.find(email);
    if (!found.ok) return found;
    if (found.value === null || found.value.removedAt !== null)
      return notFound("そのメンバーは見つかりません");
    if (await this.isLastAdmin(found.value))
      return forbidden("最後の管理者は外せません。先に別の管理者を決めてください");

    const now = this.now().toISOString();
    const committed = await this.deps.members.commit([
      this.deps.members.markRemovedStatement({ email, removedAt: now, removedBy: actor }),
      this.deps.inviteLinks.revokeByCreatorStatement(email, now),
      this.deps.grants.revokeByEmailStatement(email, now),
      this.deps.directoryShares.deleteByMemberEmailStatement(email)
    ]);
    if (!committed.ok) return committed;
    return ok(undefined);
  }

  /** メンバーのロールを変える。管理者だけができる。オーナーと最後の管理者は下げられない。 */
  async updateRole(byEmail: string, target: string, role: MemberRole): Promise<Result<void>> {
    if (!(await this.isAdmin(byEmail))) return forbidden("ロールを変えられるのは管理者だけです");

    const email = normalizeEmail(target);
    if (this.owners.has(email) && role !== "admin")
      return forbidden("最初のメンバーのロールは変えられません");

    const found = await this.deps.members.find(email);
    if (!found.ok) return found;
    if (found.value === null || found.value.removedAt !== null)
      return notFound("そのメンバーは見つかりません");
    if (role !== "admin" && (await this.isLastAdmin(found.value)))
      return forbidden("最後の管理者は一般メンバーにできません。先に別の管理者を決めてください");

    const updated = await this.deps.members.updateRole(email, role);
    if (!updated.ok) return updated;
    if (!updated.value) return notFound("そのメンバーは見つかりません");
    return ok(undefined);
  }

  /** 招待リンクを止める。メンバーだけが止められる。 */
  async revokeInvite(byEmail: string, inviteId: string): Promise<Result<void>> {
    if (!(await this.isAdmin(byEmail)))
      return forbidden("招待リンクを止められるのは管理者だけです");

    const revoked = await this.deps.inviteLinks.revoke({
      id: inviteId,
      revokedAt: this.now().toISOString()
    });
    if (!revoked.ok) return revoked;
    if (!revoked.value) return notFound("このリンクは見つかりません");
    return ok(undefined);
  }
}
