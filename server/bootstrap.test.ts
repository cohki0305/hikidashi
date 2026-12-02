import { afterEach, describe, expect, test } from "bun:test";
import { createApp } from "@/server/app";
import type { AccessVerifier } from "@/server/lib/access/verify-access-jwt";
import { presignGet } from "@/server/lib/r2/presign";
import { forbidden, ok } from "@/server/lib/result";
import { DirectoryRepository } from "@/server/repositories/directory-repository";
import { DirectoryShareRepository } from "@/server/repositories/directory-share-repository";
import { MemberRepository } from "@/server/repositories/member-repository";
import { SkillFileRepository } from "@/server/repositories/skill-file-repository";
import { SkillRepository } from "@/server/repositories/skill-repository";
import { SkillVersionRepository } from "@/server/repositories/skill-version-repository";
import { PermissionService } from "@/server/services/permission-service";
import { SkillService } from "@/server/services/skill-service";
import type { DirectoryRole } from "@/shared/schemas/directories";
import type { SkillDetailResponse } from "@/shared/schemas/skills";
import { createFakeR2Bucket, seedSkill } from "@/tests/helpers/seed-skill";
import { createTestDb, type TestDb } from "@/tests/helpers/test-db";
import { bootstrap, ownerEmailsFromEnv } from "./bootstrap";

describe("bootstrap", () => {
  test("環境の束縛が無くても最小の API を組み立てる", async () => {
    const res = await bootstrap({}).request("/api/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });
});

describe("ownerEmailsFromEnv", () => {
  test("カンマ区切りを小文字にそろえ、空の項目を落とす", () => {
    expect(
      ownerEmailsFromEnv({ OWNER_EMAILS: " Owner@Example.COM , ,hanako@example.test " })
    ).toEqual(["owner@example.com", "hanako@example.test"]);
  });

  test("重複を落とす", () => {
    expect(ownerEmailsFromEnv({ OWNER_EMAILS: "owner@example.test,OWNER@example.test" })).toEqual([
      "owner@example.test"
    ]);
  });

  test("空なら誰もオーナーにしない（fail closed）", () => {
    expect(ownerEmailsFromEnv({})).toEqual([]);
    expect(ownerEmailsFromEnv({ OWNER_EMAILS: " , " })).toEqual([]);
  });
});

describe("実 DB でのスキル権限（IDOR・移動）", () => {
  const AUTH_HEADER = { "Cf-Access-Jwt-Assertion": "valid-jwt" };
  const ME = "member@example.com";
  const NOW = "2026-01-01T00:00:00.000Z";
  const FILES = { "SKILL.md": "# 見本\n" };
  const verify: AccessVerifier = async (jwt) =>
    jwt === "valid-jwt" ? ok({ email: ME }) : forbidden("検証に失敗しました");

  const dbs: TestDb[] = [];
  afterEach(() => {
    while (dbs.length > 0) dbs.pop()?.close();
  });

  function buildSkillApp(service: SkillService) {
    return createApp({
      logError: () => {},
      skillService: service,
      accessVerifier: verify,
      isMember: async () => true
    });
  }

  /** roles: フォルダ id → 自分への共有。無いフォルダは見えない。 */
  async function setup(roles: Record<string, DirectoryRole>, options: { s3?: boolean } = {}) {
    const testDb = createTestDb();
    dbs.push(testDb);
    const fake = createFakeR2Bucket();
    const directories = new DirectoryRepository(testDb.db);
    const shares = new DirectoryShareRepository(testDb.db);
    const members = new MemberRepository(testDb.db);
    await members.upsertJoined({ email: ME, joinedAt: NOW, inviteLinkId: null });
    // 既定のフォルダの全員共有は外し、権限は roles だけで決める。
    await testDb.sqlite.run("DELETE FROM directory_shares");
    for (const id of ["dir_a", "dir_b"]) {
      await directories.create({
        id,
        name: id,
        description: "",
        parentId: null,
        depth: 0,
        createdBy: "admin@example.com",
        createdAt: NOW,
        updatedAt: NOW
      });
    }
    for (const [directoryId, role] of Object.entries(roles)) {
      await shares.create({
        id: `share_${directoryId}`,
        directoryId,
        principalType: "member",
        principalId: ME,
        role,
        createdBy: "admin@example.com",
        createdAt: NOW,
        updatedAt: NOW
      });
    }
    await seedSkill(testDb.db, fake.bucket, {
      name: "skill-a",
      title: "A",
      files: FILES,
      directoryId: "dir_a"
    });
    await seedSkill(testDb.db, fake.bucket, {
      name: "skill-b",
      title: "B",
      files: FILES,
      directoryId: "dir_b"
    });
    const permissions = new PermissionService({
      directories,
      shares,
      members,
      ownerEmails: []
    });
    let presigned = 0;
    const service = new SkillService({
      skills: new SkillRepository(testDb.db),
      versions: new SkillVersionRepository(testDb.db),
      files: new SkillFileRepository(testDb.db),
      bucket: fake.bucket,
      s3:
        options.s3 === false
          ? undefined
          : { accountId: "a", accessKeyId: "k", secretAccessKey: "s", bucket: "b" },
      permissions,
      presign: async (...args) => {
        presigned += 1;
        return await presignGet(...args);
      }
    });
    const app = buildSkillApp(service);
    return { app, testDb, presigned: () => presigned };
  }

  const move = (app: ReturnType<typeof buildSkillApp>, name: string, directoryId: string) =>
    app.request(`/api/skills/${name}`, {
      method: "PATCH",
      headers: { ...AUTH_HEADER, "Content-Type": "application/json" },
      body: JSON.stringify({ directoryId })
    });

  test("権限のないスキルは、一覧・詳細・ファイル・ダウンロード・移動のすべてで 404 で、署名しない", async () => {
    const { app, presigned } = await setup({ dir_a: "editor" });

    const list = await app.request("/api/skills", { headers: AUTH_HEADER });
    expect(
      ((await list.json()) as { skills: { name: string }[] }).skills.map((x) => x.name)
    ).toEqual(["skill-a"]);

    for (const path of [
      "/api/skills?directoryId=dir_b",
      "/api/skills/skill-b",
      "/api/skills/skill-b/versions/1/files?path=SKILL.md",
      "/api/skills/skill-b/versions/1/download"
    ]) {
      const response = await app.request(path, { headers: AUTH_HEADER });
      expect(response.status).toBe(404);
      expect(await response.json()).toMatchObject({ kind: "not_found" });
    }
    expect((await move(app, "skill-b", "dir_a")).status).toBe(404);
    expect(presigned()).toBe(0);
  });

  test("権限のないスキルのダウンロードは、署名設定が無くても 502 でなく 404（権限確認が先）", async () => {
    const { app, presigned } = await setup({ dir_a: "editor" }, { s3: false });

    const response = await app.request("/api/skills/skill-b/versions/1/download", {
      headers: AUTH_HEADER
    });

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ kind: "not_found" });
    expect(presigned()).toBe(0);
  });

  test("権限のあるスキルは、ダウンロードが署名つきの 302 になり、署名は 1 回だけ", async () => {
    const { app, presigned } = await setup({ dir_a: "viewer" });
    const response = await app.request("/api/skills/skill-a/versions/1/download", {
      headers: AUTH_HEADER
    });
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toContain("X-Amz-Signature=");
    expect(presigned()).toBe(1);
  });

  test("移動は移動元・移動先ともに editor 以上のときだけ通る", async () => {
    const viewerToEditor = await setup({ dir_a: "viewer", dir_b: "editor" });
    expect((await move(viewerToEditor.app, "skill-a", "dir_b")).status).toBe(403);

    const editorToViewer = await setup({ dir_a: "editor", dir_b: "viewer" });
    expect((await move(editorToViewer.app, "skill-a", "dir_b")).status).toBe(403);

    const editorToHidden = await setup({ dir_a: "editor" });
    expect((await move(editorToHidden.app, "skill-a", "dir_b")).status).toBe(404);

    const both = await setup({ dir_a: "editor", dir_b: "editor" });
    const response = await move(both.app, "skill-a", "dir_b");
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ name: "skill-a", directoryId: "dir_b" });

    // 拒否したケースでは移動していない。
    const after = await editorToViewer.app.request("/api/skills/skill-a", { headers: AUTH_HEADER });
    expect(((await after.json()) as SkillDetailResponse).skill.directoryId).toBe("dir_a");
  });
});
