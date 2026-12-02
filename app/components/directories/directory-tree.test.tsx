import { afterEach, describe, expect, mock, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { DirectoryItem } from "@/shared/schemas/directories";
import { DirectoryTree } from "./directory-tree";

afterEach(cleanup);

function dir(depth: number, parentId: string | null, skillCount = 0): DirectoryItem {
  return {
    id: `d${depth}`,
    name: `階層${depth + 1}`,
    description: "",
    parentId,
    depth,
    isDefault: false,
    path: `階層${depth + 1}`,
    role: "viewer",
    skillCount
  };
}

const chain = [dir(0, null, 1), dir(1, "d0", 2), dir(2, "d1"), dir(3, "d2"), dir(4, "d3", 5)];

function setup(props: Partial<Parameters<typeof DirectoryTree>[0]> = {}) {
  const onSelect = mock(() => {});
  const onCreateRoot = mock(() => {});
  render(
    <DirectoryTree
      directories={chain}
      selectedId={null}
      isAdmin={false}
      onSelect={onSelect}
      onCreateRoot={onCreateRoot}
      {...props}
    />
  );
  return { onSelect, onCreateRoot };
}

describe("フォルダツリー", () => {
  test("すべてのスキルと 5 階層ぶんが見える", () => {
    setup();
    expect(screen.getByText("すべてのスキル")).toBeTruthy();
    for (let i = 1; i <= 5; i++) expect(screen.getByText(`階層${i}`)).toBeTruthy();
  });

  test("スキル件数を出す", () => {
    setup();
    expect(screen.getByText("5")).toBeTruthy();
    expect(screen.getByText("2")).toBeTruthy();
    const allButton = screen.getByText("すべてのスキル").closest("button") as HTMLElement;
    expect(allButton.textContent).toContain("8");
  });

  test("親が見えない子フォルダだけでも「すべてのスキル」に合算される", () => {
    setup({ directories: [dir(1, "hidden-parent", 3)] });
    const allButton = screen.getByText("すべてのスキル").closest("button") as HTMLElement;
    expect(allButton.textContent).toContain("3");
  });

  test("折りたたむと下の階層が消え、開くと戻る", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "階層2を折りたたむ" }));
    expect(screen.queryByText("階層3")).toBeNull();
    expect(screen.queryByText("階層5")).toBeNull();
    expect(screen.getByText("階層2")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "階層2を開く" }));
    expect(screen.getByText("階層5")).toBeTruthy();
  });

  test("選択中は aria-current で示す", () => {
    setup({ selectedId: "d2" });
    const current = screen.getAllByRole("button").filter((b) => b.getAttribute("aria-current"));
    expect(current.length).toBe(1);
    expect(current[0]?.textContent).toContain("階層3");
  });

  test("クリックで選択を通知し、すべてのスキルは null", () => {
    const { onSelect } = setup({ selectedId: "d1" });
    fireEvent.click(screen.getByText("階層4"));
    expect(onSelect).toHaveBeenCalledWith("d3");
    fireEvent.click(screen.getByText("すべてのスキル"));
    expect(onSelect).toHaveBeenCalledWith(null);
  });

  test("管理者だけ「+」と点線の「新しいフォルダ」が出る", () => {
    setup();
    expect(screen.queryByRole("button", { name: "新しいフォルダを作る" })).toBeNull();
    expect(screen.queryByText("新しいフォルダ")).toBeNull();
    cleanup();
    const { onCreateRoot } = setup({ isAdmin: true });
    fireEvent.click(screen.getByRole("button", { name: "新しいフォルダを作る" }));
    fireEvent.click(screen.getByText("新しいフォルダ"));
    expect(onCreateRoot).toHaveBeenCalledTimes(2);
  });

  test("共有中アイコンは hasMemberShares のフォルダだけに出る", () => {
    setup();
    expect(screen.queryByRole("img", { name: "共有中" })).toBeNull();
    cleanup();
    setup({ directories: chain.map((d) => (d.id === "d1" ? { ...d, hasMemberShares: true } : d)) });
    const icons = screen.getAllByRole("img", { name: "共有中" });
    expect(icons.length).toBe(1);
    expect(icons[0]?.closest("button")?.textContent).toContain("階層2");
  });

  test("見出し「フォルダ」が出る", () => {
    setup();
    expect(screen.getByText("フォルダ")).toBeTruthy();
  });

  test("「すべてのスキル」ボタンは全幅で、件数が右端に寄る", () => {
    setup();
    const allButton = screen.getByText("すべてのスキル").closest("button") as HTMLElement;
    expect(allButton.style.width).toBe("100%");
    expect(allButton.style.boxSizing).toBe("border-box");
    const count = screen.getByText("8");
    expect(count.style.marginLeft).toBe("auto");
  });

  test("管理者の点線「新しいフォルダ」ボタンは全幅", () => {
    setup({ isAdmin: true });
    const button = screen.getByText("新しいフォルダ").closest("button") as HTMLElement;
    expect(button.style.width).toBe("100%");
    expect(button.style.boxSizing).toBe("border-box");
  });

  test("sheet では選択行にチェックが付き、sidebar では付かない", () => {
    setup({ selectedId: "d2" });
    expect(screen.queryByRole("img", { name: "選択中" })).toBeNull();
    cleanup();
    setup({ selectedId: "d2", variant: "sheet" });
    const checks = screen.getAllByRole("img", { name: "選択中" });
    expect(checks.length).toBe(1);
    expect(checks[0]?.closest("button")?.textContent).toContain("階層3");
  });
});
