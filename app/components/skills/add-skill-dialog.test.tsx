import { afterEach, describe, expect, mock, test } from "bun:test";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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

const { AddSkillDialog } = await import("./add-skill-dialog");

const realClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");

afterEach(() => {
  cleanup();
  if (realClipboard) Object.defineProperty(navigator, "clipboard", realClipboard);
});

describe("スキルを追加ダイアログ", () => {
  test("仕組みの説明と 2 ステップと /connect へのリンクが出る", () => {
    render(<AddSkillDialog onClose={() => {}} />);
    expect(screen.getByRole("heading", { name: "スキルは Claude から追加できます" })).toBeTruthy();
    expect(screen.getByText(/普段の Claude\s*との会話からそのまま登録する仕組み/)).toBeTruthy();
    expect(screen.getByText("1. 接続先 URL をコピー")).toBeTruthy();
    expect(screen.getByText("2. Claude に話しかける")).toBeTruthy();
    expect((screen.getByLabelText("接続先の URL") as HTMLInputElement).value).toBe(
      `${location.origin}/mcp`
    );
    const link = screen.getByRole("link", { name: "詳しいつなぎ方を見る（Claude とつなぐ）" });
    expect(link.getAttribute("href")).toBe("/connect");
  });

  test("コピーを押すと内容がコピーされ「コピーしました」になる", async () => {
    const writeText = mock(async (_text: string) => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<AddSkillDialog onClose={() => {}} />);
    const buttons = screen.getAllByRole("button", { name: "コピー" });
    expect(buttons.length).toBe(2);
    fireEvent.click(buttons[0] as HTMLElement);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "コピーしました" })).toBeTruthy()
    );
    expect(writeText).toHaveBeenCalledWith(`${location.origin}/mcp`);
    fireEvent.click(screen.getAllByRole("button", { name: "コピー" })[0] as HTMLElement);
    await waitFor(() => expect(writeText.mock.calls.length).toBe(2));
    expect(String(writeText.mock.calls[1]?.[0])).toContain(
      "hikidashi に新しいスキルとして追加して"
    );
  });

  test("Esc・背景・×で閉じる", () => {
    const onClose = mock(() => {});
    render(<AddSkillDialog onClose={onClose} />);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    fireEvent.click(screen.getByTestId("modal-backdrop"));
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(onClose.mock.calls.length).toBe(3);
  });
});
