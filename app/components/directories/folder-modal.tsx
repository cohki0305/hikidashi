import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import type { DirectoryItem } from "@/shared/schemas/directories";

type Common = {
  error?: string | null;
  busy?: boolean;
  onClose: () => void;
};

type FolderModalProps = Common &
  (
    | { kind: "create"; parentName?: string; onSubmit: (name: string) => void }
    | { kind: "rename"; currentName: string; onSubmit: (name: string) => void }
    | { kind: "delete"; name: string; onConfirm: () => void }
    | {
        kind: "move";
        skillTitle: string;
        directories: DirectoryItem[];
        currentId: string | null;
        previewSummary?: string;
        onPreview?: (directoryId: string) => void;
        onSubmit: (directoryId: string) => void;
      }
  );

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
  padding: 24,
  borderRadius: 16,
  border: "1px solid var(--color-border)",
  background: "var(--color-surface)",
  color: "var(--color-text)",
  boxShadow: "var(--shadow-dialog)",
  width: "100%",
  maxWidth: 440,
  maxHeight: "90vh",
  overflowY: "auto",
  display: "grid",
  gap: 14
} as const;
const fieldStyle = {
  padding: "10px 12px"
} as const;
const subButtonStyle = {
  minHeight: 40,
  padding: "0 16px",
  borderRadius: 8,
  border: "1px solid var(--color-border-input)",
  background: "var(--color-surface)",
  color: "var(--color-text)"
} as const;
const primaryButtonStyle = {
  minHeight: 40,
  padding: "0 16px",
  borderRadius: 8,
  border: "1px solid transparent",
  background: "var(--color-primary)",
  color: "var(--color-surface)",
  fontWeight: 700
} as const;
const dangerButtonStyle = { ...primaryButtonStyle, background: "var(--color-danger)" } as const;

function toPathLabel(path: string): string {
  return path.split("/").join(" › ");
}

function NameForm({
  initial,
  submitLabel,
  busy,
  onSubmit,
  onClose
}: {
  initial: string;
  submitLabel: string;
  busy?: boolean;
  onSubmit: (name: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(initial);
  const value = name.trim();
  return (
    <>
      <label style={{ display: "grid", gap: 6, fontWeight: 600, fontSize: 14 }}>
        フォルダ名
        <input
          value={name}
          className="app-input"
          style={{ ...fieldStyle, fontWeight: 400 }}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <Buttons onClose={onClose}>
        <button
          type="button"
          style={primaryButtonStyle}
          disabled={busy || value === "" || value === initial}
          onClick={() => onSubmit(value)}
        >
          {submitLabel}
        </button>
      </Buttons>
    </>
  );
}

function Buttons({ onClose, children }: { onClose: () => void; children?: React.ReactNode }) {
  return (
    <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
      <button type="button" style={subButtonStyle} onClick={onClose}>
        やめる
      </button>
      {children}
    </div>
  );
}

function sortDirectoriesDfs(directories: DirectoryItem[]): DirectoryItem[] {
  const children = new Map<string | null, DirectoryItem[]>();
  const ids = new Set(directories.map((d) => d.id));
  for (const d of directories) {
    const key = d.parentId && ids.has(d.parentId) ? d.parentId : null;
    const list = children.get(key);
    if (list) list.push(d);
    else children.set(key, [d]);
  }
  const ordered: DirectoryItem[] = [];
  const visited = new Set<string>();
  const visit = (parentId: string | null) => {
    for (const d of children.get(parentId) ?? []) {
      if (visited.has(d.id)) continue;
      visited.add(d.id);
      ordered.push(d);
      visit(d.id);
    }
  };
  visit(null);
  return ordered;
}

function MoveForm({
  props,
  onClose
}: {
  props: Extract<FolderModalProps, { kind: "move" }>;
  onClose: () => void;
}) {
  const { directories, currentId, busy, previewSummary, onPreview, onSubmit } = props;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const current = directories.find((d) => d.id === currentId);
  const selected = directories.find((d) => d.id === selectedId);
  return (
    <>
      {current ? (
        <p style={{ margin: 0, color: "var(--color-text-muted)", fontSize: 14 }}>
          今の場所：{toPathLabel(current.path)}
        </p>
      ) : null}
      <div style={{ display: "grid", gap: 4 }}>
        {sortDirectoriesDfs(directories).map((d) => {
          const isCurrent = d.id === currentId;
          const noRight = d.role === "viewer";
          const disabled = busy || isCurrent || noRight;
          const checked = selectedId === d.id;
          return (
            <label
              key={d.id}
              title={toPathLabel(d.path)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                minHeight: 44,
                paddingRight: 10,
                paddingLeft: 10 + d.depth * 16,
                borderRadius: 8,
                border: `1px solid ${checked ? "var(--color-primary)" : "transparent"}`,
                background: checked ? "var(--color-primary-soft)" : "transparent",
                color: disabled ? "var(--color-text-muted)" : "var(--color-text)"
              }}
            >
              <input
                type="radio"
                name="move-target"
                value={d.id}
                checked={checked}
                disabled={disabled}
                onChange={() => {
                  setSelectedId(d.id);
                  onPreview?.(d.id);
                }}
              />
              <span style={{ flex: 1 }}>{d.name}</span>
              {isCurrent ? <span style={{ fontSize: 12 }}>今ここ</span> : null}
              {!isCurrent && noRight ? (
                <span style={{ fontSize: 12 }}>公開できる人だけ</span>
              ) : null}
            </label>
          );
        })}
      </div>
      {selected ? (
        <div
          style={{
            display: "grid",
            gap: 4,
            padding: 12,
            borderRadius: 8,
            background: "var(--color-subtle)",
            fontSize: 14
          }}
        >
          <p style={{ margin: 0 }}>
            移動すると、
            <span style={{ whiteSpace: "nowrap", fontWeight: 600 }}>「{selected.name}」</span>
            を使える人に見えるようになります。
            {current ? (
              <>
                <span style={{ whiteSpace: "nowrap", fontWeight: 600 }}>「{current.name}」</span>
                だけの人は見られなくなります。
              </>
            ) : null}
          </p>
          {previewSummary ? <p style={{ margin: 0 }}>{previewSummary}</p> : null}
        </div>
      ) : null}
      <Buttons onClose={onClose}>
        <button
          type="button"
          style={primaryButtonStyle}
          disabled={busy || !selected}
          onClick={() => selected && onSubmit(selected.id)}
        >
          {selected ? `${selected.name} に移動` : `移動`}
        </button>
      </Buttons>
    </>
  );
}

export function FolderModal(props: FolderModalProps) {
  const { error, busy, onClose } = props;
  const dialogRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const first =
      dialogRef.current?.querySelector<HTMLElement>("input:not(:disabled)") ??
      dialogRef.current?.querySelector<HTMLElement>("button:not(:disabled)");
    first?.focus();
  }, []);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      onClose();
    }
  };
  const title =
    props.kind === "create"
      ? props.parentName
        ? `「${props.parentName}」の中にフォルダを作る`
        : "フォルダを作る"
      : props.kind === "rename"
        ? "フォルダの名前を変更"
        : props.kind === "delete"
          ? "フォルダを削除"
          : `「${props.skillTitle}」を移動`;

  return (
    <div style={overlayStyle}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={frameStyle}
        onKeyDown={onKeyDown}
      >
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 8
          }}
        >
          <h2 style={{ margin: 0, fontSize: 19 }}>{title}</h2>
          <button
            type="button"
            aria-label="閉じる"
            onClick={onClose}
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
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
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
        {error ? (
          <p
            role="alert"
            style={{
              margin: 0,
              fontWeight: 700,
              color: "var(--color-danger)",
              border: "1px solid var(--color-danger)",
              borderRadius: 8,
              padding: 8
            }}
          >
            {error}
          </p>
        ) : null}

        {props.kind === "create" ? (
          <NameForm
            initial=""
            submitLabel="作成"
            busy={busy}
            onSubmit={props.onSubmit}
            onClose={onClose}
          />
        ) : null}
        {props.kind === "rename" ? (
          <NameForm
            initial={props.currentName}
            submitLabel="変更"
            busy={busy}
            onSubmit={props.onSubmit}
            onClose={onClose}
          />
        ) : null}
        {props.kind === "delete" ? (
          <>
            <p style={{ margin: 0 }}>
              「{props.name}」を削除します。中が空のフォルダだけ削除できます。
            </p>
            <Buttons onClose={onClose}>
              <button
                type="button"
                style={dangerButtonStyle}
                disabled={busy}
                onClick={props.onConfirm}
              >
                削除する
              </button>
            </Buttons>
          </>
        ) : null}
        {props.kind === "move" ? <MoveForm props={props} onClose={onClose} /> : null}
      </div>
    </div>
  );
}
