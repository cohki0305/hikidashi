import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { summarizeAccess } from "@/app/components/directories/access-labels";
import { DirectoryBreadcrumb } from "@/app/components/directories/directory-breadcrumb";
import { DirectoryTree } from "@/app/components/directories/directory-tree";
import { DirectoryTreeSkeleton } from "@/app/components/directories/directory-tree-skeleton";
import { FolderModal } from "@/app/components/directories/folder-modal";
import { FolderSheet } from "@/app/components/directories/folder-sheet";
import { ShareDialog } from "@/app/components/directories/share-dialog";
import { AddSkillDialog } from "@/app/components/skills/add-skill-dialog";
import { SkillListSkeleton } from "@/app/components/skills/skill-list-skeleton";
import { SkillListHeader, SkillRow } from "@/app/components/skills/skill-row";
import { SkillSearch } from "@/app/components/skills/skill-search";
import { AppHeader } from "@/app/components/ui/app-header";
import { Skeleton } from "@/app/components/ui/skeleton";
import { useDirectories, useDirectoryShares } from "@/app/hooks/use-directories";
import { useMe } from "@/app/hooks/use-me";
import { useSkills } from "@/app/hooks/use-skills";
import { getJson, sendRequest } from "@/app/lib/api";
import type { DirectoryRole } from "@/shared/schemas/directories";
import { membersResponseSchema } from "@/shared/schemas/members";

const addButtonStyle = {
  minHeight: 44,
  minWidth: 44,
  padding: "0 16px",
  borderRadius: 8,
  border: "1px solid transparent",
  background: "var(--color-primary)",
  color: "var(--color-surface)",
  fontFamily: "inherit",
  fontSize: 14,
  fontWeight: 700,
  cursor: "pointer"
} as const;

const mutedStyle = { margin: 0, fontSize: 14, color: "var(--color-text-muted)" } as const;

type Modal =
  | { kind: "create"; parentId: string | null }
  | { kind: "rename" }
  | { kind: "delete" }
  | { kind: "share" }
  | { kind: "sheet" }
  | { kind: "add-skill" };

type Action =
  | { type: "create"; name: string; parentId: string | null }
  | { type: "rename"; id: string; name: string }
  | { type: "delete"; id: string }
  | { type: "share-add"; id: string; email: string; role: DirectoryRole }
  | { type: "share-all"; id: string; role: DirectoryRole }
  | { type: "share-role"; id: string; shareId: string; role: DirectoryRole }
  | { type: "share-remove"; id: string; shareId: string };

function send(a: Action) {
  const base = (id: string) => `/api/directories/${encodeURIComponent(id)}`;
  switch (a.type) {
    case "create":
      return sendRequest("POST", "/api/directories", {
        body: { name: a.name, parentId: a.parentId }
      });
    case "rename":
      return sendRequest("PATCH", base(a.id), { body: { name: a.name } });
    case "delete":
      return sendRequest("DELETE", base(a.id));
    case "share-add":
      return sendRequest("POST", `${base(a.id)}/shares`, {
        body: { principalType: "member", principalId: a.email, role: a.role }
      });
    case "share-all":
      return sendRequest("POST", `${base(a.id)}/shares`, {
        body: { principalType: "all_members", principalId: "*", role: a.role }
      });
    case "share-role":
      return sendRequest("PATCH", `${base(a.id)}/shares/${encodeURIComponent(a.shareId)}`, {
        body: { role: a.role }
      });
    case "share-remove":
      return sendRequest("DELETE", `${base(a.id)}/shares/${encodeURIComponent(a.shareId)}`);
  }
}

type IndexPageProps = {
  /** 選択中のフォルダ（URL の ?dir=）。省略すると画面の中だけで覚える。 */
  directoryId?: string | null;
  onDirectoryChange?: (id: string | null) => void;
};

/** スキル一覧の画面。取得した一覧を手元で絞り込む。 */
export function IndexPage({ directoryId, onDirectoryChange }: IndexPageProps = {}) {
  const [query, setQuery] = useState("");
  const [localDir, setLocalDir] = useState<string | null>(null);
  const [modal, setModal] = useState<Modal | null>(null);
  const [error, setError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const me = useMe();
  const directories = useDirectories();
  const requested = directoryId !== undefined ? directoryId : localDir;
  const dirList = directories.data?.ok ? directories.data.value.directories : [];
  // 一覧に無い id（消えたフォルダなど）は「すべてのスキル」として扱う。
  const selectedId =
    requested && (!directories.data?.ok || dirList.some((d) => d.id === requested))
      ? requested
      : null;
  const skills = useSkills("", selectedId);
  const email = me.data?.ok ? me.data.value.email : undefined;
  const isAdmin = me.data?.ok ? me.data.value.role === "admin" : false;
  const current = dirList.find((d) => d.id === selectedId);

  const isManager = current?.role === "manager";
  // 共有の一覧は manager だけが読める。それ未満では問い合わせない。
  const shares = useDirectoryShares(selectedId ?? "", isManager && !!selectedId);
  const members = useQuery({
    queryKey: ["members"],
    queryFn: () => getJson("/api/members", membersResponseSchema),
    enabled: modal?.kind === "share"
  });

  const closeModal = () => {
    setModal(null);
    setError(null);
  };
  const select = (id: string | null) => {
    closeModal();
    setLocalDir(id);
    onDirectoryChange?.(id);
  };
  const open = (next: Modal) => {
    setError(null);
    setModal(next);
  };

  const mutation = useMutation({
    mutationFn: send,
    onSuccess: async (result, action) => {
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setError(null);
      await queryClient.invalidateQueries({ queryKey: ["directories"] });
      if (action.type !== "create" && action.type.startsWith("share-")) {
        await queryClient.invalidateQueries({ queryKey: ["directory-shares", action.id] });
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ["skills"] });
      if (action.type === "delete") select(null);
      setModal(null);
    }
  });
  const busy = mutation.isPending;
  const run = (action: Action) => mutation.mutate(action);

  const all = skills.data?.ok ? skills.data.value.skills : [];
  const q = query.trim();
  const shown = q ? all.filter((s) => (s.title + s.description).includes(q)) : all;
  const countLabel = q ? `「${q}」で ${shown.length} 件` : `${all.length} 件`;
  const access = shares.data?.ok && isManager ? summarizeAccess(shares.data.value) : null;
  const failed = skills.data?.ok === false;
  const loading = skills.isPending;

  const parentName = current?.parentId
    ? dirList.find((d) => d.id === current.parentId)?.name
    : undefined;

  const hasOtherFolders = Boolean(current && dirList.some((d) => d.id !== current.id));

  return (
    <div style={{ minHeight: "100vh" }}>
      <AppHeader current="skills" email={email} />
      <div className="index-layout">
        <aside className="index-sidebar">
          {directories.isPending ? (
            <DirectoryTreeSkeleton />
          ) : (
            <div className="content-reveal">
              <DirectoryTree
                directories={dirList}
                selectedId={selectedId}
                isAdmin={isAdmin}
                onSelect={select}
                onCreateRoot={() => open({ kind: "create", parentId: null })}
              />
            </div>
          )}
        </aside>
        <main
          style={{
            flex: "1 1 0",
            minWidth: 0,
            padding: "28px clamp(16px, 4vw, 40px)",
            display: "flex",
            flexDirection: "column",
            gap: 14
          }}
        >
          <DirectoryBreadcrumb
            directories={dirList}
            selectedId={selectedId}
            onSelect={select}
            onShare={() => open({ kind: "share" })}
            onCreateChild={() => open({ kind: "create", parentId: selectedId })}
            onRename={() => open({ kind: "rename" })}
            onDelete={() => open({ kind: "delete" })}
            access={access}
            onOpenFolderSheet={() => open({ kind: "sheet" })}
          />
          <div className="index-toolbar">
            <SkillSearch value={query} onChange={setQuery} />
            {!failed && loading ? (
              <Skeleton shape="pill" width={54} height={16} className="index-toolbar__count" />
            ) : null}
            {!loading && !failed ? (
              <p className="index-toolbar__count" style={mutedStyle}>
                {countLabel}
              </p>
            ) : null}
            <button
              type="button"
              className="index-add-skill"
              onClick={() => open({ kind: "add-skill" })}
              style={addButtonStyle}
            >
              + スキルを追加
            </button>
          </div>

          {loading ? <SkillListSkeleton /> : null}
          {failed ? (
            <p style={mutedStyle}>読み込めませんでした。時間をおいて開き直してください</p>
          ) : null}

          {!loading && !failed && shown.length === 0 ? (
            <div style={{ display: "grid", gap: 12, justifyItems: "start" }}>
              <p style={{ ...mutedStyle, fontSize: 15 }}>見つかるスキルはありません。</p>
              <button
                type="button"
                onClick={() => open({ kind: "add-skill" })}
                style={addButtonStyle}
              >
                + スキルを追加
              </button>
            </div>
          ) : null}

          {shown.length > 0 ? (
            <div className="content-reveal">
              <div className="skill-list">
                <SkillListHeader />
                {shown.map((skill) => (
                  <SkillRow key={skill.name} skill={skill} />
                ))}
              </div>
            </div>
          ) : null}
          {hasOtherFolders ? (
            <p style={{ ...mutedStyle, fontSize: 13 }}>
              {parentName
                ? `「${parentName}」やほかのフォルダのスキルは、フォルダ一覧から開けます。`
                : "ほかのフォルダのスキルは、フォルダ一覧から開けます。"}
            </p>
          ) : null}
        </main>
      </div>

      {modal?.kind === "add-skill" ? <AddSkillDialog onClose={closeModal} /> : null}
      {modal?.kind === "sheet" ? (
        <FolderSheet
          directories={dirList}
          selectedId={selectedId}
          isAdmin={isAdmin}
          onSelect={select}
          onCreateRoot={() => open({ kind: "create", parentId: null })}
          onClose={closeModal}
        />
      ) : null}
      {modal?.kind === "create" &&
      (modal.parentId === null
        ? isAdmin
        : (() => {
            const p = dirList.find((d) => d.id === modal.parentId);
            return Boolean(p && p.role === "manager" && p.depth < 4);
          })()) ? (
        <FolderModal
          key={modal.parentId ?? "root"}
          kind="create"
          parentName={dirList.find((d) => d.id === modal.parentId)?.name}
          error={error}
          busy={busy}
          onClose={closeModal}
          onSubmit={(name) => run({ type: "create", name, parentId: modal.parentId })}
        />
      ) : null}
      {modal?.kind === "rename" && current && current.role === "manager" ? (
        <FolderModal
          key={current.id}
          kind="rename"
          currentName={current.name}
          error={error}
          busy={busy}
          onClose={closeModal}
          onSubmit={(name) => run({ type: "rename", id: current.id, name })}
        />
      ) : null}
      {modal?.kind === "delete" && current && current.role === "manager" && !current.isDefault ? (
        <FolderModal
          key={current.id}
          kind="delete"
          name={current.name}
          error={error}
          busy={busy}
          onClose={closeModal}
          onConfirm={() => run({ type: "delete", id: current.id })}
        />
      ) : null}
      {modal?.kind === "share" && current && current.role === "manager" ? (
        <ShareDialog
          key={current.id}
          directoryName={current.name}
          directoryPath={current.path.split("/").join(" ＞ ")}
          currentEmail={email}
          shares={shares.data?.ok ? shares.data.value : undefined}
          loading={shares.isPending}
          loadError={shares.data?.ok === false ? shares.data.message : null}
          members={members.data?.ok ? members.data.value.members : []}
          error={error}
          busy={busy}
          onClose={closeModal}
          onAddMember={(mail, role) =>
            run({ type: "share-add", id: current.id, email: mail, role })
          }
          onCreateAllMembers={(role) => run({ type: "share-all", id: current.id, role })}
          onChangeRole={(shareId, role) =>
            run({ type: "share-role", id: current.id, shareId, role })
          }
          onRemove={(shareId) => run({ type: "share-remove", id: current.id, shareId })}
        />
      ) : null}
    </div>
  );
}

/** URL の ?dir= と選択フォルダをつなぐ。 */
function IndexRoute() {
  const { dir } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <IndexPage
      directoryId={dir ?? null}
      onDirectoryChange={(id) => navigate({ search: id ? { dir: id } : {}, replace: true })}
    />
  );
}

export const Route = createFileRoute("/")({
  head: () => ({ meta: [{ title: "チームのスキル" }] }),
  validateSearch: (search: Record<string, unknown>): { dir?: string } =>
    typeof search.dir === "string" && search.dir ? { dir: search.dir } : {},
  component: IndexRoute
});
