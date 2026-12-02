import { afterEach, describe, expect, mock, test } from "bun:test";
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { mockSkills } from "@/app/dev-mocks/data";
import { mockFetch } from "@/app/dev-mocks/fetch";
import { setDefaultFetch } from "@/app/lib/api";
import { createQueryClient } from "@/app/lib/browser/query-client";
import type { DirectoryItem } from "@/shared/schemas/directories";

const actualRouter = { ...(await import("@tanstack/react-router")) };

function Link({ children, to, ...rest }: { children: ReactNode; to: string }) {
  return (
    <a href={to} {...rest}>
      {children}
    </a>
  );
}

mock.module("@tanstack/react-router", () => ({ ...actualRouter, Link }));

const { IndexPage } = await import("./index");

afterEach(() => {
  cleanup();
  setDefaultFetch(null);
});

function renderPage(fetchImpl: typeof fetch = mockFetch) {
  setDefaultFetch(fetchImpl);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <IndexPage />
    </QueryClientProvider>
  );
}

describe("スキル一覧", () => {
  test("見出しと 7 件の行が出て、公開の案内文は出ない", async () => {
    renderPage();
    expect(screen.getByRole("heading", { name: "すべてのスキル" })).toBeTruthy();
    expect(screen.queryByText(/このスキルをチームに公開して/)).toBeNull();
    await waitFor(() => expect(screen.getAllByRole("link", { name: /第\d+版/ }).length).toBe(7));
    expect(document.querySelectorAll("a.skill-row").length).toBe(7);
    expect(mockSkills.length).toBe(7);
    expect(screen.getByText("7 件")).toBeTruthy();
  });

  test("「議事録」で探すと 1 件になる", async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText("7 件")).toBeTruthy());
    fireEvent.change(screen.getByLabelText("スキルを探す"), { target: { value: "議事録" } });
    expect(screen.getByText("「議事録」で 1 件")).toBeTruthy();
    expect(screen.getAllByRole("link", { name: /第\d+版/ }).length).toBe(1);
  });

  test("一致しなければ 0 件の空表示になる", async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText("7 件")).toBeTruthy());
    fireEvent.change(screen.getByLabelText("スキルを探す"), { target: { value: "存在しない語" } });
    expect(screen.getByText("「存在しない語」で 0 件")).toBeTruthy();
    expect(screen.getByText("見つかるスキルはありません。")).toBeTruthy();
    expect(screen.queryAllByRole("link", { name: /第\d+版/ }).length).toBe(0);
    expect(screen.queryByText("作った人")).toBeNull();
  });

  test("Claude Code 専用の行に印が付き、行は詳細へのリンクになる", async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText("Claude Code 専用")).toBeTruthy());
    const link = screen.getByRole("link", { name: /動画の字幕入れ/ });
    expect(link.getAttribute("href")).toBe("/skills/video-subtitles");
  });

  test("応答の形が違うときは読み込めない案内を出す", async () => {
    const broken = (async () =>
      new Response(JSON.stringify({ skills: "x" }), {
        headers: { "content-type": "application/json" }
      })) as unknown as typeof fetch;
    renderPage(broken);
    await waitFor(() =>
      expect(screen.getByText("読み込めませんでした。時間をおいて開き直してください")).toBeTruthy()
    );
  });

  test("検索のたびには問い合わせない", async () => {
    const urls: string[] = [];
    setDefaultFetch(((input: RequestInfo | URL, init?: RequestInit) => {
      urls.push(String(input));
      return mockFetch(input as string, init);
    }) as unknown as typeof fetch);
    render(
      <QueryClientProvider client={createQueryClient()}>
        <IndexPage />
      </QueryClientProvider>
    );
    await waitFor(() => expect(screen.getByText("7 件")).toBeTruthy());
    const before = urls.filter((u) => u.startsWith("/api/skills")).length;
    fireEvent.change(screen.getByLabelText("スキルを探す"), { target: { value: "議" } });
    fireEvent.change(screen.getByLabelText("スキルを探す"), { target: { value: "議事" } });
    expect(urls.filter((u) => u.startsWith("/api/skills")).length).toBe(before);
  });
});

describe("読み込み中の骨組み", () => {
  test("取得中は件数の位置にピル骨組み、一覧とサイドバーに骨組みが出て、文字の「読み込み中です…」は出ない", async () => {
    renderPage();
    expect(screen.queryByText("読み込み中です…")).toBeNull();
    expect(document.querySelectorAll(".skill-list .skill-row:not(.skill-row--head)").length).toBe(
      6
    );
    expect(document.querySelectorAll('[aria-busy="true"]').length).toBe(2);
    expect(document.querySelector(".index-sidebar [aria-busy='true']")).toBeTruthy();
    expect(document.querySelector(".index-toolbar .skeleton--pill")).toBeTruthy();
    expect(screen.getByLabelText("スキルを探す")).toBeTruthy();
    expect(screen.getByRole("button", { name: "+ スキルを追加" })).toBeTruthy();
    await waitFor(() => expect(screen.getByText("7 件")).toBeTruthy());
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
    expect(document.querySelector(".content-reveal .skill-list")).toBeTruthy();
  });

  test("取得に失敗したら骨組みは消えて従来の文言になる", async () => {
    const broken = (async () =>
      new Response(JSON.stringify({ skills: "x" }), {
        headers: { "content-type": "application/json" }
      })) as unknown as typeof fetch;
    renderPage(broken);
    await waitFor(() =>
      expect(screen.getByText("読み込めませんでした。時間をおいて開き直してください")).toBeTruthy()
    );
    expect(document.querySelector('.skill-list [aria-busy="true"]')).toBeNull();
    expect(document.querySelector(".index-toolbar .skeleton")).toBeNull();
  });

  test("0 件のときは骨組みが無く空表示になる", async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText("7 件")).toBeTruthy());
    fireEvent.change(screen.getByLabelText("スキルを探す"), { target: { value: "存在しない語" } });
    expect(screen.getByText("見つかるスキルはありません。")).toBeTruthy();
    expect(document.querySelector(".skeleton")).toBeNull();
  });

  test("API が skills: [] を返したときは骨組みが残らず空表示になる", async () => {
    const emptyFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).startsWith("/api/skills")) {
        return json({ skills: [] });
      }
      return mockFetch(input as string, init);
    }) as unknown as typeof fetch;
    renderPage(emptyFetch);
    await waitFor(() => expect(screen.getByText("見つかるスキルはありません。")).toBeTruthy());
    expect(document.querySelector(".skeleton")).toBeNull();
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
  });
});

describe("スキルを追加ボタン", () => {
  test("通常時はツールバーにボタンがあり、押すと案内ダイアログが開いて閉じられる", async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText("7 件")).toBeTruthy());
    const buttons = screen.getAllByRole("button", { name: "+ スキルを追加" });
    expect(buttons.length).toBe(1);
    fireEvent.click(buttons[0] as HTMLElement);
    expect(screen.getByRole("dialog", { name: "スキルは Claude から追加できます" })).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "詳しいつなぎ方を見る（Claude とつなぐ）" })
        .getAttribute("href")
    ).toBe("/connect");
    expect((screen.getByLabelText("接続先の URL") as HTMLInputElement).value).toBe(
      `${location.origin}/mcp`
    );
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "+ スキルを追加" }));
    fireEvent.click(screen.getByTestId("modal-backdrop"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("0 件のときは空表示にもボタンがあり、押すとダイアログが開く", async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText("7 件")).toBeTruthy());
    fireEvent.change(screen.getByLabelText("スキルを探す"), { target: { value: "存在しない語" } });
    const buttons = screen.getAllByRole("button", { name: "+ スキルを追加" });
    expect(buttons.length).toBe(2);
    fireEvent.click(buttons[1] as HTMLElement);
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

function dir(over: Partial<DirectoryItem> & { id: string; name: string }): DirectoryItem {
  return {
    description: "",
    parentId: null,
    depth: 0,
    isDefault: false,
    path: over.name,
    role: "viewer",
    skillCount: 1,
    ...over
  };
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" }
  });
}

type Calls = { method: string; url: string; body?: unknown }[];

function dirFetch(directories: DirectoryItem[], role: "admin" | "member", calls: Calls) {
  let shares = { direct: [] as unknown[], inherited: [] as unknown[] };
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (url === "/api/me") return json({ email: "a@example.com", isMember: true, role });
    if (url === "/api/directories" && method === "GET") return json({ directories });
    if (url.startsWith("/api/skills")) {
      const id = new URL(url, "http://x").searchParams.get("directoryId");
      const skills = id ? mockSkills.slice(0, 2) : mockSkills;
      return json({ skills });
    }
    if (url === "/api/members") return mockFetch(url, init);
    if (url.endsWith("/shares") && method === "GET") return json(shares);
    if (url.endsWith("/shares") && method === "POST") {
      shares = {
        direct: [
          {
            id: "s1",
            directoryId: "d1",
            principalType: "all_members",
            principalId: "*",
            role: "viewer",
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z"
          }
        ],
        inherited: []
      };
      return json({}, 201);
    }
    return json({ error: "not_found" }, 404);
  }) as unknown as typeof fetch;
}

describe("フォルダツリーと共有", () => {
  test("フォルダを選ぶとそのフォルダで絞った一覧になり、?dir= の通知が出る", async () => {
    const calls: Calls = [];
    const picked: (string | null)[] = [];
    setDefaultFetch(dirFetch([dir({ id: "d1", name: "営業" })], "member", calls));
    render(
      <QueryClientProvider client={createQueryClient()}>
        <IndexPage onDirectoryChange={(id) => picked.push(id)} />
      </QueryClientProvider>
    );
    await waitFor(() => expect(screen.getAllByRole("link", { name: /第\d+版/ }).length).toBe(7));
    fireEvent.click(await screen.findByRole("button", { name: /営業/ }));
    await waitFor(() => expect(screen.getAllByRole("link", { name: /第\d+版/ }).length).toBe(2));
    expect(picked).toEqual(["d1"]);
    expect(calls.some((c) => c.url.includes("directoryId=d1"))).toBe(true);
  });

  test("directoryId で渡したフォルダが最初から選ばれる", async () => {
    const calls: Calls = [];
    setDefaultFetch(dirFetch([dir({ id: "d1", name: "営業" })], "member", calls));
    render(
      <QueryClientProvider client={createQueryClient()}>
        <IndexPage directoryId="d1" />
      </QueryClientProvider>
    );
    await waitFor(() => expect(screen.getAllByRole("link", { name: /第\d+版/ }).length).toBe(2));
  });

  test("manager は共有ダイアログでチーム全体を設定でき、一覧が取り直される", async () => {
    const calls: Calls = [];
    setDefaultFetch(dirFetch([dir({ id: "d1", name: "営業", role: "manager" })], "member", calls));
    renderWith(calls);
    fireEvent.click(await screen.findByRole("button", { name: /営業/ }));
    fireEvent.click(await screen.findByRole("button", { name: "共有" }));
    fireEvent.click(await screen.findByRole("button", { name: "チーム全体の公開範囲" }));
    fireEvent.click(await screen.findByRole("menuitemradio", { name: /見るだけ/ }));
    await waitFor(() =>
      expect(
        calls.some(
          (c) =>
            c.method === "POST" &&
            c.url === "/api/directories/d1/shares" &&
            JSON.stringify(c.body) ===
              JSON.stringify({ principalType: "all_members", principalId: "*", role: "viewer" })
        )
      ).toBe(true)
    );
    await waitFor(() =>
      expect(
        calls.filter((c) => c.method === "GET" && c.url === "/api/directories/d1/shares").length
      ).toBeGreaterThanOrEqual(2)
    );
  });

  test("共有設定の読み込み中でもダイアログが開き、閉じられる", async () => {
    const calls: Calls = [];
    const inner = dirFetch([dir({ id: "d1", name: "営業", role: "manager" })], "member", calls);
    setDefaultFetch(((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith("/shares") && (init?.method ?? "GET") === "GET") {
        return new Promise<Response>(() => {});
      }
      return inner(input, init);
    }) as unknown as typeof fetch);
    renderWith(calls);
    fireEvent.click(await screen.findByRole("button", { name: /営業/ }));
    fireEvent.click(await screen.findByRole("button", { name: "共有" }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(screen.getByText("共有設定を読み込んでいます")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test.each([
    [500, "読み込みに失敗しました"],
    [403, "共有を見る権限がありません"]
  ])(
    "共有設定の取得が %d で失敗してもダイアログにエラーが出て閉じられる",
    async (status, message) => {
      const calls: Calls = [];
      const inner = dirFetch([dir({ id: "d1", name: "営業", role: "manager" })], "member", calls);
      setDefaultFetch(((input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).endsWith("/shares") && (init?.method ?? "GET") === "GET") {
          return Promise.resolve(json({ error: "共有を見る権限がありません" }, status));
        }
        return inner(input, init);
      }) as unknown as typeof fetch);
      renderWith(calls);
      fireEvent.click(await screen.findByRole("button", { name: /営業/ }));
      fireEvent.click(await screen.findByRole("button", { name: "共有" }));
      expect(await screen.findByRole("dialog")).toBeTruthy();
      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toContain(message);
      fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
      expect(screen.queryByRole("dialog")).toBeNull();
    }
  );

  test("viewer には共有・作成・名前変更・削除の操作が出ない", async () => {
    const calls: Calls = [];
    setDefaultFetch(dirFetch([dir({ id: "d1", name: "営業", role: "viewer" })], "member", calls));
    renderWith(calls);
    fireEvent.click(await screen.findByRole("button", { name: /営業/ }));
    await screen.findByText("あなたは見るだけです");
    for (const name of ["共有", "ほかの操作", "新しいフォルダを作る"]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
  });

  test("admin にはルートフォルダを作るボタンが出て、重複名の理由が表示される", async () => {
    const calls: Calls = [];
    const base = dirFetch([dir({ id: "d1", name: "営業" })], "admin", calls);
    setDefaultFetch(((input: unknown, init?: RequestInit) =>
      String(input) === "/api/directories" && init?.method === "POST"
        ? Promise.resolve(json({ error: "同じ名前のフォルダがあります" }, 409))
        : base(input as string, init)) as unknown as typeof fetch);
    renderWith(calls);
    fireEvent.click(await screen.findByRole("button", { name: "新しいフォルダを作る" }));
    fireEvent.change(await screen.findByRole("textbox"), { target: { value: "営業" } });
    fireEvent.click(screen.getByRole("button", { name: "作成" }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "同じ名前のフォルダがあります"
    );
  });

  test("manager には見出しにアバターの行と共有・メニューが出る", async () => {
    const calls: Calls = [];
    setDefaultFetch(dirFetch([dir({ id: "d1", name: "営業", role: "manager" })], "member", calls));
    renderWith(calls);
    fireEvent.click(await screen.findByRole("button", { name: /営業/ }));
    expect(await screen.findByText(/管理者のみが使えます/)).toBeTruthy();
    expect(screen.queryByText(/0人が使えます/)).toBeNull();
    expect(screen.getByRole("button", { name: "ほかの操作" })).toBeTruthy();
    expect(screen.queryByText(/フォルダ一覧から開けます/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "共有" }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });

  test("viewer では共有・メニューが出ず、共有の一覧も取りに行かない", async () => {
    const calls: Calls = [];
    setDefaultFetch(dirFetch([dir({ id: "d1", name: "営業", role: "viewer" })], "member", calls));
    renderWith(calls);
    fireEvent.click(await screen.findByRole("button", { name: /営業/ }));
    await screen.findByText("あなたは見るだけです");
    expect(screen.queryByRole("button", { name: "共有" })).toBeNull();
    expect(screen.queryByRole("button", { name: "ほかの操作" })).toBeNull();
    expect(calls.some((c) => c.url.endsWith("/shares"))).toBe(false);
  });

  test("member には「+」が出ない", async () => {
    const calls: Calls = [];
    setDefaultFetch(dirFetch([dir({ id: "d1", name: "営業" })], "member", calls));
    renderWith(calls);
    await screen.findByRole("button", { name: /営業/ });
    expect(screen.queryByRole("button", { name: /新しいフォルダ/ })).toBeNull();
  });

  test("検索欄と件数表示は同じツールバーに並ぶ", async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText("7 件")).toBeTruthy());
    const bar = document.querySelector(".index-toolbar") as HTMLElement;
    expect(bar.contains(screen.getByLabelText("スキルを探す"))).toBe(true);
    expect(bar.contains(screen.getByText("7 件"))).toBe(true);
  });

  test("フォルダ切替ボタンは見出しと別に置かれ、h1 を重複させない", async () => {
    const calls: Calls = [];
    setDefaultFetch(dirFetch([dir({ id: "d1", name: "営業" })], "member", calls));
    renderWith(calls);
    await screen.findByRole("button", { name: /営業/ });
    expect(screen.getAllByRole("heading", { level: 1 }).length).toBe(1);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("すべてのスキル");
    const sw = document.querySelector("button.index-folder-switch") as HTMLButtonElement;
    expect(sw.closest("h1")).toBeNull();
    fireEvent.click(sw);
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });

  test("最下部の注記: ルート選択時は自分自身を案内しない", async () => {
    const calls: Calls = [];
    setDefaultFetch(
      dirFetch([dir({ id: "d1", name: "全体" }), dir({ id: "d2", name: "営業" })], "member", calls)
    );
    renderWith(calls);
    fireEvent.click(await screen.findByRole("button", { name: /全体/ }));
    expect(
      await screen.findByText("ほかのフォルダのスキルは、フォルダ一覧から開けます。")
    ).toBeTruthy();
    expect(screen.queryByText(/「全体」や/)).toBeNull();
  });

  test("最下部の注記: 子フォルダでは親の名前を出す", async () => {
    const calls: Calls = [];
    setDefaultFetch(
      dirFetch(
        [
          dir({ id: "d1", name: "営業" }),
          dir({ id: "d2", name: "提案", parentId: "d1", depth: 1, path: "営業/提案" })
        ],
        "member",
        calls
      )
    );
    renderWith(calls);
    fireEvent.click(await screen.findByRole("button", { name: /提案/ }));
    expect(
      await screen.findByText("「営業」やほかのフォルダのスキルは、フォルダ一覧から開けます。")
    ).toBeTruthy();
  });

  test("フォルダ切替ボタンからシートを開いて選べる", async () => {
    const calls: Calls = [];
    const picked: (string | null)[] = [];
    setDefaultFetch(dirFetch([dir({ id: "d1", name: "営業" })], "member", calls));
    render(
      <QueryClientProvider client={createQueryClient()}>
        <IndexPage onDirectoryChange={(id) => picked.push(id)} />
      </QueryClientProvider>
    );
    await screen.findByRole("button", { name: /営業/ });
    const sw = document.querySelector("button.index-folder-switch") as HTMLButtonElement;
    expect(sw.getAttribute("aria-haspopup")).toBe("dialog");
    fireEvent.click(sw);
    const sheet = await screen.findByRole("dialog");
    const item = Array.from(sheet.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("営業")
    ) as HTMLButtonElement;
    fireEvent.click(item);
    expect(picked).toEqual(["d1"]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("モーダルを開いたまま別フォルダを選ぶとモーダルが閉じる", async () => {
    const calls: Calls = [];
    setDefaultFetch(
      dirFetch(
        [
          dir({ id: "a", name: "営業", role: "manager" }),
          dir({ id: "b", name: "全体", isDefault: true, role: "viewer" })
        ],
        "member",
        calls
      )
    );
    renderWith(calls);
    fireEvent.click(await screen.findByRole("button", { name: /営業/ }));
    fireEvent.click(await screen.findByRole("button", { name: "ほかの操作" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "名前を変える" }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /全体/ }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

function renderWith(_calls: Calls) {
  render(
    <QueryClientProvider client={createQueryClient()}>
      <IndexPage />
    </QueryClientProvider>
  );
}
