import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";
import { BootSkeleton } from "./boot-skeleton";

afterEach(cleanup);

describe("BootSkeleton", () => {
  test("ヘッダー枠にロゴの文字と進捗ラインがあり、ナビの骨組みは隠れていてリンクもボタンも無い", () => {
    const { container } = render(<BootSkeleton pathname="/other" />);
    expect(screen.getByText("hikidashi")).toBeTruthy();
    expect(container.querySelector(".progress-line--floating")).not.toBeNull();
    const nav = container.querySelector(".app-header__nav");
    expect(nav?.querySelectorAll(".skeleton").length).toBe(3);
    for (const bar of container.querySelectorAll(".app-header__inner .skeleton")) {
      expect(bar.getAttribute("aria-hidden")).toBe("true");
    }
    expect(container.querySelector("header a, header button")).toBeNull();
  });

  test("/ では一覧の骨組み（行とサイドバー）を出す", () => {
    const { container } = render(<BootSkeleton pathname="/" />);
    expect(container.querySelectorAll(".skill-row").length).toBeGreaterThan(0);
    expect(container.querySelector(".index-sidebar")).not.toBeNull();
  });

  test("/skills/x では詳細の骨組みを出す", () => {
    const { container } = render(<BootSkeleton pathname="/skills/x" />);
    expect(screen.getByText("これまでの版")).toBeTruthy();
    expect(container.querySelector(".file-browser")).not.toBeNull();
  });

  test("/members ではメンバーの骨組みを出す", () => {
    render(<BootSkeleton pathname="/members" />);
    expect(screen.getByText("チームの人")).toBeTruthy();
  });

  test("それ以外は中央のカード骨組みを出す", () => {
    const { container } = render(<BootSkeleton pathname="/connect" />);
    expect(container.querySelector(".skill-row")).toBeNull();
    expect(container.querySelector("[aria-busy='true']")).not.toBeNull();
    expect(screen.queryByText("読み込んでいます")).toBeNull();
  });
});
