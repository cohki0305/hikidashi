import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";
import {
  InviteRowSkeleton,
  MemberRowsSkeleton,
  MembersSkeleton
} from "@/app/components/members/members-skeleton";

afterEach(cleanup);

describe("MemberRowsSkeleton", () => {
  test("既定で 4 行。丸・名前・メール・メニュー枠を持ち、バッジは 1・3 行目だけ", () => {
    const { container } = render(<MemberRowsSkeleton />);
    const rows = container.querySelectorAll<HTMLElement>(".member-skeleton-row");
    expect(rows.length).toBe(4);
    const first = rows[0] as HTMLElement;
    expect(first.querySelectorAll(".skeleton--pill").length).toBe(2);
    expect(rows[1]?.querySelectorAll(".skeleton--pill").length).toBe(1);
    expect(rows[2]?.querySelectorAll(".skeleton--pill").length).toBe(2);
    expect(rows[3]?.querySelectorAll(".skeleton--pill").length).toBe(1);
    expect(first.className).toContain("skeleton-fade-0");
    expect(rows[3]?.className).toContain("skeleton-fade-3");
  });

  test("rows で行数を変えられる", () => {
    const { container } = render(<MemberRowsSkeleton rows={2} />);
    expect(container.querySelectorAll(".member-skeleton-row").length).toBe(2);
  });

  test("名前とバッジの行コンテナが min-width: 0 / overflow: hidden を持ち、名前の棒は max-width: 60% でメニュー枠と重ならない", () => {
    const { container } = render(<MemberRowsSkeleton />);
    const nameRows = container.querySelectorAll<HTMLElement>(".member-skeleton-row__name");
    expect(nameRows.length).toBe(4);
    for (const nameRow of nameRows) {
      expect(nameRow.style.minWidth).toBe("0");
      expect(nameRow.style.overflow).toBe("hidden");
      expect(nameRow.parentElement?.style.minWidth).toBe("0");
      const nameBar = nameRow.querySelector<HTMLElement>(".skeleton");
      expect(nameBar?.style.maxWidth).toBe("60%");
    }
  });

  test("領域は 1 つで「読み込み中です」も 1 つ。棒は読み上げず、操作できる要素が無い", () => {
    const { container } = render(<MemberRowsSkeleton />);
    expect(container.querySelectorAll('[aria-busy="true"]').length).toBe(1);
    expect(screen.getAllByText("読み込み中です").length).toBe(1);
    for (const bar of container.querySelectorAll(".skeleton")) {
      expect(bar.getAttribute("aria-hidden")).toBe("true");
    }
    expect(container.querySelector("a, button")).toBeNull();
  });
});

describe("InviteRowSkeleton", () => {
  test("日時の棒と右のボタン枠が 1 行出る", () => {
    const { container } = render(<InviteRowSkeleton />);
    expect(container.querySelectorAll('[aria-busy="true"]').length).toBe(1);
    expect(screen.getAllByText("読み込み中です").length).toBe(1);
    expect(container.querySelectorAll(".skeleton").length).toBe(2);
    expect(container.querySelector(".skeleton--btn")).toBeTruthy();
  });
});

describe("MembersSkeleton", () => {
  test("見出しと補足は本物の文字で、行骨組みが出る。「読み込み中です」は 1 つ", () => {
    const { container } = render(<MembersSkeleton />);
    expect(screen.getByRole("heading", { name: "メンバー" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "チームの人" })).toBeTruthy();
    expect(screen.getByText("管理者は招待と、人を外すことができます")).toBeTruthy();
    expect(container.querySelectorAll(".member-skeleton-row").length).toBe(4);
    expect(screen.getAllByText("読み込み中です").length).toBe(1);
  });
});
