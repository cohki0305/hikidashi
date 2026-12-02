import { afterEach, describe, expect, mock, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { mockFetch } from "@/app/dev-mocks/fetch";
import { setDefaultFetch } from "@/app/lib/api";
import { createQueryClient } from "@/app/lib/browser/query-client";

const actualRouter = { ...(await import("@tanstack/react-router")) };

function Link({ children, to, ...rest }: { children: ReactNode; to: string }) {
  return (
    <a href={to} {...rest}>
      {children}
    </a>
  );
}

const navigateMock = mock((_opts: unknown) => Promise.resolve());

mock.module("@tanstack/react-router", () => ({
  ...actualRouter,
  Link,
  useNavigate: () => navigateMock
}));

const { SkillDetailPage } = await import("./skills.$name");

afterEach(() => {
  cleanup();
  navigateMock.mockClear();
  setDefaultFetch(null);
});

function renderPage(name: string, fetchImpl: typeof fetch = mockFetch) {
  setDefaultFetch(fetchImpl);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <SkillDetailPage name={name} />
    </QueryClientProvider>
  );
}

describe("スキルの詳細", () => {
  test("見出し・説明・作者と版と更新日を出す", async () => {
    renderPage("minutes-summary");
    await waitFor(() => expect(screen.getByRole("heading", { name: "議事録まとめ" })).toBeTruthy());
    expect(
      screen.getByText("会議の文字起こしから、決まったこと・宿題・期限を表にまとめる。")
    ).toBeTruthy();
    expect(screen.getByText("suzuki ・ 11月10日 ・ 第3版")).toBeTruthy();
    const back = screen.getByRole("link", { name: "← 全体 にもどる" });
    expect(back.getAttribute("href")).toBe("/?dir=dir-mock-default");
  });

  function recordingFetch(urls: string[]): typeof fetch {
    return ((input: RequestInfo | URL, init?: RequestInit) => {
      urls.push(String(input));
      return mockFetch(input, init);
    }) as typeof fetch;
  }

  test("ファイルと版の履歴と手元に入れる欄が並び、SKILL.md の中身が出る", async () => {
    const urls: string[] = [];
    renderPage("minutes-summary", recordingFetch(urls));
    await waitFor(() => expect(screen.getByText(/内容を読む/)).toBeTruthy());
    expect(urls.some((url) => url.includes("path=SKILL.md"))).toBe(true);
    expect(screen.getByRole("button", { name: /template\.md/ })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "これまでの版" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "手元に入れる" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /template\.md/ }));
    await waitFor(() => expect(screen.getByText(/## 要約/)).toBeTruthy());
    expect(urls.some((url) => url.includes("path=template.md"))).toBe(true);
  });

  test("本文の最大幅は 1240px で、メタ行は区切り用の span を持たない", async () => {
    renderPage("minutes-summary");
    await waitFor(() => expect(screen.getByRole("heading", { name: "議事録まとめ" })).toBeTruthy());
    expect(screen.getByRole("main").style.maxWidth).toBe("1240px");
    const meta = document.querySelector(".skill-meta") as HTMLElement;
    expect(meta).toBeTruthy();
    const items = meta.querySelectorAll(".skill-meta__item");
    expect(items.length).toBeGreaterThanOrEqual(1);
    expect(meta.querySelector('span[aria-hidden="true"][style*="width"]')).toBeNull();
  });

  test("概要 → 手元に入れる → ファイル → これまでの版の順に並ぶ", async () => {
    renderPage("minutes-summary");
    await waitFor(() => expect(screen.getByText(/内容を読む/)).toBeTruthy());
    const meta = document.querySelector(".skill-meta") as HTMLElement;
    const install = screen.getByRole("heading", { name: "手元に入れる" });
    const files = screen.getByText("ファイル", { selector: "span, h2, h3, div" });
    const history = screen.getByRole("heading", { name: "これまでの版" });
    const follows = (a: Node, b: Node) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(meta, install)).toBe(true);
    expect(follows(install, files)).toBe(true);
    expect(follows(files, history)).toBe(true);
  });

  test("大規模スキルは絞り込んで選んだファイルの本文を出し、取得失敗の後も別ファイルを開ける", async () => {
    const urls: string[] = [];
    renderPage("proposal-review", recordingFetch(urls));
    const filter = await screen.findByLabelText("ファイル名で絞り込み");
    fireEvent.change(filter, { target: { value: "guide" } });
    fireEvent.click(await screen.findByRole("button", { name: /guide-intro\.md/ }));
    await waitFor(() => expect(screen.getByText(/# guide-intro\.md/)).toBeTruthy());
    expect(urls.some((url) => url.includes("guide-intro.md"))).toBe(true);

    fireEvent.change(filter, { target: { value: "missing" } });
    fireEvent.click(await screen.findByRole("button", { name: /missing-note\.md/ }));
    await waitFor(() => expect(screen.getByText("中身を読み込めませんでした。")).toBeTruthy());

    fireEvent.change(filter, { target: { value: "guide" } });
    fireEvent.click(await screen.findByRole("button", { name: /guide-intro\.md/ }));
    await waitFor(() => expect(screen.getByText(/# guide-intro\.md/)).toBeTruthy());
  });

  test("動画入りのスキルは動画の中身を取りに行かない", async () => {
    const urls: string[] = [];
    renderPage("video-subtitles", recordingFetch(urls));
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "動画の字幕入れ" })).toBeTruthy()
    );
    fireEvent.click(screen.getByRole("button", { name: /intro\.mp4/ }));
    expect(screen.getByText("プレビューできないファイルです")).toBeTruthy();
    expect(urls.some((url) => url.includes("intro.mp4"))).toBe(false);
    fireEvent.click(screen.getByRole("tab", { name: "claude.ai" }));
    expect(screen.getByText("このスキルは大きいため Claude Code でだけ使えます")).toBeTruthy();
  });

  test("取得中は詳細の骨組みを出し、読み込み中の文字は出さない", async () => {
    renderPage("minutes-summary", (() => new Promise(() => {})) as unknown as typeof fetch);
    expect(screen.getByRole("link", { name: "← スキル一覧" })).toBeTruthy();
    expect(document.querySelector(".skeleton-region .file-browser")).not.toBeNull();
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(screen.queryByText("読み込み中です…")).toBeNull();
  });

  test("取得後は骨組みが消え、実データの外側に content-reveal がある", async () => {
    renderPage("minutes-summary");
    await waitFor(() => expect(screen.getByRole("heading", { name: "議事録まとめ" })).toBeTruthy());
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
    const reveal = screen.getByRole("heading", { name: "議事録まとめ" }).closest(".content-reveal");
    expect(reveal).not.toBeNull();
  });

  test("無いスキルは見つからない表示と一覧への戻り口", async () => {
    renderPage("nothing");
    await waitFor(() => expect(screen.getByText("このスキルは見つかりません")).toBeTruthy());
    expect(screen.getByRole("link", { name: "← スキル一覧" }).getAttribute("href")).toBe("/");
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
  });

  test("応答の形が違うときは読み込めない案内を出す", async () => {
    const broken = (async () =>
      new Response(JSON.stringify({ skill: { title: 1 } }), {
        headers: { "content-type": "application/json" }
      })) as unknown as typeof fetch;
    renderPage("minutes-summary", broken);
    await waitFor(() =>
      expect(screen.getByText("読み込めませんでした。時間をおいて開き直してください")).toBeTruthy()
    );
  });
  function folderFetch(
    role: "viewer" | "editor" | "manager",
    calls: { method: string; url: string; body?: string }[]
  ) {
    const dirs = [
      {
        id: "dir-mock-default",
        name: "全体",
        description: "",
        parentId: null,
        depth: 0,
        isDefault: true,
        path: "全体",
        role,
        skillCount: 3
      },
      {
        id: "dir-sales",
        name: "営業",
        description: "",
        parentId: "dir-mock-default",
        depth: 1,
        isDefault: false,
        path: "全体/営業",
        role,
        skillCount: 0
      }
    ];
    return (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      calls.push({ method, url, body: init?.body ? String(init.body) : undefined });
      if (url.endsWith("/api/directories")) {
        return new Response(JSON.stringify({ directories: dirs }), {
          headers: { "content-type": "application/json" }
        });
      }
      if (url.endsWith("/api/directories/dir-sales/shares")) {
        return new Response(
          JSON.stringify({
            direct: [
              {
                id: "s1",
                directoryId: "dir-sales",
                principalType: "all_members",
                principalId: "",
                role: "viewer",
                createdAt: "2026-01-01",
                updatedAt: "2026-01-01"
              }
            ],
            inherited: []
          }),
          { headers: { "content-type": "application/json" } }
        );
      }
      if (method === "PATCH")
        return new Response(JSON.stringify({}), {
          headers: { "content-type": "application/json" }
        });
      if (method === "GET" && url.endsWith("/api/skills/minutes-summary")) {
        const res = await mockFetch(input, init);
        const body = (await res.json()) as { skill: Record<string, unknown> };
        body.skill.directoryRole = role;
        return new Response(JSON.stringify(body), {
          headers: { "content-type": "application/json" }
        });
      }
      return mockFetch(input, init);
    }) as typeof fetch;
  }

  test("場所の行がフォルダ選択へのリンクになる", async () => {
    renderPage("minutes-summary", folderFetch("viewer", []));
    const link = await screen.findByRole("link", { name: "全体" });
    expect(link.getAttribute("href")).toBe("/?dir=dir-mock-default");
    expect(screen.getByText("場所")).toBeTruthy();
  });

  test("見るだけでは「移動する」を出さない", async () => {
    renderPage("minutes-summary", folderFetch("viewer", []));
    await screen.findByRole("heading", { name: "議事録まとめ" });
    expect(screen.queryByRole("button", { name: "移動する" })).toBeNull();
  });

  test("公開もできる人は移動でき、移したあと取り直す", async () => {
    const calls: { method: string; url: string; body?: string }[] = [];
    renderPage("minutes-summary", folderFetch("editor", calls));
    fireEvent.click(await screen.findByRole("button", { name: "移動する" }));
    fireEvent.click(await screen.findByRole("radio", { name: /営業/ }));
    expect(
      screen.getByText(
        (_, el) =>
          el?.tagName === "P" &&
          el.textContent?.startsWith("移動すると、「営業」を使える人に見えるようになります") ===
            true
      )
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "営業 に移動" }));
    await waitFor(() => expect(calls.some((c) => c.method === "PATCH")).toBe(true));
    const patch = calls.find((c) => c.method === "PATCH");
    expect(patch?.url).toContain("/api/skills/minutes-summary");
    expect(JSON.parse(patch?.body ?? "{}")).toEqual({ directoryId: "dir-sales" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const gets = calls.filter(
      (c) => c.method === "GET" && c.url.endsWith("/api/skills/minutes-summary")
    );
    expect(gets.length).toBeGreaterThanOrEqual(2);
  });

  test("管理できる移動先で個別共有が 0 人でも「0人」を出さない", async () => {
    renderPage("minutes-summary", folderFetch("manager", []));
    fireEvent.click(await screen.findByRole("button", { name: "移動する" }));
    fireEvent.click(await screen.findByRole("radio", { name: /営業/ }));
    await screen.findByText("（チーム全員は見るだけ）");
    expect(screen.queryByText(/0人/)).toBeNull();
  });

  test("移動に失敗したらサーバーの文言を出す", async () => {
    const base = folderFetch("editor", []);
    const failing = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "PATCH")
        return new Response(JSON.stringify({ error: "ここには移せません" }), {
          status: 403,
          headers: { "content-type": "application/json" }
        });
      return base(input, init);
    }) as typeof fetch;
    renderPage("minutes-summary", failing);
    fireEvent.click(await screen.findByRole("button", { name: "移動する" }));
    fireEvent.click(await screen.findByRole("radio", { name: /営業/ }));
    fireEvent.click(screen.getByRole("button", { name: "営業 に移動" }));
    expect((await screen.findByRole("alert")).textContent).toBe("ここには移せません");
  });

  test("見るだけでは「削除する」を出さない", async () => {
    renderPage("minutes-summary", folderFetch("viewer", []));
    await screen.findByRole("heading", { name: "議事録まとめ" });
    expect(screen.queryByRole("button", { name: "削除する" })).toBeNull();
  });

  test("公開もできる人は確認してから削除し、フォルダ一覧へ移る", async () => {
    const calls: { method: string; url: string; body?: string }[] = [];
    renderPage("minutes-summary", folderFetch("editor", calls));
    fireEvent.click(await screen.findByRole("button", { name: "削除する" }));
    expect(screen.getByRole("heading", { name: "このスキルを削除しますか？" })).toBeTruthy();
    expect(screen.getByText("「議事録まとめ」").tagName).toBe("STRONG");
    expect(calls.some((c) => c.method === "DELETE")).toBe(false);
    const dialog = screen.getByRole("dialog");
    fireEvent.click(
      Array.from(dialog.querySelectorAll("button")).find(
        (b) => b.textContent === "削除する"
      ) as Element
    );
    await waitFor(() => expect(calls.some((c) => c.method === "DELETE")).toBe(true));
    await waitFor(() => expect(navigateMock).toHaveBeenCalledTimes(1));
    const del = calls.find((c) => c.method === "DELETE");
    expect(del?.url).toContain("/api/skills/minutes-summary");
    expect(navigateMock.mock.calls[0]?.[0]).toEqual({
      to: "/",
      search: { dir: "dir-mock-default" }
    });
  });

  test("削除に失敗したら閉じずにサーバーの文言を出し、移動しない", async () => {
    const base = folderFetch("manager", []);
    const failing = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "DELETE")
        return new Response(JSON.stringify({ error: "削除できませんでした" }), {
          status: 403,
          headers: { "content-type": "application/json" }
        });
      return base(input, init);
    }) as typeof fetch;
    renderPage("minutes-summary", failing);
    fireEvent.click(await screen.findByRole("button", { name: "削除する" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(
      Array.from(dialog.querySelectorAll("button")).find(
        (b) => b.textContent === "削除する"
      ) as Element
    );
    expect((await screen.findByRole("alert")).textContent).toBe("削除できませんでした");
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(navigateMock).toHaveBeenCalledTimes(0);
  });
});

describe("メタ行の区切り線の CSS", () => {
  const css = readFileSync(resolve(import.meta.dir, "../styles.css"), "utf8");

  function ruleBody(selector: string, source: string): string {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = source.match(new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`));
    return match?.[1] ?? "";
  }

  test(".skill-meta__item は border-left で線を描かない", () => {
    const body = ruleBody(".skill-meta__item", css);
    expect(body).not.toBe("");
    expect(body).not.toMatch(/border-left:\s*1px/);
  });

  test(".skill-meta__item::before が幅 1px・高さ 16px の短い線を描く", () => {
    const body = ruleBody(".skill-meta__item::before", css);
    expect(body).toMatch(/width:\s*1px/);
    expect(body).toMatch(/height:\s*16px/);
    expect(body).toContain("background: var(--color-border-input)");
  });

  test("720px 以下では ::before を出さない", () => {
    const blocks = css.split("@media (max-width: 720px)").slice(1);
    const hidden = blocks.some((block) =>
      /\.skill-meta__item::before\s*\{[^}]*display:\s*none/.test(block)
    );
    expect(hidden).toBe(true);
  });
});
