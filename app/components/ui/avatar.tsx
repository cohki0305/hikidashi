const PALETTE = [1, 2, 3, 4, 5] as const;

function hash(text: string): number {
  let h = 0;
  for (const ch of text) h = (h * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  return h;
}

/** メールの頭文字と色番号（1〜5）。 */
export function avatarInfo(email: string): { initial: string; tone: (typeof PALETTE)[number] } {
  const first = [...email.trim()][0] ?? "?";
  return { initial: first.toUpperCase(), tone: PALETTE[hash(email) % PALETTE.length] };
}

type AvatarProps = { email: string; size?: number };

export function Avatar({ email, size = 28 }: AvatarProps) {
  const { initial, tone } = avatarInfo(email);
  return (
    <span
      aria-hidden="true"
      data-tone={tone}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: size,
        height: size,
        borderRadius: "50%",
        flexShrink: 0,
        boxSizing: "border-box",
        border: "2px solid var(--color-surface)",
        background: `var(--color-avatar-${tone}-bg)`,
        color: `var(--color-avatar-${tone}-fg)`,
        fontSize: Math.round(size * 0.42),
        fontWeight: 700
      }}
    >
      {initial}
    </span>
  );
}

type AvatarStackProps = { emails: string[]; size?: number; max?: number };

/** 最大 3 個を少し重ねて並べ、残りは +N で示す。 */
export function AvatarStack({ emails, size = 28, max = 3 }: AvatarStackProps) {
  if (emails.length === 0) return null;
  const shown = emails.slice(0, max);
  const rest = emails.length - shown.length;
  return (
    <span aria-hidden="true" style={{ display: "inline-flex", alignItems: "center" }}>
      {shown.map((email, i) => (
        <span key={email} style={{ marginLeft: i === 0 ? 0 : -6, display: "inline-flex" }}>
          <Avatar email={email} size={size} />
        </span>
      ))}
      {rest > 0 && (
        <span
          data-testid="avatar-rest"
          style={{ marginLeft: 6, fontSize: 12, color: "var(--color-text-muted)" }}
        >
          +{rest}
        </span>
      )}
    </span>
  );
}
