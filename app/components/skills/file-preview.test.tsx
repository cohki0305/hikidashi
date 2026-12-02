import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { FilePreview } from "./file-preview";

type Props = Parameters<typeof FilePreview>[0];

const writeText = mock((_text: string) => Promise.resolve());

beforeEach(() => {
  writeText.mockClear();
  writeText.mockImplementation(() => Promise.resolve());
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true
  });
});

afterEach(cleanup);

function renderPreview(
  file: Props["file"],
  content: Props["content"] = undefined,
  isPending = false
) {
  return render(<FilePreview file={file} content={content} isPending={isPending} />);
}

const textFile = { path: "references/guide-intro.md", sizeBytes: 600, isText: true };

describe("ファイルの中身", () => {
  test("ヘッダーに親ディレクトリ・太字のファイル名・サイズが出て、本文も出る", () => {
    renderPreview(textFile, { ok: true, value: "# 内容を読む\n本文" });
    expect(screen.getByText("references/")).toBeTruthy();
    const name = screen.getByText("guide-intro.md");
    expect(name.tagName).toBe("STRONG");
    expect(screen.getByText("600 B")).toBeTruthy();
    expect(screen.getByText(/# 内容を読む/)).toBeTruthy();
  });

  test("内容をコピーを押すと本文が書かれ、ラベルがコピー済みになる", async () => {
    renderPreview(textFile, { ok: true, value: "本文です" });
    fireEvent.click(screen.getByRole("button", { name: "内容をコピー" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "コピー済み" })).toBeTruthy());
    expect(writeText).toHaveBeenCalledWith("本文です");
  });

  test("別ファイルに切り替わるとラベルが戻る", async () => {
    const { rerender } = renderPreview(textFile, { ok: true, value: "本文です" });
    fireEvent.click(screen.getByRole("button", { name: "内容をコピー" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "コピー済み" })).toBeTruthy());
    rerender(
      <FilePreview
        file={{ path: "checklist.md", sizeBytes: 10, isText: true }}
        content={{ ok: true, value: "別の本文" }}
        isPending={false}
      />
    );
    expect(screen.getByRole("button", { name: "内容をコピー" })).toBeTruthy();
  });

  test("書き込みに失敗してもラベルは変わらず、例外も漏れない", async () => {
    writeText.mockImplementation(() => Promise.reject(new Error("denied")));
    renderPreview(textFile, { ok: true, value: "本文です" });
    fireEvent.click(screen.getByRole("button", { name: "内容をコピー" }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    await Promise.resolve();
    expect(screen.getByRole("button", { name: "内容をコピー" })).toBeTruthy();
    expect(screen.queryByText("コピー済み")).toBeNull();
  });

  test("読み込み中はヘッダーを残し、本文領域だけが進捗ライン付きの骨組みになる", () => {
    const { container } = renderPreview(textFile, undefined, true);
    expect(screen.getByText("guide-intro.md")).toBeTruthy();
    expect(screen.getByText("600 B")).toBeTruthy();
    expect(screen.queryByText("読み込み中です…")).toBeNull();
    const body = container.querySelector(".file-preview__body");
    expect(body?.classList.contains("file-preview__body--loading")).toBe(true);
    expect(body?.querySelector(".progress-line")).toBeTruthy();
    expect(body?.querySelector('[aria-busy="true"]')).toBeTruthy();
    expect(screen.getAllByText("読み込み中です").length).toBe(1);
    expect(screen.queryByRole("button", { name: "内容をコピー" })).toBeNull();
  });

  test("取得後の本文は content-reveal を持つ", () => {
    const { container } = renderPreview(textFile, { ok: true, value: "本文です" });
    expect(container.querySelector(".content-reveal pre")).toBeTruthy();
    expect(container.querySelector(".file-preview__body--loading")).toBeNull();
  });

  test("取れなかったときはパスと案内を出し、コピーボタンは出さない", () => {
    renderPreview(textFile, { ok: false, kind: "upstream", message: "読み込みに失敗しました" });
    expect(screen.getByText("guide-intro.md")).toBeTruthy();
    expect(screen.getByText("中身を読み込めませんでした。")).toBeTruthy();
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
    expect(screen.queryByRole("button", { name: "内容をコピー" })).toBeNull();
  });

  test("バイナリは案内とサイズを出し、コピーボタンは出さない", () => {
    renderPreview({ path: "assets/intro.mp4", sizeBytes: 5 * 1024 * 1024, isText: false });
    expect(screen.getByText("プレビューできないファイルです")).toBeTruthy();
    expect(screen.getAllByText("5 MB").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "内容をコピー" })).toBeNull();
  });

  test("ルート直下のファイルは親部分を出さない", () => {
    renderPreview({ path: "SKILL.md", sizeBytes: 600, isText: true }, { ok: true, value: "x" });
    expect(screen.getByText("SKILL.md").tagName).toBe("STRONG");
  });

  test("ファイルが無ければ何も出さない", () => {
    const { container } = render(<FilePreview file={null} content={undefined} isPending={false} />);
    expect(container.textContent).toBe("");
  });

  test(".file-preview__body の overflow 等はインラインに書かず CSS クラスに任せる", () => {
    const { container } = renderPreview(textFile, { ok: true, value: "本文" });
    const body = container.querySelector<HTMLElement>(".file-preview__body");
    expect(body).not.toBeNull();
    expect(body?.style.overflow).toBe("");
    expect(body?.style.flex).toBe("");
    expect(body?.style.minHeight).toBe("");

    const css = readFileSync(resolve(import.meta.dir, "../../styles.css"), "utf8");
    const mobileBlock = css.slice(css.lastIndexOf("@media (max-width: 720px)"));
    expect(css).toMatch(/\.file-preview__body\s*\{[^}]*overflow:\s*auto/);
    expect(mobileBlock).toMatch(/\.file-preview__body\s*\{[^}]*overflow:\s*visible/);
  });

  test(".file-preview__body--loading は min-height 320px を持つ", () => {
    const css = readFileSync(resolve(import.meta.dir, "../../styles.css"), "utf8");
    expect(css).toMatch(/\.file-preview__body--loading\s*\{[^}]*min-height:\s*320px/);
  });
});
