import { describe, expect, it } from "bun:test";
import {
  DEFAULT_DIRECTORY_ID,
  DEFAULT_DIRECTORY_NAME,
  DEFAULT_DIRECTORY_SHARE_ID,
  DIRECTORY_ROLES,
  directoriesResponseSchema,
  directoryItemSchema,
  directoryNameSchema,
  directoryRoleSchema,
  directorySharesResponseSchema,
  MAX_DIRECTORY_DEPTH,
  PRINCIPAL_TYPES,
  principalTypeSchema
} from "./directories";

describe("定数", () => {
  it("既定ディレクトリの識別子と名前、深さの上限を持つ", () => {
    expect(DEFAULT_DIRECTORY_ID).toBe("dir_default_shared");
    expect(DEFAULT_DIRECTORY_NAME).toBe("チーム共有");
    expect(DEFAULT_DIRECTORY_SHARE_ID).toBe("share_default_all_members");
    expect(MAX_DIRECTORY_DEPTH).toBe(4);
  });

  it("ロールと共有相手の種類は決まった順で並ぶ", () => {
    expect([...DIRECTORY_ROLES]).toEqual(["viewer", "editor", "manager"]);
    expect([...PRINCIPAL_TYPES]).toEqual(["member", "all_members"]);
  });
});

describe("directoryRoleSchema", () => {
  it("決まったロールだけ通す", () => {
    for (const role of DIRECTORY_ROLES) {
      expect(directoryRoleSchema.safeParse(role).success).toBe(true);
    }
    expect(directoryRoleSchema.safeParse("owner").success).toBe(false);
    expect(directoryRoleSchema.safeParse("").success).toBe(false);
  });
});

describe("principalTypeSchema", () => {
  it("決まった種類だけ通す", () => {
    expect(principalTypeSchema.safeParse("member").success).toBe(true);
    expect(principalTypeSchema.safeParse("all_members").success).toBe(true);
    expect(principalTypeSchema.safeParse("group").success).toBe(false);
  });
});

describe("directoryNameSchema", () => {
  it("1 字と 80 字を通す", () => {
    expect(directoryNameSchema.safeParse("a").success).toBe(true);
    expect(directoryNameSchema.safeParse("あ".repeat(80)).success).toBe(true);
  });

  it("0 字と 81 字を弾く", () => {
    expect(directoryNameSchema.safeParse("").success).toBe(false);
    expect(directoryNameSchema.safeParse("あ".repeat(81)).success).toBe(false);
  });

  it("前後の空白を弾く", () => {
    expect(directoryNameSchema.safeParse(" 営業").success).toBe(false);
    expect(directoryNameSchema.safeParse("営業 ").success).toBe(false);
    expect(directoryNameSchema.safeParse("営業 資料").success).toBe(true);
  });

  it("/ を含む名前を弾く", () => {
    expect(directoryNameSchema.safeParse("営業/資料").success).toBe(false);
  });
});

const ITEM = {
  id: "dir_a",
  name: "営業",
  description: "",
  parentId: null,
  depth: 0,
  isDefault: false,
  path: "営業",
  role: "viewer",
  skillCount: 2
};

describe("directoryItemSchema / directoriesResponseSchema", () => {
  it("フォルダ一覧を通す", () => {
    expect(directoriesResponseSchema.safeParse({ directories: [ITEM] }).success).toBe(true);
    expect(directoryItemSchema.safeParse({ ...ITEM, parentId: "dir_p", depth: 4 }).success).toBe(
      true
    );
  });

  it("hasMemberShares は有っても無くても通し、真偽値以外は弾く", () => {
    expect(directoryItemSchema.safeParse(ITEM).success).toBe(true);
    expect(directoryItemSchema.safeParse({ ...ITEM, hasMemberShares: true }).success).toBe(true);
    expect(directoryItemSchema.safeParse({ ...ITEM, hasMemberShares: false }).success).toBe(true);
    expect(directoryItemSchema.safeParse({ ...ITEM, hasMemberShares: "yes" }).success).toBe(false);
  });

  it("深さが 5 以上、負の件数、不明なロールは弾く", () => {
    expect(directoryItemSchema.safeParse({ ...ITEM, depth: 5 }).success).toBe(false);
    expect(directoryItemSchema.safeParse({ ...ITEM, skillCount: -1 }).success).toBe(false);
    expect(directoryItemSchema.safeParse({ ...ITEM, role: "owner" }).success).toBe(false);
  });
});

describe("directorySharesResponseSchema", () => {
  it("直接の共有と継承された共有を通す", () => {
    const result = directorySharesResponseSchema.safeParse({
      direct: [
        {
          id: "s1",
          directoryId: "dir_a",
          principalType: "member",
          principalId: "hanako@example.test",
          role: "editor",
          createdAt: "2026-11-01T00:00:00.000Z",
          updatedAt: "2026-11-01T00:00:00.000Z"
        }
      ],
      inherited: [
        {
          sourceDirectoryId: "dir_p",
          sourceDirectoryName: "親",
          sourceDirectoryPath: "親",
          principalType: "all_members",
          principalId: "",
          role: "viewer"
        }
      ]
    });
    expect(result.success).toBe(true);
  });

  it("inherited が無ければ弾く", () => {
    expect(directorySharesResponseSchema.safeParse({ direct: [] }).success).toBe(false);
  });
});
