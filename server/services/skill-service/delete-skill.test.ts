import { describe, expect, test } from "bun:test";
import { notFound, ok, upstream } from "@/server/lib/result";
import { deleteSkill } from "./delete-skill";

const skill = { id: "s1", name: "one", directoryId: "d1" };
const dir = { id: "d1", path: "/d1", role: "editor" };

function build(opts: { requireOk?: boolean; deleteFails?: boolean; bucketThrows?: boolean }) {
  const calls: string[] = [];
  const deps = {
    skills: {
      findByName: async () => ok(skill as never),
      deleteById: async () => {
        calls.push("deleteById");
        return opts.deleteFails ? upstream("失敗") : ok(true);
      }
    },
    versions: { listR2KeysBySkillId: async () => ok(["k1", "k2"]) },
    bucket: {
      delete: async (keys: string | string[]) => {
        calls.push(`bucket:${JSON.stringify(keys)}`);
        if (opts.bucketThrows) throw new Error("x");
      }
    },
    permissions: {
      listAccessibleDirectories: async () => ok([dir as never]),
      effectiveDirectoryRole: async () => ok("editor" as const),
      requireSkillRole: async () =>
        opts.requireOk === false ? notFound("フォルダが見つかりません") : ok("editor" as const)
    }
  };
  return { deps, calls };
}

describe("deleteSkill", () => {
  test("DB を消してから R2 を消す", async () => {
    const { deps, calls } = build({});
    expect(await deleteSkill(deps as never, "a@example.com", "one")).toEqual({
      ok: true,
      value: undefined
    });
    expect(calls).toEqual(["deleteById", 'bucket:["k1","k2"]']);
  });

  test("DB の削除に失敗したら R2 を消さない", async () => {
    const { deps, calls } = build({ deleteFails: true });
    expect((await deleteSkill(deps as never, "a@example.com", "one")).ok).toBe(false);
    expect(calls).toEqual(["deleteById"]);
  });

  test("R2 の削除に失敗しても成功を返す", async () => {
    const { deps } = build({ bucketThrows: true });
    expect((await deleteSkill(deps as never, "a@example.com", "one")).ok).toBe(true);
  });

  test("権限が無ければ消さない", async () => {
    const { deps, calls } = build({ requireOk: false });
    expect((await deleteSkill(deps as never, "a@example.com", "one")).ok).toBe(false);
    expect(calls).toEqual([]);
  });
});
