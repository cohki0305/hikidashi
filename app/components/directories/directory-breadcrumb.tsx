import type { ReactNode } from "react";
import { AvatarStack } from "@/app/components/ui/avatar";
import { MenuButton } from "@/app/components/ui/menu-button";
import type { DirectoryItem } from "@/shared/schemas/directories";
import { MAX_DIRECTORY_DEPTH } from "@/shared/schemas/directories";
import { formatAccessSummary, MY_ROLE_BADGE, ROLE_LABEL } from "./access-labels";

export { ROLE_LABEL };

type Access = {
  memberEmails: string[];
  teamRole: DirectoryItem["role"] | null;
  teamInheritedFrom: string | null;
};

type DirectoryBreadcrumbProps = {
  directories: DirectoryItem[];
  /** 選択中のフォルダ。null は「すべてのスキル」。 */
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onShare?: () => void;
  onCreateChild?: () => void;
  onRename?: () => void;
  onDelete?: () => void;
  /** 共有状況。null・未指定なら出さない。 */
  access?: Access | null;
  /** モバイル時。共有をアイコンだけにする。 */
  compact?: boolean;
  /** モバイル時。見出しの隣にフォルダ切替ボタンを出し、押すと呼ぶ。 */
  onOpenFolderSheet?: () => void;
};

function ancestors(directories: DirectoryItem[], current: DirectoryItem): DirectoryItem[] {
  const byId = new Map(directories.map((d) => [d.id, d]));
  const chain: DirectoryItem[] = [];
  let node: DirectoryItem | undefined = current;
  while (node && chain.length <= MAX_DIRECTORY_DEPTH + 1) {
    chain.unshift(node);
    node = node.parentId ? byId.get(node.parentId) : undefined;
  }
  return chain;
}

const linkStyle = {
  border: "none",
  background: "transparent",
  padding: 0,
  cursor: "pointer",
  color: "var(--color-primary)",
  fontSize: 13
} as const;

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      width="16"
      height="16"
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

const Chevron = () => (
  <Icon>
    <path d="m9 6 6 6-6 6" />
  </Icon>
);
const CheckIcon = () => (
  <Icon>
    <path d="m5 12 5 5 9-10" />
  </Icon>
);
const ShareIcon = () => (
  <Icon>
    <circle cx="9" cy="8" r="3" />
    <path d="M3 19c0-3 3-5 6-5s6 2 6 5M17 8v6M14 11h6" />
  </Icon>
);
const MoreIcon = () => (
  <Icon>
    <circle cx="5" cy="12" r="1" />
    <circle cx="12" cy="12" r="1" />
    <circle cx="19" cy="12" r="1" />
  </Icon>
);

const ChevronDown = () => (
  <Icon>
    <path d="m6 9 6 6 6-6" />
  </Icon>
);

/** 選択中フォルダの場所・自分の権限・共有状況・管理操作を見せる見出し。 */
export function DirectoryBreadcrumb({
  directories,
  selectedId,
  onSelect,
  onShare,
  onCreateChild,
  onRename,
  onDelete,
  access,
  compact,
  onOpenFolderSheet
}: DirectoryBreadcrumbProps) {
  const current = selectedId ? directories.find((d) => d.id === selectedId) : undefined;
  const chain = current ? ancestors(directories, current) : [];
  const parents = chain.slice(0, -1);
  const canManage = current?.role === "manager";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {current && (
        <nav aria-label="場所">
          <ol
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: 2,
              margin: 0,
              padding: 0,
              color: "var(--color-text-muted)"
            }}
          >
            {current && (
              <>
                <li style={{ listStyle: "none" }}>
                  <button type="button" style={linkStyle} onClick={() => onSelect(null)}>
                    すべてのスキル
                  </button>
                </li>
                {parents.map((d) => (
                  <li
                    key={d.id}
                    style={{
                      listStyle: "none",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 2
                    }}
                  >
                    <Chevron />
                    <button type="button" style={linkStyle} onClick={() => onSelect(d.id)}>
                      {d.name}
                    </button>
                  </li>
                ))}
              </>
            )}
          </ol>
        </nav>
      )}
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
        <h1 className="dir-heading__title">{current ? current.name : "すべてのスキル"}</h1>
        {onOpenFolderSheet && (
          <button
            type="button"
            className="index-folder-switch"
            aria-haspopup="dialog"
            aria-label="フォルダを変える"
            onClick={onOpenFolderSheet}
          >
            <span>フォルダを変える</span>
            <ChevronDown />
          </button>
        )}
        {current && (
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              padding: "2px 10px",
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 600,
              background:
                current.role === "manager" ? "var(--color-success-soft)" : "var(--color-subtle)",
              color: current.role === "manager" ? "var(--color-success)" : "var(--color-text-sub)"
            }}
          >
            {current.role === "manager" && <CheckIcon />}
            {MY_ROLE_BADGE[current.role]}
          </span>
        )}
        {current && canManage && (
          <span style={{ marginLeft: "auto", display: "inline-flex", gap: 8 }}>
            <button
              type="button"
              className="dir-heading__share-btn"
              aria-label="共有"
              onClick={onShare}
              style={{
                minHeight: 44,
                minWidth: 44,
                ...(compact ? { padding: 0 } : {}),
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                border: "none",
                borderRadius: 8,
                background: "var(--color-primary)",
                color: "var(--color-surface)",
                fontWeight: 600,
                cursor: "pointer"
              }}
            >
              <ShareIcon />
              {!compact && <span className="dir-heading__share-label">共有</span>}
            </button>
            <MenuButton
              ariaLabel="ほかの操作"
              items={[
                ...(current.depth < MAX_DIRECTORY_DEPTH
                  ? [{ label: "この中にフォルダを作る", onSelect: () => onCreateChild?.() }]
                  : []),
                { label: "名前を変える", onSelect: () => onRename?.() },
                ...(current.isDefault
                  ? []
                  : [
                      "separator" as const,
                      { label: "フォルダを削除", danger: true, onSelect: () => onDelete?.() }
                    ])
              ]}
            >
              <MoreIcon />
            </MenuButton>
          </span>
        )}
      </div>
      {current && access && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontSize: 13,
            color: "var(--color-text-muted)"
          }}
        >
          {access.memberEmails.length > 0 && <AvatarStack emails={access.memberEmails} />}
          <span>{formatAccessSummary(access)}</span>
        </div>
      )}
    </div>
  );
}
