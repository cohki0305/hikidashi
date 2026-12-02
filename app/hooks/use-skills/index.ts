import { useQuery } from "@tanstack/react-query";
import { getJson } from "@/app/lib/api";
import { skillListResponseSchema } from "@/shared/schemas/skills";

/** スキル一覧。query が空なら全件。directoryId があればそのフォルダ配下に絞る。 */
export function useSkills(query: string, directoryId?: string | null) {
  const trimmed = query.trim();
  const params = new URLSearchParams({ query: trimmed });
  if (directoryId) params.set("directoryId", directoryId);
  return useQuery({
    queryKey: ["skills", trimmed, directoryId ?? null],
    queryFn: () => getJson(`/api/skills?${params.toString()}`, skillListResponseSchema)
  });
}
