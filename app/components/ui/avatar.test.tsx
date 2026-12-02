import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, render } from "@testing-library/react";
import { Avatar, AvatarStack, avatarInfo } from "./avatar";

afterEach(cleanup);

describe("Avatar", () => {
  test("頭文字を大文字で出し aria-hidden", () => {
    const { container } = render(<Avatar email="taro@example.com" />);
    const el = container.firstElementChild as HTMLElement;
    expect(el.textContent).toBe("T");
    expect(el.getAttribute("aria-hidden")).toBe("true");
  });
  test("同じメールは同じ色、色は 1〜5", () => {
    expect(avatarInfo("a@example.com").tone).toBe(avatarInfo("a@example.com").tone);
    for (const e of ["a@example.com", "b@example.com", "c@example.test", "日本@example.com"]) {
      const t = avatarInfo(e).tone;
      expect(t).toBeGreaterThanOrEqual(1);
      expect(t).toBeLessThanOrEqual(5);
    }
  });
});

describe("AvatarStack", () => {
  test("3 個まで出して残りを +N にする", () => {
    const emails = ["a", "b", "c", "d", "e"].map((x) => `${x}@example.com`);
    const { container, getByTestId } = render(<AvatarStack emails={emails} />);
    expect(container.querySelectorAll("[data-tone]").length).toBe(3);
    expect(getByTestId("avatar-rest").textContent).toBe("+2");
  });
  test("3 人以下なら +N は無い", () => {
    const { queryByTestId } = render(<AvatarStack emails={["a@example.com"]} />);
    expect(queryByTestId("avatar-rest")).toBeNull();
  });
  test("0 件なら何も描画しない", () => {
    const { container } = render(<AvatarStack emails={[]} />);
    expect(container.firstChild).toBeNull();
  });
});
