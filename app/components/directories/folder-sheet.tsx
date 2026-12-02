import { type KeyboardEvent, useEffect, useId, useRef } from "react";
import type { DirectoryItem } from "@/shared/schemas/directories";
import { DirectoryTree } from "./directory-tree";

type FolderSheetProps = {
  directories: DirectoryItem[];
  /** 選択中のフォルダ。null は「すべてのスキル」。 */
  selectedId: string | null;
  isAdmin: boolean;
  onSelect: (id: string | null) => void;
  onCreateRoot?: () => void;
  onClose: () => void;
};

/** スマホでフォルダを切り替えるボトムシート。切替ボタンは呼び出し側に置く。 */
export function FolderSheet({
  directories,
  selectedId,
  isAdmin,
  onSelect,
  onCreateRoot,
  onClose
}: FolderSheetProps) {
  const titleId = useId();
  const sheetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sheet = sheetRef.current;
    const target =
      sheet?.querySelector<HTMLElement>('[aria-current="true"]') ??
      sheet?.querySelector<HTMLElement>("button");
    target?.focus();
  }, []);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      onClose();
    }
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 50,
        display: "flex",
        alignItems: "flex-end"
      }}
    >
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        data-testid="folder-sheet-backdrop"
        onClick={onClose}
        style={{
          position: "absolute",
          inset: 0,
          border: "none",
          padding: 0,
          background: "var(--color-overlay)",
          cursor: "default"
        }}
      />
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={onKeyDown}
        style={{
          position: "relative",
          width: "100%",
          maxHeight: "72vh",
          overflowY: "auto",
          boxSizing: "border-box",
          padding: "8px 16px 24px",
          borderRadius: "20px 20px 0 0",
          background: "var(--color-surface)",
          color: "var(--color-text)",
          boxShadow: "var(--shadow-dialog)"
        }}
      >
        <div
          aria-hidden="true"
          style={{
            width: 40,
            height: 4,
            margin: "0 auto 8px",
            borderRadius: 2,
            background: "var(--color-border-input)"
          }}
        />
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            minHeight: 44
          }}
        >
          <h2 id={titleId} style={{ margin: 0, fontSize: 17 }}>
            フォルダを選ぶ
          </h2>
          <button
            type="button"
            aria-label="閉じる"
            onClick={onClose}
            style={{
              width: 44,
              height: 44,
              border: "none",
              background: "transparent",
              color: "var(--color-text-muted)",
              cursor: "pointer"
            }}
          >
            <svg
              aria-hidden="true"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <DirectoryTree
          variant="sheet"
          directories={directories}
          selectedId={selectedId}
          isAdmin={isAdmin}
          onSelect={(id) => {
            onSelect(id);
            onClose();
          }}
          onCreateRoot={onCreateRoot}
        />
      </div>
    </div>
  );
}
