import { afterEach, describe, expect, mock, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DeleteSkillModal } from "./delete-skill-modal";

afterEach(cleanup);

describe("DeleteSkillModal", () => {
  test("タイトルと、太字のスキル名つきの説明を出し、初期フォーカスはキャンセル", () => {
    render(<DeleteSkillModal title="議事録まとめ" onConfirm={() => {}} onClose={() => {}} />);
    expect(screen.getByRole("heading", { name: "このスキルを削除しますか？" })).toBeTruthy();
    const strong = screen.getByText("「議事録まとめ」");
    expect(strong.tagName).toBe("STRONG");
    expect(
      screen.getByText(
        (_, el) =>
          el?.tagName === "P" &&
          el.textContent ===
            "「議事録まとめ」を削除すると元に戻せません。Claude からも使えなくなります。"
      )
    ).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "キャンセル" }));
  });

  test("削除するで確定し、Esc・×・キャンセルで閉じる", () => {
    const onConfirm = mock(() => {});
    const onClose = mock(() => {});
    render(<DeleteSkillModal title="あ" onConfirm={onConfirm} onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "削除する" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  test("背景クリックで閉じる。中身のクリックでは閉じない", () => {
    const onClose = mock(() => {});
    render(<DeleteSkillModal title="あ" onConfirm={() => {}} onClose={onClose} />);
    fireEvent.click(screen.getByRole("dialog"));
    expect(onClose).toHaveBeenCalledTimes(0);
    fireEvent.click(screen.getByTestId("modal-backdrop"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("実行中は削除できず、エラーは閉じずに出す", () => {
    render(
      <DeleteSkillModal
        title="あ"
        busy
        error="削除できませんでした"
        onConfirm={() => {}}
        onClose={() => {}}
      />
    );
    expect((screen.getByRole("button", { name: "削除する" }) as HTMLButtonElement).disabled).toBe(
      true
    );
    expect(screen.getByRole("alert").textContent).toBe("削除できませんでした");
  });
});
