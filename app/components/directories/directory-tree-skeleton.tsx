import { Skeleton, SkeletonRegion, skeletonFade } from "@/app/components/ui/skeleton";

const INDENTS = [0, 14, 14, 28, 0, 14];
const NAME_WIDTHS = [96, 78, 110, 84, 100, 70];

/** フォルダ一覧の読み込み中の骨組み。サイドバーの中に置く。 */
export function DirectoryTreeSkeleton() {
  return (
    <SkeletonRegion>
      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "0 8px", height: 38 }}>
        <Skeleton width={16} height={16} style={{ borderRadius: 4 }} />
        <Skeleton width={108} height={14} />
        <Skeleton shape="pill" width={24} height={14} style={{ marginLeft: "auto" }} />
      </div>
      <div style={{ padding: "14px 8px 8px" }}>
        <Skeleton variant="soft" width={54} height={10} />
      </div>
      {INDENTS.map((indent, i) => (
        <div
          // 並びが固定の骨組みなので index を鍵にしてよい
          key={i}
          className={skeletonFade(i)}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            height: 38,
            padding: `0 8px 0 ${8 + indent}px`
          }}
        >
          <Skeleton variant="soft" width={15} height={15} row={i + 1} />
          <Skeleton width={NAME_WIDTHS[i]} height={13} row={i + 1} />
          <Skeleton
            variant="soft"
            shape="pill"
            width={20}
            height={12}
            row={i + 1}
            style={{ marginLeft: "auto" }}
          />
        </div>
      ))}
    </SkeletonRegion>
  );
}
