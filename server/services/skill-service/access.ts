import { notFound, ok, type Result } from "@/server/lib/result";
import type { SkillRepository, SkillRow } from "@/server/repositories/skill-repository";
import type { PermissionService } from "@/server/services/permission-service";
import type { ResolvedDirectory } from "@/server/services/permission-service/roles";
import type { SkillSummary } from "@/shared/schemas/skills";

export type SkillPermissions = Pick<
  PermissionService,
  "listAccessibleDirectories" | "effectiveDirectoryRole" | "requireSkillRole"
>;

/** 見えるフォルダの一覧（id で引ける）。権限の評価が無ければ拒否する（fail closed）。 */
export async function accessibleDirectories(
  permissions: SkillPermissions | undefined,
  email: string
): Promise<Result<Map<string, ResolvedDirectory>>> {
  if (permissions === undefined) return notFound("スキルが見つかりません");
  const dirs = await permissions.listAccessibleDirectories(email);
  if (!dirs.ok) return dirs;
  return ok(new Map(dirs.value.map((dir) => [dir.id, dir])));
}

/**
 * 見えるスキルだけを通す。見えないものは存在を明かさず notFound。
 * preloadedDirs があれば全フォルダの読み込みをやり直さない。無いときは、スキルが無ければ読み込まない。
 */
export async function gateSkill(
  permissions: SkillPermissions | undefined,
  skills: Pick<SkillRepository, "findByName">,
  email: string,
  name: string,
  preloadedDirs?: ReadonlyMap<string, ResolvedDirectory>
): Promise<Result<{ skill: SkillRow; dir: ResolvedDirectory }>> {
  if (permissions === undefined) return notFound("スキルが見つかりません");
  const found = await skills.findByName(name);
  if (!found.ok) return found;
  if (!found.value) return notFound("スキルが見つかりません");
  let dirs = preloadedDirs;
  if (dirs === undefined) {
    const loaded = await accessibleDirectories(permissions, email);
    if (!loaded.ok) return loaded;
    dirs = loaded.value;
  }
  const dir = dirs.get(found.value.directoryId);
  if (!dir) return notFound("スキルが見つかりません");
  return ok({ skill: found.value, dir });
}

/** 名前の一覧のうち、見えるフォルダのスキルだけを 1 回の評価でまとめて返す。 */
export async function gateSkills(
  permissions: SkillPermissions | undefined,
  skills: Pick<SkillRepository, "findByNames">,
  email: string,
  names: readonly string[]
): Promise<Result<{ skill: SkillRow; dir: ResolvedDirectory }[]>> {
  if (permissions === undefined) return notFound("スキルが見つかりません");
  const unique = [...new Set(names)];
  if (unique.length === 0) return ok([]);
  const dirs = await accessibleDirectories(permissions, email);
  if (!dirs.ok) return dirs;
  const found = await skills.findByNames(unique);
  if (!found.ok) return found;
  return ok(
    found.value.flatMap((skill) => {
      const dir = dirs.value.get(skill.directoryId);
      return dir ? [{ skill, dir }] : [];
    })
  );
}

/** フォルダの道筋が要らない単体アクセス用。全フォルダを読まず、そのフォルダの閲覧権だけを確かめる。 */
export async function requireSkillAccess(
  permissions: SkillPermissions | undefined,
  skills: Pick<SkillRepository, "findByName">,
  email: string,
  name: string
): Promise<Result<SkillRow>> {
  if (permissions === undefined) return notFound("スキルが見つかりません");
  const found = await skills.findByName(name);
  if (!found.ok) return found;
  if (!found.value) return notFound("スキルが見つかりません");
  const role = await permissions.requireSkillRole(email, found.value.directoryId, "viewer");
  if (!role.ok) {
    return role.kind === "not_found" ? notFound("スキルが見つかりません") : role;
  }
  return ok(found.value);
}

/** 見えるフォルダのスキルだけに絞り、フォルダの道筋と権限を付ける。directoryId があれば直下だけ。 */
export function scopeSummaries(
  summaries: readonly SkillSummary[],
  dirs: ReadonlyMap<string, ResolvedDirectory>,
  directoryId?: string
): SkillSummary[] {
  return summaries.flatMap((skill) => {
    const dir = dirs.get(skill.directoryId);
    if (!dir || (directoryId !== undefined && skill.directoryId !== directoryId)) return [];
    return [{ ...skill, directoryPath: dir.path, directoryRole: dir.role }];
  });
}
