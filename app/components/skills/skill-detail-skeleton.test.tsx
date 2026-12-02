import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";
import {
  PreviewBodySkeleton,
  SkillDetailSkeleton
} from "@/app/components/skills/skill-detail-skeleton";

afterEach(cleanup);

describe("SkillDetailSkeleton", () => {
  test("実画面と同じクラスの枠を持つ", () => {
    const { container } = render(<SkillDetailSkeleton />);
    for (const cls of [
      "install-bar",
      "file-browser",
      "file-browser__tree",
      "file-browser__preview",
      "file-preview__body",
      "skill-meta"
    ]) {
      expect(container.querySelector(`.${cls}`)).not.toBeNull();
    }
  });

  test("「これまでの版」は本物の見出しで、ファイル行の骨組みは 7 行", () => {
    const { container } = render(<SkillDetailSkeleton />);
    expect(screen.getByRole("heading", { name: "これまでの版" })).toBeTruthy();
    expect(container.querySelectorAll(".file-tree__row").length).toBe(7);
  });

  test("狭い画面のトリガー枠が縦中央揃え・余白・下線のスタイルを持ち、中の棒が中央に収まる", () => {
    const { container } = render(<SkillDetailSkeleton />);
    const toggle = container.querySelector<HTMLElement>(".file-browser__toggle");
    expect(toggle).not.toBeNull();
    expect(toggle?.style.alignItems).toBe("center");
    expect(toggle?.style.minHeight).toBe("44px");
    expect(toggle?.style.padding).toBe("0px 16px");
    expect(toggle?.style.borderBottomColor).toBe("var(--color-border)");
    expect(toggle?.querySelector(".skeleton")).not.toBeNull();
  });

  test("読み込み領域は 1 つで「読み込み中です」も 1 つ。リンクやボタンは無い", () => {
    const { container } = render(<SkillDetailSkeleton />);
    expect(container.querySelectorAll('[aria-busy="true"]').length).toBe(1);
    expect(screen.getAllByText("読み込み中です").length).toBe(1);
    expect(container.querySelector("a, button")).toBeNull();
  });
});

describe("PreviewBodySkeleton", () => {
  test("単体では aria-busy を持つ", () => {
    const { container } = render(<PreviewBodySkeleton />);
    expect(container.querySelectorAll('[aria-busy="true"]').length).toBe(1);
  });

  test("standalone={false} では aria-busy を持たない", () => {
    const { container } = render(<PreviewBodySkeleton standalone={false} />);
    expect(container.querySelector("[aria-busy]")).toBeNull();
    expect(container.querySelector(".skeleton")).not.toBeNull();
  });
});
