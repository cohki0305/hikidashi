import { describe, expect, test } from "bun:test";
import { createApp } from "@/server/app";
import type { AccessVerifier } from "@/server/lib/access/verify-access-jwt";
import { forbidden, ok } from "@/server/lib/result";

const verify: AccessVerifier = async (jwt) =>
  jwt === "valid-jwt" ? ok({ email: "member@example.com" }) : forbidden("検証に失敗しました");

function buildApp(
  isMember: (email: string) => Promise<boolean> = async () => false,
  getMemberRole: (email: string) => Promise<"admin" | "member" | null> = async () => null
) {
  return createApp({ logError: () => {}, accessVerifier: verify, isMember, getMemberRole });
}

describe("GET /api/me", () => {
  test("ログイン中のメールアドレスと、メンバーかどうかを返す", async () => {
    const response = await buildApp().request("/api/me", {
      headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" }
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      email: "member@example.com",
      isMember: false,
      role: null
    });
  });

  test("メンバーなら isMember が true", async () => {
    const response = await buildApp(async () => true).request("/api/me", {
      headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" }
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      email: "member@example.com",
      isMember: true,
      role: null
    });
  });

  test("管理者なら role が admin、メンバーなら member", async () => {
    for (const role of ["admin", "member"] as const) {
      const response = await buildApp(
        async () => true,
        async () => role
      ).request("/api/me", { headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" } });
      expect(await response.json()).toEqual({
        email: "member@example.com",
        isMember: true,
        role
      });
    }
  });

  test("メンバーでなければ、役割を引かず role は null", async () => {
    let called = false;
    const response = await buildApp(
      async () => false,
      async () => {
        called = true;
        return "admin";
      }
    ).request("/api/me", { headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" } });
    expect(await response.json()).toEqual({
      email: "member@example.com",
      isMember: false,
      role: null
    });
    expect(called).toBe(false);
  });

  test("認証なしは 401", async () => {
    const response = await buildApp().request("/api/me");

    expect(response.status).toBe(401);
  });

  test("検証に失敗したら 401", async () => {
    const response = await buildApp().request("/api/me", {
      headers: { "Cf-Access-Jwt-Assertion": "broken-jwt" }
    });

    expect(response.status).toBe(401);
  });
});
