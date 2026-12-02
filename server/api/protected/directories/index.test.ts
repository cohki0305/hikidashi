import { afterEach, describe, expect, test } from "bun:test";
import { Hono } from "hono";
import { createApp } from "@/server/app";
import {
  directoryServiceFromDb,
  memberServiceFromDb,
  permissionServiceFromDb
} from "@/server/bootstrap";
import type { AccessVerifier } from "@/server/lib/access/verify-access-jwt";
import { conflict, forbidden, notFound, ok } from "@/server/lib/result";
import type { InheritedShareItem } from "@/shared/schemas/directories";
import { createTestDb, type TestDb } from "@/tests/helpers/test-db";
import { createDirectoryRoutes, type DirectoryServicePort } from "./index";

describe("createDirectoryRoutes", () => {
  test("Service が無ければ /directories 系は 404 で塞ぐ", async () => {
    const app = createDirectoryRoutes();

    for (const [method, path] of [
      ["GET", "/directories"],
      ["POST", "/directories"],
      ["PATCH", "/directories/d1"],
      ["DELETE", "/directories/d1"],
      ["GET", "/directories/d1/shares"],
      ["PATCH", "/directories/d1/shares/s1"]
    ] as const) {
      const response = await app.request(path, { method });
      expect(response.status).toBe(404);
      expect(await response.json()).toMatchObject({ kind: "not_found" });
    }
  });
});

describe("フォルダとフォルダ共有のハンドラ", () => {
  const ME = "hanako@example.test";
  const NOW = "2026-11-01T00:00:00.000Z";
  const item = {
    id: "d1",
    name: "営業",
    description: "",
    parentId: null,
    depth: 0,
    isDefault: false,
    path: "営業",
    role: "manager" as const,
    skillCount: 0
  };
  const share = {
    id: "s1",
    directoryId: "d1",
    principalType: "all_members" as const,
    principalId: "*",
    role: "viewer" as const,
    createdAt: NOW,
    updatedAt: NOW
  };

  function build(overrides: Partial<DirectoryServicePort> = {}) {
    const calls: unknown[][] = [];
    const rec =
      <T>(name: string, value: T) =>
      async (...args: unknown[]) => {
        calls.push([name, ...args]);
        return ok(value);
      };
    const service = {
      listForMember: rec("listForMember", [item]),
      create: rec("create", item),
      update: rec("update", item),
      destroy: rec("destroy", undefined),
      listShares: rec("listShares", { direct: [share], inherited: [] }),
      createShare: rec("createShare", share),
      updateShare: rec("updateShare", share),
      deleteShare: rec("deleteShare", undefined),
      ...overrides
    } as unknown as DirectoryServicePort;
    const app = new Hono()
      .use(async (c, next) => {
        c.set("email", ME);
        await next();
      })
      .route("/", createDirectoryRoutes(service));
    return { app, calls };
  }
  const json = (method: string, body: unknown) => ({
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });

  test("一覧は呼び出した人のメールで Service を呼ぶ", async () => {
    const { app, calls } = build();
    const response = await app.request("/directories");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ directories: [item] });
    expect(calls).toEqual([["listForMember", ME]]);
  });

  test("作成・更新・削除が入力を Service に渡す", async () => {
    const { app, calls } = build();
    expect((await app.request("/directories", json("POST", { name: "営業" }))).status).toBe(200);
    expect((await app.request("/directories/d1", json("PATCH", { name: "新" }))).status).toBe(200);
    const del = await app.request("/directories/d1", { method: "DELETE" });
    expect(await del.json()).toEqual({ ok: true });
    expect(calls).toEqual([
      ["create", ME, { name: "営業", parentId: null }],
      ["update", ME, "d1", { name: "新" }],
      ["destroy", ME, "d1"]
    ]);
  });

  test("不正な本文は 400、Service を呼ばない", async () => {
    const { app, calls } = build();
    expect((await app.request("/directories", json("POST", { name: "a/b" }))).status).toBe(400);
    expect((await app.request("/directories/d1", json("PATCH", {}))).status).toBe(400);
    expect(
      (await app.request("/directories/d1/shares", json("POST", { principalType: "x" }))).status
    ).toBe(400);
    expect(calls).toEqual([]);
  });

  test("Service の 403 / 404 / 409 をそのまま返す", async () => {
    const cases = [
      [forbidden("x"), 403],
      [notFound("x"), 404],
      [conflict("x"), 409]
    ] as const;
    for (const [err, status] of cases) {
      const { app } = build({
        listForMember: async () => err,
        create: async () => err,
        update: async () => err,
        destroy: async () => err,
        listShares: async () => err,
        createShare: async () => err,
        updateShare: async () => err,
        deleteShare: async () => err
      });
      const responses = [
        await app.request("/directories"),
        await app.request("/directories", json("POST", { name: "a" })),
        await app.request("/directories/d1", json("PATCH", { name: "a" })),
        await app.request("/directories/d1", { method: "DELETE" }),
        await app.request("/directories/d1/shares"),
        await app.request(
          "/directories/d1/shares",
          json("POST", { principalType: "all_members", role: "viewer" })
        ),
        await app.request("/directories/d1/shares/s1", json("PATCH", { role: "editor" })),
        await app.request("/directories/d1/shares/s1", { method: "DELETE" })
      ];
      expect(responses.map((r) => r.status)).toEqual(Array(8).fill(status));
    }
  });

  test("共有の一覧・追加・変更・削除が id と shareId を Service に渡す", async () => {
    const { app, calls } = build();
    expect((await app.request("/directories/d1/shares")).status).toBe(200);
    const created = await app.request(
      "/directories/d1/shares",
      json("POST", { principalType: "member", principalId: "taro@example.test", role: "editor" })
    );
    expect(created.status).toBe(200);
    expect(
      (await app.request("/directories/d1/shares/s1", json("PATCH", { role: "editor" }))).status
    ).toBe(200);
    const del = await app.request("/directories/d1/shares/s1", { method: "DELETE" });
    expect(await del.json()).toEqual({ ok: true });
    expect(calls).toEqual([
      ["listShares", ME, "d1"],
      [
        "createShare",
        ME,
        "d1",
        { principalType: "member", principalId: "taro@example.test", role: "editor" }
      ],
      ["updateShare", ME, "d1", "s1", { role: "editor" }],
      ["deleteShare", ME, "d1", "s1"]
    ]);
  });

  test("別フォルダの shareId は Service の 404 で拒否され、存在を漏らさない", async () => {
    const { app } = build({
      updateShare: async () => notFound("共有の設定が見つかりません"),
      deleteShare: async () => notFound("共有の設定が見つかりません")
    });
    const patched = await app.request(
      "/directories/A/shares/B-share",
      json("PATCH", { role: "manager" })
    );
    const deleted = await app.request("/directories/A/shares/B-share", { method: "DELETE" });
    expect(patched.status).toBe(404);
    expect(deleted.status).toBe(404);
  });
});

describe("実 DB でのフォルダ権限（HTTP 通し）", () => {
  const OWNER = "owner@example.test";
  const MANAGER = "manager@example.test";
  const VIEWER = "viewer@example.test";
  const EDITOR = "editor@example.test";
  const OUTSIDER = "outsider@example.test";
  const verify: AccessVerifier = async (jwt) =>
    jwt ? ok({ email: jwt }) : forbidden("検証に失敗しました");
  const dbs: TestDb[] = [];
  afterEach(() => {
    while (dbs.length > 0) dbs.pop()?.close();
  });

  async function setup(people: string[] = [MANAGER, VIEWER, EDITOR, OUTSIDER]) {
    const testDb = createTestDb();
    dbs.push(testDb);
    const owners = [OWNER];
    const permissions = permissionServiceFromDb(testDb.db, owners);
    const members = memberServiceFromDb(testDb.db, owners, "https://hikidashi.example.test");
    for (const email of people) {
      const invite = await members.createInvite(OWNER);
      if (!invite.ok) throw new Error(invite.message);
      const key = new URL(invite.value.url).searchParams.get("key") ?? "";
      await members.redeem(email, key);
    }
    const app = createApp({
      logError: () => {},
      accessVerifier: verify,
      isMember: (email) => permissions.isMember(email),
      directoryService: directoryServiceFromDb(testDb.db, permissions)
    });
    const call = async (actor: string, method: string, path: string, body?: unknown) => {
      const response = await app.request(`/api${path}`, {
        method,
        headers: { "Cf-Access-Jwt-Assertion": actor, "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body)
      });
      return {
        status: response.status,
        body: (await response.json()) as Record<string, unknown> & {
          id: string;
          name: string;
          role: string;
          error: string;
          direct: unknown[];
          inherited: InheritedShareItem[];
        }
      };
    };
    const makeDir = async (actor: string, name: string, parentId: string | null) => {
      const made = await call(actor, "POST", "/directories", { name, parentId });
      if (made.status !== 200) throw new Error(`作成に失敗: ${made.status}`);
      return made.body.id;
    };
    const shareTo = async (dir: string, email: string, role: string) => {
      const made = await call(OWNER, "POST", `/directories/${dir}/shares`, {
        principalType: "member",
        principalId: email,
        role
      });
      if (made.status !== 200) throw new Error(`共有に失敗: ${made.status}`);
      return made.body.id;
    };
    return { call, makeDir, shareTo };
  }

  test("いちばん上のフォルダは管理者だけが作れる", async () => {
    const { call } = await setup();

    expect((await call(MANAGER, "POST", "/directories", { name: "営業" })).status).toBe(403);
    const made = await call(OWNER, "POST", "/directories", { name: "営業" });
    expect(made.status).toBe(200);
    expect(made.body).toMatchObject({ name: "営業", parentId: null, role: "manager" });
  });

  test("管理役のメンバーは、サブフォルダの作成・改名・共有の追加・変更・削除ができる", async () => {
    const { call, makeDir, shareTo } = await setup();
    const root = await makeDir(OWNER, "営業", null);
    await shareTo(root, MANAGER, "manager");

    const sub = await call(MANAGER, "POST", "/directories", { name: "東日本", parentId: root });
    expect(sub.status).toBe(200);
    const subId = sub.body.id;
    const renamed = await call(MANAGER, "PATCH", `/directories/${subId}`, { name: "西日本" });
    expect(renamed.status).toBe(200);
    expect(renamed.body.name).toBe("西日本");

    const added = await call(MANAGER, "POST", `/directories/${subId}/shares`, {
      principalType: "member",
      principalId: VIEWER,
      role: "viewer"
    });
    expect(added.status).toBe(200);
    const shareId = added.body.id;
    const changed = await call(MANAGER, "PATCH", `/directories/${subId}/shares/${shareId}`, {
      role: "editor"
    });
    expect(changed.status).toBe(200);
    expect(changed.body.role).toBe("editor");
    expect((await call(MANAGER, "DELETE", `/directories/${subId}/shares/${shareId}`)).status).toBe(
      200
    );
    expect((await call(MANAGER, "DELETE", `/directories/${subId}`)).status).toBe(200);
  });

  test("閲覧・編集だけのメンバーは、管理の操作がすべて 403", async () => {
    const { call, makeDir, shareTo } = await setup();
    const root = await makeDir(OWNER, "営業", null);
    await shareTo(root, VIEWER, "viewer");
    const editorShare = await shareTo(root, EDITOR, "editor");

    for (const actor of [VIEWER, EDITOR]) {
      const responses = [
        await call(actor, "POST", "/directories", { name: "子", parentId: root }),
        await call(actor, "PATCH", `/directories/${root}`, { name: "改名" }),
        await call(actor, "DELETE", `/directories/${root}`),
        await call(actor, "GET", `/directories/${root}/shares`),
        await call(actor, "POST", `/directories/${root}/shares`, {
          principalType: "all_members",
          role: "viewer"
        }),
        await call(actor, "PATCH", `/directories/${root}/shares/${editorShare}`, {
          role: "manager"
        }),
        await call(actor, "DELETE", `/directories/${root}/shares/${editorShare}`)
      ];
      expect(responses.map((r) => r.status)).toEqual(Array(7).fill(403));
    }
  });

  test("見えないフォルダへの操作は、存在しないのと同じ 404 になる", async () => {
    const { call, makeDir, shareTo } = await setup();
    const root = await makeDir(OWNER, "営業", null);
    const shareId = await shareTo(root, VIEWER, "viewer");

    const responses = [
      await call(OUTSIDER, "POST", "/directories", { name: "子", parentId: root }),
      await call(OUTSIDER, "PATCH", `/directories/${root}`, { name: "改名" }),
      await call(OUTSIDER, "DELETE", `/directories/${root}`),
      await call(OUTSIDER, "GET", `/directories/${root}/shares`),
      await call(OUTSIDER, "POST", `/directories/${root}/shares`, {
        principalType: "all_members",
        role: "viewer"
      }),
      await call(OUTSIDER, "PATCH", `/directories/${root}/shares/${shareId}`, { role: "manager" }),
      await call(OUTSIDER, "DELETE", `/directories/${root}/shares/${shareId}`)
    ];
    expect(responses.map((r) => r.status)).toEqual(Array(7).fill(404));
    const missing = await call(OUTSIDER, "GET", "/directories/no-such-dir/shares");
    expect(missing.status).toBe(404);
    expect(missing.body.error).toBe(responses[3]?.body.error);
  });

  test("別のフォルダの共有 id を指定しても 404 で、何も変わらない", async () => {
    const { call, makeDir, shareTo } = await setup();
    const a = await makeDir(OWNER, "営業", null);
    const b = await makeDir(OWNER, "開発", null);
    await shareTo(a, MANAGER, "manager");
    const bShare = await shareTo(b, VIEWER, "viewer");

    const patched = await call(MANAGER, "PATCH", `/directories/${a}/shares/${bShare}`, {
      role: "manager"
    });
    const deleted = await call(MANAGER, "DELETE", `/directories/${a}/shares/${bShare}`);

    expect([patched.status, deleted.status]).toEqual([404, 404]);
    const left = await call(OWNER, "GET", `/directories/${b}/shares`);
    expect(left.body.direct).toContainEqual(
      expect.objectContaining({ id: bShare, role: "viewer" })
    );
  });

  test("見えない先祖の名前・メール・パスは、共有一覧の継承に出ない", async () => {
    const { call, makeDir, shareTo } = await setup();
    const parent = await makeDir(OWNER, "親の秘密", null);
    const child = await makeDir(OWNER, "子", parent);
    const grand = await makeDir(OWNER, "孫", child);
    await shareTo(child, MANAGER, "manager");
    await shareTo(parent, VIEWER, "viewer");

    const seen = await call(MANAGER, "GET", `/directories/${grand}/shares`);

    expect(seen.status).toBe(200);
    expect(seen.body.inherited).toEqual([
      {
        sourceDirectoryId: child,
        sourceDirectoryName: "子",
        sourceDirectoryPath: "子",
        principalType: "member",
        principalId: MANAGER,
        role: "manager"
      }
    ]);
    const text = JSON.stringify(seen.body);
    expect(text).not.toContain("親の秘密");
    expect(text).not.toContain(parent);
    expect(text).not.toContain(VIEWER);

    const admin = await call(OWNER, "GET", `/directories/${grand}/shares`);
    expect(admin.body.inherited.map((x) => x.sourceDirectoryName)).toContain("親の秘密");
  });
});
