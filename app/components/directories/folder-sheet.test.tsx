import { afterEach, describe, expect, mock, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { DirectoryItem } from "@/shared/schemas/directories";
import { FolderSheet } from "./folder-sheet";

afterEach(cleanup);

const dir = (id: string, name: string): DirectoryItem => ({
  id,
  name,
  description: "",
  parentId: null,
  depth: 0,
  isDefault: false,
  path: name,
  role: "viewer",
  skillCount: 2
});
const directories = [dir("d1", "営業"), dir("d2", "人事")];

function setup(over: { isAdmin?: boolean; selectedId?: string | null } = {}) {
  const onSelect = mock((_id: string | null) => {});
  const onClose = mock(() => {});
  const onCreateRoot = mock(() => {});
  render(
    <FolderSheet
      directories={directories}
      selectedId={over.selectedId === undefined ? "d2" : over.selectedId}
      isAdmin={over.isAdmin ?? false}
      onSelect={onSelect}
      onCreateRoot={onCreateRoot}
      onClose={onClose}
    />
  );
  return { onSelect, onClose, onCreateRoot };
}

describe("FolderSheet", () => {
  test("開いた状態: ダイアログ・見出し・閉じる・選択中のチェックと、選択中の行にフォーカス", () => {
    setup();
    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    const labelId = dialog.getAttribute("aria-labelledby") ?? "";
    expect(document.getElementById(labelId)?.textContent).toBe("フォルダを選ぶ");
    expect(screen.getByRole("button", { name: "閉じる" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "選択中" })).toBeTruthy();
    const active = screen.getByRole("button", { name: /人事/ });
    expect(document.activeElement).toBe(active);
  });

  test("フォルダを選ぶと onSelect のあと onClose", () => {
    const { onSelect, onClose } = setup();
    fireEvent.click(screen.getByRole("button", { name: /営業/ }));
    expect(onSelect).toHaveBeenCalledWith("d1");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("すべてのスキルを選ぶと null で onSelect", () => {
    const { onSelect, onClose } = setup();
    fireEvent.click(screen.getByRole("button", { name: /すべてのスキル/ }));
    expect(onSelect).toHaveBeenCalledWith(null);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("Esc・背景・閉じるで onClose", () => {
    const a = setup();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(a.onClose).toHaveBeenCalledTimes(1);
    cleanup();
    const b = setup();
    fireEvent.click(screen.getByTestId("folder-sheet-backdrop"));
    expect(b.onClose).toHaveBeenCalledTimes(1);
    cleanup();
    const c = setup();
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(c.onClose).toHaveBeenCalledTimes(1);
  });

  test("「新しいフォルダ」は admin のときだけ", () => {
    setup({ isAdmin: false });
    expect(screen.queryByRole("button", { name: "新しいフォルダ" })).toBeNull();
    cleanup();
    const { onCreateRoot } = setup({ isAdmin: true });
    fireEvent.click(screen.getByRole("button", { name: "新しいフォルダ" }));
    expect(onCreateRoot).toHaveBeenCalledTimes(1);
  });
});
