import { useState } from "react";

type InstallPanelProps = {
  name: string;
  title: string;
  version: number;
  claudeCodeOnly: boolean;
};

type Tab = "code" | "web";

const textStyle = {
  margin: 0,
  color: "var(--color-text-sub)",
  fontSize: 14,
  lineHeight: 1.6
} as const;

function segmentStyle(on: boolean) {
  return {
    minHeight: 44,
    padding: "0 16px",
    border: 0,
    borderRadius: 6,
    background: on ? "var(--color-surface)" : "transparent",
    color: on ? "var(--color-text)" : "var(--color-text-muted)",
    fontWeight: on ? 600 : 400,
    fontFamily: "inherit",
    fontSize: 14,
    cursor: "pointer",
    outline: on ? "1px solid var(--color-border)" : undefined
  } as const;
}

/** 「手元に入れる」の欄。Claude Code と claude.ai の入れ方を切り替えて見せる。 */
export function InstallPanel({ name, title, version, claudeCodeOnly }: InstallPanelProps) {
  const [tab, setTab] = useState<Tab>("code");
  const [copied, setCopied] = useState(false);
  const request = `チームのスキル「${title}」を入れて`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(request);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section
      className="install-bar"
      aria-labelledby="install-bar-heading"
      style={{
        minWidth: 0,
        background: "var(--color-surface)",
        border: "1px solid var(--color-border)",
        borderRadius: 12,
        padding: "16px 20px"
      }}
    >
      <h2 id="install-bar-heading" style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
        手元に入れる
      </h2>
      <div
        role="tablist"
        style={{
          display: "flex",
          gap: 4,
          background: "var(--color-bg)",
          borderRadius: 8,
          padding: 4
        }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === "code"}
          onClick={() => setTab("code")}
          style={segmentStyle(tab === "code")}
        >
          Claude Code
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "web"}
          onClick={() => setTab("web")}
          style={segmentStyle(tab === "web")}
        >
          claude.ai
        </button>
      </div>

      <div className="install-bar__body" style={{ minWidth: 0 }}>
        {tab === "code" ? (
          <>
            <code
              title={request}
              style={{
                flex: 1,
                minWidth: 0,
                display: "flex",
                alignItems: "center",
                alignSelf: "stretch",
                padding: "0 14px",
                background: "var(--color-bg)",
                border: "1px solid var(--color-border)",
                borderRadius: 8,
                fontSize: 14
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
                {request}
              </span>
            </code>
            <button
              type="button"
              onClick={copy}
              style={{
                flex: "none",
                minWidth: 72,
                minHeight: 44,
                border: "1px solid var(--color-border-input)",
                background: "var(--color-surface)",
                borderRadius: 8,
                fontFamily: "inherit",
                fontSize: 14,
                color: "var(--color-text)",
                cursor: "pointer"
              }}
            >
              {copied ? "コピー済み" : "コピー"}
            </button>
          </>
        ) : claudeCodeOnly ? (
          <p style={textStyle}>このスキルは大きいため Claude Code でだけ使えます</p>
        ) : (
          <>
            <a
              href={`/api/skills/${encodeURIComponent(name)}/versions/${version}/download`}
              style={{
                flex: "none",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                minHeight: 44,
                padding: "0 20px",
                background: "var(--color-primary)",
                color: "var(--color-surface)",
                borderRadius: 8,
                fontWeight: 600,
                textDecoration: "none"
              }}
            >
              zip をダウンロード
            </a>
            <p style={textStyle}>claude.ai の「設定 › 機能 › スキル」からアップロードします。</p>
          </>
        )}
      </div>

      <p style={{ margin: 0, fontSize: 13, color: "var(--color-text-muted)" }}>
        新しい版が出ると通知されます
      </p>
    </section>
  );
}
