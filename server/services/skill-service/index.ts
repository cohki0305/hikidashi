import type { SkillLatest } from "@/server/lib/mcp/json-rpc";
import { presignGet, type R2S3Config } from "@/server/lib/r2/presign";
import { notFound, ok, type Result, upstream } from "@/server/lib/result";
import type { SkillFileRepository } from "@/server/repositories/skill-file-repository";
import type { SkillRepository, SkillRow } from "@/server/repositories/skill-repository";
import type {
  SkillVersionRepository,
  SkillVersionRow
} from "@/server/repositories/skill-version-repository";
import type { ResolvedDirectory } from "@/server/services/permission-service/roles";
import type { InstallInfo } from "@/shared/schemas/mcp";
import type { SkillDetailResponse, SkillSummary } from "@/shared/schemas/skills";
import {
  accessibleDirectories,
  gateSkill,
  gateSkills,
  requireSkillAccess,
  type SkillPermissions
} from "./access";
import { moveSkill } from "./move-skill";
import { pickLatest } from "./pick-latest";
import { PREVIEW_MAX_BYTES, readPreviewText } from "./preview-text";

export { PREVIEW_MAX_BYTES };

/** claude.ai にアップロードできる上限の既定値。issue #4 で実測して決める。 */
export const DEFAULT_CLAUDE_AI_MAX_BYTES = 30_000_000;

export type SkillServiceDeps = {
  skills: SkillRepository;
  versions: SkillVersionRepository;
  files: SkillFileRepository;
  bucket: R2Bucket;
  claudeAiMaxBytes?: number;
  s3?: R2S3Config;
  /** 権限の評価。本番は必須。無いときは権限付きメソッドがすべて拒否する（fail closed）。 */
  permissions?: SkillPermissions;
  /** 署名付き URL の作成。省略時は本物の presignGet（テストで差し替える）。 */
  presign?: typeof presignGet;
};

/** 一覧・詳細・プレビュー・ダウンロードの業務ロジック。 */
export class SkillService {
  private readonly claudeAiMaxBytes: number;

  constructor(private readonly deps: SkillServiceDeps) {
    this.claudeAiMaxBytes = deps.claudeAiMaxBytes ?? DEFAULT_CLAUDE_AI_MAX_BYTES;
  }

  /** スキルを新しい順に返し、query があれば name・title・description で絞り込む。 */
  async list(query: string): Promise<Result<SkillSummary[]>> {
    const skillsResult = await this.deps.skills.list();
    if (!skillsResult.ok) return skillsResult;
    return this.summarizeRows(skillsResult.value, query);
  }

  /** 最新版のファイルと、新しい順の版を返す。 */
  async show(name: string): Promise<Result<SkillDetailResponse>> {
    const skill = await this.findSkill(name);
    return skill.ok ? this.showSkill(skill.value) : skill;
  }

  private async showSkill(skill: SkillRow): Promise<Result<SkillDetailResponse>> {
    const versionsResult = await this.deps.versions.listBySkillId(skill.id);
    if (!versionsResult.ok) return versionsResult;
    const versions = versionsResult.value;
    const latest =
      versions.find((version) => version.version === skill.latestVersion) ?? versions[0];
    if (latest === undefined) return notFound("スキルの版が見つかりません");

    const filesResult = await this.deps.files.listByVersionId(latest.id);
    if (!filesResult.ok) return filesResult;
    return ok({
      skill: this.toSummary(skill, latest),
      files: filesResult.value.map((file) => ({
        path: file.path,
        sizeBytes: file.sizeBytes,
        isText: file.isText
      })),
      versions: versions.map((version) => ({
        version: version.version,
        note: version.note,
        publishedBy: version.publishedBy,
        createdAt: version.createdAt,
        fingerprint: version.fingerprint,
        sizeBytes: version.sizeBytes,
        fileCount: version.fileCount
      }))
    });
  }

  /** 名前の一覧から、スキルと最新版の指紋をまとめて返す。無い名前は含めない。 */
  async latestByNames(names: readonly string[]): Promise<Result<SkillLatest[]>> {
    const unique = [...new Set(names)];
    if (unique.length === 0) return ok([]);

    const skillsResult = await this.deps.skills.findByNames(unique);
    if (!skillsResult.ok) return skillsResult;
    return this.latestOf(skillsResult.value);
  }

  private async latestOf(rows: readonly SkillRow[]): Promise<Result<SkillLatest[]>> {
    if (rows.length === 0) return ok([]);
    const versions = await this.deps.versions.listBySkillIds(rows.map((skill) => skill.id));
    return versions.ok ? ok(pickLatest(rows, versions.value)) : versions;
  }

  /** 版のテキストファイルを、zip の範囲読み出しで返す。 */
  async preview(name: string, version: number, path: string): Promise<Result<string>> {
    const skill = await this.findSkill(name);
    return skill.ok ? this.previewSkill(skill.value, version, path) : skill;
  }

  private async previewSkill(
    skill: SkillRow,
    version: number,
    path: string
  ): Promise<Result<string>> {
    const versionResult = await this.deps.versions.findBySkillIdAndVersion(skill.id, version);
    if (!versionResult.ok) return versionResult;
    const versionRow = versionResult.value;
    if (versionRow === null) return notFound("スキルの版が見つかりません");
    const fileResult = await this.deps.files.findByVersionIdAndPath(versionRow.id, path);
    if (!fileResult.ok) return fileResult;
    const file = fileResult.value;
    if (file === null || !file.isText || file.sizeBytes > PREVIEW_MAX_BYTES)
      return notFound("プレビューできるファイルではありません");

    return readPreviewText(this.deps.bucket, versionRow.r2Key, file, path);
  }

  /** 指定の版（省略時は最新版）を入れるための、600 秒有効の署名付きダウンロード URL を返す。 */
  async installInfo(name: string, requestedVersion?: number): Promise<Result<InstallInfo>> {
    const skill = await this.findSkill(name);
    return skill.ok ? this.installInfoOf(skill.value, requestedVersion) : skill;
  }

  private async installInfoOf(
    skill: SkillRow,
    requestedVersion?: number
  ): Promise<Result<InstallInfo>> {
    const versionResult = await this.deps.versions.findBySkillIdAndVersion(
      skill.id,
      requestedVersion ?? skill.latestVersion
    );
    if (!versionResult.ok) return versionResult;
    const version = versionResult.value;
    if (version === null) return notFound("スキルの版が見つかりません");
    const config = this.deps.s3;
    if (config === undefined)
      return upstream("R2 の S3 の設定が足りません", { missingConfig: true });

    const setupResult = await this.deps.files.findByVersionIdAndPath(version.id, "setup.sh");
    if (!setupResult.ok) return setupResult;
    let downloadUrl: string;
    try {
      downloadUrl = await (this.deps.presign ?? presignGet)(config, version.r2Key);
    } catch {
      return upstream("ダウンロード URL を作れませんでした");
    }
    return ok({
      name: skill.name,
      version: version.version,
      fingerprint: version.fingerprint,
      sizeBytes: version.sizeBytes,
      claudeCodeOnly: version.sizeBytes > this.claudeAiMaxBytes,
      hasSetup: setupResult.value !== null,
      downloadUrl,
      expiresInSeconds: 600
    });
  }

  private async findSkill(name: string): Promise<Result<SkillRow>> {
    const found = await this.deps.skills.findByName(name);
    if (!found.ok) return found;
    return found.value === null ? notFound("スキルが見つかりません") : ok(found.value);
  }

  /** 見えるフォルダのスキルだけを返す。directoryId を指定すると、そのフォルダ直下に絞る。 */
  async listForMember(
    email: string,
    query: string,
    directoryId?: string
  ): Promise<Result<SkillSummary[]>> {
    const dirs = await accessibleDirectories(this.deps.permissions, email);
    if (!dirs.ok) return dirs;
    if (directoryId !== undefined && !dirs.value.has(directoryId))
      return notFound("フォルダが見つかりません");
    const targetIds = directoryId !== undefined ? [directoryId] : [...dirs.value.keys()];
    const rows = await this.deps.skills.listByDirectoryIds(targetIds);
    if (!rows.ok) return rows;
    return this.summarizeRows(rows.value, query, dirs.value);
  }

  async showForMember(email: string, name: string): Promise<Result<SkillDetailResponse>> {
    const gated = await gateSkill(this.deps.permissions, this.deps.skills, email, name);
    if (!gated.ok) return gated;
    const { skill, dir } = gated.value;
    const detail = await this.showSkill(skill);
    if (!detail.ok) return detail;
    return ok({
      ...detail.value,
      skill: { ...detail.value.skill, directoryPath: dir.path, directoryRole: dir.role }
    });
  }

  /** 見えないスキルは結果から除く。 */
  async latestByNamesForMember(
    email: string,
    names: readonly string[]
  ): Promise<Result<SkillLatest[]>> {
    const gated = await gateSkills(this.deps.permissions, this.deps.skills, email, names);
    if (!gated.ok) return gated;
    return this.latestOf(gated.value.map(({ skill }) => skill));
  }

  async previewForMember(
    email: string,
    name: string,
    version: number,
    path: string
  ): Promise<Result<string>> {
    const access = await requireSkillAccess(this.deps.permissions, this.deps.skills, email, name);
    return access.ok ? this.previewSkill(access.value, version, path) : access;
  }

  /** 権限を確かめてから署名付き URL を作る。見えないときは署名しない。 */
  async installInfoForMember(
    email: string,
    name: string,
    requestedVersion?: number
  ): Promise<Result<InstallInfo>> {
    const access = await requireSkillAccess(this.deps.permissions, this.deps.skills, email, name);
    return access.ok ? this.installInfoOf(access.value, requestedVersion) : access;
  }

  /** 移動元・移動先ともに editor 以上が要る。見えなければ notFound、見るだけなら forbidden。 */
  async moveDirectory(
    email: string,
    name: string,
    targetDirectoryId: string
  ): Promise<Result<SkillSummary>> {
    return moveSkill(
      this.deps,
      (skill, latest, dir) => this.toSummary(skill, latest, dir),
      email,
      name,
      targetDirectoryId
    );
  }

  /** 版を一括で引き、query で絞り込んで要約に変換する。dirs があればフォルダの道筋と権限を付ける。 */
  private async summarizeRows(
    rows: readonly SkillRow[],
    query: string,
    dirs?: ReadonlyMap<string, ResolvedDirectory>
  ): Promise<Result<SkillSummary[]>> {
    if (rows.length === 0) return ok([]);
    const versionsResult = await this.deps.versions.listBySkillIds(rows.map((skill) => skill.id));
    if (!versionsResult.ok) return versionsResult;
    const normalized = query.trim().toLowerCase();
    const summaries: SkillSummary[] = [];
    for (const skill of rows) {
      if (
        normalized !== "" &&
        ![skill.name, skill.title, skill.description].some((value) =>
          value.toLowerCase().includes(normalized)
        )
      )
        continue;
      const latest = versionsResult.value.find(
        (version) => version.skillId === skill.id && version.version === skill.latestVersion
      );
      if (latest === undefined) continue;
      summaries.push(this.toSummary(skill, latest, dirs?.get(skill.directoryId)));
    }
    return ok(summaries);
  }

  private toSummary(
    skill: SkillRow,
    latest: SkillVersionRow,
    dir?: Pick<ResolvedDirectory, "path" | "role">
  ): SkillSummary {
    return {
      name: skill.name,
      title: skill.title,
      description: skill.description,
      latestVersion: skill.latestVersion,
      updatedAt: skill.updatedAt,
      author: latest.publishedBy,
      sizeBytes: latest.sizeBytes,
      claudeCodeOnly: latest.sizeBytes > this.claudeAiMaxBytes,
      directoryId: skill.directoryId,
      directoryPath: dir?.path ?? "",
      directoryRole: dir?.role ?? "viewer"
    };
  }
}
