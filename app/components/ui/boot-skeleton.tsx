import { DirectoryTreeSkeleton } from "@/app/components/directories/directory-tree-skeleton";
import { MembersSkeleton } from "@/app/components/members/members-skeleton";
import { SkillDetailSkeleton } from "@/app/components/skills/skill-detail-skeleton";
import { SkillListSkeleton } from "@/app/components/skills/skill-list-skeleton";
import { ProgressLine, Skeleton, SkeletonRegion } from "@/app/components/ui/skeleton";

const NAV_WIDTHS = [44, 62, 54];

/** 実ヘッダーと同じ枠を使う、初期起動用のヘッダー骨組み。 */
function HeaderSkeleton() {
  return (
    <header
      style={{
        position: "relative",
        background: "var(--color-surface)",
        borderBottom: "1px solid var(--color-border)"
      }}
    >
      <ProgressLine floating />
      <div className="app-header__inner">
        <span style={{ flexShrink: 0, fontWeight: 700, fontSize: 18, color: "var(--color-text)" }}>
          hikidashi
        </span>
        <nav className="app-header__nav" style={{ flexShrink: 0, alignSelf: "stretch" }}>
          <div style={{ display: "flex", gap: 24, height: "100%", alignItems: "center" }}>
            {NAV_WIDTHS.map((w) => (
              <Skeleton key={w} shape="pill" width={w} height={14} />
            ))}
          </div>
        </nav>
        <div className="app-header__actions">
          <Skeleton className="app-header__email" width={148} height={14} />
          <span className="app-header__account">
            <Skeleton shape="pill" width={32} height={32} />
          </span>
          <span className="app-header__menu">
            <Skeleton shape="btn" width={28} height={28} />
          </span>
        </div>
      </div>
    </header>
  );
}

function BodyFrame({ maxWidth, children }: { maxWidth: number; children: React.ReactNode }) {
  return (
    <main
      style={{
        maxWidth,
        margin: "0 auto",
        padding: "40px 24px 64px",
        display: "flex",
        flexDirection: "column",
        gap: 24
      }}
    >
      {children}
    </main>
  );
}

function BootBody({ pathname }: { pathname: string }) {
  if (pathname === "/") {
    return (
      <div className="index-layout">
        <aside className="index-sidebar">
          <DirectoryTreeSkeleton />
        </aside>
        <main
          style={{
            flex: "1 1 0",
            minWidth: 0,
            padding: "28px clamp(16px, 4vw, 40px)",
            display: "flex",
            flexDirection: "column",
            gap: 14
          }}
        >
          <SkillListSkeleton />
        </main>
      </div>
    );
  }
  if (pathname.startsWith("/skills/")) {
    return (
      <BodyFrame maxWidth={1240}>
        <SkillDetailSkeleton />
      </BodyFrame>
    );
  }
  if (pathname === "/members") {
    return (
      <BodyFrame maxWidth={1120}>
        <MembersSkeleton />
      </BodyFrame>
    );
  }
  return (
    <BodyFrame maxWidth={1120}>
      <SkeletonRegion
        style={{
          width: "100%",
          maxWidth: 460,
          boxSizing: "border-box",
          margin: "0 auto",
          background: "var(--color-surface)",
          border: "1px solid var(--color-border)",
          borderRadius: 12,
          padding: 32,
          display: "flex",
          flexDirection: "column",
          gap: 12
        }}
      >
        <Skeleton width={180} height={22} />
        <Skeleton variant="soft" width="90%" height={14} />
        <Skeleton variant="soft" width="64%" height={14} />
      </SkeletonRegion>
    </BodyFrame>
  );
}

/** `me` の取得前に出す、枠だけの画面。場所に応じた本文の骨組みを出す。 */
export function BootSkeleton({ pathname }: { pathname: string }) {
  return (
    <div style={{ minHeight: "100vh" }}>
      <HeaderSkeleton />
      <BootBody pathname={pathname} />
    </div>
  );
}
