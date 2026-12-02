import { describe, expect, test } from "bun:test";
import {
  createDirectorySchema,
  createDirectoryShareSchema,
  directoryIdParamsSchema,
  directoryShareParamsSchema,
  updateDirectorySchema,
  updateDirectoryShareSchema
} from "./directory";

describe("directoryIdParamsSchema", () => {
  test("id を通し、空や長すぎる id を弾く", () => {
    expect(directoryIdParamsSchema.safeParse({ id: "dir-1" }).success).toBe(true);
    expect(directoryIdParamsSchema.safeParse({ id: "" }).success).toBe(false);
    expect(directoryIdParamsSchema.safeParse({ id: "a".repeat(65) }).success).toBe(false);
  });
});

describe("directoryShareParamsSchema", () => {
  test("id と shareId の両方が要る", () => {
    expect(directoryShareParamsSchema.safeParse({ id: "d", shareId: "s" }).success).toBe(true);
    expect(directoryShareParamsSchema.safeParse({ id: "d" }).success).toBe(false);
    expect(directoryShareParamsSchema.safeParse({ id: "d", shareId: "" }).success).toBe(false);
  });
});

describe("createDirectorySchema", () => {
  test("parentId が無ければ null（ルート）にする", () => {
    expect(createDirectorySchema.parse({ name: "営業" }).parentId).toBeNull();
  });

  test("親と説明を受け取る", () => {
    const v = createDirectorySchema.parse({ name: "営業", description: "説明", parentId: "p1" });
    expect(v.parentId).toBe("p1");
    expect(v.description).toBe("説明");
  });

  test("名前が無い・説明が長すぎる・空の親を弾く", () => {
    expect(createDirectorySchema.safeParse({}).success).toBe(false);
    expect(
      createDirectorySchema.safeParse({ name: "営業", description: "a".repeat(501) }).success
    ).toBe(false);
    expect(createDirectorySchema.safeParse({ name: "営業", parentId: "" }).success).toBe(false);
  });
});

describe("updateDirectorySchema", () => {
  test("いずれか 1 項目があれば通す", () => {
    expect(updateDirectorySchema.safeParse({ name: "新名" }).success).toBe(true);
    expect(updateDirectorySchema.safeParse({ description: "" }).success).toBe(true);
    expect(updateDirectorySchema.safeParse({ parentId: null }).success).toBe(true);
  });

  test("何も指定しなければ弾く", () => {
    expect(updateDirectorySchema.safeParse({}).success).toBe(false);
  });
});

describe("createDirectoryShareSchema", () => {
  test("メンバー指定はメールアドレスが要る", () => {
    expect(
      createDirectoryShareSchema.safeParse({
        principalType: "member",
        principalId: "hanako@example.test",
        role: "viewer"
      }).success
    ).toBe(true);
    expect(
      createDirectoryShareSchema.safeParse({
        principalType: "member",
        principalId: "hanako",
        role: "viewer"
      }).success
    ).toBe(false);
  });

  test("全メンバー指定は principalId を省略でき、* になる", () => {
    const v = createDirectoryShareSchema.parse({ principalType: "all_members", role: "editor" });
    expect(v.principalId).toBe("*");
  });

  test("全メンバー指定で * 以外を弾く・不正なロールを弾く", () => {
    expect(
      createDirectoryShareSchema.safeParse({
        principalType: "all_members",
        principalId: "x",
        role: "editor"
      }).success
    ).toBe(false);
    expect(
      createDirectoryShareSchema.safeParse({ principalType: "all_members", role: "owner" }).success
    ).toBe(false);
  });
});

describe("updateDirectoryShareSchema", () => {
  test("ロールだけを受け取る", () => {
    expect(updateDirectoryShareSchema.safeParse({ role: "manager" }).success).toBe(true);
    expect(updateDirectoryShareSchema.safeParse({ role: "x" }).success).toBe(false);
    expect(updateDirectoryShareSchema.safeParse({}).success).toBe(false);
  });
});
