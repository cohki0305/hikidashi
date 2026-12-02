import { Link } from "@tanstack/react-router";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";

type AddSkillDialogProps = {
  onClose: () => void;
};

const SAMPLE_PROMPT = "「〇〇の手順を hikidashi に新しいスキルとして追加して」";

const copyButtonStyle = {
  minHeight: 44,
  minWidth: 44,
  padding: "0 16px",
  borderRadius: 8,
  border: "1px solid var(--color-border-input)",
  background: "var(--color-surface)",
  color: "var(--color-text)",
  fontFamily: "inherit",
  fontSize: 14,
  cursor: "pointer",
  flexShrink: 0
} as const;

const fieldStyle = {
  flex: "1 1 0",
  minWidth: 0,
  minHeight: 44,
  padding: "0 12px",
  borderRadius: 8,
  border: "1px solid var(--color-border-input)",
  background: "var(--color-bg)",
  color: "var(--color-text)",
  fontFamily: "inherit",
  fontSize: 14,
  boxSizing: "border-box"
} as const;

function CopyRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      return;
    }
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  };
  return (
    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
      <input
        type="text"
        readOnly
        aria-label={label}
        value={value}
        onFocus={(e) => e.currentTarget.select()}
        style={fieldStyle}
      />
      <button type="button" onClick={copy} style={copyButtonStyle}>
        {copied ? "コピーしました" : "コピー"}
      </button>
    </div>
  );
}

/** スキルの追加のしかた（Claude とつなぐ）を案内するダイアログ。 */
export function AddSkillDialog({ onClose }: AddSkillDialogProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
  }, []);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      onClose();
    }
  };
  const heading = "スキルは Claude から追加できます";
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
          maxWidth: 520,
          maxHeight: "90vh",
          overflowY: "auto",
          display: "grid",
          gap: 16,
          position: "relative"
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between" }}>
          <h2 style={{ margin: 0, fontSize: 19 }}>{heading}</h2>
          <button
            ref={closeRef}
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
        <p style={{ margin: 0, lineHeight: 1.7 }}>
          hikidashi のスキルは、普段の Claude との会話からそのまま登録する仕組みです。下の URL を
          Claude につなぐと、新しいスキルの追加や更新ができます。
        </p>
        <div style={{ display: "grid", gap: 8 }}>
          <p style={{ margin: 0, fontWeight: 700 }}>1. 接続先 URL をコピー</p>
          <CopyRow label="接続先の URL" value={`${location.origin}/mcp`} />
        </div>
        <div style={{ display: "grid", gap: 8 }}>
          <p style={{ margin: 0, fontWeight: 700 }}>2. Claude に話しかける</p>
          <CopyRow label="Claude への頼み方の例" value={SAMPLE_PROMPT} />
        </div>
        <Link
          to="/connect"
          style={{
            color: "var(--color-primary)",
            minHeight: 44,
            display: "inline-flex",
            alignItems: "center"
          }}
        >
          詳しいつなぎ方を見る（Claude とつなぐ）
        </Link>
      </div>
    </div>
  );
}
