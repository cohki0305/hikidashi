import { describe, expect, test } from "bun:test";
import { zValidator } from "@hono/zod-validator";
import { createFactory } from "hono/factory";
import { z } from "zod";
import { ok } from "@/server/lib/http";
import {
  type DirectoriesEnv,
  type DirectoryServicePort,
  invalidOnBadBody,
  notFoundOnBadParam,
  provideDirectoryService
} from "./context";

function buildApp(service?: DirectoryServicePort) {
  const factory = createFactory<DirectoriesEnv>();
  return factory
    .createApp()
    .use("*", provideDirectoryService(service))
    .get("/", (c) => ok(c, { hasService: c.get("directoryService") !== undefined }))
    .get(
      "/items/:id",
      zValidator("param", z.object({ id: z.string().min(3) }), notFoundOnBadParam),
      (c) => ok(c, { id: c.req.valid("param").id })
    )
    .post(
      "/items",
      zValidator("json", z.object({ name: z.string().min(1) }), invalidOnBadBody),
      (c) => ok(c, c.req.valid("json"))
    );
}

describe("provideDirectoryService", () => {
  test("service を c.var に載せる", async () => {
    const response = await buildApp({} as unknown as DirectoryServicePort).request("/");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ hasService: true });
  });

  test("service が無ければ 404 で塞ぐ", async () => {
    const response = await buildApp().request("/");

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ kind: "not_found" });
  });
});

describe("notFoundOnBadParam", () => {
  test("パスの検証失敗は 404", async () => {
    const app = buildApp({} as unknown as DirectoryServicePort);

    const bad = await app.request("/items/ab");
    expect(bad.status).toBe(404);
    expect(await bad.json()).toMatchObject({ kind: "not_found" });

    const good = await app.request("/items/abc");
    expect(good.status).toBe(200);
  });
});

describe("invalidOnBadBody", () => {
  test("本文の検証失敗は 400", async () => {
    const app = buildApp({} as unknown as DirectoryServicePort);
    const post = (body: unknown) =>
      app.request("/items", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body)
      });

    const bad = await post({ name: "" });
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({ kind: "invalid" });

    const good = await post({ name: "x" });
    expect(good.status).toBe(200);
  });
});
