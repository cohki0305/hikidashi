import { afterEach, describe, expect, mock, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { mockDetail } from "@/app/dev-mocks/data";
import { FileBrowser } from "./file-browser";

afterEach(cleanup);

const files = mockDetail("proposal-review")?.files ?? [];
const selected = files.find((f) => f.path === "SKILL.md") ?? null;

function renderBrowser(onSelect: (path: string) => void = () => {}) {
  return render(
    <FileBrowser
      files={files}
      selectedPath="SKILL.md"
      onSelect={onSelect}
      selected={selected}
      content={{ ok: true, value: "# 本文です" }}
      isPending={false}
    />
  );
}

describe("ファイルブラウザ", () => {
  test("木とプレビューの 2 ペインが並ぶ", () => {
    const { container } = renderBrowser();
    const root = container.querySelector(".file-browser");
    expect(root).toBeTruthy();
    const tree = root?.querySelector(".file-browser__tree");
    const preview = root?.querySelector(".file-browser__preview");
    expect(tree?.textContent).toContain("ファイル");
    expect(preview?.textContent).toContain("SKILL.md");
    expect(preview?.textContent).toContain("# 本文です");
  });

  test("モバイル用トリガーで木を開閉し、ファイルを選ぶと閉じる", () => {
    const onSelect = mock((_path: string) => {});
    const { container } = renderBrowser(onSelect);
    const toggle = container.querySelector(".file-browser__toggle") as HTMLButtonElement;
    const tree = container.querySelector(".file-browser__tree") as HTMLElement;
    expect(toggle.textContent).toContain("ファイルを選択:");
    expect(toggle.textContent).toContain("SKILL.md");
    expect(toggle.textContent).toContain(String(files.length));
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(tree.classList.contains("file-browser__tree--open")).toBe(false);

    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(tree.classList.contains("file-browser__tree--open")).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: /README\.md/ }));
    expect(onSelect).toHaveBeenCalledWith("README.md");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(tree.classList.contains("file-browser__tree--open")).toBe(false);
  });

  test("本文の取得中でもツリーの別ファイルを選べる", () => {
    const onSelect = mock((_path: string) => {});
    const { container } = render(
      <FileBrowser
        files={files}
        selectedPath="SKILL.md"
        onSelect={onSelect}
        selected={selected}
        content={undefined}
        isPending={true}
      />
    );
    expect(container.querySelector(".file-preview__body--loading")).toBeTruthy();
    const other = files.find((f) => f.path !== "SKILL.md");
    const tree = container.querySelector(".file-browser__tree") as HTMLElement;
    const row = Array.from(tree.querySelectorAll("button")).find((b) =>
      b.textContent?.includes(other?.path.split("/").pop() ?? "\0")
    );
    expect(row).toBeTruthy();
    fireEvent.click(row as HTMLElement);
    expect(onSelect).toHaveBeenCalled();
  });
});
