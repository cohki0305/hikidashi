import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";
import { DirectoryTreeSkeleton } from "@/app/components/directories/directory-tree-skeleton";

afterEach(cleanup);

describe("DirectoryTreeSkeleton", () => {
  test("先頭の選択行と、フェード付きのフォルダ行 6 行が出る", () => {
    const { container } = render(<DirectoryTreeSkeleton />);
    const folderRows = container.querySelectorAll('[class*="skeleton-fade-"]');
    expect(folderRows.length).toBe(6);
    expect(folderRows[0]?.className).toContain("skeleton-fade-0");
    expect(folderRows[5]?.className).toContain("skeleton-fade-5");
    expect(container.querySelectorAll('[style*="width: 15px"]').length).toBe(6);
    expect(container.querySelectorAll(".skeleton--pill").length).toBe(7);
  });

  test("領域は aria-busy で「読み込み中です」は 1 つ。操作できる部品は無い", () => {
    const { container } = render(<DirectoryTreeSkeleton />);
    expect(container.querySelectorAll('[aria-busy="true"]').length).toBe(1);
    expect(screen.getAllByText("読み込み中です").length).toBe(1);
    expect(container.querySelector("a, button")).toBeNull();
    for (const bar of container.querySelectorAll(".skeleton")) {
      expect(bar.getAttribute("aria-hidden")).toBe("true");
    }
  });
});
