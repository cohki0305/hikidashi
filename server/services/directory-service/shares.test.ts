import { afterEach, describe, expect, test } from "bun:test";
import { DirectoryRepository } from "@/server/repositories/directory-repository";
import { DirectoryShareRepository } from "@/server/repositories/directory-share-repository";
import { MemberRepository } from "@/server/repositories/member-repository";
import { PermissionService } from "@/server/services/permission-service";
import { createTestDb, type TestDb } from "@/tests/helpers/test-db";
import {
  createDirectoryShare,
  deleteDirectoryShare,
  listDirectoryShares,
  updateDirectoryShare
} from "./shares";

const OWNER = "owner@example.test";
const ALICE = "alice@example.test";
const NOW = "2026-11-01T00:00:00.000Z";
const openDbs: TestDb[] = [];

afterEach(() => {
  for (const d of openDbs.splice(0)) d.close();
});

async function setup() {
  const testDb = createTestDb();
  openDbs.push(testDb);
  const directories = new DirectoryRepository(testDb.db);
  const shares = new DirectoryShareRepository(testDb.db);
  const members = new MemberRepository(testDb.db);
  const permissions = new PermissionService({ directories, shares, members, ownerEmails: [OWNER] });
  let serial = 0;
  await members.upsertJoined({ email: ALICE, joinedAt: NOW, inviteLinkId: null });
  const created = await directories.create({
    id: "dir1",
    name: "dir1",
    description: "",
    parentId: null,
    depth: 0,
    createdBy: OWNER,
    createdAt: NOW,
    updatedAt: NOW
  });
  if (!created.ok) throw new Error(created.message);
  return {
    directories,
    shares,
    members,
    permissions,
    now: () => NOW,
    newId: (prefix: string) => `${prefix}_${++serial}`
  };
}

describe("directory shares helper", () => {
  test("作成・一覧・更新・削除が一通り動く", async () => {
    const deps = await setup();
    const blank = await createDirectoryShare(deps, OWNER, "dir1", {
      principalType: "member",
      principalId: "   ",
      role: "viewer"
    });
    expect(!blank.ok && blank.kind).toBe("invalid");

    const created = await createDirectoryShare(deps, OWNER, "dir1", {
      principalType: "member",
      principalId: ALICE,
      role: "viewer"
    });
    expect(created.ok && created.value.id).toBe("share_1");
    if (!created.ok) return;

    const listed = await listDirectoryShares(deps, OWNER, "dir1");
    expect(listed.ok && listed.value.direct.map((s) => s.principalId)).toEqual([ALICE]);

    const updated = await updateDirectoryShare(deps, OWNER, "dir1", created.value.id, {
      role: "editor"
    });
    expect(updated.ok && updated.value.role).toBe("editor");

    const deleted = await deleteDirectoryShare(deps, OWNER, "dir1", created.value.id);
    expect(deleted.ok).toBe(true);
  });
});
