import { type ReactNode, useState } from "react";
import type { DirectoryItem } from "@/shared/schemas/directories";

type DirectoryTreeProps = {
  directories: DirectoryItem[];
  /** 選択中のフォルダ。null は「すべてのスキル」。 */
  selectedId: string | null;
  isAdmin: boolean;
  totalSkillCount?: number;
  onSelect: (id: string | null) => void;
  onCreateRoot?: () => void;
  /** sidebar は幅広の画面の左、sheet はスマホのボトムシート用。 */
  variant?: "sidebar" | "sheet";
};

type Node = { item: DirectoryItem; children: Node[] };

function buildTree(directories: DirectoryItem[]): Node[] {
  const nodes = new Map<string, Node>(directories.map((d) => [d.id, { item: d, children: [] }]));
  const roots: Node[] = [];
  for (const node of nodes.values()) {
    const parent = node.item.parentId ? nodes.get(node.item.parentId) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  return roots;
}

function Icon({ children, fill = "none" }: { children: ReactNode; fill?: string }) {
  return (
    <svg
      aria-hidden="true"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill={fill}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ flexShrink: 0 }}
    >
      {children}
    </svg>
  );
}

const FOLDER_PATH = "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z";

function FolderIcon({ filled }: { filled: boolean }) {
  return (
    <Icon fill={filled ? "currentColor" : "none"}>
      <path d={FOLDER_PATH} />
    </Icon>
  );
}

function GridIcon() {
  return (
    <Icon>
      <rect x="3" y="3" width="7" height="7" />
      <rect x="14" y="3" width="7" height="7" />
      <rect x="3" y="14" width="7" height="7" />
      <rect x="14" y="14" width="7" height="7" />
    </Icon>
  );
}

function PersonIcon() {
  return (
    <svg
      role="img"
      aria-label="共有中"
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ flexShrink: 0, color: "var(--color-text-muted)" }}
    >
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg
      role="img"
      aria-label="選択中"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ flexShrink: 0 }}
    >
      <path d="M5 12l5 5 9-10" />
    </svg>
  );
}

function Chevron({ open }: { open: boolean }) {
  return (
    <Icon>
      <path d={open ? "M6 9l6 6 6-6" : "M9 6l6 6-6 6"} />
    </Icon>
  );
}

const rowStyle = (active: boolean, height: number) =>
  ({
    display: "flex",
    flex: 1,
    minWidth: 0,
    boxSizing: "border-box",
    alignItems: "center",
    gap: 8,
    minHeight: height,
    padding: "0 8px",
    border: "none",
    borderRadius: 8,
    cursor: "pointer",
    textAlign: "left",
    font: "inherit",
    color: active ? "var(--color-primary)" : "var(--color-text)",
    background: active ? "var(--color-primary-soft)" : "transparent",
    fontWeight: active ? 700 : 400
  }) as const;

const countStyle = {
  marginLeft: "auto",
  color: "var(--color-text-muted)",
  fontWeight: 400
} as const;

type BranchProps = {
  nodes: Node[];
  selectedId: string | null;
  collapsed: Set<string>;
  toggle: (id: string) => void;
  onSelect: (id: string | null) => void;
  height: number;
  sheet: boolean;
};

function Branch({ nodes, selectedId, collapsed, toggle, onSelect, height, sheet }: BranchProps) {
  return (
    <>
      {nodes.map(({ item, children }) => {
        const active = item.id === selectedId;
        const open = !collapsed.has(item.id);
        return (
          <li key={item.id} style={{ listStyle: "none" }}>
            <div style={{ display: "flex", alignItems: "center" }}>
              {children.length > 0 ? (
                <button
                  type="button"
                  aria-expanded={open}
                  aria-label={`${item.name}を${open ? "折りたたむ" : "開く"}`}
                  onClick={() => toggle(item.id)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: 24,
                    flexShrink: 0,
                    height,
                    border: "none",
                    background: "transparent",
                    cursor: "pointer",
                    color: "var(--color-text-muted)",
                    padding: 0
                  }}
                >
                  <Chevron open={open} />
                </button>
              ) : (
                <span style={{ width: 24, flexShrink: 0 }} />
              )}
              <button
                type="button"
                className="tree-row"
                aria-current={active ? "true" : undefined}
                onClick={() => onSelect(item.id)}
                style={rowStyle(active, height)}
              >
                <FolderIcon filled={active} />
                <span
                  style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                >
                  {item.name}
                </span>
                {item.hasMemberShares && <PersonIcon />}
                <span style={countStyle}>{item.skillCount}</span>
                {sheet && active && <CheckIcon />}
              </button>
            </div>
            {open && children.length > 0 && (
              <ul
                style={{
                  margin: "0 0 0 12px",
                  padding: "0 0 0 8px",
                  borderLeft: "1px solid var(--color-border)"
                }}
              >
                <Branch
                  nodes={children}
                  selectedId={selectedId}
                  collapsed={collapsed}
                  toggle={toggle}
                  onSelect={onSelect}
                  height={height}
                  sheet={sheet}
                />
              </ul>
            )}
          </li>
        );
      })}
    </>
  );
}

/** フォルダの一覧を、折りたためるツリーで見せる。 */
export function DirectoryTree({
  directories,
  selectedId,
  isAdmin,
  totalSkillCount,
  onSelect,
  onCreateRoot,
  variant = "sidebar"
}: DirectoryTreeProps) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const toggle = (id: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const total = totalSkillCount ?? directories.reduce((sum, d) => sum + d.skillCount, 0);
  const sheet = variant === "sheet";
  const height = sheet ? 48 : 38;
  const allActive = selectedId === null;

  return (
    <nav aria-label="フォルダ">
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 0 8px 8px",
          fontSize: 13,
          fontWeight: 700,
          color: "var(--color-text-sub)"
        }}
      >
        <span>フォルダ</span>
        {isAdmin && (
          <button
            type="button"
            aria-label="新しいフォルダを作る"
            onClick={onCreateRoot}
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: 28,
              height: 28,
              border: "none",
              borderRadius: 6,
              background: "transparent",
              color: "var(--color-text-muted)",
              cursor: "pointer"
            }}
          >
            <Icon>
              <path d="M12 5v14M5 12h14" />
            </Icon>
          </button>
        )}
      </div>
      <ul style={{ margin: 0, padding: 0 }}>
        <li style={{ listStyle: "none" }}>
          <button
            type="button"
            className="tree-row"
            aria-current={allActive ? "true" : undefined}
            onClick={() => onSelect(null)}
            style={{ ...rowStyle(allActive, height), width: "100%" }}
          >
            <GridIcon />
            <span>すべてのスキル</span>
            <span style={countStyle}>{total}</span>
            {sheet && allActive && <CheckIcon />}
          </button>
        </li>
      </ul>
      <hr
        style={{ margin: "8px 0", border: "none", borderTop: "1px solid var(--color-divider)" }}
      />
      <ul style={{ margin: 0, padding: 0 }}>
        <Branch
          nodes={buildTree(directories)}
          selectedId={selectedId}
          collapsed={collapsed}
          toggle={toggle}
          onSelect={onSelect}
          height={height}
          sheet={sheet}
        />
      </ul>
      {isAdmin && (
        <button
          type="button"
          onClick={onCreateRoot}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            boxSizing: "border-box",
            width: "100%",
            minHeight: height,
            marginTop: 12,
            border: "1px dashed var(--color-border-input)",
            borderRadius: 8,
            background: "transparent",
            color: "var(--color-text-muted)",
            font: "inherit",
            cursor: "pointer"
          }}
        >
          <Icon>
            <path d="M12 5v14M5 12h14" />
          </Icon>
          新しいフォルダ
        </button>
      )}
    </nav>
  );
}
