import { afterEach, describe, expect, mock, test } from "bun:test";
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { createQueryClient } from "@/app/lib/browser/query-client";

const actualRouter = { ...(await import("@tanstack/react-router")) };

function Link({ children, to, ...rest }: { children: ReactNode; to: string }) {
  return (
    <a href={to} {...rest}>
      {children}
    </a>
  );
}

mock.module("@tanstack/react-router", () => ({ ...actualRouter, Link }));

const { MembersPage } = await import("./members");

const realFetch = globalThis.fetch;
const realClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");

afterEach(() => {
  cleanup();
  globalThis.fetch = realFetch;
  if (realClipboard) Object.defineProperty(navigator, "clipboard", realClipboard);
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" }
  });

type Role = "admin" | "member";

type SetupOptions = {
  role?: Role;
  roles?: Record<string, Role>;
  members?: () => Promise<Response>;
  invites?: () => Promise<Response>;
};

function setup(options: SetupOptions = {}) {
  const state = {
    members: [
      {
        email: "owner@example.test",
        joinedAt: "2026-11-01T00:00:00.000Z",
        isOwner: true,
        isMe: false,
        role: (options.roles?.["owner@example.test"] ?? "admin") as Role
      },
      {
        email: "me@example.test",
        joinedAt: "2026-11-02T00:00:00.000Z",
        isOwner: false,
        isMe: true,
        role: (options.roles?.["me@example.test"] ?? "admin") as Role
      },
      {
        email: "hanako@example.test",
        joinedAt: "2026-11-03T00:00:00.000Z",
        isOwner: false,
        isMe: false,
        role: (options.roles?.["hanako@example.test"] ?? "member") as Role
      }
    ],
    invites: [
      { id: "iv-1", createdAt: "2026-11-10T00:00:00.000Z", expiresAt: "2026-11-17T00:00:00.000Z" }
    ]
  };
  const calls: { method: string; path: string; body?: unknown }[] = [];
  const fn = mock(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input), "http://localhost").pathname;
    const method = init?.method ?? "GET";
    calls.push({ method, path, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (path === "/api/me")
      return json({ email: "me@example.test", isMember: true, role: options.role ?? "admin" });
    if (path.startsWith("/api/members/") && method === "PATCH") {
      const target = decodeURIComponent(path).replace("/api/members/", "");
      const role = (JSON.parse(String(init?.body)) as { role: Role }).role;
      state.members = state.members.map((m) => (m.email === target ? { ...m, role } : m));
      return json({ email: target, role });
    }
    if (path === "/api/members" && method === "GET")
      return options.members ? options.members() : json({ members: state.members });
    if (path === "/api/invites" && method === "GET")
      return options.invites ? options.invites() : json({ invites: state.invites });
    if (path === "/api/invites" && method === "POST")
      return json(
        {
          id: "iv-2",
          url: "https://hikidashi.example.test/join?key=hkd_iv_test",
          expiresAt: "2026-11-19T00:00:00.000Z"
        },
        201
      );
    if (path.startsWith("/api/invites/") && method === "DELETE") {
      state.invites = [];
      return new Response(null, { status: 204 });
    }
    if (path.startsWith("/api/members/") && method === "DELETE") {
      state.members = state.members.filter(
        (m) => decodeURIComponent(path) !== `/api/members/${m.email}`
      );
      return new Response(null, { status: 204 });
    }
    return json({ error: "not_found" }, 404);
  });
  globalThis.fetch = fn as unknown as typeof fetch;
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MembersPage />
    </QueryClientProvider>
  );
  return calls;
}

function renderSetup(options: SetupOptions = {}) {
  setup(options);
  return { container: document.body };
}

async function openMenu(who: string) {
  const trigger = await screen.findByRole("button", { name: `${who} の操作` });
  fireEvent.click(trigger);
  return trigger;
}

describe("メンバーの画面", () => {
  test("管理者には人数と招待カードとチームの人が並ぶ", async () => {
    setup();
    await waitFor(() => expect(screen.getByText("hanako@example.test")).toBeTruthy());
    expect(screen.getByText("3人 ・ うち管理者 2人")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "仲間を招待する" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "チームの人" })).toBeTruthy();
    expect(screen.getByText("me（あなた）")).toBeTruthy();
    expect(screen.getByText("ほかに使えるリンク 1 本")).toBeTruthy();
    expect(screen.getByRole("button", { name: "止める" })).toBeTruthy();
  });

  test("管理者バッジは名前と同じ行に並び、一般メンバーには出ない", async () => {
    setup();
    await waitFor(() => expect(screen.getByText("hanako@example.test")).toBeTruthy());
    const meRow = screen.getByText("me（あなた）").parentElement as HTMLElement;
    expect(within(meRow).getByText("管理者")).toBeTruthy();
    const ownerRow = screen.getByText("owner").parentElement as HTMLElement;
    expect(within(ownerRow).getByText("管理者")).toBeTruthy();
    const hanakoRow = screen.getByText("hanako").parentElement as HTMLElement;
    expect(within(hanakoRow).queryByText("管理者")).toBeNull();
  });

  test("招待リンクを読み込めなかったら、無いとは書かない", async () => {
    setup({ invites: async () => json({ error: "x" }, 500) });
    await waitFor(() => expect(screen.getByText("読み込めませんでした。")).toBeTruthy());
    expect(screen.queryByText(/ほかに使えるリンク/)).toBeNull();
  });

  test("メンバーの読み込み中は、人数の位置と行に骨組みが出る", async () => {
    const { container } = renderSetup({ members: () => new Promise<Response>(() => {}) });
    await waitFor(() => expect(screen.getByRole("button", { name: "止める" })).toBeTruthy());
    expect(screen.queryByText("読み込んでいます…")).toBeNull();
    expect(screen.queryByText("hanako@example.test")).toBeNull();
    const pill = container.querySelector<HTMLElement>("h1 + .skeleton--pill");
    expect(pill?.style.width).toBe("136px");
    expect(pill?.style.height).toBe("16px");
    expect(screen.getByRole("heading", { name: "チームの人" })).toBeTruthy();
    expect(screen.getByText("管理者は招待と、人を外すことができます")).toBeTruthy();
    expect(container.querySelectorAll(".member-skeleton-row").length).toBe(4);
    expect(container.querySelector('[aria-busy="true"] .member-skeleton-row')).toBeTruthy();
  });

  test("管理者で招待の読み込み中は、招待の 1 行骨組みが出る", async () => {
    const { container } = renderSetup({ invites: () => new Promise<Response>(() => {}) });
    await waitFor(() => expect(screen.getByText("hanako@example.test")).toBeTruthy());
    expect(screen.queryByText("読み込んでいます…")).toBeNull();
    expect(container.querySelectorAll('[aria-busy="true"]').length).toBe(1);
    expect(container.querySelector(".skeleton--btn")).toBeTruthy();
  });

  test("メンバーの取得に失敗したら骨組みは消えて従来の文言が出る", async () => {
    const { container } = renderSetup({ members: async () => json({ error: "x" }, 500) });
    await waitFor(() => expect(screen.getByText("読み込めませんでした。")).toBeTruthy());
    expect(container.querySelector('[aria-busy="true"]')).toBeNull();
    expect(container.querySelector(".member-skeleton-row")).toBeNull();
  });

  test("取得後は人数と行が出て骨組みは無い", async () => {
    const { container } = renderSetup();
    await waitFor(() => expect(screen.getByText("hanako@example.test")).toBeTruthy());
    expect(screen.getByText("3人 ・ うち管理者 2人")).toBeTruthy();
    expect(container.querySelector('[aria-busy="true"]')).toBeNull();
    expect(container.querySelector(".skeleton")).toBeNull();
  });

  test("content-reveal はメンバー行ごとではなく一覧全体を 1 つで包む", async () => {
    const { container } = renderSetup();
    await waitFor(() => expect(screen.getByText("hanako@example.test")).toBeTruthy());
    const reveals = container.querySelectorAll(".content-reveal");
    expect(reveals.length).toBe(1);
    const reveal = reveals[0] as HTMLElement;
    expect(within(reveal).getByText("owner@example.test")).toBeTruthy();
    expect(within(reveal).getByText("me@example.test")).toBeTruthy();
    expect(within(reveal).getByText("hanako@example.test")).toBeTruthy();
  });

  test("管理者には招待リンクの取得が呼ばれる", async () => {
    const calls = setup();
    await waitFor(() =>
      expect(calls.some((c) => c.path === "/api/invites" && c.method === "GET")).toBe(true)
    );
  });

  test("リンクを作ると読み取り専用の欄に出て、コピーできる", async () => {
    const writeText = mock(async (_text: string) => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const calls = setup();
    fireEvent.click(await screen.findByRole("button", { name: "招待リンクを作る" }));
    const input = (await screen.findByLabelText("招待リンク")) as HTMLInputElement;
    expect(input.value).toBe("https://hikidashi.example.test/join?key=hkd_iv_test");
    expect(input.readOnly).toBe(true);
    expect(input.className).toContain("app-input");
    expect(input.style.border).toBe("");
    expect(screen.getByText("11月19日まで使えます")).toBeTruthy();
    expect(calls.some((c) => c.method === "POST" && c.path === "/api/invites")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "コピー" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "コピー済み" })).toBeTruthy());
    expect(writeText).toHaveBeenCalledWith("https://hikidashi.example.test/join?key=hkd_iv_test");
  });

  test("新しいリンクにすると、もう一度作成を送る", async () => {
    const calls = setup();
    fireEvent.click(await screen.findByRole("button", { name: "招待リンクを作る" }));
    fireEvent.click(await screen.findByRole("button", { name: "新しいリンクにする" }));
    await waitFor(() =>
      expect(calls.filter((c) => c.method === "POST" && c.path === "/api/invites").length).toBe(2)
    );
  });

  test("作ったリンクを止めると、その id を DELETE して欄が消える", async () => {
    const calls = setup();
    fireEvent.click(await screen.findByRole("button", { name: "招待リンクを作る" }));
    fireEvent.click(await screen.findByRole("button", { name: "リンクを止める" }));
    await waitFor(() => expect(screen.queryByLabelText("招待リンク")).toBeNull());
    expect(calls.some((c) => c.method === "DELETE" && c.path === "/api/invites/iv-2")).toBe(true);
  });

  test("ほかのリンクは「止める」で一覧から消える", async () => {
    const calls = setup();
    fireEvent.click(await screen.findByRole("button", { name: "止める" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "止める" })).toBeNull());
    expect(calls.some((c) => c.method === "DELETE" && c.path === "/api/invites/iv-1")).toBe(true);
  });

  test("「…」から「チームから外す」を選ぶと確認が出て、やめると何も起きない", async () => {
    const calls = setup();
    await openMenu("hanako");
    fireEvent.click(await screen.findByRole("menuitem", { name: "チームから外す" }));
    expect(
      screen.getByText("hanako@example.test を外しますか？ Claude からも使えなくなります。")
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "やめる" }));
    expect(screen.queryByText(/を外しますか/)).toBeNull();
    expect(calls.some((c) => c.method === "DELETE")).toBe(false);
  });

  test("確認で「外す」を押すと一覧から消える", async () => {
    const calls = setup();
    await openMenu("hanako");
    fireEvent.click(await screen.findByRole("menuitem", { name: "チームから外す" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "外す" }));
    await waitFor(() => expect(screen.queryByText("hanako@example.test")).toBeNull());
    expect(
      calls.some((c) => c.method === "DELETE" && c.path === "/api/members/hanako%40example.test")
    ).toBe(true);
  });

  test("「管理者にする」でロールを切り替える", async () => {
    const calls = setup();
    await openMenu("hanako");
    fireEvent.click(await screen.findByRole("menuitem", { name: "管理者にする" }));
    await waitFor(() =>
      expect(
        calls.some(
          (c) =>
            c.method === "PATCH" &&
            c.path === "/api/members/hanako%40example.test" &&
            (c.body as { role: string }).role === "admin"
        )
      ).toBe(true)
    );
    await openMenu("hanako");
    expect(await screen.findByRole("menuitem", { name: "メンバーにする" })).toBeTruthy();
  });

  test("最初のメンバーには「…」が出ない", async () => {
    setup();
    await waitFor(() => expect(screen.getByText("hanako@example.test")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "owner の操作" })).toBeNull();
  });

  test("自分には「チームから外す」が出ない", async () => {
    setup();
    await openMenu("me");
    expect(screen.getByRole("menuitem", { name: "メンバーにする" })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "チームから外す" })).toBeNull();
  });

  test("最後の 1 人の管理者には「…」が出ない", async () => {
    setup({ roles: { "owner@example.test": "member", "me@example.test": "admin" } });
    await waitFor(() => expect(screen.getByText("hanako@example.test")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "me の操作" })).toBeNull();
    expect(screen.getByRole("button", { name: "hanako の操作" })).toBeTruthy();
  });

  test("一般メンバーには案内と閲覧専用の一覧だけが出る", async () => {
    const calls = setup({ role: "member" });
    await waitFor(() => expect(screen.getByText("hanako@example.test")).toBeTruthy());
    expect(calls.some((c) => c.path === "/api/invites")).toBe(false);
    expect(
      screen.getByText("人を招待したいときは、管理者（owner・me）に頼んでください。")
    ).toBeTruthy();
    expect(screen.getByText("3人")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "招待リンクを作る" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "仲間を招待する" })).toBeNull();
    expect(screen.queryByRole("button", { name: /の操作$/ })).toBeNull();
    expect(screen.getAllByText("管理者").length).toBeGreaterThan(0);
    expect(screen.queryByText("メンバー", { selector: "span" })).toBeNull();
  });
});
