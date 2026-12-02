import { describe, expect, test } from "bun:test";
import type { DirectorySharesResponse } from "@/shared/schemas/directories";
import {
  displayName,
  inheritedLabel,
  MY_ROLE_BADGE,
  ROLE_DESCRIPTION,
  ROLE_LABEL,
  ROLE_ORDER,
  summarizeAccess
} from "./access-labels";

const direct = (
  principalType: "member" | "all_members",
  principalId: string,
  role: "viewer" | "editor" | "manager"
) => ({
  id: `s_${principalId}`,
  directoryId: "d1",
  principalType,
  principalId,
  role,
  createdAt: "",
  updatedAt: ""
});
const inherited = (
  principalType: "member" | "all_members",
  principalId: string,
  role: "viewer" | "editor" | "manager",
  name = "親"
) => ({
  sourceDirectoryId: "p1",
  sourceDirectoryName: name,
  sourceDirectoryPath: name,
  principalType,
  principalId,
  role
});

describe("ラベル", () => {
  test("全ロールに設計どおりの文言がある", () => {
    expect(ROLE_ORDER).toEqual(["viewer", "editor", "manager"]);
    expect(ROLE_LABEL).toEqual({
      viewer: "見るだけ",
      editor: "公開もできる",
      manager: "管理できる"
    });
    expect(ROLE_DESCRIPTION).toEqual({
      viewer: "スキルを見て、手元に入れられます",
      editor: "このフォルダにスキルを公開できます",
      manager: "共有や名前の変更もできます"
    });
    expect(MY_ROLE_BADGE).toEqual({
      viewer: "あなたは見るだけです",
      editor: "あなたは公開もできます",
      manager: "あなたは管理できます"
    });
  });
  test("displayName は @ の前", () => {
    expect(displayName("taro@example.com")).toBe("taro");
    expect(displayName("plain")).toBe("plain");
  });
  test("inheritedLabel", () => {
    expect(inheritedLabel("営業")).toBe("営業から引き継ぎ");
    expect(inheritedLabel("")).toBe("上のフォルダから引き継ぎ");
    expect(inheritedLabel(null)).toBe("上のフォルダから引き継ぎ");
  });
});

describe("summarizeAccess", () => {
  test("空", () => {
    expect(summarizeAccess({ direct: [], inherited: [] })).toEqual({
      memberEmails: [],
      teamRole: null,
      teamInheritedFrom: null
    });
  });
  test("member を重複なく集める", () => {
    const s: DirectorySharesResponse = {
      direct: [direct("member", "a@example.com", "viewer")],
      inherited: [
        inherited("member", "a@example.com", "editor"),
        inherited("member", "b@example.com", "viewer")
      ]
    };
    expect(summarizeAccess(s).memberEmails).toEqual(["a@example.com", "b@example.com"]);
  });
  test("チーム全員は直接を優先", () => {
    const s: DirectorySharesResponse = {
      direct: [direct("all_members", "", "viewer")],
      inherited: [inherited("all_members", "", "manager")]
    };
    expect(summarizeAccess(s)).toMatchObject({ teamRole: "viewer", teamInheritedFrom: null });
  });
  test("直接が無ければ引き継ぎの最強ロール", () => {
    const s: DirectorySharesResponse = {
      direct: [],
      inherited: [
        inherited("all_members", "", "viewer", "甲"),
        inherited("all_members", "", "editor", "乙")
      ]
    };
    expect(summarizeAccess(s)).toMatchObject({ teamRole: "editor", teamInheritedFrom: "乙" });
  });
});
