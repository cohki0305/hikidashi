import { ProgressLine, Skeleton, SkeletonRegion, skeletonFade } from "@/app/components/ui/skeleton";

const cardStyle = {
  background: "var(--color-surface)",
  border: "1px solid var(--color-border)",
  borderRadius: 12
} as const;

function Line({ width, height, row }: { width: string; height: number; row: number }) {
  return <Skeleton variant="soft" width={width} height={height} row={row} />;
}

function PreviewBodyRows() {
  const para = (widths: string[], start: number) =>
    widths.map((w, i) => <Line key={`${start}-${w}`} width={w} height={13} row={start + i} />);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: "20px 24px" }}>
      <Skeleton width="42%" height={22} row={1} />
      {para(["92%", "84%", "61%"], 2)}
      <Skeleton width="30%" height={16} row={5} style={{ marginTop: 6 }} />
      <div
        style={{
          background: "var(--color-bg)",
          border: "1px solid var(--color-border)",
          borderRadius: 10,
          padding: "14px 16px",
          display: "flex",
          flexDirection: "column",
          gap: 8
        }}
      >
        {["58%", "72%", "41%", "66%"].map((w, i) => (
          <Line key={w} width={w} height={12} row={6 + i} />
        ))}
      </div>
      {para(["88%", "70%", "45%"], 10)}
    </div>
  );
}

/** プレビュー本文の Markdown リズムの骨組み。 */
export function PreviewBodySkeleton({ standalone = true }: { standalone?: boolean }) {
  return standalone ? (
    <SkeletonRegion>
      <PreviewBodyRows />
    </SkeletonRegion>
  ) : (
    <PreviewBodyRows />
  );
}

const TREE_INDENTS = [0, 0, 14, 14, 14, 0, 14];
const TREE_WIDTHS = [112, 136, 128, 104, 148, 96, 120];

/** スキル詳細の初回読み込みの骨組み。実画面と同じ外枠・クラスを使う。 */
export function SkillDetailSkeleton() {
  return (
    <SkeletonRegion style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <Skeleton width={280} height={32} row={1} style={{ maxWidth: "75%", borderRadius: 8 }} />
          <Skeleton variant="soft" shape="pill" width={54} height={22} row={1} />
        </div>
        <Skeleton variant="soft" width={540} height={15} row={2} style={{ maxWidth: "92%" }} />
        <Skeleton variant="soft" width={360} height={15} row={3} style={{ maxWidth: "70%" }} />
        <div className="skill-meta">
          <Skeleton variant="soft" width={140} height={14} row={4} />
          <span className="skill-meta__item">
            <Skeleton variant="soft" width={210} height={14} row={4} />
          </span>
        </div>
      </div>

      <section className="install-bar" style={{ minWidth: 0, ...cardStyle, padding: "16px 20px" }}>
        <Skeleton width={96} height={16} row={1} />
        <div className="install-bar__body">
          <Skeleton variant="soft" shape="btn" height={36} row={1} style={{ flex: "1 1 280px" }} />
          <Skeleton shape="btn" width={108} height={38} row={1} />
        </div>
      </section>

      <section
        className="file-browser"
        style={{ ...cardStyle, overflow: "hidden", position: "relative" }}
      >
        <ProgressLine floating />
        <div
          className="file-browser__toggle"
          style={{
            width: "100%",
            alignItems: "center",
            gap: 8,
            padding: "0 16px",
            minHeight: 44,
            borderBottom: "1px solid var(--color-border)",
            background: "var(--color-bg)"
          }}
        >
          <Skeleton width={160} height={14} />
        </div>
        <div className="file-browser__tree">
          <div style={{ padding: 12 }}>
            <Skeleton variant="soft" shape="btn" width="100%" height={36} />
          </div>
          {TREE_INDENTS.map((indent, i) => (
            <div
              key={i}
              className={`file-tree__row ${skeletonFade(i)}`}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                paddingLeft: 12 + indent,
                paddingRight: 12
              }}
            >
              <Skeleton
                variant="soft"
                width={14}
                height={14}
                row={i + 1}
                style={{ borderRadius: 3 }}
              />
              <Skeleton width={TREE_WIDTHS[i]} height={13} row={i + 1} />
            </div>
          ))}
        </div>
        <div className="file-browser__preview">
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              padding: "8px 16px",
              minHeight: 44,
              background: "var(--color-bg)",
              borderBottom: "1px solid var(--color-border)",
              flexShrink: 0
            }}
          >
            <Skeleton variant="soft" width={140} height={14} />
            <Skeleton variant="soft" shape="pill" width={64} height={14} />
          </div>
          <div className="file-preview__body">
            <PreviewBodySkeleton standalone={false} />
          </div>
        </div>
      </section>

      <section
        style={{
          ...cardStyle,
          padding: "20px 24px",
          display: "flex",
          flexDirection: "column",
          gap: 12
        }}
      >
        <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>これまでの版</h2>
        {[180, 152].map((leftWidth, i) => (
          <div
            key={leftWidth}
            style={{
              display: "flex",
              justifyContent: "space-between",
              gap: 16,
              padding: "10px 0",
              borderTop: "1px solid var(--color-border)"
            }}
          >
            <Skeleton variant="soft" width={leftWidth} height={14} row={i + 1} />
            <Skeleton variant="soft" width={88} height={13} row={i + 1} />
          </div>
        ))}
      </section>
    </SkeletonRegion>
  );
}
