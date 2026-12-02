import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Avatar } from "@/app/components/ui/avatar";
import { MenuButton, type MenuEntry } from "@/app/components/ui/menu-button";
import { Skeleton, SkeletonRegion, skeletonFade } from "@/app/components/ui/skeleton";
import type { DirectoryRole, DirectorySharesResponse } from "@/shared/schemas/directories";
import type { MemberView } from "@/shared/schemas/members";
import {
  displayName,
  inheritedLabel,
  ROLE_DESCRIPTION,
  ROLE_LABEL,
  ROLE_ORDER
} from "./access-labels";

type ShareDialogProps = {
  directoryName: string;
  /** 「営業 ＞ 提案」のような場所の文字。 */
  directoryPath?: string;
  /** 今ログインしている人のメール。 */
  currentEmail?: string;
  shares?: DirectorySharesResponse;
  loading?: boolean;
  loadError?: string | null;
  members: MemberView[];
  error?: string | null;
  busy?: boolean;
  onAddMember: (email: string, role: DirectoryRole) => void;
  onChangeRole: (shareId: string, role: DirectoryRole) => void;
  onRemove: (shareId: string) => void;
  onCreateAllMembers: (role: DirectoryRole) => void;
  onClose: () => void;
};

const overlayStyle = {
  position: "fixed",
  inset: 0,
  zIndex: 50,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: 16,
  background: "var(--color-overlay)"
} as const;

const frameStyle = {
  display: "flex",
  flexDirection: "column",
  width: "100%",
  maxWidth: 600,
  maxHeight: "100%",
  overflow: "hidden",
  borderRadius: 14,
  border: "1px solid var(--color-border)",
  background: "var(--color-surface)",
  color: "var(--color-text)",
  boxShadow: "var(--shadow-pop)"
} as const;

const sectionTitleStyle = {
  margin: 0,
  fontSize: 13,
  fontWeight: 700,
  color: "var(--color-text-muted)"
} as const;
const rowStyle = {
  display: "flex",
  alignItems: "center",
  gap: 10,
  padding: "8px 0",
  borderBottom: "1px solid var(--color-divider)"
} as const;
const fieldStyle = {
  minHeight: 44,
  padding: "6px 10px"
} as const;
const badgeStyle = {
  padding: "2px 8px",
  borderRadius: 999,
  background: "var(--color-bg)",
  border: "1px solid var(--color-border)",
  color: "var(--color-text-muted)",
  fontSize: 12
} as const;
const primaryButtonStyle = {
  minHeight: 44,
  padding: "0 18px",
  border: "none",
  borderRadius: 8,
  background: "var(--color-primary)",
  color: "var(--color-surface)",
  fontWeight: 700,
  cursor: "pointer"
} as const;

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      width="18"
      height="18"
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

const FolderIcon = () => (
  <Icon>
    <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
  </Icon>
);
const TeamIcon = () => (
  <Icon>
    <circle cx="9" cy="8" r="3" />
    <path d="M3 20c0-3 3-5 6-5s6 2 6 5" />
    <path d="M16 5a3 3 0 0 1 0 6M18 15c2 .6 3 2.2 3 5" />
  </Icon>
);
const ChevronIcon = () => (
  <Icon>
    <path d="m6 9 6 6 6-6" />
  </Icon>
);

function RoleMenu({
  ariaLabel,
  value,
  onChange,
  onRemove,
  extra
}: {
  ariaLabel: string;
  value: DirectoryRole | null;
  onChange: (role: DirectoryRole) => void;
  onRemove?: () => void;
  extra?: MenuEntry[];
}) {
  const items: MenuEntry[] = [
    ...(extra ?? []),
    ...ROLE_ORDER.map((r) => ({
      label: ROLE_LABEL[r],
      description: ROLE_DESCRIPTION[r],
      checked: value === r,
      onSelect: () => onChange(r)
    }))
  ];
  if (onRemove) {
    items.push("separator", { label: "この人を外す", danger: true, onSelect: onRemove });
  }
  return (
    <MenuButton ariaLabel={ariaLabel} items={items}>
      <span style={{ fontSize: 14, padding: "0 8px", display: "inline-flex", gap: 4 }}>
        {value ? ROLE_LABEL[value] : "共有した人だけ"}
        <ChevronIcon />
      </span>
    </MenuButton>
  );
}

function DialogFrame({
  directoryName,
  directoryPath,
  titleId,
  onClose,
  children
}: {
  directoryName: string;
  directoryPath?: string;
  titleId: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  };
  return (
    <div style={overlayStyle}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        style={frameStyle}
        onKeyDown={onKeyDown}
      >
        <header
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: 10,
            padding: "16px 20px",
            borderBottom: "1px solid var(--color-divider)"
          }}
        >
          <span style={{ color: "var(--color-primary)", paddingTop: 2 }}>
            <FolderIcon />
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 id={titleId} style={{ margin: 0, fontSize: 18 }}>
              「{directoryName}」を共有
            </h2>
            {directoryPath ? (
              <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--color-text-muted)" }}>
                {directoryPath} ・ 中のフォルダにも同じ設定が引き継がれます
              </p>
            ) : null}
          </div>
          <button
            type="button"
            aria-label="閉じる"
            onClick={onClose}
            style={{
              minWidth: 44,
              minHeight: 44,
              marginTop: -8,
              marginRight: -8,
              border: "none",
              background: "transparent",
              color: "var(--color-text-muted)",
              cursor: "pointer"
            }}
          >
            <Icon>
              <path d="M6 6l12 12M18 6 6 18" />
            </Icon>
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}

function ShareSkeleton() {
  return (
    <SkeletonRegion label="共有設定を読み込んでいます" style={{ display: "grid", gap: 16 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          padding: 12,
          borderRadius: 10,
          background: "var(--color-bg)"
        }}
      >
        <div style={{ flex: 1, display: "grid", gap: 6 }}>
          <Skeleton width={132} height={14} />
          <Skeleton width={200} height={12} variant="soft" style={{ maxWidth: "100%" }} />
        </div>
        <Skeleton width={94} height={34} shape="btn" />
      </div>
      <Skeleton width={92} height={12} variant="soft" />
      <div style={{ display: "grid" }}>
        {[0, 1, 2].map((i) => (
          <div key={i} className={`share-skeleton-row ${skeletonFade(i)}`} style={rowStyle}>
            <Skeleton width={32} height={32} shape="pill" row={i + 1} />
            <span style={{ flex: 1, minWidth: 0, display: "grid", gap: 6 }}>
              <Skeleton width={[120, 104, 136][i]} height={13} row={i + 1} />
              <Skeleton width={[184, 160, 200][i]} height={12} variant="soft" row={i + 1} />
            </span>
            <Skeleton width={92} height={34} variant="soft" shape="btn" row={i + 1} />
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}

function StatusFrame({
  directoryName,
  directoryPath,
  loading,
  message,
  onClose
}: {
  directoryName: string;
  directoryPath?: string;
  loading: boolean;
  message: string;
  onClose: () => void;
}) {
  const titleId = useId();
  return (
    <DialogFrame
      directoryName={directoryName}
      directoryPath={directoryPath}
      titleId={titleId}
      onClose={onClose}
    >
      <div style={{ padding: 20 }}>
        {loading ? (
          <ShareSkeleton />
        ) : (
          <p
            role="alert"
            style={{
              margin: 0,
              fontWeight: 700,
              border: "1px solid var(--color-border-input)",
              borderRadius: 8,
              padding: 10
            }}
          >
            {message}
          </p>
        )}
      </div>
    </DialogFrame>
  );
}

export function ShareDialog(props: ShareDialogProps) {
  const { shares, loading, loadError, directoryName, directoryPath, onClose } = props;
  if (!shares || loadError) {
    return (
      <StatusFrame
        directoryName={directoryName}
        directoryPath={directoryPath}
        loading={Boolean(loading) && !loadError && !shares}
        message={loadError ?? "共有設定を読み込めませんでした。"}
        onClose={onClose}
      />
    );
  }
  return <ShareDialogBody {...props} shares={shares} />;
}

function PersonCell({ email, trailing }: { email: string; trailing?: ReactNode }) {
  return (
    <>
      <Avatar email={email} size={32} />
      <span style={{ flex: 1, minWidth: 0, display: "grid", lineHeight: 1.3 }}>
        <span style={{ fontWeight: 600, fontSize: 14 }}>
          {displayName(email)}
          {trailing}
        </span>
        <span
          style={{
            fontSize: 12,
            color: "var(--color-text-muted)",
            overflow: "hidden",
            textOverflow: "ellipsis"
          }}
        >
          {email}
        </span>
      </span>
    </>
  );
}

function ShareDialogBody({
  directoryName,
  directoryPath,
  currentEmail,
  shares,
  members,
  error,
  busy,
  onAddMember,
  onChangeRole,
  onRemove,
  onCreateAllMembers,
  onClose
}: ShareDialogProps & { shares: DirectorySharesResponse }) {
  const titleId = useId();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<DirectoryRole>("viewer");
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const directMembers = shares.direct.filter((s) => s.principalType === "member");
  const allShare = shares.direct.find((s) => s.principalType === "all_members");
  const inheritedMembers = shares.inherited.filter((s) => s.principalType === "member");
  const inheritedAll = shares.inherited.filter((s) => s.principalType === "all_members");
  const bestInheritedAll = inheritedAll.reduce<(typeof inheritedAll)[number] | undefined>(
    (best, cur) =>
      !best || ROLE_ORDER.indexOf(cur.role) > ROLE_ORDER.indexOf(best.role) ? cur : best,
    undefined
  );

  const usable = new Set<string>([
    ...directMembers.map((s) => s.principalId),
    ...inheritedMembers.map((s) => s.principalId),
    ...(currentEmail ? [currentEmail] : [])
  ]);
  const candidates = members.filter((m) => !usable.has(m.email));

  // 自分のできること（文字だけで示す）
  const myRoles = currentEmail
    ? [...directMembers, ...inheritedMembers]
        .filter((s) => s.principalId === currentEmail)
        .map((s) => s.role)
    : [];
  const myRole = myRoles.reduce<DirectoryRole | null>(
    (best, cur) => (!best || ROLE_ORDER.indexOf(cur) > ROLE_ORDER.indexOf(best) ? cur : best),
    null
  );

  const teamRole = allShare?.role ?? bestInheritedAll?.role ?? null;
  const canClear = Boolean(allShare) || !bestInheritedAll;

  const changeAll = (value: DirectoryRole | null) => {
    if (value === null) {
      if (allShare) onRemove(allShare.id);
    } else if (allShare) {
      onChangeRole(allShare.id, value);
    } else {
      onCreateAllMembers(value);
    }
  };

  const submitAdd = () => {
    const value = email.trim();
    if (!value) return;
    if (usable.has(value)) {
      setNotice("この人はもう使えます");
      return;
    }
    if (!members.some((m) => m.email === value)) {
      setNotice("この人はまだチームに入っていません。先に「メンバー」から招待してください。");
      return;
    }
    setNotice(null);
    onAddMember(value, role);
    setEmail("");
  };

  const alertText = notice ?? error ?? null;

  return (
    <DialogFrame
      directoryName={directoryName}
      directoryPath={directoryPath}
      titleId={titleId}
      onClose={onClose}
    >
      <div style={{ overflowY: "auto", padding: "16px 20px", display: "grid", gap: 20 }}>
        {alertText ? (
          <p
            role="alert"
            style={{
              margin: 0,
              fontWeight: 700,
              border: "1px solid var(--color-border-input)",
              borderRadius: 8,
              padding: 10
            }}
          >
            {alertText}
          </p>
        ) : null}

        <section style={{ display: "grid", gap: 8 }}>
          <h3 style={sectionTitleStyle}>人を追加</h3>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
            <label style={{ flex: 1, minWidth: 180, display: "grid", gap: 4, fontSize: 12 }}>
              <span style={{ color: "var(--color-text-muted)" }}>メールアドレス</span>
              <input
                ref={inputRef}
                list={listId}
                value={email}
                type="email"
                placeholder="name@example.com"
                className="app-input"
                style={fieldStyle}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setNotice(null);
                }}
              />
            </label>
            <datalist id={listId}>
              {candidates.map((m) => (
                <option key={m.email} value={m.email} />
              ))}
            </datalist>
            <RoleMenu ariaLabel="追加する人のできること" value={role} onChange={setRole} />
            <button
              type="button"
              disabled={busy || email.trim() === ""}
              onClick={submitAdd}
              style={primaryButtonStyle}
            >
              追加
            </button>
          </div>
        </section>

        <section style={{ display: "grid", gap: 4 }}>
          <h3 style={sectionTitleStyle}>使える人</h3>
          <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {currentEmail ? (
              <li style={rowStyle}>
                <PersonCell email={currentEmail} trailing="（あなた）" />
                <span style={{ fontSize: 13, color: "var(--color-text-muted)" }}>
                  {myRole ? ROLE_LABEL[myRole] : "管理者"}
                </span>
              </li>
            ) : null}
            {inheritedMembers
              .filter((s) => s.principalId !== currentEmail)
              .map((s) => (
                <li key={`${s.sourceDirectoryId}:${s.principalId}`} style={rowStyle}>
                  <PersonCell email={s.principalId} />
                  <span style={badgeStyle}>{inheritedLabel(s.sourceDirectoryName)}</span>
                  <span style={{ fontSize: 13, color: "var(--color-text-muted)" }}>
                    {ROLE_LABEL[s.role]}
                  </span>
                </li>
              ))}
            {directMembers
              .filter((s) => s.principalId !== currentEmail)
              .map((s) => (
                <li key={s.id} style={rowStyle}>
                  <PersonCell email={s.principalId} />
                  <RoleMenu
                    ariaLabel={`${s.principalId}の権限`}
                    value={s.role}
                    onChange={(r) => onChangeRole(s.id, r)}
                    onRemove={() => onRemove(s.id)}
                  />
                </li>
              ))}
          </ul>
        </section>

        <section
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: 12,
            borderRadius: 10,
            background: "var(--color-bg)"
          }}
        >
          <span style={{ color: "var(--color-text-muted)" }}>
            <TeamIcon />
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 14 }}>チーム全員</div>
            {bestInheritedAll ? (
              <div style={{ fontSize: 12, color: "var(--color-text-muted)" }}>
                {inheritedLabel(bestInheritedAll.sourceDirectoryName)}（
                {ROLE_LABEL[bestInheritedAll.role]}）
              </div>
            ) : null}
          </div>
          <RoleMenu
            ariaLabel="チーム全体の公開範囲"
            value={teamRole}
            onChange={changeAll}
            extra={
              canClear
                ? [
                    {
                      label: "共有した人だけ",
                      checked: teamRole === null,
                      onSelect: () => changeAll(null)
                    }
                  ]
                : []
            }
          />
        </section>
      </div>
      <footer
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          padding: "12px 20px",
          borderTop: "1px solid var(--color-divider)"
        }}
      >
        <span style={{ fontSize: 12, color: "var(--color-text-muted)" }}>
          変更はすぐに反映されます
        </span>
        <button type="button" onClick={onClose} style={primaryButtonStyle}>
          完了
        </button>
      </footer>
    </DialogFrame>
  );
}
