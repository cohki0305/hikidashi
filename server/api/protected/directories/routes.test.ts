import { describe, expect, test } from "bun:test";
import * as directories from "@/server/api/protected/directories/handlers/directories";
import * as directoryShares from "@/server/api/protected/directories/handlers/directory-shares";
import { directoryRoutes } from "./routes";

describe("directoryRoutes", () => {
  test("ルート表の 8 本がハンドラを指す", () => {
    const routes = directoryRoutes.routes.map(({ method, path, handler }) => ({
      method,
      path,
      handler
    }));
    const rows = <T>(method: string, path: string, handlers: readonly T[]) =>
      handlers.map((handler) => ({ method, path, handler }));

    expect(routes).toEqual([
      ...rows("GET", "/directories", directories.index),
      ...rows("POST", "/directories", directories.create),
      ...rows("PATCH", "/directories/:id", directories.update),
      ...rows("DELETE", "/directories/:id", directories.destroy),
      ...rows("GET", "/directories/:id/shares", directoryShares.index),
      ...rows("POST", "/directories/:id/shares", directoryShares.create),
      ...rows("PATCH", "/directories/:id/shares/:shareId", directoryShares.update),
      ...rows("DELETE", "/directories/:id/shares/:shareId", directoryShares.destroy)
    ]);
  });
});
