import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import {
  displayName,
  formatAccessSummary,
  summarizeAccess
} from "@/app/components/directories/access-labels";
import { FolderModal } from "@/app/components/directories/folder-modal";
import { DeleteSkillModal } from "@/app/components/skills/delete-skill-modal";
import { FilePreview } from "@/app/components/skills/file-preview";
import { FileTree } from "@/app/components/skills/file-tree";
import { InstallPanel } from "@/app/components/skills/install-panel";
import { VersionHistory } from "@/app/components/skills/version-history";
import { PageShell } from "@/app/components/ui/page-shell";
import { useDirectories, useDirectoryShares } from "@/app/hooks/use-directories";
import { useMe } from "@/app/hooks/use-me";
import { useSkill } from "@/app/hooks/use-skill";
import { useSkillFile } from "@/app/hooks/use-skill-file";
import { sendRequest } from "@/app/lib/api";
import { formatDate } from "@/app/lib/utils";

const mutedStyle = { margin: 0, fontSize: 14, color: "var(--color-text-muted)" } as const;

const linkStyle = { fontSize: 14, color: "var(--color-primary)", textDecoration: "none" } as const;

function BackLink({ label, href }: { label: string; href: string }) {
  return (
    <a href={href} style={linkStyle}>
      {label}
    </a>
  );
}

const backLink = <BackLink label="← スキル一覧" href="/" />;

function FolderIcon() {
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
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    </svg>
  );
}

const verticalLine = {
  width: 1,
  height: 16,
  background: "var(--color-border-input)"
} as const;

/** スキル 1 件の詳細の画面。左にファイルと版の履歴、右に「手元に入れる」を出す。 */
export function SkillDetailPage({ name }: { name: string }) {
  const me = useMe();
  const skill = useSkill(name);
  const [picked, setPicked] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [moveError, setMoveError] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const navigate = useNavigate();
  const directories = useDirectories();
  const queryClient = useQueryClient();
  const move = useMutation({
    mutationFn: (directoryId: string) =>
      sendRequest("PATCH", `/api/skills/${encodeURIComponent(name)}`, { body: { directoryId } }),
    onSuccess: async (moved) => {
      if (!moved.ok) {
        setMoveError(moved.message);
        return;
      }
      setMoveError(null);
      setMoving(false);
      setPreviewId(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["skill", name] }),
        queryClient.invalidateQueries({ queryKey: ["skills"] }),
        queryClient.invalidateQueries({ queryKey: ["directories"] })
      ]);
    }
  });
  const remove = useMutation({
    mutationFn: (_directoryId: string) =>
      sendRequest("DELETE", `/api/skills/${encodeURIComponent(name)}`),
    onSuccess: async (removed, directoryId) => {
      if (!removed.ok) {
        setDeleteError(removed.message);
        return;
      }
      setDeleteError(null);
      setDeleting(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["skills"] }),
        queryClient.invalidateQueries({ queryKey: ["directories"] })
      ]);
      await navigate({ to: "/", search: { dir: directoryId } });
    }
  });
  const previewTarget = directories.data?.ok
    ? directories.data.value.directories.find((d) => d.id === previewId)
    : undefined;
  // 共有の一覧は manager だけが読める。それ未満では問い合わせない。
  const previewShares = useDirectoryShares(
    previewId ?? "",
    moving && previewTarget?.role === "manager"
  );
  const previewSummary =
    previewTarget?.role === "manager" && previewShares.data?.ok
      ? `（${formatAccessSummary(summarizeAccess(previewShares.data.value))}）`
      : undefined;
  const detail = skill.data?.ok ? skill.data.value : null;
  const files = detail?.files ?? [];
  const selectedPath =
    picked ??
    (files.find((f) => f.path === "SKILL.md") ?? files.find((f) => f.isText) ?? files[0])?.path ??
    null;
  const selected = files.find((f) => f.path === selectedPath) ?? null;
  const fileContent = useSkillFile(
    detail?.skill.name ?? name,
    detail?.skill.latestVersion ?? 0,
    selectedPath ?? "",
    { enabled: Boolean(detail && selected?.isText) }
  );
  const email = me.data?.ok ? me.data.value.email : undefined;
  const result = skill.data;

  if (!result) {
    return (
      <PageShell current="skills" email={email}>
        {backLink}
        <p style={mutedStyle}>読み込み中です…</p>
      </PageShell>
    );
  }
  if (!result.ok) {
    return (
      <PageShell current="skills" email={email}>
        {backLink}
        <p style={{ ...mutedStyle, fontSize: 15 }}>
          {result.kind === "not_found"
            ? "このスキルは見つかりません"
            : "読み込めませんでした。時間をおいて開き直してください"}
        </p>
      </PageShell>
    );
  }

  const { skill: info, versions } = result.value;
  const canMove = info.directoryRole === "editor" || info.directoryRole === "manager";
  const canDelete = canMove;
  const folderList = directories.data?.ok ? directories.data.value.directories : [];

  const parts = info.directoryPath.split("/");
  const folderName = parts[parts.length - 1] ?? info.directoryPath;
  const segments = parts.map((name, i) => {
    const path = parts.slice(0, i + 1).join("/");
    const id =
      i === parts.length - 1 ? info.directoryId : folderList.find((d) => d.path === path)?.id;
    return { name, path, id };
  });

  return (
    <PageShell current="skills" email={email}>
      <BackLink
        label={`← ${folderName} にもどる`}
        href={`/?dir=${encodeURIComponent(info.directoryId)}`}
      />
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <h1 style={{ margin: 0, fontSize: 30, fontWeight: 700 }}>{info.title}</h1>
        <p style={{ margin: 0, color: "var(--color-text-sub)", lineHeight: 1.7 }}>
          {info.description}
        </p>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 10,
            fontSize: 14,
            color: "var(--color-text-muted)"
          }}
        >
          <nav
            aria-label="所属フォルダ"
            style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}
          >
            <span>場所</span>
            <FolderIcon />
            {segments.map((seg, i) => (
              <span key={seg.path} style={{ display: "inline-flex", gap: 6 }}>
                {i > 0 ? <span aria-hidden="true">›</span> : null}
                {seg.id ? (
                  <a href={`/?dir=${encodeURIComponent(seg.id)}`} style={linkStyle}>
                    {seg.name}
                  </a>
                ) : (
                  <span>{seg.name}</span>
                )}
              </span>
            ))}
          </nav>
          {canMove && (
            <>
              <span aria-hidden="true" style={verticalLine} />
              <button
                type="button"
                style={{
                  minHeight: 44,
                  padding: "0 8px",
                  border: 0,
                  background: "transparent",
                  color: "var(--color-primary)",
                  fontFamily: "inherit",
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: "pointer"
                }}
                onClick={() => {
                  setMoveError(null);
                  setPreviewId(null);
                  setMoving(true);
                }}
              >
                移動する
              </button>
            </>
          )}
          {canDelete && (
            <>
              <span aria-hidden="true" style={verticalLine} />
              <button
                type="button"
                style={{
                  minHeight: 44,
                  padding: "0 8px",
                  border: 0,
                  background: "transparent",
                  color: "var(--color-danger)",
                  fontFamily: "inherit",
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: "pointer"
                }}
                onClick={() => {
                  setDeleteError(null);
                  setDeleting(true);
                }}
              >
                削除する
              </button>
            </>
          )}
          <span aria-hidden="true" style={verticalLine} />
          <span>
            {`${displayName(info.author)} ・ ${formatDate(info.updatedAt)} ・ 第${info.latestVersion}版`}
          </span>
        </div>
        {canMove && moving && (
          <FolderModal
            kind="move"
            skillTitle={info.title}
            directories={folderList}
            currentId={info.directoryId}
            previewSummary={previewSummary}
            onPreview={setPreviewId}
            error={moveError}
            busy={move.isPending}
            onClose={() => setMoving(false)}
            onSubmit={(id) => move.mutate(id)}
          />
        )}
        {canDelete && deleting && (
          <DeleteSkillModal
            title={info.title}
            error={deleteError}
            busy={remove.isPending}
            onClose={() => setDeleting(false)}
            onConfirm={() => remove.mutate(info.directoryId)}
          />
        )}
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 24, alignItems: "flex-start" }}>
        <div
          style={{
            flex: "999 1 560px",
            minWidth: 0,
            display: "flex",
            flexDirection: "column",
            gap: 24
          }}
        >
          <section
            style={{
              background: "var(--color-surface)",
              border: "1px solid var(--color-border)",
              borderRadius: 12,
              overflow: "hidden"
            }}
          >
            <FileTree files={files} selected={selectedPath} onSelect={setPicked} />
            <div style={{ borderTop: "1px solid var(--color-border)" }}>
              <FilePreview
                file={selected}
                content={fileContent.data}
                isPending={fileContent.isPending}
              />
            </div>
          </section>
          <VersionHistory versions={versions} />
        </div>
        <InstallPanel
          name={info.name}
          title={info.title}
          version={info.latestVersion}
          claudeCodeOnly={info.claudeCodeOnly}
        />
      </div>
    </PageShell>
  );
}

function SkillDetailRoute() {
  const { name } = Route.useParams();
  return <SkillDetailPage name={name} />;
}

export const Route = createFileRoute("/skills/$name")({
  head: () => ({ meta: [{ title: "スキルの詳細" }] }),
  component: SkillDetailRoute
});
