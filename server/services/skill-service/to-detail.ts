import type { SkillFileRow } from "@/server/repositories/skill-file-repository";
import type { SkillVersionRow } from "@/server/repositories/skill-version-repository";
import type { SkillDetailResponse, SkillSummary } from "@/shared/schemas/skills";

/** 要約・最新版のファイル・版の一覧から、詳細の応答を組み立てる。 */
export function toDetail(
  skill: SkillSummary,
  files: readonly SkillFileRow[],
  versions: readonly SkillVersionRow[]
): SkillDetailResponse {
  return {
    skill,
    files: files.map((file) => ({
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
  };
}
