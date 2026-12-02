import { afterEach, describe, expect, mock, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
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
  extra: { access?: Access | null; compact?: boolean; onOpenFolderSheet?: () => void } = {}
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

  test("個別 0 人・チーム公開は「0人が使えます」を出さず AvatarStack も出ない", () => {
    const { container } = render(
      <DirectoryBreadcrumb
        directories={tree("manager")}
        selectedId="c"
        onSelect={() => {}}
        access={{ memberEmails: [], teamRole: "viewer", teamInheritedFrom: null }}
      />
    );
    expect(screen.queryByText(/0人が使えます/)).toBeNull();
    expect(screen.getByText("チーム全員は見るだけ")).toBeTruthy();
    expect(container.querySelector("[data-tone]")).toBeNull();
  });

  test("個別 0 人・チームなしは「管理者のみが使えます」", () => {
    setup(tree("manager"), "c", {
      access: { memberEmails: [], teamRole: null, teamInheritedFrom: null }
    });
    expect(screen.getByText("管理者のみが使えます")).toBeTruthy();
  });

  test("onOpenFolderSheet があれば見出しの隣に切替ボタンが出て、h1 はフォルダ名のみ", () => {
    const onOpenFolderSheet = mock(() => {});
    setup(tree("manager"), "c", { onOpenFolderSheet });
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1.textContent).toBe("資料");
    const btn = document.querySelector("button.index-folder-switch") as HTMLButtonElement;
    expect(btn.getAttribute("aria-haspopup")).toBe("dialog");
    expect(h1.parentElement?.contains(btn)).toBe(true);
    fireEvent.click(btn);
    expect(onOpenFolderSheet).toHaveBeenCalledTimes(1);
  });

  test("onOpenFolderSheet が無ければ切替ボタンは出ない", () => {
    setup(tree("manager"), "c");
    expect(document.querySelector("button.index-folder-switch")).toBeNull();
  });

  test("フォルダ未選択なら場所のナビは出ない", () => {
    setup(tree("manager"), null);
    expect(screen.queryByRole("navigation", { name: "場所" })).toBeNull();
  });

  test("compact 未指定時は h1 と共有ボタンに CSS メディアクエリを遮るインライン style が付かない", () => {
    setup(tree("manager"), "c");
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1.className).toBe("dir-heading__title");
    expect(h1.style.fontSize).toBe("");
    expect(h1.style.margin).toBe("");
    expect(h1.style.color).toBe("");

    const shareBtn = screen.getByRole("button", { name: "共有" });
    expect(shareBtn.className).toBe("dir-heading__share-btn");
    expect(shareBtn.style.padding).toBe("");
    expect(shareBtn.style.paddingLeft).toBe("");
    expect(shareBtn.style.paddingRight).toBe("");
  });

  test("モバイル用 .index-folder-switch にボタン外観と操作領域のスタイルが定義されている", () => {
    const css = readFileSync(resolve(import.meta.dir, "../../styles.css"), "utf8");
    const mobileBlock = css.slice(css.lastIndexOf("@media (max-width: 720px)"));
    const match = mobileBlock.match(/\.index-folder-switch\s*\{([^}]*)\}/);
    expect(match).not.toBeNull();
    const rule = match?.[1] ?? "";
    expect(rule).toMatch(/border:\s*1px solid var\(--color-border\)/);
    expect(rule).toMatch(/background:\s*var\(--color-surface\)/);
    expect(rule).toMatch(/padding:\s*0 12px/);
    expect(rule).toMatch(/gap:\s*6px/);
    expect(rule).toMatch(/cursor:\s*pointer/);
    expect(rule).toMatch(/min-width:\s*44px/);
    expect(rule).toMatch(/min-height:\s*44px/);
  });
});
