import { Skeleton, SkeletonRegion, skeletonFade } from "@/app/components/ui/skeleton";

const NAME_WIDTHS = [132, 112, 154, 102];
const EMAIL_WIDTHS = [228, 196, 240, 184];

const cardStyle = {
  background: "var(--color-surface)",
  border: "1px solid var(--color-border)",
  borderRadius: 12,
  padding: 24,
  display: "flex",
  flexDirection: "column",
  gap: 12
} as const;

/** メンバー行の骨組み。実際のメンバー行と同じ区切り線・余白を使う。 */
export function MemberRowsSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <SkeletonRegion style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          className={`member-skeleton-row ${skeletonFade(i)}`}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            padding: "8px 0",
            borderTop: "1px solid var(--color-border)"
          }}
        >
          <Skeleton shape="pill" width={36} height={36} row={i + 1} style={{ flexShrink: 0 }} />
          <div style={{ minWidth: 0, flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
            <div
              className="member-skeleton-row__name"
              style={{
                flex: "1 1 auto",
                minWidth: 0,
                overflow: "hidden",
                display: "flex",
                alignItems: "center",
                gap: 8
              }}
            >
              <Skeleton
                width={NAME_WIDTHS[i % NAME_WIDTHS.length]}
                height={15}
                row={i + 1}
                style={{ maxWidth: "60%" }}
              />
              {i % 2 === 0 ? (
                <Skeleton variant="soft" shape="pill" width={48} height={18} row={i + 1} />
              ) : null}
            </div>
            <Skeleton
              variant="soft"
              width={EMAIL_WIDTHS[i % EMAIL_WIDTHS.length]}
              height={13}
              row={i + 1}
              style={{ maxWidth: "85%" }}
            />
          </div>
          <Skeleton
            variant="soft"
            shape="btn"
            width={34}
            height={34}
            row={i + 1}
            style={{ flexShrink: 0 }}
          />
        </div>
      ))}
    </SkeletonRegion>
  );
}

/** 招待リンク 1 行分の骨組み。 */
export function InviteRowSkeleton() {
  return (
    <SkeletonRegion
      style={{
        borderTop: "1px solid var(--color-border)",
        paddingTop: 12,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12
      }}
    >
      <Skeleton variant="soft" width={220} height={14} style={{ maxWidth: "70%" }} />
      <Skeleton variant="soft" shape="btn" width={68} height={36} style={{ flexShrink: 0 }} />
    </SkeletonRegion>
  );
}

/** 初期起動用のメンバー画面の骨組み。 */
export function MembersSkeleton() {
  return (
    <div
      style={{
        width: "100%",
        maxWidth: 880,
        margin: "0 auto",
        display: "flex",
        flexDirection: "column",
        gap: 24
      }}
    >
      <div style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
        <h1 style={{ margin: 0, fontSize: 28, fontWeight: 700 }}>メンバー</h1>
        <Skeleton variant="soft" shape="pill" width={136} height={16} />
      </div>
      <section style={cardStyle}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "baseline",
            gap: 12,
            flexWrap: "wrap"
          }}
        >
          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>チームの人</h2>
          <span style={{ margin: 0, fontSize: 13, color: "var(--color-text-muted)" }}>
            管理者は招待と、人を外すことができます
          </span>
        </div>
        <MemberRowsSkeleton />
      </section>
    </div>
  );
}
