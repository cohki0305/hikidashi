import { describe, expect, it } from "bun:test";
import { memberEmailParamsSchema, updateMemberSchema } from "./member";

describe("memberEmailParamsSchema", () => {
  it("メールアドレスを受け取る", () => {
    expect(memberEmailParamsSchema.safeParse({ email: "hanako@example.test" }).success).toBe(true);
  });

  it("メールアドレスの形でなければ弾く", () => {
    expect(memberEmailParamsSchema.safeParse({ email: "hanako" }).success).toBe(false);
  });

  it("email が無ければ弾く", () => {
    expect(memberEmailParamsSchema.safeParse({}).success).toBe(false);
  });
});

describe("updateMemberSchema", () => {
  it("既知のロールを通し、未知のロールや欠落を弾く", () => {
    expect(updateMemberSchema.safeParse({ role: "admin" }).success).toBe(true);
    expect(updateMemberSchema.safeParse({ role: "root" }).success).toBe(false);
    expect(updateMemberSchema.safeParse({}).success).toBe(false);
  });
});
