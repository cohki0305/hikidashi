import { describe, expect, test } from "bun:test";
import * as skillVersionDownloads from "@/server/api/protected/skills/handlers/skill-version-downloads";
import * as skillVersionFiles from "@/server/api/protected/skills/handlers/skill-version-files";
import * as skills from "@/server/api/protected/skills/handlers/skills";
import { skillRoutes } from "@/server/api/protected/skills/routes";

describe("skillRoutes", () => {
  test("API 表の 6 本がハンドラを指す", () => {
    const routes = skillRoutes.routes.map(({ method, path, handler }) => ({
      method,
      path,
      handler
    }));

    expect(routes).toEqual([
      ...skills.index.map((handler) => ({ method: "GET", path: "/skills", handler })),
      ...skills.show.map((handler) => ({ method: "GET", path: "/skills/:skillName", handler })),
      ...skills.update.map((handler) => ({ method: "PATCH", path: "/skills/:skillName", handler })),
      ...skills.destroy.map((handler) => ({
        method: "DELETE",
        path: "/skills/:skillName",
        handler
      })),
      ...skillVersionFiles.index.map((handler) => ({
        method: "GET",
        path: "/skills/:skillName/versions/:version/files",
        handler
      })),
      ...skillVersionDownloads.index.map((handler) => ({
        method: "GET",
        path: "/skills/:skillName/versions/:version/download",
        handler
      }))
    ]);
  });
});
