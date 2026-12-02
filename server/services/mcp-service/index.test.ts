import { afterEach, describe, expect, test } from "bun:test";
import {
  type DirectoryCatalog,
  type InstallPort,
  MISSING_CONFIG_MESSAGE,
  type PublishPort,
  type SkillCatalog
} from "@/server/lib/mcp/json-rpc";
import { forbidden, notFound, ok, upstream } from "@/server/lib/result";
import { DirectoryRepository } from "@/server/repositories/directory-repository";
import { DirectoryShareRepository } from "@/server/repositories/directory-share-repository";
import { InviteLinkRepository } from "@/server/repositories/invite-link-repository";
import { MemberRepository } from "@/server/repositories/member-repository";
import { OauthGrantRepository } from "@/server/repositories/oauth-grant-repository";
import { SkillFileRepository } from "@/server/repositories/skill-file-repository";
import { SkillRepository } from "@/server/repositories/skill-repository";
import { SkillVersionRepository } from "@/server/repositories/skill-version-repository";
import { UploadRepository } from "@/server/repositories/upload-repository";
import { DirectoryService } from "@/server/services/directory-service";
import { MemberService } from "@/server/services/member-service";
import { PermissionService } from "@/server/services/permission-service";
import { PublishService } from "@/server/services/publish-service";
import { SkillService } from "@/server/services/skill-service";
import type { DirectoryItem, DirectoryRole } from "@/shared/schemas/directories";
import type { SkillDetailResponse, SkillSummary } from "@/shared/schemas/skills";
import { createFakeR2Bucket, seedSkill } from "@/tests/helpers/seed-skill";
import { createTestDb, type TestDb } from "@/tests/helpers/test-db";
import { McpService } from "./index";

const summary: SkillSummary = {
  name: "invoice-entry",
  title: "請求書の入力",
  description: "請求書を入力する手順",
  latestVersion: 2,
  updatedAt: "2026-10-20T00:00:00.000Z",
  author: "hanako@example.test",
  sizeBytes: 120,
  claudeCodeOnly: false,
  directoryId: "dir-1",
  directoryPath: "全体",
  directoryRole: "viewer"
};

const detail: SkillDetailResponse = {
  skill: summary,
  files: [],
  versions: [
    {
      version: 2,
      note: null,
      publishedBy: "hanako@example.test",
      createdAt: "2026-10-20T00:00:00.000Z",
      fingerprint: "fp-latest",
      sizeBytes: 120,
      fileCount: 1
    }
  ]
};

function build(
  over: {
    list?: SkillCatalog["listForMember"];
    show?: SkillCatalog["showForMember"];
    latestByNames?: SkillCatalog["latestByNamesForMember"];
    isMember?: (email: string) => Promise<boolean>;
  } = {}
) {
  const skills: SkillCatalog = {
    listForMember: over.list ?? (async () => ok([summary])),
    showForMember: over.show ?? (async () => ok(detail)),
    latestByNamesForMember:
      over.latestByNames ??
      (async () => ok([{ name: summary.name, latestVersion: 2, fingerprint: "fp-latest" }]))
  };
  const calls: string[] = [];
  const oauth = {
    authenticate: async (token: string) => {
      calls.push(token);
      return token === "hkd_at_live" ? { email: "member@example.test" } : null;
    }
  };
  return {
    service: new McpService({ oauth, skills, isMember: over.isMember ?? (async () => true) }),
    calls
  };
}

const context = { email: "member@example.test" };

describe("McpService", () => {
  test("有効なトークンだけをメールアドレスに替える", async () => {
    const { service } = build();
    expect(await service.authenticate("hkd_at_live")).toEqual({ email: "member@example.test" });
    expect(await service.authenticate("hkd_at_dead")).toBeNull();
  });

  test("メンバーでないメールの grant は通さない", async () => {
    const { service } = build({ isMember: async () => false });

    expect(await service.authenticate("hkd_at_live")).toBeNull();
  });

  test("外した後の呼び出しは null になる", async () => {
    let member = true;
    const { service } = build({ isMember: async () => member });

    expect(await service.authenticate("hkd_at_live")).toEqual({ email: "member@example.test" });
    member = false;
    expect(await service.authenticate("hkd_at_live")).toBeNull();
  });

  test("tools/list は入力の形つきで 6 つ返す", () => {
    const { service } = build();
    const tools = service.handlersFor(context).listTools();
    expect(tools.map((tool) => tool.name)).toEqual([
      "list_directories",
      "list_skills",
      "check_skill_updates",
      "install_skill",
      "begin_publish",
      "finish_publish"
    ]);
    for (const tool of tools) expect(tool.inputSchema).toMatchObject({ type: "object" });
  });

  test("tools/call は結果を JSON の文字にし、入力の検証は isError にする", async () => {
    const { service } = build();
    const handlers = service.handlersFor(context);
    expect(await handlers.callTool("list_skills", { query: "" })).toMatchObject({ kind: "result" });
    expect(await handlers.callTool("check_skill_updates", { installed: [] })).toMatchObject({
      kind: "result"
    });
    expect(await handlers.callTool("check_skill_updates", { installed: "x" })).toEqual({
      kind: "error",
      content: "入力が正しくありません"
    });
    expect(
      await handlers.callTool("check_skill_updates", { installed: new Array(201).fill({}) })
    ).toEqual({
      kind: "error",
      content: "入力が正しくありません"
    });
    expect(
      await handlers.callTool("finish_publish", { uploadId: "upload-1", note: "あ".repeat(501) })
    ).toEqual({
      kind: "error",
      content: "入力が正しくありません"
    });
  });

  test("入れる・公開する口が無い環境では管理者向けの文言で断る", async () => {
    const { service } = build();
    const handlers = service.handlersFor(context);
    expect(await handlers.callTool("install_skill", { name: "invoice-entry" })).toEqual({
      kind: "error",
      content: MISSING_CONFIG_MESSAGE
    });
    expect(await handlers.callTool("begin_publish", { sizeBytes: 100 })).toEqual({
      kind: "error",
      content: MISSING_CONFIG_MESSAGE
    });
    expect(await handlers.callTool("finish_publish", { uploadId: "upload-1" })).toEqual({
      kind: "error",
      content: MISSING_CONFIG_MESSAGE
    });
  });

  test("知らないツールは invalid_params、業務の失敗は error", async () => {
    const { service } = build({ list: async () => upstream("スキル一覧を読めませんでした") });
    const handlers = service.handlersFor(context);
    expect(await handlers.callTool("nope", {})).toEqual({
      kind: "invalid_params",
      message: "知らないツールです"
    });
    expect(await handlers.callTool("list_skills", {})).toEqual({
      kind: "error",
      content: "スキル一覧を読めませんでした"
    });
  });

  test("呼び出しのたびにトークンを確かめる", async () => {
    const { service, calls } = build();
    await service.authenticate("hkd_at_live");
    await service.authenticate("hkd_at_live");
    expect(calls).toEqual(["hkd_at_live", "hkd_at_live"]);
  });
});

type Role = DirectoryRole | "admin" | null;

const TOKEN = "hkd_at_live";
const ME = "member@example.test";

/** 権限を毎回この表から引く、結合テスト用の組み立て。 */
function buildIntegrated() {
  const state: { role: Role; member: boolean; presigned: number } = {
    role: "viewer",
    member: true,
    presigned: 0
  };
  const canSee = () => state.role !== null;
  const canWrite = () => state.role !== null && state.role !== "viewer";
  const skills: SkillCatalog = {
    listForMember: async () => ok(canSee() ? [summary] : []),
    showForMember: async () => (canSee() ? ok(detail) : notFound("スキルが見つかりません")),
    latestByNamesForMember: async (_email, names) =>
      ok(
        canSee()
          ? names
              .filter((name) => name === summary.name)
              .map((name) => ({ name, latestVersion: 2, fingerprint: "fp-latest" }))
          : []
      )
  };
  const directories: DirectoryCatalog = {
    listForMember: async () => {
      if (!canSee()) return ok([]);
      const role = (state.role === "admin" ? "manager" : state.role) as DirectoryRole;
      const item: DirectoryItem = {
        id: "dir-1",
        name: "全体",
        description: "",
        parentId: null,
        depth: 0,
        isDefault: true,
        path: "全体",
        role,
        skillCount: 1
      };
      return ok([item]);
    }
  };
  const install: InstallPort = {
    installInfoForMember: async () =>
      canSee()
        ? ok({
            name: summary.name,
            version: 2,
            fingerprint: "fp-latest",
            sizeBytes: 120,
            claudeCodeOnly: false,
            hasSetup: false,
            downloadUrl: "https://r2.example.test/get",
            expiresInSeconds: 600
          })
        : notFound("スキルが見つかりません")
  };
  const publish: PublishPort = {
    begin: async () => {
      if (!canWrite()) return forbidden("このフォルダには公開できません");
      state.presigned += 1;
      return ok({
        uploadId: "upload-1",
        uploadUrl: "https://r2.example.test/put",
        expiresAt: "2026-12-02T00:30:00.000Z",
        maxBytes: 1000
      });
    },
    finish: async () =>
      canWrite()
        ? ok({
            status: "published" as const,
            name: summary.name,
            version: 3,
            fingerprint: "fp-new",
            fileCount: 1,
            sizeBytes: 120,
            directoryId: "dir-1"
          })
        : forbidden("このフォルダには公開できません")
  };
  const service = new McpService({
    oauth: { authenticate: async (token) => (token === TOKEN ? { email: ME } : null) },
    skills,
    directories,
    install,
    publish,
    isMember: async () => state.member
  });
  return { service, state };
}

async function callAll(service: McpService) {
  const handlers = service.handlersFor({ email: ME });
  return {
    directories: await handlers.callTool("list_directories", {}),
    list: await handlers.callTool("list_skills", {}),
    check: await handlers.callTool("check_skill_updates", {
      installed: [{ name: summary.name, version: 1, fingerprint: "fp-old" }]
    }),
    install: await handlers.callTool("install_skill", { name: summary.name }),
    begin: await handlers.callTool("begin_publish", { sizeBytes: 100 }),
    finish: await handlers.callTool("finish_publish", { uploadId: "upload-1" })
  };
}

describe("McpService の権限の即時反映", () => {
  test("list_directories は見られるフォルダを権限つきで返す", async () => {
    const { service } = buildIntegrated();
    const result = await service.handlersFor({ email: ME }).callTool("list_directories", {});
    expect(result.kind).toBe("result");
    if (result.kind !== "result") return;
    expect(JSON.parse(result.content).directories[0]).toEqual({
      id: "dir-1",
      name: "全体",
      path: "全体",
      depth: 0,
      isDefault: true,
      role: "viewer",
      canPublish: false,
      skillCount: 1
    });
  });

  test("viewer は読む・入れる・確かめるはできて、公開は断られ署名付き URL も出ない", async () => {
    const { service, state } = buildIntegrated();
    state.role = "viewer";
    const r = await callAll(service);
    expect(r.directories.kind).toBe("result");
    expect(r.list.kind).toBe("result");
    expect(r.check.kind).toBe("result");
    expect(r.install.kind).toBe("result");
    expect(r.begin.kind).toBe("error");
    expect(r.finish.kind).toBe("error");
    expect(state.presigned).toBe(0);
  });

  for (const role of ["editor", "manager", "admin"] as const) {
    test(`${role} は全 6 ツールを使える`, async () => {
      const { service, state } = buildIntegrated();
      state.role = role;
      const r = await callAll(service);
      for (const outcome of Object.values(r)) expect(outcome.kind).toBe("result");
      expect(state.presigned).toBe(1);
    });
  }

  test("同じトークンのまま、共有追加・剥奪・降格・退会が次の呼び出しに反映される", async () => {
    const { service, state } = buildIntegrated();
    const names = async () => {
      const ctx = await service.authenticate(TOKEN);
      if (ctx === null) return null;
      const out = await service.handlersFor(ctx).callTool("list_skills", {});
      return out.kind === "result" ? (JSON.parse(out.content).skills?.length ?? 0) : -1;
    };

    state.role = null;
    expect(await names()).toBe(0);
    state.role = "viewer"; // 共有追加
    expect(await names()).toBe(1);
    const handlers = service.handlersFor({ email: ME });
    state.role = "editor";
    expect((await handlers.callTool("begin_publish", { sizeBytes: 100 })).kind).toBe("result");
    state.role = "viewer"; // 降格
    expect((await handlers.callTool("begin_publish", { sizeBytes: 100 })).kind).toBe("error");
    state.role = null; // 共有解除
    expect((await handlers.callTool("install_skill", { name: summary.name })).kind).toBe("error");
    expect(await names()).toBe(0);
    state.member = false; // 退会
    expect(await service.authenticate(TOKEN)).toBeNull();
  });
});

describe("McpService の実 DB 結合（認証済みメールの伝搬と即時反映）", () => {
  const NOW = "2026-12-01T00:00:00.000Z";
  const ADMIN = "admin@example.test";
  const ALICE = "alice@example.test";
  const BOB = "bob@example.test";
  const S3 = { accountId: "acct", accessKeyId: "key", secretAccessKey: "secret", bucket: "bkt" };
  const TOKENS: Record<string, string> = { hkd_at_alice: ALICE, hkd_at_bob: BOB };
  const dbs: TestDb[] = [];

  afterEach(() => {
    while (dbs.length > 0) dbs.pop()?.close();
  });

  async function setup() {
    const testDb = createTestDb();
    dbs.push(testDb);
    const { db, sqlite } = testDb;
    const fake = createFakeR2Bucket();
    const directories = new DirectoryRepository(db);
    const shares = new DirectoryShareRepository(db);
    const members = new MemberRepository(db);
    // 既定フォルダの全員共有は viewer に下げ、公開できるかどうかを個別の共有だけで決める。
    sqlite.run(
      "UPDATE directory_shares SET role = 'viewer' WHERE id = 'share_default_all_members'"
    );
    for (const email of [ADMIN, ALICE, BOB])
      await members.upsertJoined({ email, joinedAt: NOW, inviteLinkId: null });
    await directories.create({
      id: "dir_secret",
      name: "秘密",
      description: "",
      parentId: null,
      depth: 0,
      createdBy: ADMIN,
      createdAt: NOW,
      updatedAt: NOW
    });
    const aliceShare = await shares.create({
      id: "share_alice_secret",
      directoryId: "dir_secret",
      principalType: "member",
      principalId: ALICE,
      role: "editor",
      createdBy: ADMIN,
      createdAt: NOW,
      updatedAt: NOW
    });
    expect(aliceShare.ok).toBe(true);
    await seedSkill(db, fake.bucket, {
      name: "secret-skill",
      title: "秘密の手順",
      files: { "SKILL.md": "# 秘密\n" },
      directoryId: "dir_secret"
    });
    await seedSkill(db, fake.bucket, {
      name: "shared-skill",
      title: "みんなの手順",
      files: { "SKILL.md": "# 共有\n" }
    });

    const permissions = new PermissionService({
      directories,
      shares,
      members,
      ownerEmails: [ADMIN]
    });
    const skillService = new SkillService({
      skills: new SkillRepository(db),
      versions: new SkillVersionRepository(db),
      files: new SkillFileRepository(db),
      bucket: fake.bucket,
      s3: S3,
      permissions
    });
    const directoryService = new DirectoryService({
      directories,
      shares,
      skills: new SkillRepository(db),
      members,
      permissions
    });
    const publish = new PublishService({
      skills: new SkillRepository(db),
      versions: new SkillVersionRepository(db),
      files: new SkillFileRepository(db),
      uploads: new UploadRepository(db),
      permissions,
      bucket: fake.bucket,
      s3: S3
    });
    const memberService = new MemberService({
      members,
      inviteLinks: new InviteLinkRepository(db),
      directoryShares: shares,
      grants: new OauthGrantRepository(db),
      ownerEmails: [ADMIN]
    });
    const service = new McpService({
      oauth: {
        authenticate: async (token) => {
          const email = TOKENS[token];
          return email === undefined ? null : { email };
        }
      },
      skills: skillService,
      install: skillService,
      directories: directoryService,
      publish,
      isMember: (email) => memberService.isMember(email)
    });
    const uploadCount = () =>
      (sqlite.query("SELECT COUNT(*) AS n FROM uploads").get() as { n: number }).n;
    const handlersOf = (email: string) => service.handlersFor({ email });
    return { service, handlersOf, shares, directoryService, memberService, uploadCount, db };
  }

  const parse = (outcome: { kind: string; content?: string }) =>
    JSON.parse(outcome.content ?? "null");

  test("6 ツールすべてで、認証済みのメールごとに権限が分かれる", async () => {
    const { handlersOf, uploadCount } = await setup();
    const alice = handlersOf(ALICE);
    const bob = handlersOf(BOB);

    const aliceDirs = parse(await alice.callTool("list_directories", {})).directories;
    const bobDirs = parse(await bob.callTool("list_directories", {})).directories;
    expect(aliceDirs.map((d: { id: string }) => d.id)).toContain("dir_secret");
    expect(bobDirs.map((d: { id: string }) => d.id)).not.toContain("dir_secret");

    const aliceSkills = parse(await alice.callTool("list_skills", {})).skills;
    const bobSkills = parse(await bob.callTool("list_skills", {})).skills;
    expect(aliceSkills.map((s: { name: string }) => s.name).sort()).toEqual([
      "secret-skill",
      "shared-skill"
    ]);
    expect(bobSkills.map((s: { name: string }) => s.name)).toEqual(["shared-skill"]);

    const check = (handlers: typeof alice) =>
      handlers.callTool("check_skill_updates", {
        installed: [{ name: "secret-skill", version: 1, fingerprint: "old" }]
      });
    expect(parse(await check(alice)).results[0].status).not.toBe("not_found");
    expect(parse(await check(bob)).results[0].status).toBe("not_found");

    expect((await alice.callTool("install_skill", { name: "secret-skill" })).kind).toBe("result");
    expect((await bob.callTool("install_skill", { name: "secret-skill" })).kind).toBe("error");

    const bobBegin = await bob.callTool("begin_publish", { sizeBytes: 100 });
    expect(bobBegin.kind).toBe("error");
    expect(uploadCount()).toBe(0);
    const aliceBegin = await alice.callTool("begin_publish", {
      sizeBytes: 100,
      directoryId: "dir_secret"
    });
    expect(aliceBegin.kind).toBe("result");
    expect(uploadCount()).toBe(1);
    const uploadId = parse(aliceBegin).uploadId as string;

    // 他人が作った受け皿は、別の人からは終わらせられない。
    const bobFinish = await bob.callTool("finish_publish", { uploadId });
    expect(bobFinish.kind).toBe("error");
    const aliceFinish = await alice.callTool("finish_publish", { uploadId });
    expect(aliceFinish.kind).toBe("error");
    expect(aliceFinish.kind === "error" && bobFinish.kind === "error").toBe(true);
    if (aliceFinish.kind === "error" && bobFinish.kind === "error")
      expect(aliceFinish.content).not.toBe(bobFinish.content);
  });

  test("同じトークンのまま、共有の追加・降格・解除・退会が次の呼び出しに反映される", async () => {
    const { service, handlersOf, shares, directoryService, memberService, uploadCount } =
      await setup();
    const bobSkillNames = async () => {
      const ctx = await service.authenticate("hkd_at_bob");
      if (ctx === null) return null;
      const out = await service.handlersFor(ctx).callTool("list_skills", {});
      return parse(out)
        .skills.map((s: { name: string }) => s.name)
        .sort() as string[];
    };
    const bobCheck = async () =>
      parse(
        await handlersOf(BOB).callTool("check_skill_updates", {
          installed: [{ name: "secret-skill", version: 1, fingerprint: "old" }]
        })
      ).results[0].status as string;
    const bobBegin = () =>
      handlersOf(BOB).callTool("begin_publish", { sizeBytes: 100, directoryId: "dir_secret" });

    expect(await bobSkillNames()).toEqual(["shared-skill"]);
    expect(await bobCheck()).toBe("not_found");

    // 共有追加（viewer）: 読めるが公開はできず、受け皿も署名 URL も出ない。
    const added = await directoryService.createShare(ADMIN, "dir_secret", {
      principalType: "member",
      principalId: BOB,
      role: "viewer"
    });
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    expect(await bobSkillNames()).toEqual(["secret-skill", "shared-skill"]);
    expect(await bobCheck()).not.toBe("not_found");
    expect((await bobBegin()).kind).toBe("error");
    expect(uploadCount()).toBe(0);

    // viewer → editor: 公開の受け皿が作られる。
    expect(
      (await directoryService.updateShare(ADMIN, "dir_secret", added.value.id, { role: "editor" }))
        .ok
    ).toBe(true);
    expect((await bobBegin()).kind).toBe("result");
    expect(uploadCount()).toBe(1);

    // editor → viewer: 降格が即時に効く。
    expect(
      (await directoryService.updateShare(ADMIN, "dir_secret", added.value.id, { role: "viewer" }))
        .ok
    ).toBe(true);
    expect((await bobBegin()).kind).toBe("error");
    expect(uploadCount()).toBe(1);

    // 共有解除: 見えなくなる。
    expect((await directoryService.deleteShare(ADMIN, "dir_secret", added.value.id)).ok).toBe(true);
    expect(await bobCheck()).toBe("not_found");
    expect(await bobSkillNames()).toEqual(["shared-skill"]);
    const remaining = await shares.listForMember(BOB);
    expect(remaining.ok && remaining.value.some((row) => row.directoryId === "dir_secret")).toBe(
      false
    );

    // 退会: 同じトークンでも通らない。
    expect((await memberService.remove(ADMIN, BOB)).ok).toBe(true);
    expect(await service.authenticate("hkd_at_bob")).toBeNull();
  });
});
