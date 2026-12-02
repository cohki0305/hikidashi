import { useState } from "react";
import type { SkillFile } from "@/shared/schemas/skills";

/** バイト数を B・KB・MB で書く。 */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const trim = (n: number) => String(Number(n.toFixed(1)));
  if (bytes < 1024 * 1024) return `${trim(bytes / 1024)} KB`;
  return `${trim(bytes / (1024 * 1024))} MB`;
}

/** 総ファイル数がこれを超えると、絞り込み入力を出し、フォルダを初期状態で閉じる。 */
export const FILTER_THRESHOLD = 10;

type TreeNode = {
  name: string;
  path: string;
  folders: Map<string, TreeNode>;
  files: SkillFile[];
  total: number;
};

function newNode(name: string, path: string): TreeNode {
  return { name, path, folders: new Map(), files: [], total: 0 };
}

function buildTree(files: SkillFile[]): TreeNode {
  const root = newNode("", "");
  for (const file of files) {
    const parts = file.path.split("/");
    let node = root;
    node.total += 1;
    let acc = "";
    for (const dir of parts.slice(0, -1)) {
      acc = acc ? `${acc}/${dir}` : dir;
      let next = node.folders.get(dir);
      if (!next) {
        next = newNode(dir, acc);
        node.folders.set(dir, next);
      }
      node = next;
      node.total += 1;
    }
    node.files.push(file);
  }
  return root;
}

const byName = (a: string, b: string) => a.localeCompare(b);

/** 全フォルダのフルパス（ネスト含む）。 */
function folderPaths(files: SkillFile[]): string[] {
  const set = new Set<string>();
  for (const file of files) for (const p of ancestors(file.path)) set.add(p);
  return [...set];
}

function ancestors(path: string): string[] {
  const parts = path.split("/").slice(0, -1);
  return parts.map((_, i) => parts.slice(0, i + 1).join("/"));
}

function addAll(set: Set<string>, items: string[]): Set<string> {
  const next = new Set(set);
  for (const item of items) next.add(item);
  return next;
}

type FileTreeProps = {
  files: SkillFile[];
  selected: string | null;
  onSelect: (path: string) => void;
};

const rowStyle = {
  display: "flex",
  width: "100%",
  alignItems: "center",
  gap: 8,
  border: 0,
  borderRadius: 6,
  fontFamily: "inherit",
  fontSize: 13,
  textAlign: "left",
  cursor: "pointer"
} as const;

const badgeStyle = {
  marginLeft: "auto",
  flexShrink: 0,
  padding: "0 7px",
  borderRadius: 999,
  background: "var(--color-bg)",
  color: "var(--color-text-muted)",
  fontSize: 12,
  fontWeight: 400
} as const;

const iconProps = {
  width: 14,
  height: 14,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": "true",
  style: { flexShrink: 0 }
} as const;

function Branch({
  node,
  depth,
  isOpen,
  onToggle,
  selected,
  onSelect
}: {
  node: TreeNode;
  depth: number;
  isOpen: (path: string) => boolean;
  onToggle: (path: string) => void;
  selected: string | null;
  onSelect: (path: string) => void;
}) {
  const indent = 8 + depth * 16;
  const folders = [...node.folders.values()].sort((a, b) => byName(a.name, b.name));
  const files = [...node.files].sort((a, b) => byName(a.path, b.path));
  return (
    <>
      {files.map((file) => {
        const active = file.path === selected;
        return (
          <li key={file.path} style={{ listStyle: "none" }}>
            <button
              type="button"
              className="file-tree__row"
              aria-current={active ? "true" : undefined}
              title={file.path}
              onClick={() => onSelect(file.path)}
              style={{
                ...rowStyle,
                paddingLeft: indent + 22,
                paddingRight: 8,
                color: active ? "var(--color-primary)" : "var(--color-text-sub)",
                fontWeight: active ? 700 : 400
              }}
            >
              <span
                style={{
                  minWidth: 0,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap"
                }}
              >
                {file.path.split("/").pop()}
              </span>
              <span style={{ ...badgeStyle, background: "transparent", padding: 0 }}>
                {formatSize(file.sizeBytes)}
              </span>
            </button>
          </li>
        );
      })}
      {folders.map((child) => {
        const open = isOpen(child.path);
        return (
          <li key={`dir:${child.path}`} style={{ listStyle: "none" }}>
            <button
              type="button"
              className="file-tree__row"
              aria-expanded={open}
              onClick={() => onToggle(child.path)}
              style={{
                ...rowStyle,
                paddingLeft: indent,
                paddingRight: 8,
                color: "var(--color-text-sub)",
                fontWeight: 600
              }}
            >
              <svg {...iconProps} aria-hidden="true">
                <path d={open ? "M6 9l6 6 6-6" : "M9 6l6 6-6 6"} />
              </svg>
              <svg {...iconProps} aria-hidden="true">
                <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
              </svg>
              <span
                style={{
                  minWidth: 0,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap"
                }}
              >
                {child.name}
              </span>
              <span style={badgeStyle}>{child.total}</span>
            </button>
            {open ? (
              <ul style={{ margin: 0, padding: 0 }}>
                <Branch
                  node={child}
                  depth={depth + 1}
                  isOpen={isOpen}
                  onToggle={onToggle}
                  selected={selected}
                  onSelect={onSelect}
                />
              </ul>
            ) : null}
          </li>
        );
      })}
    </>
  );
}

/** ファイルをフォルダの木で並べる。件数・展開の切替・絞り込みを備える。 */
export function FileTree({ files, selected, onSelect }: FileTreeProps) {
  const total = files.length;
  const needsFilter = total > FILTER_THRESHOLD;
  const [open, setOpen] = useState<Set<string>>(() => {
    if (!needsFilter) return new Set(folderPaths(files));
    return new Set(selected ? ancestors(selected) : []);
  });
  const [query, setQuery] = useState("");

  const q = query.trim().toLowerCase();
  const filtering = needsFilter && q !== "";
  const visible = filtering ? files.filter((file) => file.path.toLowerCase().includes(q)) : files;
  const tree = buildTree(visible);
  const allFolders = folderPaths(files);
  const allOpen = allFolders.length > 0 && allFolders.every((p) => open.has(p));

  const isOpen = (path: string) => filtering || open.has(path);
  const onToggle = (path: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  const select = (path: string) => {
    setOpen((prev) => addAll(prev, ancestors(path)));
    onSelect(path);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          padding: "8px 12px",
          borderBottom: "1px solid var(--color-border)",
          fontSize: 13,
          fontWeight: 600
        }}
      >
        <span>ファイル</span>
        <span style={{ ...badgeStyle, marginLeft: 0 }}>{total}</span>
        {allFolders.length > 0 && !filtering ? (
          <button
            type="button"
            onClick={() => setOpen(allOpen ? new Set() : addAll(open, allFolders))}
            style={{
              marginLeft: "auto",
              border: 0,
              background: "transparent",
              color: "var(--color-primary)",
              fontFamily: "inherit",
              fontSize: 12,
              cursor: "pointer"
            }}
          >
            {allOpen ? "すべて閉じる" : "すべて展開"}
          </button>
        ) : null}
      </div>
      {needsFilter ? (
        <div style={{ padding: "8px 12px", borderBottom: "1px solid var(--color-border)" }}>
          <div style={{ display: "flex", gap: 6 }}>
            <div style={{ position: "relative", flex: 1, minWidth: 0 }}>
              <svg
                {...iconProps}
                width={16}
                height={16}
                aria-hidden="true"
                style={{
                  position: "absolute",
                  left: 10,
                  top: "50%",
                  transform: "translateY(-50%)",
                  pointerEvents: "none",
                  color: "var(--color-text-muted)"
                }}
              >
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-3.5-3.5" />
              </svg>
              <input
                type="text"
                className="app-input file-tree__filter-input"
                aria-label="ファイル名で絞り込み"
                placeholder="ファイル名で絞り込み"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            {query !== "" && visible.length > 0 ? (
              <button
                type="button"
                aria-label="絞り込みをクリア"
                onClick={() => setQuery("")}
                style={{
                  border: 0,
                  background: "transparent",
                  color: "var(--color-text-muted)",
                  cursor: "pointer"
                }}
              >
                <svg {...iconProps} aria-hidden="true">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            ) : null}
          </div>
          {filtering ? (
            <p style={{ margin: "6px 0 0", fontSize: 12, color: "var(--color-text-muted)" }}>
              {total} 件中 {visible.length} 件を表示
            </p>
          ) : null}
        </div>
      ) : null}
      <div className="file-tree__list" style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
        {total === 0 ? (
          <p style={{ margin: 0, padding: 12, fontSize: 13, color: "var(--color-text-muted)" }}>
            ファイルがありません
          </p>
        ) : filtering && visible.length === 0 ? (
          <div style={{ padding: 12, fontSize: 13, color: "var(--color-text-muted)" }}>
            <p style={{ margin: "0 0 8px" }}>「{query.trim()}」に一致するファイルはありません</p>
            <button
              type="button"
              onClick={() => setQuery("")}
              style={{
                border: 0,
                background: "transparent",
                color: "var(--color-primary)",
                fontFamily: "inherit",
                fontSize: 13,
                cursor: "pointer",
                padding: 0
              }}
            >
              絞り込みをクリア
            </button>
          </div>
        ) : (
          <ul style={{ margin: 0, padding: 8 }}>
            <Branch
              node={tree}
              depth={0}
              isOpen={isOpen}
              onToggle={onToggle}
              selected={selected}
              onSelect={select}
            />
          </ul>
        )}
      </div>
    </div>
  );
}
