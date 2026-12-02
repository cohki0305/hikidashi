import type { DirectoryRole, DirectorySharesResponse } from "@/shared/schemas/directories";

export const ROLE_ORDER: readonly DirectoryRole[] = ["viewer", "editor", "manager"];

export const ROLE_LABEL: Record<DirectoryRole, string> = {
  viewer: "見るだけ",
  editor: "公開もできる",
  manager: "管理できる"
};

export const ROLE_DESCRIPTION: Record<DirectoryRole, string> = {
  viewer: "スキルを見て、手元に入れられます",
  editor: "このフォルダにスキルを公開できます",
  manager: "共有や名前の変更もできます"
};

/** 自分の権限を示すバッジの文言。 */
export const MY_ROLE_BADGE: Record<DirectoryRole, string> = {
  viewer: "あなたは見るだけです",
  editor: "あなたは公開もできます",
  manager: "あなたは管理できます"
};

/** メールアドレスの `@` より前。 */
export function displayName(email: string): string {
  const at = email.indexOf("@");
  return at > 0 ? email.slice(0, at) : email;
}

export type AccessSummary = {
  memberEmails: string[];
  teamRole: DirectoryRole | null;
  teamInheritedFrom: string | null;
};

/** 共有一覧から、人の一覧とチーム全員の範囲をまとめる。 */
export function summarizeAccess(shares: DirectorySharesResponse): AccessSummary {
  const emails = new Set<string>();
  for (const s of [...shares.direct, ...shares.inherited]) {
    if (s.principalType === "member") emails.add(s.principalId);
  }
  const directTeam = shares.direct.find((s) => s.principalType === "all_members");
  if (directTeam) {
    return { memberEmails: [...emails], teamRole: directTeam.role, teamInheritedFrom: null };
  }
  let best: (typeof shares.inherited)[number] | null = null;
  for (const s of shares.inherited) {
    if (s.principalType !== "all_members") continue;
    if (!best || ROLE_ORDER.indexOf(s.role) > ROLE_ORDER.indexOf(best.role)) best = s;
  }
  return {
    memberEmails: [...emails],
    teamRole: best ? best.role : null,
    teamInheritedFrom: best ? best.sourceDirectoryName : null
  };
}

/** 引き継ぎバッジの文言。名前が空・マスクされているときは上のフォルダとして表す。 */
export function inheritedLabel(name: string | null | undefined): string {
  const n = (name ?? "").trim();
  return n ? `${n}から引き継ぎ` : "上のフォルダから引き継ぎ";
}

/** 共有サマリーの文言。個別の人数とチーム全員の範囲を 1 行にまとめる。 */
export function formatAccessSummary(access: AccessSummary): string {
  const n = access.memberEmails.length;
  const teamText =
    access.teamRole === null
      ? null
      : access.teamInheritedFrom !== null
        ? `チーム全員は${ROLE_LABEL[access.teamRole]}（${inheritedLabel(access.teamInheritedFrom)}）`
        : `チーム全員は${ROLE_LABEL[access.teamRole]}`;
  if (n > 0) return `${n}人が使えます ・ ${teamText ?? "チーム全員は使えません"}`;
  return teamText ?? "管理者のみが使えます";
}
