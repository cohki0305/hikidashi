import { afterEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { InstallPanel } from "./install-panel";

afterEach(cleanup);

const base = { name: "minutes-summary", title: "議事録まとめ", version: 3 };
const request = "チームのスキル「議事録まとめ」を入れて";

describe("手元に入れる", () => {
  test("横長のバーとして、見出し・タブ・補足が出る", () => {
    const { container } = render(<InstallPanel {...base} claudeCodeOnly={false} />);
    const root = container.firstElementChild;
    expect(root?.tagName).toBe("SECTION");
    expect(root?.classList.contains("install-bar")).toBe(true);
    expect(screen.getByRole("heading", { name: "手元に入れる" })).toBeTruthy();
    const tabs = screen.getAllByRole("tab");
    expect(tabs.length).toBe(2);
    expect(screen.getByRole("tab", { name: "Claude Code" }).getAttribute("aria-selected")).toBe(
      "true"
    );
    expect(screen.getByRole("tab", { name: "claude.ai" }).getAttribute("aria-selected")).toBe(
      "false"
    );
    expect(screen.getByText("新しい版が出ると通知されます")).toBeTruthy();
  });

  test("Claude Code のタブに頼み方（title 付き）とコピーボタンが出る", async () => {
    const copied: string[] = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (t: string) => void copied.push(t) }
    });
    render(<InstallPanel {...base} claudeCodeOnly={false} />);
    expect(screen.getByTitle(request).getAttribute("title")).toBe(request);
    fireEvent.click(screen.getByRole("button", { name: "コピー" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "コピー済み" })).toBeTruthy());
    expect(copied).toEqual([request]);
  });

  test("コピーに失敗してもラベルは「コピー」のまま", async () => {
    let called = false;
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async () => {
          called = true;
          throw new Error("denied");
        }
      }
    });
    render(<InstallPanel {...base} claudeCodeOnly={false} />);
    fireEvent.click(screen.getByRole("button", { name: "コピー" }));
    await waitFor(() => expect(called).toBe(true));
    expect(screen.getByRole("button", { name: "コピー" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "コピー済み" })).toBeNull();
  });

  test("claude.ai のタブに zip のリンクと手順が出る", () => {
    render(<InstallPanel {...base} claudeCodeOnly={false} />);
    fireEvent.click(screen.getByRole("tab", { name: "claude.ai" }));
    const link = screen.getByRole("link", { name: "zip をダウンロード" });
    expect(link.getAttribute("href")).toBe("/api/skills/minutes-summary/versions/3/download");
    expect(screen.getByText(/設定 › 機能 › スキル/)).toBeTruthy();
    expect(screen.queryByText(request)).toBeNull();
  });

  test("大きいスキルは claude.ai のタブで Claude Code 専用の案内になる", () => {
    render(<InstallPanel {...base} claudeCodeOnly={true} />);
    fireEvent.click(screen.getByRole("tab", { name: "claude.ai" }));
    expect(screen.getByText("このスキルは大きいため Claude Code でだけ使えます")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "zip をダウンロード" })).toBeNull();
  });

  test(".install-bar__body に flex レイアウトと間隔が定義されている", () => {
    const css = readFileSync(resolve(import.meta.dir, "../../styles.css"), "utf8");
    const match = css.match(/\.install-bar__body\s*\{([^}]*)\}/);
    expect(match).not.toBeNull();
    const rule = match?.[1] ?? "";
    expect(rule).toMatch(/display:\s*flex/);
    expect(rule).toMatch(/align-items:\s*center/);
    expect(rule).toMatch(/gap:\s*8px/);
  });
  test("プロンプト表示は縦中央に揃い、省略記号は中の span が担う", () => {
    render(<InstallPanel {...base} claudeCodeOnly={false} />);
    const code = screen.getByTitle(request);
    expect(code.style.display).toBe("flex");
    expect(code.style.alignItems).toBe("center");
    expect(code.style.alignSelf).toBe("stretch");
    const span = code.querySelector("span");
    expect(span?.textContent).toBe(request);
    expect(span?.style.overflow).toBe("hidden");
    expect(span?.style.textOverflow).toBe("ellipsis");
    expect(span?.style.whiteSpace).toBe("nowrap");
  });
});
