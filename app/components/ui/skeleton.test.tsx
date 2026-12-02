import { afterEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, render } from "@testing-library/react";
import { ProgressLine, Skeleton, SkeletonRegion, skeletonFade } from "./skeleton";

afterEach(cleanup);

const styles = readFileSync(resolve(import.meta.dir, "../../styles.css"), "utf8");
const tokens = readFileSync(resolve(import.meta.dir, "../../styles/tokens.css"), "utf8");

describe("Skeleton", () => {
  test("aria-hidden と skeleton クラスを持つ", () => {
    const { container } = render(<Skeleton />);
    const el = container.firstElementChild as HTMLElement;
    expect(el.getAttribute("aria-hidden")).toBe("true");
    expect(el.classList.contains("skeleton")).toBe(true);
    expect(el.classList.contains("skeleton--soft")).toBe(false);
  });

  test("variant と shape がクラスになる", () => {
    const { container } = render(
      <>
        <Skeleton variant="soft" />
        <Skeleton shape="btn" />
        <Skeleton shape="card" />
        <Skeleton shape="pill" />
      </>
    );
    const [a, b, c, d] = Array.from(container.children) as HTMLElement[];
    expect(a?.classList.contains("skeleton--soft")).toBe(true);
    expect(b?.classList.contains("skeleton--btn")).toBe(true);
    expect(c?.classList.contains("skeleton--card")).toBe(true);
    expect(d?.classList.contains("skeleton--pill")).toBe(true);
  });

  test("width / height / row が style に渡る", () => {
    const { container } = render(<Skeleton width={280} height={32} row={3} />);
    const el = container.firstElementChild as HTMLElement;
    expect(el.style.width).toBe("280px");
    expect(el.style.height).toBe("32px");
    expect(el.style.getPropertyValue("--row")).toBe("3");
  });
});

describe("SkeletonRegion", () => {
  test("aria-busy と「読み込み中です」を 1 つだけ持つ", () => {
    const { container } = render(
      <SkeletonRegion>
        <Skeleton />
      </SkeletonRegion>
    );
    const el = container.firstElementChild as HTMLElement;
    expect(el.getAttribute("aria-busy")).toBe("true");
    expect(el.classList.contains("skeleton-region")).toBe(true);
    const labels = el.querySelectorAll(".sr-only");
    expect(labels.length).toBe(1);
    expect(labels[0]?.textContent).toBe("読み込み中です");
  });

  test("label で文言を変えられる", () => {
    const { container } = render(
      <SkeletonRegion label="メンバーを読み込み中です">
        <Skeleton />
      </SkeletonRegion>
    );
    expect(container.querySelector(".sr-only")?.textContent).toBe("メンバーを読み込み中です");
  });
});

describe("ProgressLine", () => {
  test("aria-hidden と bar を持つ", () => {
    const { container } = render(<ProgressLine />);
    const el = container.firstElementChild as HTMLElement;
    expect(el.getAttribute("aria-hidden")).toBe("true");
    expect(el.querySelector(".progress-line__bar")).not.toBeNull();
    expect(el.classList.contains("progress-line--floating")).toBe(false);
  });

  test("floating で修飾クラスが付く", () => {
    const { container } = render(<ProgressLine floating />);
    expect(
      (container.firstElementChild as HTMLElement).classList.contains("progress-line--floating")
    ).toBe(true);
  });
});

describe("skeletonFade", () => {
  test("5 段で頭打ちになる", () => {
    expect(skeletonFade(0)).toBe("skeleton-fade-0");
    expect(skeletonFade(9)).toBe("skeleton-fade-5");
  });
});

describe("CSS", () => {
  test("トークンがある", () => {
    expect(tokens).toContain("--skeleton-base: #e1e8f0");
    expect(tokens).toContain("--skeleton-soft: #eaf0f6");
    expect(tokens).toContain("--progress-track: rgb(29 78 216 / 8%)");
    expect(tokens).toContain("--progress-bar: #1d4ed8");
    expect(tokens).toContain("--progress-bar-light: #3b82f6");
    expect(tokens).not.toContain("--skeleton-line");
  });

  test("モーションの指定があり、横流しのシマーは無い", () => {
    expect(styles).toContain("skeleton-pulse");
    expect(styles).toContain("1.75s");
    expect(styles).toContain("75ms");
    expect(styles).toContain("prefers-reduced-motion");
    expect(styles.toLowerCase()).not.toContain("shimmer");
  });

  test("Calm Pulse 仕様の CSS 値が契約どおりである", () => {
    expect(styles).toMatch(/\.skeleton\s*\{[^}]*flex-shrink:\s*0;/);
    expect(styles).toMatch(/\.skeleton--card\s*\{[^}]*border-radius:\s*10px;/);
    expect(styles).toMatch(/@keyframes skeleton-pulse\s*\{[\s\S]*?50%\s*\{[^}]*opacity:\s*0\.45;/);

    const fades = [
      [0, "1"],
      [1, "0\\.96"],
      [2, "0\\.90?"],
      [3, "0\\.82"],
      [4, "0\\.72"],
      [5, "0\\.60?"]
    ] as const;
    for (const [idx, val] of fades) {
      expect(styles).toMatch(new RegExp(`\\.skeleton-fade-${idx}\\s*\\{[^}]*opacity:\\s*${val};`));
    }

    expect(styles).toMatch(/\.progress-line\s*\{[^}]*background:\s*var\(--progress-track\);/);
    expect(styles).toMatch(/\.progress-line--floating\s*\{[^}]*z-index:\s*1;/);
    expect(styles).toMatch(/\.progress-line__bar\s*\{[^}]*animation:\s*progress-slide\s+1\.35s/);
    expect(styles).toMatch(/@keyframes progress-slide\s*\{/);
    expect(styles).toMatch(/@keyframes content-reveal-in\s*\{[\s\S]*?translateY\(2px\)/);
  });

  test("reduced-motion でも表示遅延（skeleton-region）は止めない", () => {
    const start = styles.indexOf("@media (prefers-reduced-motion: reduce)");
    expect(start).toBeGreaterThan(-1);
    const block = styles.slice(start);
    expect(block).not.toContain(".skeleton-region");
    expect(block).toMatch(
      /\.progress-line__bar\s*\{[^}]*transform:\s*none;[^}]*width:\s*100%;[^}]*opacity:\s*0\.5;/
    );
  });

  test("content-reveal はアニメーション後に stacking context を残さないよう backwards を使う", () => {
    const match = styles.match(/\.content-reveal\s*\{[^}]*\}/);
    expect(match).not.toBeNull();
    expect(match?.[0]).toContain("backwards");
    expect(match?.[0]).not.toContain("both");
    expect(match?.[0]).not.toContain("forwards");
  });
});
