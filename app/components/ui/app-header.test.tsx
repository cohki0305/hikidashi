import { afterEach, describe, expect, mock, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

const actualRouter = { ...(await import("@tanstack/react-router")) };

function Link({ children, to, ...rest }: { children: ReactNode; to: string }) {
  return (
    <a href={to} {...rest}>
      {children}
    </a>
  );
}

mock.module("@tanstack/react-router", () => ({ ...actualRouter, Link }));

const { AppHeader } = await import("./app-header");

afterEach(cleanup);

describe("画面の上の帯", () => {
  test("現在のナビに下線と青が付く", () => {
    render(<AppHeader current="skills" email="sato@example.com" />);
    const now = screen.getByText("スキル");
    expect(now.getAttribute("aria-current")).toBe("page");
    expect(now.style.borderBottom).toContain("var(--color-primary)");
    expect(now.style.color).toBe("var(--color-primary)");
    const other = screen.getByText("つなぎ方");
    expect(other.getAttribute("aria-current")).toBeNull();
    expect(other.style.borderBottom).toBe("");
  });

  test("つなぎ方が現在のときはそちらに付く", () => {
    render(<AppHeader current="connect" />);
    expect(screen.getByText("つなぎ方").getAttribute("aria-current")).toBe("page");
    expect(screen.getByText("スキル").getAttribute("aria-current")).toBeNull();
  });

  test("メンバーが現在のときはそちらに付く", () => {
    render(<AppHeader current="members" />);
    expect(screen.getByText("メンバー").getAttribute("aria-current")).toBe("page");
    expect(screen.getByText("メンバー").getAttribute("href")).toBe("/members");
  });

  test("メールを表示する", () => {
    render(<AppHeader current="skills" email="sato@example.com" />);
    expect(screen.getByText("sato@example.com")).toBeTruthy();
  });

  test("ロゴを表示する", () => {
    render(<AppHeader current="skills" />);
    expect(screen.getByText("hikidashi")).toBeTruthy();
  });

  test("アカウントボタンにメールを含むラベルが付く", () => {
    render(<AppHeader current="skills" email="sato@example.com" />);
    const btn = screen.getByRole("button", { name: "アカウント sato@example.com" });
    expect(btn.className).toContain("app-header__account");
    expect(btn.getAttribute("title")).toBe("sato@example.com");
  });

  test("メール未指定ではアカウントボタンを出さない", () => {
    render(<AppHeader current="skills" />);
    expect(screen.queryByRole("button", { name: /^アカウント/ })).toBeNull();
  });

  test("メニューを開くとナビ 3 項目が出る", () => {
    render(<AppHeader current="skills" email="sato@example.com" />);
    const trigger = screen.getByRole("button", { name: "メニュー" });
    expect(screen.queryByRole("menuitem")).toBeNull();
    fireEvent.click(trigger);
    expect(screen.getAllByRole("menuitem").map((e) => e.textContent)).toEqual([
      "スキル",
      "つなぎ方",
      "メンバー"
    ]);
  });

  test("内側の要素は全幅で、インラインの最大幅を持たない", () => {
    const { container } = render(<AppHeader current="skills" email="sato@example.com" />);
    const inner = container.querySelector("header > div");
    expect(inner?.className).toContain("app-header__inner");
    expect((inner as HTMLElement).style.maxWidth).toBe("");
  });

  test("メール・アカウントボタン・メニューボタンが右側の操作群に収まる", () => {
    const { container } = render(<AppHeader current="skills" email="sato@example.com" />);
    const actions = container.querySelector(".app-header__actions") as HTMLElement;
    expect(actions).toBeTruthy();
    expect(actions.querySelector(".app-header__email")).toBeTruthy();
    expect(actions.querySelector(".app-header__account")).toBeTruthy();
    expect(actions.querySelector(".app-header__menu")).toBeTruthy();
  });

  test("メール未指定でもメニューボタンは操作群の中にある", () => {
    const { container } = render(<AppHeader current="skills" />);
    const actions = container.querySelector(".app-header__actions") as HTMLElement;
    expect(actions.querySelector(".app-header__menu")).toBeTruthy();
    expect(actions.querySelector(".app-header__email")).toBeNull();
  });

  test("ロゴ画像を置かない", () => {
    const { container } = render(<AppHeader current="skills" email="sato@example.com" />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector('svg[role="img"]')).toBeNull();
  });
});
