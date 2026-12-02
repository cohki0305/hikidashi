import { afterEach, describe, expect, mock, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { DirectoryItem, DirectoryRole } from "@/shared/schemas/directories";
import { FolderModal } from "./folder-modal";

afterEach(cleanup);

const dir = (
  id: string,
  role: DirectoryRole,
  over: Partial<DirectoryItem> = {}
): DirectoryItem => ({
  id,
  name: id,
  description: "",
  parentId: null,
  depth: 0,
  isDefault: false,
  path: id,
  role,
  skillCount: 0,
  ...over
});

describe("FolderModal", () => {
  test("作成: 名前を送る。空だと押せない", () => {
    const onSubmit = mock((_n: string) => {});
    render(<FolderModal kind="create" parentName="営業" onSubmit={onSubmit} onClose={() => {}} />);
    const btn = screen.getByRole("button", { name: "作成" }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("フォルダ名"), { target: { value: "提案" } });
    fireEvent.click(btn);
    expect(onSubmit).toHaveBeenCalledWith("提案");
  });

  test("名前変更: 現在の名前が入っている", () => {
    const onSubmit = mock((_n: string) => {});
    render(<FolderModal kind="rename" currentName="旧" onSubmit={onSubmit} onClose={() => {}} />);
    expect((screen.getByLabelText("フォルダ名") as HTMLInputElement).value).toBe("旧");
    fireEvent.change(screen.getByLabelText("フォルダ名"), { target: { value: "新" } });
    fireEvent.click(screen.getByRole("button", { name: "変更" }));
    expect(onSubmit).toHaveBeenCalledWith("新");
  });

  test("削除確認とエラー表示", () => {
    const onConfirm = mock(() => {});
    render(
      <FolderModal
        kind="delete"
        name="営業"
        error="フォルダが空ではありません"
        onConfirm={onConfirm}
        onClose={() => {}}
      />
    );
    expect(screen.getByRole("alert").textContent).toContain("フォルダが空ではありません");
    fireEvent.click(screen.getByRole("button", { name: "削除する" }));
    expect(onConfirm).toHaveBeenCalled();
  });

  test("削除: 文言と危険色の主ボタン", () => {
    render(<FolderModal kind="delete" name="営業" onConfirm={() => {}} onClose={() => {}} />);
    expect(screen.getByText(/中が空のフォルダだけ削除できます/)).toBeTruthy();
    const btn = screen.getByRole("button", { name: "削除する" }) as HTMLButtonElement;
    expect(btn.style.background).toContain("--color-danger");
  });

  test("全種別に右上の閉じるボタンがあり、押すと閉じる", () => {
    const onClose = mock(() => {});
    render(<FolderModal kind="delete" name="営業" onConfirm={() => {}} onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("名前入力は app-input でインラインの枠線を持たない", () => {
    render(<FolderModal kind="rename" currentName="旧" onSubmit={() => {}} onClose={() => {}} />);
    const input = screen.getByLabelText("フォルダ名") as HTMLInputElement;
    expect(input.className).toContain("app-input");
    expect(input.style.border).toBe("");
  });

  test("作成・名前変更: 開いたら入力にフォーカス。変更なしは押せない", () => {
    render(<FolderModal kind="rename" currentName="旧" onSubmit={() => {}} onClose={() => {}} />);
    expect(document.activeElement).toBe(screen.getByLabelText("フォルダ名"));
    expect((screen.getByRole("button", { name: "変更" }) as HTMLButtonElement).disabled).toBe(true);
  });

  const moveDirs = () => [
    dir("now", "editor", { name: "営業", path: "営業" }),
    dir("hr", "manager", { name: "人事", path: "人事" }),
    dir("ro", "viewer", { name: "経理", path: "経理" }),
    dir("hr1", "manager", { name: "採用", parentId: "hr", depth: 1, path: "人事/採用" })
  ];

  test("移動: 見出し・今の場所・disabled・未選択で移動ボタン disabled", () => {
    render(
      <FolderModal
        kind="move"
        skillTitle="議事録"
        directories={moveDirs()}
        currentId="now"
        onSubmit={() => {}}
        onClose={() => {}}
      />
    );
    expect(screen.getByRole("heading", { name: "「議事録」を移動" })).toBeTruthy();
    expect(screen.getByText("今の場所：営業")).toBeTruthy();
    expect((screen.getByRole("radio", { name: /営業/ }) as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole("radio", { name: /経理/ }) as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText("今ここ")).toBeTruthy();
    expect(screen.getByText("公開できる人だけ")).toBeTruthy();
    expect((screen.getByRole("button", { name: "移動" }) as HTMLButtonElement).disabled).toBe(true);
  });

  test("移動: 選ぶとプレビュー・ボタン名・onSubmit・onPreview", () => {
    const onSubmit = mock((_id: string) => {});
    const onPreview = mock((_id: string) => {});
    render(
      <FolderModal
        kind="move"
        skillTitle="議事録"
        directories={moveDirs()}
        currentId="now"
        previewSummary="補足です"
        onPreview={onPreview}
        onSubmit={onSubmit}
        onClose={() => {}}
      />
    );
    fireEvent.click(screen.getByRole("radio", { name: /人事/ }));
    expect(onPreview).toHaveBeenCalledWith("hr");
    expect(
      screen.getByText(
        (_, el) =>
          el?.tagName === "P" &&
          el.textContent ===
            "移動すると、「人事」を使える人に見えるようになります。「営業」だけの人は見られなくなります。"
      )
    ).toBeTruthy();
    for (const label of ["「人事」", "「営業」"]) {
      expect(screen.getByText(label).style.whiteSpace).toBe("nowrap");
    }
    expect(screen.getByText("補足です")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "人事 に移動" }));
    expect(onSubmit).toHaveBeenCalledWith("hr");
  });

  test("移動: 深さ優先順で並び、パスは › 区切り", () => {
    render(
      <FolderModal
        kind="move"
        skillTitle="x"
        directories={[
          dir("a", "editor", { name: "営業", path: "営業" }),
          dir("b", "editor", { name: "開発", path: "開発" }),
          dir("a1", "editor", { name: "資料", parentId: "a", depth: 1, path: "営業/資料" })
        ]}
        currentId="a1"
        onSubmit={() => {}}
        onClose={() => {}}
      />
    );
    const names = screen.getAllByRole("radio").map((r) => r.getAttribute("value"));
    expect(names).toEqual(["a", "a1", "b"]);
    expect(screen.getByText("今の場所：営業 › 資料")).toBeTruthy();
  });

  test("移動: 開いたら最初の選べる選択肢にフォーカス", () => {
    render(
      <FolderModal
        kind="move"
        skillTitle="x"
        directories={moveDirs()}
        currentId="now"
        onSubmit={() => {}}
        onClose={() => {}}
      />
    );
    expect(document.activeElement).toBe(screen.getByRole("radio", { name: /人事/ }));
  });

  test("Esc で閉じる", () => {
    const onClose = mock(() => {});
    render(<FolderModal kind="delete" name="a" onConfirm={() => {}} onClose={onClose} />);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });

  test("閉じる", () => {
    const onClose = mock(() => {});
    render(<FolderModal kind="create" onSubmit={() => {}} onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "やめる" }));
    expect(onClose).toHaveBeenCalled();
  });
});
