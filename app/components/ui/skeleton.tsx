import type { CSSProperties, ReactNode } from "react";

type SkeletonProps = {
  width?: number | string;
  height?: number | string;
  variant?: "base" | "soft";
  shape?: "text" | "btn" | "card" | "pill";
  row?: number;
  className?: string;
  style?: CSSProperties;
};

/** 読み込み中の棒。読み上げ対象にしない。 */
export function Skeleton({
  width,
  height,
  variant = "base",
  shape = "text",
  row,
  className,
  style
}: SkeletonProps) {
  const classes = ["skeleton"];
  if (variant === "soft") classes.push("skeleton--soft");
  if (shape !== "text") classes.push(`skeleton--${shape}`);
  if (className) classes.push(className);
  const merged = {
    width,
    height,
    ...(row === undefined ? {} : { "--row": row }),
    ...style
  } as CSSProperties;
  return <span aria-hidden="true" className={classes.join(" ")} style={merged} />;
}

type SkeletonRegionProps = {
  label?: string;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
};

/** 読み込み中の領域。読み上げは領域ごとに 1 回。 */
export function SkeletonRegion({ label, className, style, children }: SkeletonRegionProps) {
  return (
    <div
      aria-busy="true"
      className={className ? `skeleton-region ${className}` : "skeleton-region"}
      style={style}
    >
      <span className="sr-only">{label ?? "読み込み中です"}</span>
      {children}
    </div>
  );
}

/** 2px の進捗ライン。 */
export function ProgressLine({ floating, style }: { floating?: boolean; style?: CSSProperties }) {
  return (
    <div
      className={floating ? "progress-line progress-line--floating" : "progress-line"}
      aria-hidden="true"
      style={style}
    >
      <div className="progress-line__bar" />
    </div>
  );
}

/** 下方フェード用のクラス名（5 段目で頭打ち）。 */
export function skeletonFade(index: number): string {
  return `skeleton-fade-${Math.min(index, 5)}`;
}
