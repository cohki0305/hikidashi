import { afterEach, describe, expect, mock, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import type { SkillFile } from "@/shared/schemas/skills";
import { FILTER_THRESHOLD, FileTree, formatSize } from "./file-tree";

afterEach(cleanup);

const f = (path: string, sizeBytes = 100, isText = true): SkillFile => ({
  path,
  sizeBytes,
  isText
});

const small: SkillFile[] = [
  f("SKILL.md", 600),
  f("examples/sample.md", 2048),
  f("examples/deep/clip.mp4", 5 * 1024 * 1024, false)
];

/** 11 件: ルート 2 件 + references 配下 4 件（2 階層）+ cases 配下 5 件 */
const large: SkillFile[] = [
  f("SKILL.md"),
  f("checklist.md"),
  f("references/guide-intro.md"),
  f("references/glossary.md"),
  f("references/deep/very-long-file-name-for-ellipsis-check-0123456789.md"),
  f("references/deep/nested-note.md"),
  f("cases/case-a.md"),
  f("cases/case-b.md"),
  f("cases/case-c.md"),
  f("cases/case-d.md"),
  f("cases/case-e.md")
];

const ten = large.slice(0, 10);

function Harness() {
  const [selected, setSelected] = useState<string | null>(null);
  return <FileTree files={large} selected={selected} onSelect={setSelected} />;
}

const folderBtn = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}`) });
const filterInput = () => screen.queryByRole("textbox", { name: "ファイル名で絞り込み" });

describe("ファイルの木", () => {
  test("しきい値は 10", () => {
    expect(FILTER_THRESHOLD).toBe(10);
  });

  test("ヘッダーに ファイル と総数が出る", () => {
    render(<FileTree files={large} selected={null} onSelect={() => {}} />);
    expect(screen.getByText("ファイル")).toBeTruthy();
    expect(screen.getByText("11")).toBeTruthy();
  });

  test("3 件: 絞り込み入力が無く、フォルダは開いていてサイズを添える", () => {
    render(<FileTree files={small} selected={null} onSelect={() => {}} />);
    expect(filterInput()).toBeNull();
    expect(folderBtn("examples").getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("button", { name: /sample\.md/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /clip\.mp4/ })).toBeTruthy();
    expect(screen.getByText("600 B")).toBeTruthy();
    expect(screen.getByText("2 KB")).toBeTruthy();
    expect(screen.getByText("5 MB")).toBeTruthy();
  });

  test("ちょうど 10 件では入力が無くフォルダが開いている", () => {
    render(<FileTree files={ten} selected={null} onSelect={() => {}} />);
    expect(filterInput()).toBeNull();
    expect(folderBtn("references").getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("button", { name: /guide-intro\.md/ })).toBeTruthy();
  });

  test("11 件では入力があり、フォルダは閉じていて件数バッジが出る", () => {
    render(<FileTree files={large} selected={null} onSelect={() => {}} />);
    expect(filterInput()).toBeTruthy();
    const folder = folderBtn("references");
    expect(folder.getAttribute("aria-expanded")).toBe("false");
    expect(folder.textContent).toContain("4");
    expect(folderBtn("cases").textContent).toContain("5");
    expect(screen.queryByRole("button", { name: /guide-intro\.md/ })).toBeNull();
  });

  test("ルート直下のファイルがフォルダより前に出る", () => {
    render(<FileTree files={large} selected={null} onSelect={() => {}} />);
    const root = screen.getByRole("button", { name: /checklist\.md/ });
    const folder = folderBtn("cases");
    expect(root.compareDocumentPosition(folder) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  test("選択中ファイルの祖先フォルダは初期状態で開く", () => {
    render(
      <FileTree files={large} selected="references/deep/nested-note.md" onSelect={() => {}} />
    );
    expect(folderBtn("references").getAttribute("aria-expanded")).toBe("true");
    expect(folderBtn("deep").getAttribute("aria-expanded")).toBe("true");
    expect(folderBtn("cases").getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByRole("button", { name: /nested-note\.md/ })).toBeTruthy();
  });

  test("すべて展開 / すべて閉じる の切替", () => {
    render(<FileTree files={large} selected={null} onSelect={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "すべて展開" }));
    expect(screen.getByRole("button", { name: /nested-note\.md/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /case-a\.md/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "すべて閉じる" }));
    expect(screen.queryByRole("button", { name: /nested-note\.md/ })).toBeNull();
    expect(screen.getByRole("button", { name: "すべて展開" })).toBeTruthy();
  });

  test("フォルダが無いと切替ボタンは出ない", () => {
    render(<FileTree files={[f("SKILL.md"), f("a.md")]} selected={null} onSelect={() => {}} />);
    expect(screen.queryByRole("button", { name: /すべて/ })).toBeNull();
  });

  test("フォルダ行を押すと開閉する", () => {
    render(<FileTree files={large} selected={null} onSelect={() => {}} />);
    fireEvent.click(folderBtn("cases"));
    expect(folderBtn("cases").getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("button", { name: /case-a\.md/ })).toBeTruthy();
    fireEvent.click(folderBtn("cases"));
    expect(screen.queryByRole("button", { name: /case-a\.md/ })).toBeNull();
  });

  test("絞り込み: 大文字小文字を区別せず、祖先フォルダが開く", () => {
    render(<FileTree files={large} selected={null} onSelect={() => {}} />);
    fireEvent.change(filterInput() as HTMLElement, { target: { value: "GUIDE" } });
    expect(screen.getByRole("button", { name: /guide-intro\.md/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /case-a\.md/ })).toBeNull();
    expect(screen.getByText("11 件中 1 件を表示")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "すべて展開" })).toBeNull();
  });

  test("絞り込み: / を含むクエリで配下が出る", () => {
    render(<FileTree files={large} selected={null} onSelect={() => {}} />);
    fireEvent.change(filterInput() as HTMLElement, { target: { value: "cases/" } });
    expect(screen.getByRole("button", { name: /case-e\.md/ })).toBeTruthy();
    expect(screen.getByText("11 件中 5 件を表示")).toBeTruthy();
  });

  test("クリアボタンで入力が空に戻る", () => {
    render(<FileTree files={large} selected={null} onSelect={() => {}} />);
    fireEvent.change(filterInput() as HTMLElement, { target: { value: "case" } });
    fireEvent.click(screen.getByRole("button", { name: "絞り込みをクリア" }));
    expect((filterInput() as HTMLInputElement).value).toBe("");
  });

  test("0 件: 案内とクリアボタンが出て、押すと全件に戻る", () => {
    render(<FileTree files={large} selected={null} onSelect={() => {}} />);
    fireEvent.change(filterInput() as HTMLElement, { target: { value: "zzz" } });
    expect(screen.getByText("「zzz」に一致するファイルはありません")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "絞り込みをクリア" }));
    expect((filterInput() as HTMLInputElement).value).toBe("");
    expect(screen.getByRole("button", { name: /checklist\.md/ })).toBeTruthy();
    expect(folderBtn("cases")).toBeTruthy();
  });

  test("手動で開いたフォルダだけが、絞り込みのクリア後に開いている", () => {
    render(<FileTree files={large} selected={null} onSelect={() => {}} />);
    fireEvent.click(folderBtn("cases"));
    fireEvent.change(filterInput() as HTMLElement, { target: { value: "guide" } });
    fireEvent.click(screen.getByRole("button", { name: "絞り込みをクリア" }));
    expect(folderBtn("cases").getAttribute("aria-expanded")).toBe("true");
    expect(folderBtn("references").getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("button", { name: /guide-intro\.md/ })).toBeNull();
  });

  test("絞り込み中に選んだファイルはクリア後も見える", () => {
    render(<Harness />);
    fireEvent.change(filterInput() as HTMLElement, { target: { value: "guide" } });
    fireEvent.click(screen.getByRole("button", { name: /guide-intro\.md/ }));
    fireEvent.click(screen.getByRole("button", { name: "絞り込みをクリア" }));
    const row = screen.getByRole("button", { name: /guide-intro\.md/ });
    expect(row.getAttribute("aria-current")).toBe("true");
  });

  test("ファイル行: 押すとフルパスを渡し、選択中の印と title が付く", () => {
    const onSelect = mock((_path: string) => {});
    render(
      <FileTree
        files={large}
        selected="references/deep/very-long-file-name-for-ellipsis-check-0123456789.md"
        onSelect={onSelect}
      />
    );
    const long = screen.getByTitle(
      "references/deep/very-long-file-name-for-ellipsis-check-0123456789.md"
    );
    expect(long.getAttribute("aria-current")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: /nested-note\.md/ }));
    expect(onSelect).toHaveBeenCalledWith("references/deep/nested-note.md");
  });

  test("ファイルが 0 件", () => {
    render(<FileTree files={[]} selected={null} onSelect={() => {}} />);
    expect(screen.getByText("ファイルがありません")).toBeTruthy();
  });

  test("サイズの書き方", () => {
    expect(formatSize(0)).toBe("0 B");
    expect(formatSize(1536)).toBe("1.5 KB");
    expect(formatSize(95 * 1024 * 1024)).toBe("95 MB");
  });

  test("行の min-height と背景色はインラインに書かず CSS クラスに任せる", () => {
    const { container } = render(
      <FileTree files={small} selected="SKILL.md" onSelect={() => {}} />
    );
    const rows = [...container.querySelectorAll<HTMLElement>(".file-tree__row")];
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.style.minHeight).toBe("");
      expect(row.style.background).toBe("");
    }

    const css = readFileSync(resolve(import.meta.dir, "../../styles.css"), "utf8");
    const mobileBlock = css.slice(css.lastIndexOf("@media (max-width: 720px)"));
    expect(css).toMatch(/\.file-tree__row\s*\{[^}]*min-height:\s*32px/);
    expect(css).toMatch(/\.file-tree__row\s*\{[^}]*background:\s*transparent/);
    expect(css).toMatch(/\.file-tree__row:hover\s*\{[^}]*background:\s*var\(--color-subtle\)/);
    expect(css).toMatch(
      /\.file-tree__row\[aria-current="true"\]\s*\{[^}]*background:\s*var\(--color-primary-soft\)/
    );
    expect(mobileBlock).toMatch(/\.file-tree__row\s*\{[^}]*min-height:\s*44px/);
  });
  test("絞り込み入力は専用クラスと、クリックを通す虫眼鏡アイコンを持つ", () => {
    const { container } = render(<FileTree files={large} selected={null} onSelect={() => {}} />);
    const input = screen.getByLabelText("ファイル名で絞り込み");
    expect(input.classList.contains("file-tree__filter-input")).toBe(true);
    expect(input.classList.contains("app-input")).toBe(true);
    const svg = input.parentElement?.querySelector<SVGElement>('svg[aria-hidden="true"]');
    expect(svg).not.toBeNull();
    expect(svg?.getAttribute("stroke")).toBe("currentColor");
    expect(svg?.style.pointerEvents).toBe("none");
    expect(container.contains(svg ?? null)).toBe(true);

    const css = readFileSync(resolve(import.meta.dir, "../../styles.css"), "utf8");
    const mobileBlock = css.slice(css.lastIndexOf("@media (max-width: 720px)"));
    const rule = css.match(/\.file-tree__filter-input\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(rule).toMatch(/height:\s*36px/);
    expect(rule).toMatch(/padding:\s*0 12px 0 32px/);
    expect(rule).toMatch(/font-size:\s*13px/);
    expect(mobileBlock).toMatch(/\.file-tree__filter-input\s*\{[^}]*min-height:\s*44px/);
  });
});
