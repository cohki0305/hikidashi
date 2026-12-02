import { afterEach, describe, expect, mock, test } from "bun:test";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { DirectoryItem, DirectoryRole } from "@/shared/schemas/directories";
import { DirectoryBreadcrumb } from "./directory-breadcrumb";

afterEach(cleanup);

function item(over: Partial<DirectoryItem> & { id: string }): DirectoryItem {
  return {
    name: over.id,
    description: "",
    parentId: null,
    depth: 0,
    isDefault: false,
    path: over.id,
    role: "manager",
    skillCount: 0,
    ...over
  };
}

const tree = (role: DirectoryRole, leaf: Partial<DirectoryItem> = {}) => [
  item({ id: "a", name: "営業", role }),
  item({ id: "b", name: "提案", parentId: "a", depth: 1, role }),
  item({ id: "c", name: "資料", parentId: "b", depth: 2, role, ...leaf })
];

type Access = {
  memberEmails: string[];
  teamRole: DirectoryRole | null;
  teamInheritedFrom: string | null;
};

function setup(
  directories: DirectoryItem[],
  selectedId: string | null,
  extra: { access?: Access | null; compact?: boolean } = {}
) {
  const handlers = {
    onSelect: mock(() => {}),
    onShare: mock(() => {}),
    onCreateChild: mock(() => {}),
    onRename: mock(() => {}),
    onDelete: mock(() => {})
  };
  render(
    <DirectoryBreadcrumb
      directories={directories}
      selectedId={selectedId}
      {...handlers}
      {...extra}
    />
  );
  return handlers;
}

function openMenu() {
  fireEvent.click(screen.getByRole("button", { name: "ほかの操作" }));
}

const MENU_ITEMS = ["この中にフォルダを作る", "名前を変える", "フォルダを削除"];

describe("フォルダ見出し", () => {
  test("祖先はボタン、現在地は h1 で、クリックで切り替える", () => {
    const h = setup(tree("manager"), "c");
    const nav = screen.getByRole("navigation", { name: "場所" });
    fireEvent.click(within(nav).getByRole("button", { name: "営業" }));
    expect(h.onSelect).toHaveBeenCalledWith("a");
    fireEvent.click(within(nav).getByRole("button", { name: "提案" }));
    expect(h.onSelect).toHaveBeenCalledWith("b");
    fireEvent.click(within(nav).getByRole("button", { name: "すべてのスキル" }));
    expect(h.onSelect).toHaveBeenCalledWith(null);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("資料");
  });

  test("未選択は h1 が「すべてのスキル」で、バッジも操作も出ない", () => {
    setup(tree("manager"), null, { access: null });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("すべてのスキル");
    expect(screen.queryByText(/^あなたは/)).toBeNull();
    expect(screen.queryByRole("button", { name: "共有" })).toBeNull();
    expect(screen.queryByRole("button", { name: "ほかの操作" })).toBeNull();
  });

  test.each([
    ["viewer", "あなたは見るだけです"],
    ["editor", "あなたは公開もできます"],
    ["manager", "あなたは管理できます"]
  ] as const)("%s のバッジは %s", (role, label) => {
    setup(tree(role), "c");
    expect(screen.getByText(label)).toBeTruthy();
  });

  test.each(["viewer", "editor"] as const)("%s には共有も「…」も出ない", (role) => {
    setup(tree(role), "c");
    expect(screen.queryByRole("button", { name: "共有" })).toBeNull();
    expect(screen.queryByRole("button", { name: "ほかの操作" })).toBeNull();
  });

  test("manager には共有と「…」が出て、項目を押すと通知する", () => {
    const h = setup(tree("manager"), "c");
    fireEvent.click(screen.getByRole("button", { name: "共有" }));
    expect(h.onShare).toHaveBeenCalledTimes(1);
    for (const name of MENU_ITEMS) {
      openMenu();
      fireEvent.click(screen.getByRole("menuitem", { name }));
    }
    expect(h.onCreateChild).toHaveBeenCalledTimes(1);
    expect(h.onRename).toHaveBeenCalledTimes(1);
    expect(h.onDelete).toHaveBeenCalledTimes(1);
  });

  test("depth 4 ではフォルダを作る項目が出ない", () => {
    setup(tree("manager", { depth: 4 }), "c");
    openMenu();
    expect(screen.queryByRole("menuitem", { name: "この中にフォルダを作る" })).toBeNull();
    expect(screen.getByRole("menuitem", { name: "名前を変える" })).toBeTruthy();
  });

  test("既定フォルダでは削除が出ない", () => {
    setup(tree("manager", { isDefault: true }), "c");
    openMenu();
    expect(screen.queryByRole("menuitem", { name: "フォルダを削除" })).toBeNull();
    expect(screen.getByRole("menuitem", { name: "名前を変える" })).toBeTruthy();
  });

  test("compact では共有がアイコンだけのボタンになる", () => {
    setup(tree("manager"), "c", { compact: true });
    const btn = screen.getByRole("button", { name: "共有" });
    expect(btn.textContent).toBe("");
  });

  test("access があれば人数とチーム全員の範囲を出す", () => {
    setup(tree("manager"), "c", {
      access: {
        memberEmails: ["a@example.com", "b@example.com"],
        teamRole: "viewer",
        teamInheritedFrom: null
      }
    });
    expect(screen.getByText(/2人が使えます/)).toBeTruthy();
    expect(screen.getByText(/チーム全員は見るだけ/)).toBeTruthy();
  });

  test("チーム未設定は「チーム全員は使えません」", () => {
    setup(tree("manager"), "c", {
      access: { memberEmails: ["a@example.com"], teamRole: null, teamInheritedFrom: null }
    });
    expect(screen.getByText(/チーム全員は使えません/)).toBeTruthy();
  });

  test("access が null なら行ごと出ない", () => {
    setup(tree("manager"), "c", { access: null });
    expect(screen.queryByText(/人が使えます/)).toBeNull();
    expect(screen.queryByText(/チーム全員は/)).toBeNull();
  });
});
