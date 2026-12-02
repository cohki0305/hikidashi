import { notFound, ok, type Result } from "@/server/lib/result";
import type { SkillRepository } from "@/server/repositories/skill-repository";
import type { SkillVersionRepository } from "@/server/repositories/skill-version-repository";
import { gateSkill, type SkillPermissions } from "./access";

type DeleteDeps = {
  skills: Pick<SkillRepository, "findByName" | "deleteById">;
  versions: Pick<SkillVersionRepository, "listR2KeysBySkillId">;
  bucket: Pick<R2Bucket, "delete">;
  permissions?: SkillPermissions;
};

/** editor 以上だけが消せる。DB の行を消してから R2 の zip を消す。 */
export async function deleteSkill(
  deps: DeleteDeps,
  email: string,
  skillName: string
): Promise<Result<void>> {
  const gated = await gateSkill(deps.permissions, deps.skills, email, skillName);
  if (!gated.ok) return gated;
  const { skill } = gated.value;
  if (deps.permissions === undefined) return notFound("スキルが見つかりません");
  const allowed = await deps.permissions.requireSkillRole(email, skill.directoryId, "editor");
  if (!allowed.ok) return allowed;

  const keys = await deps.versions.listR2KeysBySkillId(skill.id);
  if (!keys.ok) return keys;
  const deleted = await deps.skills.deleteById(skill.id);
  if (!deleted.ok) return deleted;
  if (!deleted.value) return notFound("スキルが見つかりません");
  if (keys.value.length > 0) {
    try {
      await deps.bucket.delete(keys.value);
    } catch {
      // DB の行は消えている。残った zip はどこからも参照されないので、失敗は見送る。
    }
  }
  return ok(undefined);
}
