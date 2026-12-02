import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";

export type MenuItem = {
  label: string;
  description?: string;
  checked?: boolean;
  danger?: boolean;
  onSelect: () => void;
};
export type MenuEntry = MenuItem | "separator";

type MenuButtonProps = {
  /** トリガーの見た目（アイコンなど）。 */
  children: ReactNode;
  ariaLabel: string;
  items: MenuEntry[];
  align?: "left" | "right";
  className?: string;
};

export function MenuButton({
  children,
  ariaLabel,
  items,
  align = "right",
  className
}: MenuButtonProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const focusables = () =>
    Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? []);
  const focusAt = (i: number) => {
    const list = focusables();
    if (list.length === 0) return;
    list[(i + list.length) % list.length]?.focus();
  };
  const close = (returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  };

  // 開いた直後は先頭の項目へ
  // biome-ignore lint/correctness/useExhaustiveDependencies: 開閉の切り替わりでだけ動かす
  useEffect(() => {
    if (open) focusAt(0);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const onTriggerKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setOpen(true);
    }
  };

  const onMenuKey = (e: KeyboardEvent) => {
    const list = focusables();
    const idx = list.indexOf(document.activeElement as HTMLElement);
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        focusAt(idx + 1);
        break;
      case "ArrowUp":
        e.preventDefault();
        focusAt(idx <= 0 ? list.length - 1 : idx - 1);
        break;
      case "Home":
        e.preventDefault();
        focusAt(0);
        break;
      case "End":
        e.preventDefault();
        focusAt(list.length - 1);
        break;
      case "Escape":
        e.preventDefault();
        e.stopPropagation();
        close(true);
        break;
      case "Tab":
        close(false);
        break;
    }
  };

  return (
    <span ref={wrapRef} style={{ position: "relative", display: "inline-flex" }}>
      <button
        ref={triggerRef}
        type="button"
        className={className}
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={onTriggerKey}
        style={{
          minWidth: 44,
          minHeight: 44,
          border: "1px solid var(--color-border-input)",
          borderRadius: 8,
          background: "var(--color-surface)",
          color: "var(--color-text)",
          cursor: "pointer",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 6
        }}
      >
        {children}
      </button>
      {open && (
        <div
          id={menuId}
          ref={menuRef}
          role="menu"
          aria-label={ariaLabel}
          tabIndex={-1}
          onKeyDown={onMenuKey}
          style={{
            position: "absolute",
            top: "calc(100% + 4px)",
            [align]: 0,
            zIndex: 30,
            minWidth: 220,
            padding: 4,
            background: "var(--color-surface)",
            border: "1px solid var(--color-border)",
            borderRadius: 10,
            boxShadow: "var(--shadow-pop)"
          }}
        >
          {items.map((item, i) =>
            item === "separator" ? (
              <hr
                key={`sep-${i}`}
                style={{
                  height: 1,
                  margin: "4px 0",
                  border: "none",
                  background: "var(--color-divider)"
                }}
              />
            ) : (
              // biome-ignore lint/a11y/useAriaPropsSupportedByRole: menuitemradio は aria-checked を持つ
              <button
                key={item.label}
                type="button"
                role={item.checked !== undefined ? "menuitemradio" : "menuitem"}
                aria-checked={item.checked !== undefined ? item.checked : undefined}
                className="menu-item"
                tabIndex={-1}
                onClick={() => {
                  close(true);
                  item.onSelect();
                }}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "flex-start",
                  width: "100%",
                  minHeight: 44,
                  padding: "8px 12px",
                  border: "none",
                  borderRadius: 6,
                  background: "transparent",
                  textAlign: "left",
                  cursor: "pointer",
                  fontSize: 14,
                  color: item.danger ? "var(--color-danger)" : "var(--color-text)"
                }}
              >
                <span style={{ fontWeight: 600 }}>
                  {item.checked && (
                    <span aria-hidden="true" style={{ marginRight: 6 }}>
                      ✓
                    </span>
                  )}
                  {item.label}
                </span>
                {item.description && (
                  <span style={{ fontSize: 12, color: "var(--color-text-muted)" }}>
                    {item.description}
                  </span>
                )}
              </button>
            )
          )}
        </div>
      )}
    </span>
  );
}
