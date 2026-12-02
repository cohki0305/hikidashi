import { Link } from "@tanstack/react-router";
import { Avatar } from "@/app/components/ui/avatar";
import { MenuButton } from "@/app/components/ui/menu-button";

export type NavKey = "skills" | "connect" | "members";

type AppHeaderProps = {
  current: NavKey;
  email?: string;
};

const NAV_ITEMS: { key: NavKey; href: "/" | "/connect" | "/members"; label: string }[] = [
  { key: "skills", href: "/", label: "スキル" },
  { key: "connect", href: "/connect", label: "つなぎ方" },
  { key: "members", href: "/members", label: "メンバー" }
];

// 「つなぎ方」の画面のルートはまだ無いので、ナビは通常のリンクにしている。
/** 画面の上に並ぶ帯。ロゴ・ナビ・ログイン中のメールを出す。 */
export function AppHeader({ current, email }: AppHeaderProps) {
  return (
    <header
      style={{ background: "var(--color-surface)", borderBottom: "1px solid var(--color-border)" }}
    >
      <div
        style={{
          maxWidth: 1120,
          margin: "0 auto",
          padding: "0 24px",
          height: 60,
          display: "flex",
          alignItems: "center",
          gap: 24
        }}
      >
        <Link
          to="/"
          style={{
            fontWeight: 700,
            fontSize: 18,
            color: "var(--color-text)",
            textDecoration: undefined
          }}
        >
          hikidashi
        </Link>
        <nav
          className="app-header__nav"
          style={{ flexGrow: 1, flexShrink: 0, alignSelf: "stretch" }}
        >
          <div style={{ display: "flex", gap: 24, height: "100%", alignItems: "center" }}>
            {NAV_ITEMS.map((item) => {
              const active = item.key === current;
              return (
                <a
                  key={item.key}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  style={{
                    color: active ? "var(--color-primary)" : "var(--color-text-muted)",
                    fontWeight: active ? 600 : 400,
                    textDecoration: "none",
                    padding: "20px 0",
                    borderBottom: active ? "2px solid var(--color-primary)" : undefined
                  }}
                >
                  {item.label}
                </a>
              );
            })}
          </div>
        </nav>
        {email ? (
          <>
            <span
              className="app-header__email"
              title={email}
              style={{
                fontSize: 14,
                minWidth: 0,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap"
              }}
            >
              {email}
            </span>
            <button
              type="button"
              className="app-header__account"
              aria-label={`アカウント ${email}`}
              title={email}
              style={{
                border: "none",
                background: "transparent",
                cursor: "pointer",
                padding: 0
              }}
            >
              <Avatar email={email} size={32} />
            </button>
          </>
        ) : null}
        <span className="app-header__menu">
          <MenuButton
            ariaLabel="メニュー"
            align="right"
            items={NAV_ITEMS.map((item) => ({
              label: item.label,
              onSelect: () => {
                window.location.href = item.href;
              }
            }))}
          >
            <svg
              aria-hidden="true"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </MenuButton>
        </span>
      </div>
    </header>
  );
}
