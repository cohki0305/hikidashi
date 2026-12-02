import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";
import { SkillListSkeleton } from "@/app/components/skills/skill-list-skeleton";

afterEach(cleanup);

describe("SkillListSkeleton", () => {
  test("既定で 6 行の .skill-row 骨組みと本物の見出し行が出る", () => {
    const { container } = render(<SkillListSkeleton />);
    expect(
      container.querySelectorAll(".skill-list > .skill-row:not(.skill-row--head)").length
    ).toBe(6);
    expect(container.querySelector(".skill-row--head")).toBeTruthy();
    for (const label of ["名前", "説明", "作った人", "更新日", "版"]) {
      expect(screen.getByText(label)).toBeTruthy();
    }
  });

  test("rows で行数を変えられる", () => {
    const { container } = render(<SkillListSkeleton rows={3} />);
    expect(
      container.querySelectorAll(".skill-list > .skill-row:not(.skill-row--head)").length
    ).toBe(3);
  });

  test("各行は実表示と同じ列の span を持ち、min-height 60px とフェードが付く", () => {
    const { container } = render(<SkillListSkeleton />);
    const rows = container.querySelectorAll<HTMLElement>(".skill-row:not(.skill-row--head)");
    for (const cls of ["name", "desc", "author", "date", "version"]) {
      expect(rows[0]?.querySelector(`.skill-row__${cls}`)).toBeTruthy();
    }
    expect(rows[0]?.style.minHeight).toBe("60px");
    expect(rows[0]?.className).toContain("skeleton-fade-0");
    expect(rows[5]?.className).toContain("skeleton-fade-5");
    expect(rows[0]?.querySelectorAll(".skeleton--pill").length).toBe(1);
    expect(rows[2]?.querySelectorAll(".skeleton--pill").length).toBe(0);
  });

  test("領域は aria-busy で、「読み込み中です」は 1 つだけ。棒は読み上げない", () => {
    const { container } = render(<SkillListSkeleton />);
    expect(container.querySelectorAll('[aria-busy="true"]').length).toBe(1);
    expect(screen.getAllByText("読み込み中です").length).toBe(1);
    for (const bar of container.querySelectorAll(".skeleton")) {
      expect(bar.getAttribute("aria-hidden")).toBe("true");
    }
    expect(container.querySelector("a, button")).toBeNull();
  });
});
