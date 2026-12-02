import { describe, expect, test } from "bun:test";
import type { DirectoryRow } from "@/server/repositories/directory-repository";
import type { DirectoryShareRow } from "@/server/repositories/directory-share-repository";
import { hasAtLeastRole, maxDirectoryRole, ROLE_RANK, resolveDirectoryTreeRoles } from "./roles";

function dir(id: string, parentId: string | null, depth: number, name = id): DirectoryRow {
  return {
    id,
    name,
    description: "",
    parentId,
    depth,
    isDefault: false,
    createdBy: "a@example.com",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z"
  } as DirectoryRow;
}

function share(
  directoryId: string,
  role: string,
  principalType: "member" | "all_members" = "member"
): DirectoryShareRow {
  return {
    id: `s_${directoryId}_${role}_${principalType}`,
    directoryId,
    principalType,
    principalId: principalType === "member" ? "m@example.com" : "*",
    role,
    createdBy: "a@example.com",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z"
  } as DirectoryShareRow;
}

const chain = [
  dir("d0", null, 0),
  dir("d1", "d0", 1),
  dir("d2", "d1", 2),
  dir("d3", "d2", 3),
  dir("d4", "d3", 4)
];

function roleMap(result: ReturnType<typeof resolveDirectoryTreeRoles>) {
  return Object.fromEntries(result.map((r) => [r.id, r.role]));
}

describe("maxDirectoryRole / hasAtLeastRole", () => {
  test("順位は viewer < editor < manager", () => {
    expect(ROLE_RANK.viewer).toBeLessThan(ROLE_RANK.editor);
    expect(ROLE_RANK.editor).toBeLessThan(ROLE_RANK.manager);
  });
  test("max は強い方、null は無視する", () => {
    expect(maxDirectoryRole("viewer", "editor")).toBe("editor");
    expect(maxDirectoryRole("manager", "viewer")).toBe("manager");
    expect(maxDirectoryRole(null, "viewer")).toBe("viewer");
    expect(maxDirectoryRole("editor", null)).toBe("editor");
    expect(maxDirectoryRole(null, null)).toBeNull();
  });
  test("hasAtLeastRole", () => {
    expect(hasAtLeastRole(null, "viewer")).toBe(false);
    expect(hasAtLeastRole("viewer", "editor")).toBe(false);
    expect(hasAtLeastRole("editor", "editor")).toBe(true);
    expect(hasAtLeastRole("manager", "editor")).toBe(true);
  });
});

describe("resolveDirectoryTreeRoles", () => {
  test("ルートの viewer が 5 階層すべてに継承され、path が連なる", () => {
    const result = resolveDirectoryTreeRoles(chain, [share("d0", "viewer")], { isAdmin: false });
    expect(result).toHaveLength(5);
    expect(result.every((r) => r.role === "viewer")).toBe(true);
    expect(result[4]?.path).toBe("d0/d1/d2/d3/d4");
  });

  test("親 editor + 子 viewer → 子は editor のまま", () => {
    const map = roleMap(
      resolveDirectoryTreeRoles(chain, [share("d0", "editor"), share("d1", "viewer")], {
        isAdmin: false
      })
    );
    expect(map.d1).toBe("editor");
    expect(map.d4).toBe("editor");
  });

  test("親 all_members editor + 子 個別 viewer → editor", () => {
    const map = roleMap(
      resolveDirectoryTreeRoles(
        chain,
        [share("d0", "editor", "all_members"), share("d1", "viewer")],
        { isAdmin: false }
      )
    );
    expect(map.d1).toBe("editor");
  });

  test("親 viewer + 子 manager → 子以下は manager、親は viewer", () => {
    const map = roleMap(
      resolveDirectoryTreeRoles(chain, [share("d0", "viewer"), share("d2", "manager")], {
        isAdmin: false
      })
    );
    expect(map.d0).toBe("viewer");
    expect(map.d1).toBe("viewer");
    expect(map.d2).toBe("manager");
    expect(map.d4).toBe("manager");
  });

  test("同じフォルダへの個別と全員の共有は最大を採る", () => {
    const map = roleMap(
      resolveDirectoryTreeRoles(
        chain,
        [share("d0", "viewer", "all_members"), share("d0", "manager")],
        { isAdmin: false }
      )
    );
    expect(map.d0).toBe("manager");
  });

  test("部分ツリー: 親が見えず子だけ共有されたとき、親は出ず path は自フォルダ名から始まる", () => {
    const result = resolveDirectoryTreeRoles(chain, [share("d2", "viewer")], { isAdmin: false });
    expect(result.map((r) => r.id)).toEqual(["d2", "d3", "d4"]);
    expect(result[0]?.path).toBe("d2");
    expect(result[2]?.path).toBe("d2/d3/d4");
  });

  test("共有が無ければ空", () => {
    expect(resolveDirectoryTreeRoles(chain, [], { isAdmin: false })).toEqual([]);
  });

  test("入力が深さ順でなくても結果は親→子の順", () => {
    const shuffled = [chain[3], chain[0], chain[4], chain[2], chain[1]] as DirectoryRow[];
    const result = resolveDirectoryTreeRoles(shuffled, [share("d0", "viewer")], { isAdmin: false });
    expect(result.map((r) => r.id)).toEqual(["d0", "d1", "d2", "d3", "d4"]);
  });

  test("不正なロール値の共有は無視する", () => {
    expect(resolveDirectoryTreeRoles(chain, [share("d0", "owner")], { isAdmin: false })).toEqual(
      []
    );
  });

  test("isAdmin は共有なしでも全フォルダ manager", () => {
    const result = resolveDirectoryTreeRoles(chain, [], { isAdmin: true });
    expect(result).toHaveLength(5);
    expect(result.every((r) => r.role === "manager")).toBe(true);
    expect(result[1]?.path).toBe("d0/d1");
  });
});
