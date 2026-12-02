import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { displayName } from "@/app/components/directories/access-labels";
import { InviteRowSkeleton, MemberRowsSkeleton } from "@/app/components/members/members-skeleton";
import { Avatar } from "@/app/components/ui/avatar";
import { MenuButton } from "@/app/components/ui/menu-button";
import { PageShell } from "@/app/components/ui/page-shell";
import { Skeleton } from "@/app/components/ui/skeleton";
import { useMe } from "@/app/hooks/use-me";
import { getJson, sendRequest } from "@/app/lib/api";
import { formatDate } from "@/app/lib/utils";
import {
  type CreatedInvite,
  createdInviteSchema,
  invitesResponseSchema,
  type MemberRole,
  membersResponseSchema
} from "@/shared/schemas/members";

const cardStyle = {
  background: "var(--color-surface)",
  border: "1px solid var(--color-border)",
  borderRadius: 12,
  padding: 24,
  display: "flex",
  flexDirection: "column",
  gap: 12
} as const;

const mutedStyle = { margin: 0, fontSize: 14, color: "var(--color-text-muted)" } as const;
const primaryButton = {
  minHeight: 44,
  padding: "0 20px",
  border: 0,
  background: "var(--color-primary)",
  color: "var(--color-surface)",
  borderRadius: 8,
  fontFamily: "inherit",
  fontSize: 15,
  fontWeight: 600,
  cursor: "pointer"
} as const;
const subButton = {
  minHeight: 44,
  padding: "0 14px",
  border: "1px solid var(--color-border-input)",
  background: "var(--color-surface)",
  color: "var(--color-text)",
  borderRadius: 8,
  fontFamily: "inherit",
  fontSize: 14,
  cursor: "pointer"
} as const;
const dangerButton = { ...subButton, color: "var(--color-danger)" } as const;
function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

const ROLE_LABEL = { admin: "管理者", member: "メンバー" } as const;

async function send(method: "POST" | "DELETE", path: string): Promise<Response | null> {
  const result = await sendRequest(method, path);
  return result.ok ? result.value : null;
}

/** 招待リンクを作る・止める、メンバーを見る・外す画面。 */
export function MembersPage() {
  const queryClient = useQueryClient();
  const me = useMe();
  const email = me.data?.ok ? me.data.value.email : undefined;
  const isAdmin = me.data?.ok === true && me.data.value.role === "admin";
  const members = useQuery({
    queryKey: ["members"],
    queryFn: () => getJson("/api/members", membersResponseSchema)
  });
  const invites = useQuery({
    queryKey: ["invites"],
    queryFn: () => getJson("/api/invites", invitesResponseSchema),
    enabled: isAdmin
  });
  const [created, setCreated] = useState<CreatedInvite | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: async () => {
      const response = await send("POST", "/api/invites");
      if (!response) return null;
      const parsed = createdInviteSchema.safeParse(await response.json().catch(() => null));
      return parsed.success ? parsed.data : null;
    },
    onSuccess: (invite) => {
      if (!invite) {
        setError("リンクを作れませんでした。時間をおいてもう一度お試しください。");
        return;
      }
      setError(null);
      setCopied(false);
      setCreated(invite);
      void queryClient.invalidateQueries({ queryKey: ["invites"] });
    }
  });

  const revoke = useMutation({
    mutationFn: (id: string) => send("DELETE", `/api/invites/${encodeURIComponent(id)}`),
    onSuccess: (response, id) => {
      if (response && created?.id === id) setCreated(null);
      setError(response ? null : "リンクを止められませんでした。もう一度お試しください。");
      void queryClient.invalidateQueries({ queryKey: ["invites"] });
    }
  });

  const remove = useMutation({
    mutationFn: (target: string) => send("DELETE", `/api/members/${encodeURIComponent(target)}`),
    onSuccess: (response) => {
      setConfirming(null);
      setError(response ? null : "外せませんでした。もう一度お試しください。");
      void queryClient.invalidateQueries({ queryKey: ["members"] });
    }
  });

  const changeRole = useMutation({
    mutationFn: async (input: { target: string; role: MemberRole }) => {
      const result = await sendRequest(
        "PATCH",
        `/api/members/${encodeURIComponent(input.target)}`,
        {
          body: { role: input.role }
        }
      );
      return result.ok ? null : result.message;
    },
    onSuccess: (message) => {
      setError(message ? `ロールを変えられませんでした。${message}` : null);
      void queryClient.invalidateQueries({ queryKey: ["members"] });
      void queryClient.invalidateQueries({ queryKey: ["me"] });
    }
  });

  const copy = async () => {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const memberList = members.data?.ok ? members.data.value.members : [];
  const inviteList = invites.data?.ok ? invites.data.value.invites : [];
  const adminList = memberList.filter((m) => m.role === "admin");
  const adminCount = adminList.length;
  const otherInvites = inviteList.filter((invite) => invite.id !== created?.id);

  const confirmingMember = memberList.find((m) => m.email === confirming);

  return (
    <PageShell current="members" email={email}>
      <div
        style={{
          width: "100%",
          maxWidth: 880,
          margin: "0 auto",
          display: "flex",
          flexDirection: "column",
          gap: 24
        }}
      >
        <div style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
          <h1 style={{ margin: 0, fontSize: 28, fontWeight: 700 }}>メンバー</h1>
          {members.isLoading ? (
            <Skeleton variant="soft" shape="pill" width={136} height={16} />
          ) : null}
          {members.data?.ok ? (
            <span style={mutedStyle}>
              {isAdmin
                ? `${memberList.length}人 ・ うち管理者 ${adminCount}人`
                : `${memberList.length}人`}
            </span>
          ) : null}
        </div>
        {error ? (
          <p role="alert" style={{ margin: 0, color: "var(--color-danger)" }}>
            {error}
          </p>
        ) : null}

        {isAdmin ? (
          <section style={cardStyle}>
            <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
              <span style={{ color: "var(--color-primary)", display: "inline-flex" }}>
                <Icon>
                  <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" />
                  <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
                </Icon>
              </span>
              <div>
                <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>仲間を招待する</h2>
                <p style={mutedStyle}>このリンクを開いた人がチームに入れます</p>
              </div>
            </div>
            {created ? (
              <>
                <label htmlFor="invite-url" style={{ fontWeight: 600 }}>
                  招待リンク
                </label>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <input
                    id="invite-url"
                    readOnly
                    className="app-input"
                    value={created.url}
                    style={{
                      flex: "1 1 280px",
                      minHeight: 44,
                      padding: "0 14px",
                      fontSize: 15,
                      background: "var(--color-bg)"
                    }}
                  />
                  <button type="button" onClick={copy} style={{ ...primaryButton, minWidth: 88 }}>
                    {copied ? "コピー済み" : "コピー"}
                  </button>
                </div>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <span style={mutedStyle}>{formatDate(created.expiresAt)}まで使えます</span>
                  <button
                    type="button"
                    style={subButton}
                    disabled={create.isPending}
                    onClick={() => create.mutate()}
                  >
                    新しいリンクにする
                  </button>
                  <button
                    type="button"
                    style={dangerButton}
                    disabled={revoke.isPending}
                    onClick={() => revoke.mutate(created.id)}
                  >
                    リンクを止める
                  </button>
                </div>
                <p style={mutedStyle}>この画面を離れると、もう一度は表示できません。</p>
              </>
            ) : (
              <div>
                <button
                  type="button"
                  style={primaryButton}
                  disabled={create.isPending}
                  onClick={() => create.mutate()}
                >
                  招待リンクを作る
                </button>
              </div>
            )}
            {invites.isLoading ? <InviteRowSkeleton /> : null}
            {invites.data?.ok === false ? <p style={mutedStyle}>読み込めませんでした。</p> : null}
            {otherInvites.length > 0 ? (
              <div style={{ borderTop: "1px solid var(--color-border)", paddingTop: 12 }}>
                <p style={{ ...mutedStyle, marginBottom: 4 }}>
                  ほかに使えるリンク {otherInvites.length} 本
                </p>
                {otherInvites.map((invite) => (
                  <div
                    key={invite.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 12,
                      flexWrap: "wrap"
                    }}
                  >
                    <span style={{ fontSize: 14 }}>
                      {formatDate(invite.createdAt)}に作成 ・ {formatDate(invite.expiresAt)}まで
                    </span>
                    <button
                      type="button"
                      style={subButton}
                      disabled={revoke.isPending}
                      onClick={() => revoke.mutate(invite.id)}
                    >
                      止める
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </section>
        ) : (
          <div
            style={{
              ...cardStyle,
              flexDirection: "row",
              alignItems: "center",
              padding: 16,
              background: "var(--color-primary-soft)"
            }}
          >
            <span style={{ color: "var(--color-primary)", display: "inline-flex" }}>
              <Icon>
                <circle cx="12" cy="12" r="10" />
                <path d="M12 16v-4M12 8h.01" />
              </Icon>
            </span>
            <p style={{ margin: 0, fontSize: 14 }}>
              {adminList.length > 0
                ? `人を招待したいときは、管理者（${adminList.map((m) => displayName(m.email)).join("・")}）に頼んでください。`
                : "人を招待したいときは、管理者に頼んでください。"}
            </p>
          </div>
        )}

        <section style={cardStyle}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "baseline",
              gap: 12,
              flexWrap: "wrap"
            }}
          >
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>チームの人</h2>
            <span style={{ ...mutedStyle, fontSize: 13 }}>
              管理者は招待と、人を外すことができます
            </span>
          </div>
          {members.isLoading ? <MemberRowsSkeleton /> : null}
          {members.data?.ok === false ? <p style={mutedStyle}>読み込めませんでした。</p> : null}
          {memberList.length > 0 ? (
            <div
              className="content-reveal"
              style={{ display: "flex", flexDirection: "column", gap: 12 }}
            >
              {memberList.map((member) => {
                const lastAdmin = member.role === "admin" && adminCount <= 1;
                const hasMenu = isAdmin && !member.isOwner && !lastAdmin;
                const name = displayName(member.email);
                return (
                  <div
                    key={member.email}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      padding: "8px 0",
                      borderTop: "1px solid var(--color-border)"
                    }}
                  >
                    <Avatar email={member.email} size={36} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          flexWrap: "wrap",
                          gap: 8,
                          fontWeight: 600
                        }}
                      >
                        <span>
                          {name}
                          {member.isMe ? "（あなた）" : ""}
                        </span>
                        {member.role === "admin" ? (
                          <span
                            style={{
                              fontSize: 12,
                              fontWeight: 600,
                              padding: "2px 8px",
                              borderRadius: 999,
                              whiteSpace: "nowrap",
                              background: "var(--color-primary-soft)",
                              color: "var(--color-primary)"
                            }}
                          >
                            {ROLE_LABEL.admin}
                          </span>
                        ) : null}
                      </div>
                      <div style={{ ...mutedStyle, overflowWrap: "anywhere" }}>{member.email}</div>
                    </div>
                    {hasMenu ? (
                      <MenuButton
                        ariaLabel={`${name} の操作`}
                        items={[
                          {
                            label: member.role === "admin" ? "メンバーにする" : "管理者にする",
                            onSelect: () =>
                              changeRole.mutate({
                                target: member.email,
                                role: member.role === "admin" ? "member" : "admin"
                              })
                          },
                          ...(member.isMe
                            ? []
                            : [
                                "separator" as const,
                                {
                                  label: "チームから外す",
                                  danger: true,
                                  onSelect: () => setConfirming(member.email)
                                }
                              ])
                        ]}
                      >
                        <span aria-hidden="true">…</span>
                      </MenuButton>
                    ) : isAdmin ? (
                      <span aria-hidden="true" style={{ width: 44, flexShrink: 0 }} />
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : null}
          {isAdmin && confirmingMember ? (
            <div
              role="alertdialog"
              aria-label="外す確認"
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 8,
                padding: 16,
                borderRadius: 8,
                border: "1px solid var(--color-danger)",
                background: "var(--color-subtle)"
              }}
            >
              <p style={{ margin: 0 }}>
                {confirmingMember.email} を外しますか？ Claude からも使えなくなります。
              </p>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  style={{ ...primaryButton, background: "var(--color-danger)" }}
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(confirmingMember.email)}
                >
                  外す
                </button>
                <button type="button" style={subButton} onClick={() => setConfirming(null)}>
                  やめる
                </button>
              </div>
            </div>
          ) : null}
          {isAdmin ? (
            <p style={mutedStyle}>チームから外すと、その人が作った招待リンクも止まります。</p>
          ) : null}
        </section>
      </div>
    </PageShell>
  );
}

export const Route = createFileRoute("/members")({
  head: () => ({ meta: [{ title: "メンバー" }] }),
  component: MembersPage
});
