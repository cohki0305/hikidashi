import { describe, expect, it } from "bun:test";
import { meResponseSchema } from "./me";

describe("meResponseSchema", () => {
  it("メールアドレスとメンバーかどうかを持つ応答を通す", () => {
    expect(
      meResponseSchema.safeParse({ email: "member@example.com", isMember: false }).success
    ).toBe(true);
  });

  it("メールアドレスの形でなければ弾く", () => {
    expect(meResponseSchema.safeParse({ email: "member" }).success).toBe(false);
  });

  it("email が無ければ弾く", () => {
    expect(meResponseSchema.safeParse({ isMember: true }).success).toBe(false);
  });

  it("isMember が無ければ弾く", () => {
    expect(meResponseSchema.safeParse({ email: "member@example.com" }).success).toBe(false);
  });

  it("role が無ければ null になる", () => {
    const parsed = meResponseSchema.parse({ email: "member@example.com", isMember: false });
    expect(parsed.role).toBeNull();
  });

  it("role に admin / member / null を通し、不明な値は弾く", () => {
    for (const role of ["admin", "member", null]) {
      expect(
        meResponseSchema.safeParse({ email: "member@example.com", isMember: true, role }).success
      ).toBe(true);
    }
    expect(
      meResponseSchema.safeParse({ email: "member@example.com", isMember: true, role: "x" }).success
    ).toBe(false);
  });
});
