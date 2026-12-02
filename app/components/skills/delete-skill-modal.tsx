import { type KeyboardEvent, useEffect, useRef } from "react";

type DeleteSkillModalProps = {
  title: string;
  error?: string | null;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
};

const buttonBase = {
  minHeight: 44,
  padding: "0 16px",
  borderRadius: 8,
  fontFamily: "inherit",
  fontSize: 14,
  cursor: "pointer"
} as const;

/** スキルを削除する前の確認。元に戻せないことを伝え、キャンセルを先に選べる。 */
export function DeleteSkillModal({
  title,
  error,
  busy,
  onConfirm,
  onClose
}: DeleteSkillModalProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    cancelRef.current?.focus();
  }, []);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      onClose();
    }
  };
  const heading = "このスキルを削除しますか？";
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 50,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
        background: "var(--color-overlay)"
      }}
    >
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        data-testid="modal-backdrop"
        onClick={onClose}
        style={{
          position: "absolute",
          inset: 0,
          border: "none",
          padding: 0,
          background: "transparent",
          cursor: "default"
        }}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={heading}
        onKeyDown={onKeyDown}
        style={{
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
          gap: 14,
          position: "relative"
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between" }}>
          <h2 style={{ margin: 0, fontSize: 19 }}>{heading}</h2>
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
        <p style={{ margin: 0, lineHeight: 1.7 }}>
          <strong>「{title}」</strong>を削除すると元に戻せません。Claude からも使えなくなります。
        </p>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button
            ref={cancelRef}
            type="button"
            onClick={onClose}
            style={{
              ...buttonBase,
              border: "1px solid var(--color-border-input)",
              background: "var(--color-surface)",
              color: "var(--color-text)"
            }}
          >
            キャンセル
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            style={{
              ...buttonBase,
              border: "1px solid transparent",
              background: "var(--color-danger)",
              color: "var(--color-surface)",
              fontWeight: 700
            }}
          >
            削除する
          </button>
        </div>
      </div>
    </div>
  );
}
