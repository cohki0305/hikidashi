import type { SkillLatest } from "@/server/lib/mcp/json-rpc";
import type { SkillRow } from "@/server/repositories/skill-repository";
import type { SkillVersionRow } from "@/server/repositories/skill-version-repository";

/** スキルごとに最新版（無ければ先頭の版）を選び、名前と指紋にして返す。版が無いスキルは含めない。 */
export function pickLatest(
  skills: readonly SkillRow[],
  versions: readonly SkillVersionRow[]
): SkillLatest[] {
  const bySkillId = new Map<string, SkillVersionRow[]>();
  for (const version of versions) {
    const list = bySkillId.get(version.skillId) ?? [];
    list.push(version);
    bySkillId.set(version.skillId, list);
  }
  const latest: SkillLatest[] = [];
  for (const skill of skills) {
    const list = bySkillId.get(skill.id) ?? [];
    const chosen = list.find((version) => version.version === skill.latestVersion) ?? list[0];
    if (chosen === undefined) continue;
    latest.push({
      name: skill.name,
      latestVersion: chosen.version,
      fingerprint: chosen.fingerprint
    });
  }
  return latest;
}
