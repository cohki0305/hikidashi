import { useState } from "react";
import { ProgressLine } from "@/app/components/ui/skeleton";
import type { Result } from "@/server/lib/result";
import type { SkillFile } from "@/shared/schemas/skills";
import { formatSize } from "./file-tree";
import { PreviewBodySkeleton } from "./skill-detail-skeleton";

type FilePreviewProps = {
  file: SkillFile | null;
  content: Result<string> | undefined;
  isPending: boolean;
};

const noteStyle = { margin: 0, padding: 24, color: "var(--color-text-muted)" } as const;
const monoFont = "'SFMono-Regular', Menlo, Consolas, monospace";

/** 選んだファイルの中身。上に固定のヘッダー（パス・サイズ・コピー）、下にスクロールする本文を出す。 */
export function FilePreview({ file, content, isPending }: FilePreviewProps) {
  // コピー済みのパスを持つ。別のファイルに切り替わると一致しなくなり、ラベルが自然に戻る。
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  if (!file) return null;
  const copied = copiedPath === file.path;

  const slash = file.path.lastIndexOf("/");
  const dir = slash >= 0 ? file.path.slice(0, slash + 1) : "";
  const name = file.path.slice(slash + 1);
  const copyable = file.isText && content?.ok === true;

  const copy = () => {
    if (!content?.ok) return;
    const target = file.path;
    navigator.clipboard.writeText(content.value).then(
      () => setCopiedPath(target),
      () => setCopiedPath(null)
    );
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 12,
          padding: "8px 16px",
          minHeight: 44,
          background: "var(--color-bg)",
          borderBottom: "1px solid var(--color-border)",
          flexShrink: 0
        }}
      >
        <span
          title={file.path}
          style={{
            flex: 1,
            minWidth: 0,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            fontFamily: monoFont,
            fontSize: 13
          }}
        >
          {dir && <span style={{ color: "var(--color-text-muted)" }}>{dir}</span>}
          <strong>{name}</strong>
        </span>
        <span style={{ fontSize: 12, color: "var(--color-text-muted)", flexShrink: 0 }}>
          {formatSize(file.sizeBytes)}
        </span>
        {copyable && (
          <button
            type="button"
            onClick={copy}
            style={{
              minHeight: 36,
              padding: "0 12px",
              fontSize: 13,
              flexShrink: 0,
              cursor: "pointer",
              border: "1px solid var(--color-border)",
              borderRadius: 6,
              background: "var(--color-surface)",
              color: "var(--color-text)"
            }}
          >
            {copied ? "コピー済み" : "内容をコピー"}
          </button>
        )}
      </div>
      <div
        className={
          isPending && file.isText
            ? "file-preview__body file-preview__body--loading"
            : "file-preview__body"
        }
      >
        {isPending && file.isText && <ProgressLine />}
        <PreviewBody file={file} content={content} isPending={isPending} />
      </div>
    </div>
  );
}

function PreviewBody({ file, content, isPending }: FilePreviewProps & { file: SkillFile }) {
  if (!file.isText) {
    return (
      <div style={{ ...noteStyle, display: "flex", flexDirection: "column", gap: 4 }}>
        <span>プレビューできないファイルです</span>
        <span style={{ fontSize: 13 }}>{formatSize(file.sizeBytes)}</span>
      </div>
    );
  }
  if (isPending) return <PreviewBodySkeleton />;
  if (!content?.ok) {
    return <p style={noteStyle}>中身を読み込めませんでした。</p>;
  }
  return (
    <div className="content-reveal">
      <pre
        style={{
          margin: 0,
          padding: 24,
          fontFamily: monoFont,
          fontSize: 13,
          lineHeight: 1.7,
          color: "var(--color-text)",
          whiteSpace: "pre-wrap",
          overflowX: "auto"
        }}
      >
        {content.value}
      </pre>
    </div>
  );
}
