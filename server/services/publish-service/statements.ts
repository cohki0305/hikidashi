import { conflict, forbidden, invalid, ok, type Result } from "@/server/lib/result";
import type { SkillFileRepository } from "@/server/repositories/skill-file-repository";
import type { SkillRepository } from "@/server/repositories/skill-repository";
import type { SkillVersionRepository } from "@/server/repositories/skill-version-repository";
import type { BatchStatement } from "@/server/repositories/upload-repository";
import type { PermissionService } from "@/server/services/permission-service";

export type StatementRepos = {
  skills: Pick<SkillRepository, "insertStatement" | "updateStatement">;
  versions: Pick<SkillVersionRepository, "insertStatement">;
  files: Pick<SkillFileRepository, "insertStatements">;
};

export type StatementInput = {
  skillId: string;
  versionId: string;
  version: number;
  versionKey: string;
  createdAt: string;
  publishedBy: string;
  note: string | null;
  /** 新規スキルを入れるフォルダ。既存スキルの更新では使わない。 */
  directoryId: string;
  existing: { id: string } | null;
  skill: {
    name: string;
    title: string;
    description: string;
    fingerprint: string;
    fileCount: number;
    sizeBytes: number;
    files: { path: string; sizeBytes: number; isText: boolean; zipOffset: number }[];
  };
};

/** 版の登録に使う書き込み文（スキル・版・ファイル）を組み立てる。 */
export function buildStatements(repos: StatementRepos, input: StatementInput): BatchStatement[] {
  const { skill, existing } = input;
  const statements: BatchStatement[] = [];

  if (existing === null) {
    statements.push(
      repos.skills.insertStatement({
        id: input.skillId,
        name: skill.name,
        title: skill.title,
        description: skill.description,
        directoryId: input.directoryId,
        latestVersion: input.version,
        createdAt: input.createdAt,
        updatedAt: input.createdAt
      })
    );
  } else {
    statements.push(
      repos.skills.updateStatement(existing.id, {
        title: skill.title,
        description: skill.description,
        latestVersion: input.version,
        updatedAt: input.createdAt
      })
    );
  }

  statements.push(
    repos.versions.insertStatement({
      id: input.versionId,
      skillId: input.skillId,
      version: input.version,
      fingerprint: skill.fingerprint,
      sizeBytes: skill.sizeBytes,
      fileCount: skill.fileCount,
      note: input.note,
      publishedBy: input.publishedBy,
      r2Key: input.versionKey,
      createdAt: input.createdAt
    })
  );

  statements.push(
    ...repos.files.insertStatements(
      skill.files.map((file) => ({
        versionId: input.versionId,
        path: file.path,
        sizeBytes: file.sizeBytes,
        isText: file.isText,
        zipOffset: file.zipOffset
      }))
    )
  );

  return statements;
}

export type Permissions = Pick<
  PermissionService,
  "listWritableDirectories" | "requireDirectoryRole" | "requireSkillRole"
>;

const NO_WRITABLE_MESSAGE = "スキルを公開できるフォルダがありません";
/** 同名スキルが見えない・使えないときの文言。他のフォルダの存在を明かさない。 */
const NAME_TAKEN_MESSAGE =
  "このスキル名はすでに使われているため公開できません。別の名前にしてください";

/** begin のとき受け皿に保存する公開先。指定なしで候補が複数なら null（finish で決める）。 */
export async function resolveBeginTarget(
  permissions: Permissions,
  email: string,
  directoryId: string | undefined
): Promise<Result<string | null>> {
  if (directoryId !== undefined) {
    const role = await permissions.requireDirectoryRole(email, directoryId, "editor", {
      hideWhenInvisible: true
    });
    return role.ok ? ok(directoryId) : role;
  }
  const writable = await permissions.listWritableDirectories(email);
  if (!writable.ok) return writable;
  if (writable.value.length === 0) return forbidden(NO_WRITABLE_MESSAGE);
  return ok(writable.value.length === 1 ? (writable.value[0]?.id ?? null) : null);
}

/** 新規スキルの公開先を、その時点の最新の権限で決め直す。 */
export async function resolveNewSkillDirectory(
  permissions: Permissions,
  email: string,
  requested: string | null
): Promise<Result<string>> {
  if (requested !== null) {
    const role = await permissions.requireDirectoryRole(email, requested, "editor", {
      hideWhenInvisible: true
    });
    return role.ok ? ok(requested) : role;
  }
  const writable = await permissions.listWritableDirectories(email);
  if (!writable.ok) return writable;
  const [first, ...rest] = writable.value;
  if (first === undefined) return forbidden(NO_WRITABLE_MESSAGE);
  if (rest.length === 0) return ok(first.id);
  const candidates = writable.value.map((d) => `${d.path} (${d.id})`).join("、");
  return invalid(`公開先のフォルダを選んでください。候補: ${candidates}`, {
    candidates: writable.value.map((d) => ({ id: d.id, path: d.path }))
  });
}

/** 既存スキルの上書きは、所属フォルダの editor 以上だけに許す。 */
export async function authorizeOverwrite(
  permissions: Permissions,
  email: string,
  existing: { directoryId: string },
  directoryId: string | undefined
): Promise<Result<void>> {
  const role = await permissions.requireSkillRole(email, existing.directoryId, "editor");
  if (!role.ok) {
    if (role.kind === "not_found") return conflict(NAME_TAKEN_MESSAGE);
    if (role.kind === "forbidden") return forbidden("このスキルを更新する権限がありません");
    return role;
  }
  if (directoryId !== undefined && directoryId !== existing.directoryId)
    return invalid("このスキルはすでに別のフォルダに公開されています");
  return ok(undefined);
}
