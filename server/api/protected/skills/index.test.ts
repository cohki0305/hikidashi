import { describe, expect, test } from "bun:test";
import { createApp } from "@/server/app";
import type { AccessVerifier } from "@/server/lib/access/verify-access-jwt";
import { forbidden, invalid, notFound, ok, upstream } from "@/server/lib/result";
import type { SkillDetailResponse, SkillSummary } from "@/shared/schemas/skills";
import type { SkillServicePort } from "./context";

const AUTH_HEADER = { "Cf-Access-Jwt-Assertion": "valid-jwt" };

const summary: SkillSummary = {
  name: "team-skill",
  title: "チームのスキル",
  description: "チームで使うスキルです",
  latestVersion: 2,
  updatedAt: "2026-11-11T10:00:00.000Z",
  author: "member@example.com",
  sizeBytes: 12345,
  claudeCodeOnly: false,
  directoryId: "dir-1",
  directoryPath: "全体",
  directoryRole: "viewer"
};

const detail: SkillDetailResponse = {
  skill: summary,
  files: [{ path: "SKILL.md", sizeBytes: 12, isText: true }],
  versions: [
    {
      version: 2,
      note: "説明を更新",
      publishedBy: "member@example.com",
      createdAt: "2026-11-11T10:00:00.000Z",
      fingerprint: "abc123",
      sizeBytes: 2048,
      fileCount: 1
    }
  ]
};

const ME = "member@example.com";

type ServiceCall =
  | { method: "list"; email: string; query: string; directoryId?: string }
  | { method: "show"; email: string; name: string }
  | { method: "preview"; email: string; name: string; version: number; path: string }
  | { method: "installInfo"; email: string; name: string; version: number }
  | { method: "move"; email: string; name: string; directoryId: string }
  | { method: "delete"; email: string; name: string };

function fakeService(options: { missingConfig?: boolean; invalidInput?: boolean } = {}) {
  const calls: ServiceCall[] = [];
  const service: SkillServicePort = {
    listForMember: async (email, query, directoryId) => {
      calls.push({ method: "list", email, query, ...(directoryId ? { directoryId } : {}) });
      return ok([summary]);
    },
    showForMember: async (email, name) => {
      calls.push({ method: "show", email, name });
      return name === summary.name ? ok(detail) : notFound("スキルが見つかりません");
    },
    previewForMember: async (email, name, version, path) => {
      calls.push({ method: "preview", email, name, version, path });
      if (name !== summary.name || version !== summary.latestVersion || path !== "SKILL.md")
        return notFound("プレビューできるファイルではありません");
      return ok("# 見本のスキル\n");
    },
    moveDirectory: async (email, name, directoryId) => {
      calls.push({ method: "move", email, name, directoryId });
      return name === summary.name ? ok({ ...summary, directoryId }) : notFound("見つかりません");
    },
    deleteForMember: async (email, name) => {
      calls.push({ method: "delete", email, name });
      if (name === "viewer-skill") return forbidden("権限がありません");
      return name === summary.name ? ok(undefined) : notFound("スキルが見つかりません");
    },
    installInfoForMember: async (email, name, version = summary.latestVersion) => {
      calls.push({ method: "installInfo", email, name, version });
      if (options.missingConfig)
        return upstream("R2 の S3 の設定が足りません", { missingConfig: true });
      if (options.invalidInput) return invalid("入力が正しくありません");
      if (name !== summary.name || version !== summary.latestVersion)
        return notFound("スキルの版が見つかりません");
      return ok({
        name,
        version,
        fingerprint: "abc123",
        sizeBytes: 2048,
        claudeCodeOnly: false,
        hasSetup: false,
        downloadUrl:
          "https://signed.example/team-skill-v2.zip?X-Amz-Expires=600&X-Amz-Signature=abc",
        expiresInSeconds: 600
      });
    }
  };
  return { service, calls };
}

const verify: AccessVerifier = async (jwt) =>
  jwt === "valid-jwt" ? ok({ email: "member@example.com" }) : forbidden("検証に失敗しました");

function buildApp(service: SkillServicePort) {
  return createApp({
    logError: () => {},
    skillService: service,
    accessVerifier: verify,
    isMember: async () => true
  });
}

describe("GET /api/skills", () => {
  test("query を service に渡し、skills の一覧を返す", async () => {
    const { service, calls } = fakeService();

    const response = await buildApp(service).request("/api/skills?query=%E3%82%A2", {
      headers: AUTH_HEADER
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ skills: [summary] });
    expect(calls).toEqual([{ method: "list", email: ME, query: "ア" }]);
  });
});

describe("GET /api/skills?directoryId=", () => {
  test("directoryId を service に渡す", async () => {
    const { service, calls } = fakeService();
    await buildApp(service).request("/api/skills?directoryId=dir-1", { headers: AUTH_HEADER });
    expect(calls).toEqual([{ method: "list", email: ME, query: "", directoryId: "dir-1" }]);
  });
});

describe("PATCH /api/skills/:skillName", () => {
  const patch = (service: SkillServicePort, path: string, body: unknown) =>
    buildApp(service).request(path, {
      method: "PATCH",
      headers: { ...AUTH_HEADER, "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });

  test("移動先を service に渡す", async () => {
    const { service, calls } = fakeService();
    const response = await patch(service, "/api/skills/team-skill", { directoryId: "dir-2" });
    expect(response.status).toBe(200);
    expect(calls).toEqual([
      { method: "move", email: ME, name: "team-skill", directoryId: "dir-2" }
    ]);
  });

  test("本文が不正なら 400 で、service を呼ばない", async () => {
    const { service, calls } = fakeService();
    const response = await patch(service, "/api/skills/team-skill", {});
    expect(response.status).toBe(400);
    expect(calls).toEqual([]);
  });
});

describe("GET /api/skills/:skillName", () => {
  test("詳細を返す", async () => {
    const { service, calls } = fakeService();

    const response = await buildApp(service).request("/api/skills/team-skill", {
      headers: AUTH_HEADER
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(detail);
    expect(calls).toEqual([{ method: "show", email: ME, name: "team-skill" }]);
  });

  test("存在しない名前は 404", async () => {
    const { service } = fakeService();

    const response = await buildApp(service).request("/api/skills/missing", {
      headers: AUTH_HEADER
    });

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ kind: "not_found" });
  });
});

describe("GET /api/skills/:skillName/versions/:version/files", () => {
  test("テキストを text/plain で返す", async () => {
    const { service, calls } = fakeService();

    const response = await buildApp(service).request(
      "/api/skills/team-skill/versions/2/files?path=SKILL.md",
      { headers: AUTH_HEADER }
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/plain");
    expect(await response.text()).toBe("# 見本のスキル\n");
    expect(calls).toEqual([
      { method: "preview", email: ME, name: "team-skill", version: 2, path: "SKILL.md" }
    ]);
  });

  test("版が数字でない・0・最新より大きいときは 404", async () => {
    for (const version of ["abc", "0", "99"]) {
      const { service, calls } = fakeService();
      const response = await buildApp(service).request(
        `/api/skills/team-skill/versions/${version}/files?path=SKILL.md`,
        { headers: AUTH_HEADER }
      );
      expect(response.status).toBe(404);
      expect(await response.json()).toMatchObject({ kind: "not_found" });
      if (version === "99")
        expect(calls).toEqual([
          { method: "preview", email: ME, name: "team-skill", version: 99, path: "SKILL.md" }
        ]);
      else expect(calls).toEqual([]);
    }
  });

  test("パスが ../x や /x のときは 404 で、service を呼ばない", async () => {
    for (const path of ["../x", "/x"]) {
      const { service, calls } = fakeService();
      const response = await buildApp(service).request(
        `/api/skills/team-skill/versions/2/files?path=${encodeURIComponent(path)}`,
        { headers: AUTH_HEADER }
      );
      expect(response.status).toBe(404);
      expect(await response.json()).toMatchObject({ kind: "not_found" });
      expect(calls).toEqual([]);
    }
  });
});

describe("GET /api/skills/:skillName/versions/:version/download", () => {
  test("署名付き URL へ 302 でリダイレクトし、zip を Worker で流さない", async () => {
    const { service, calls } = fakeService();

    const response = await buildApp(service).request("/api/skills/team-skill/versions/2/download", {
      headers: AUTH_HEADER
    });

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(
      "https://signed.example/team-skill-v2.zip?X-Amz-Expires=600&X-Amz-Signature=abc"
    );
    expect(response.headers.get("content-type")).not.toBe("application/zip");
    expect(await response.text()).toBe("");
    expect(calls).toEqual([{ method: "installInfo", email: ME, name: "team-skill", version: 2 }]);
  });

  test("S3 の設定が欠けているときは 503", async () => {
    const { service } = fakeService({ missingConfig: true });

    const response = await buildApp(service).request("/api/skills/team-skill/versions/2/download", {
      headers: AUTH_HEADER
    });

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ kind: "upstream" });
  });

  test("設定不足以外の invalid は 503 にせず 400", async () => {
    const { service } = fakeService({ invalidInput: true });

    const response = await buildApp(service).request("/api/skills/team-skill/versions/2/download", {
      headers: AUTH_HEADER
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ kind: "invalid" });
  });

  test("版が数字でない・0・最新より大きいときは 404", async () => {
    for (const version of ["abc", "0", "99"]) {
      const { service } = fakeService();
      const response = await buildApp(service).request(
        `/api/skills/team-skill/versions/${version}/download`,
        { headers: AUTH_HEADER }
      );
      expect(response.status).toBe(404);
      expect(await response.json()).toMatchObject({ kind: "not_found" });
    }
  });
});

describe("認証なし", () => {
  test("スキルの API はすべて 401", async () => {
    const { service } = fakeService();
    const app = buildApp(service);
    const paths = [
      "/api/skills",
      "/api/skills/team-skill",
      "/api/skills/team-skill/versions/2/files?path=SKILL.md",
      "/api/skills/team-skill/versions/2/download"
    ];

    for (const path of paths) {
      const response = await app.request(path);
      expect(response.status).toBe(401);
    }
  });
});

describe("DELETE /api/skills/:skillName", () => {
  const del = (service: SkillServicePort, path: string) =>
    buildApp(service).request(path, { method: "DELETE", headers: AUTH_HEADER });

  test("service に渡して 200 を返す", async () => {
    const { service, calls } = fakeService();
    const response = await del(service, "/api/skills/team-skill");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(calls).toEqual([{ method: "delete", email: ME, name: "team-skill" }]);
  });

  test("権限が無ければ 403、無いスキルは 404", async () => {
    const { service } = fakeService();
    expect((await del(service, "/api/skills/viewer-skill")).status).toBe(403);
    expect((await del(service, "/api/skills/missing")).status).toBe(404);
  });
});
