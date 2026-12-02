import { forbidden, notFound, ok, type Result } from "@/server/lib/result";
import type { SkillRepository, SkillRow } from "@/server/repositories/skill-repository";
import type {
  SkillVersionRepository,
  SkillVersionRow
} from "@/server/repositories/skill-version-repository";
import type { ResolvedDirectory } from "@/server/services/permission-service/roles";
import type { SkillSummary } from "@/shared/schemas/skills";
import { accessibleDirectories, type SkillPermissions } from "./access";

type MoveDeps = {
  skills: Pick<SkillRepository, "findByName" | "updateDirectoryId">;
  versions: Pick<SkillVersionRepository, "findBySkillIdAndVersion">;
  permissions?: SkillPermissions;
};

/** 移動元・移動先ともに editor 以上が要る。見えなければ notFound、見るだけなら forbidden。 */
export async function moveSkill(
  deps: MoveDeps,
  toSummary: (
    skill: SkillRow,
    latest: SkillVersionRow,
    dir?: Pick<ResolvedDirectory, "path" | "role">
  ) => SkillSummary,
  email: string,
  name: string,
  targetDirectoryId: string
): Promise<Result<SkillSummary>> {
  const permissions = deps.permissions;
  if (permissions === undefined) return forbidden("権限を確認できません");
  const skillResult = await deps.skills.findByName(name);
  if (!skillResult.ok) return skillResult;
  const skill = skillResult.value;
  if (skill === null) return notFound("スキルが見つかりません");

  const source = await permissions.requireSkillRole(email, skill.directoryId, "editor");
  if (!source.ok) return source;
  const target = await permissions.requireSkillRole(email, targetDirectoryId, "editor");
  if (!target.ok) return target;

  const updatedAt = new Date().toISOString();
  const moved = await deps.skills.updateDirectoryId(skill.id, {
    directoryId: targetDirectoryId,
    updatedAt
  });
  if (!moved.ok) return moved;
  if (!moved.value) return notFound("スキルが見つかりません");

  const dirs = await accessibleDirectories(permissions, email);
  if (!dirs.ok) return dirs;
  const latest = await deps.versions.findBySkillIdAndVersion(skill.id, skill.latestVersion);
  if (!latest.ok) return latest;
  if (latest.value === null) return notFound("スキルの版が見つかりません");
  return ok(
    toSummary(
      { ...skill, directoryId: targetDirectoryId, updatedAt },
      latest.value,
      dirs.value.get(targetDirectoryId)
    )
  );
}
