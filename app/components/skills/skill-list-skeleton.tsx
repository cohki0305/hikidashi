import { SkillListHeader } from "@/app/components/skills/skill-row";
import { Skeleton, SkeletonRegion, skeletonFade } from "@/app/components/ui/skeleton";

const NAME_WIDTHS = [168, 132, 196, 120, 152, 140];
const DESC_WIDTHS = ["86%", "64%", "78%", "52%", "70%", "58%"];
const AUTHOR_WIDTHS = [88, 72, 96, 64, 80, 76];

/** スキル一覧の読み込み中の骨組み。実際の一覧と同じ枠・列・行の高さを使う。 */
export function SkillListSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <SkeletonRegion>
      <div className="skill-list">
        <SkillListHeader />
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className={`skill-row ${skeletonFade(i)}`} style={{ minHeight: 60 }}>
            <span className="skill-row__name">
              <Skeleton width={NAME_WIDTHS[i % NAME_WIDTHS.length]} height={15} row={i + 1} />
              {i < 2 ? (
                <Skeleton variant="soft" shape="pill" width={58} height={18} row={i + 1} />
              ) : null}
            </span>
            <span className="skill-row__desc">
              <Skeleton
                variant="soft"
                width={DESC_WIDTHS[i % DESC_WIDTHS.length]}
                height={13}
                row={i + 1}
              />
            </span>
            <span className="skill-row__author">
              <Skeleton
                variant="soft"
                width={AUTHOR_WIDTHS[i % AUTHOR_WIDTHS.length]}
                height={13}
                row={i + 1}
              />
            </span>
            <span className="skill-row__date">
              <Skeleton variant="soft" width={60} height={13} row={i + 1} />
            </span>
            <span className="skill-row__version">
              <Skeleton
                variant="soft"
                width={32}
                height={13}
                row={i + 1}
                style={{ marginLeft: "auto" }}
              />
            </span>
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}
