import { afterEach, describe, expect, mock, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MenuButton, type MenuEntry } from "./menu-button";

afterEach(cleanup);

function setup(extra: Partial<{ onA: () => void; onB: () => void }> = {}) {
  const onA = extra.onA ?? mock(() => {});
  const onB = extra.onB ?? mock(() => {});
  const items: MenuEntry[] = [
    { label: "A", onSelect: onA },
    { label: "B", description: "説明", onSelect: onB },
    "separator",
    { label: "削除", danger: true, onSelect: () => {} }
  ];
  render(
    <>
      <MenuButton ariaLabel="操作" items={items}>
        …
      </MenuButton>
      <button type="button">外</button>
    </>
  );
  return { onA, onB, trigger: screen.getByRole("button", { name: "操作" }) };
}

describe("MenuButton", () => {
  test("トリガーの属性と閉じた状態", () => {
    const { trigger } = setup();
    expect(trigger.getAttribute("aria-haspopup")).toBe("menu");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("menu")).toBeNull();
  });

  test("Enter で開き先頭、ArrowDown で 2 項目目、Esc で閉じてトリガーへ戻る", () => {
    const { trigger } = setup();
    trigger.focus();
    fireEvent.keyDown(trigger, { key: "Enter" });
    expect(screen.getByRole("menu")).toBeTruthy();
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    const items = screen.getAllByRole("menuitem");
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "ArrowDown" });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  test("Space・ArrowDown でも開く", () => {
    const { trigger } = setup();
    fireEvent.keyDown(trigger, { key: " " });
    expect(screen.getByRole("menu")).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    expect(screen.getByRole("menu")).toBeTruthy();
  });

  test("ArrowUp・Home・End で移動し端で回り込む", () => {
    const { trigger } = setup();
    fireEvent.keyDown(trigger, { key: "Enter" });
    const menu = screen.getByRole("menu");
    const items = screen.getAllByRole("menuitem");
    fireEvent.keyDown(menu, { key: "ArrowUp" });
    expect(document.activeElement).toBe(items[2]);
    fireEvent.keyDown(menu, { key: "Home" });
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(menu, { key: "End" });
    expect(document.activeElement).toBe(items[2]);
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(document.activeElement).toBe(items[0]);
  });

  test("Tab で閉じる", () => {
    const { trigger } = setup();
    fireEvent.keyDown(trigger, { key: "Enter" });
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Tab" });
    expect(screen.queryByRole("menu")).toBeNull();
  });

  test("外側クリックで閉じる", () => {
    const { trigger } = setup();
    fireEvent.click(trigger);
    expect(screen.getByRole("menu")).toBeTruthy();
    fireEvent.mouseDown(screen.getByRole("button", { name: "外" }));
    expect(screen.queryByRole("menu")).toBeNull();
  });

  test("項目を選ぶと onSelect が呼ばれて閉じる", () => {
    const { onB, trigger } = setup();
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("menuitem", { name: /B/ }));
    expect(onB).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  test("区切りと危険項目の色", () => {
    const { trigger } = setup();
    fireEvent.click(trigger);
    expect(screen.getByRole("separator")).toBeTruthy();
    expect((screen.getByRole("menuitem", { name: "削除" }) as HTMLElement).style.color).toBe(
      "var(--color-danger)"
    );
  });

  test("checked 付きは menuitemradio と aria-checked", () => {
    render(
      <MenuButton
        ariaLabel="切替"
        items={[
          { label: "一", checked: true, onSelect: () => {} },
          { label: "二", checked: false, onSelect: () => {} }
        ]}
      >
        x
      </MenuButton>
    );
    fireEvent.click(screen.getByRole("button", { name: "切替" }));
    const radios = screen.getAllByRole("menuitemradio");
    expect(radios.map((r) => r.getAttribute("aria-checked"))).toEqual(["true", "false"]);
  });
});
