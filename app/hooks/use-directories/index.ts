import { useQuery } from "@tanstack/react-query";
import { getJson } from "@/app/lib/api";
import {
  directoriesResponseSchema,
  directorySharesResponseSchema
} from "@/shared/schemas/directories";

/** フォルダ一覧（自分の権限つき）。 */
export function useDirectories() {
  return useQuery({
    queryKey: ["directories"],
    queryFn: () => getJson("/api/directories", directoriesResponseSchema)
  });
}

/** フォルダの共有一覧。enabled が false の間は取りに行かない。 */
export function useDirectoryShares(directoryId: string, enabled = true) {
  return useQuery({
    queryKey: ["directory-shares", directoryId],
    queryFn: () =>
      getJson(
        `/api/directories/${encodeURIComponent(directoryId)}/shares`,
        directorySharesResponseSchema
      ),
    enabled
  });
}
