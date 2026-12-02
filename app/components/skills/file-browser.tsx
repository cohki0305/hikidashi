import { useState } from "react";
import type { Result } from "@/server/lib/result";
import type { SkillFile } from "@/shared/schemas/skills";
import { FilePreview } from "./file-preview";
import { FileTree } from "./file-tree";

type FileBrowserProps = {
  files: SkillFile[];
  selectedPath: string | null;
  onSelect: (path: string) => void;
  selected: SkillFile | null;
  content: Result<string> | undefined;
  isPending: boolean;
};

/** 左に木・右にプレビューを並べるカード。狭い画面では木をトリガーで開閉する。 */
export function FileBrowser({
  files,
  selectedPath,
  onSelect,
  selected,
  content,
  isPending
}: FileBrowserProps) {
  const [treeOpen, setTreeOpen] = useState(false);
  return (
    <section
      className="file-browser"
      style={{
        background: "var(--color-surface)",
        border: "1px solid var(--color-border)",
        borderRadius: 12,
        overflow: "hidden"
      }}
    >
      <button
        type="button"
        className="file-browser__toggle"
        aria-expanded={treeOpen}
        onClick={() => setTreeOpen((open) => !open)}
        style={{
          width: "100%",
          alignItems: "center",
          gap: 8,
          padding: "0 16px",
          border: 0,
          borderBottom: "1px solid var(--color-border)",
          background: "var(--color-bg)",
          color: "var(--color-text-muted)",
          fontFamily: "inherit",
          fontSize: 14,
          cursor: "pointer",
          textAlign: "left"
        }}
      >
        <span style={{ flexShrink: 0 }}>ファイルを選択:</span>
        <span
          style={{
            flex: 1,
            minWidth: 0,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            color: "var(--color-primary)",
            fontWeight: 600
          }}
        >
          {selectedPath ?? ""}
        </span>
        <span
          style={{
            flexShrink: 0,
            padding: "0 8px",
            borderRadius: 999,
            background: "var(--color-subtle)",
            fontSize: 12
          }}
        >
          {files.length}
        </span>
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
          style={{ flexShrink: 0 }}
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      <div className={`file-browser__tree${treeOpen ? " file-browser__tree--open" : ""}`}>
        <FileTree
          files={files}
          selected={selectedPath}
          onSelect={(path) => {
            onSelect(path);
            setTreeOpen(false);
          }}
        />
      </div>
      <div className="file-browser__preview">
        <FilePreview file={selected} content={content} isPending={isPending} />
      </div>
    </section>
  );
}
