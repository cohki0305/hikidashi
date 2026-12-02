import { afterEach, describe, expect, mock, test } from "bun:test";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { DirectorySharesResponse } from "@/shared/schemas/directories";
import type { MemberView } from "@/shared/schemas/members";
import { ShareDialog } from "./share-dialog";

afterEach(cleanup);

const members: MemberView[] = [
  {
    email: "a@example.com",
    joinedAt: "2026-01-01T00:00:00.000Z",
    isOwner: true,
    role: "admin",
    isMe: true
  },
  {
    email: "b@example.com",
    joinedAt: "2026-01-02T00:00:00.000Z",
    isOwner: false,
    role: "member",
    isMe: false
  },
  {
    email: "c@example.com",
    joinedAt: "2026-01-03T00:00:00.000Z",
    isOwner: false,
    role: "member",
    isMe: false
  }
];

const share = (
  id: string,
  type: "member" | "all_members",
  principalId: string,
  role: "viewer" | "editor" | "manager"
) => ({
  id,
  directoryId: "d1",
  principalType: type,
  principalId,
  role,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z"
});

const base: DirectorySharesResponse = {
  direct: [share("s1", "member", "b@example.com", "viewer")],
  inherited: [
    {
      sourceDirectoryId: "p",
      sourceDirectoryName: "営業",
      sourceDirectoryPath: "営業",
      principalType: "member",
      principalId: "a@example.com",
      role: "manager"
    }
  ]
};

function setup(
  shares: DirectorySharesResponse = base,
  error: string | null = null,
  currentEmail?: string
) {
  const h = {
    onAddMember: mock((_email: string, _role: string) => {}),
    onChangeRole: mock((_id: string, _role: string) => {}),
    onRemove: mock((_id: string) => {}),
    onCreateAllMembers: mock((_role: string) => {}),
    onClose: mock(() => {})
  };
  render(
    <ShareDialog
      directoryName="提案"
      directoryPath="営業 ＞ 提案"
      currentEmail={currentEmail}
      shares={shares}
      members={members}
      error={error}
      {...h}
    />
  );
  return h;
}

function pick(trigger: string, item: string) {
  fireEvent.click(screen.getByRole("button", { name: trigger }));
  fireEvent.click(screen.getByRole("menuitemradio", { name: new RegExp(item) }));
}

const allShare = (role: "viewer" | "editor" | "manager") => ({
  ...base,
  direct: [...base.direct, share("s2", "all_members", "", role)]
});
const inheritedAll = {
  direct: [],
  inherited: [
    {
      sourceDirectoryId: "dir-mock-default",
      sourceDirectoryName: "全体",
      sourceDirectoryPath: "全体",
      principalType: "all_members" as const,
      principalId: "*",
      role: "viewer" as const
    }
  ]
};

describe("ShareDialog", () => {
  test("メール入力は app-input でインラインの枠線を持たない", () => {
    setup();
    const input = screen.getByLabelText("メールアドレス") as HTMLInputElement;
    expect(input.className).toContain("app-input");
    expect(input.style.border).toBe("");
  });

  test("見出しで名前と場所を出し、開いたら入力欄にフォーカスが入る", () => {
    setup();
    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-labelledby")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "「提案」を共有" })).toBeTruthy();
    expect(
      screen.getByText(/営業 ＞ 提案 ・ 中のフォルダにも同じ設定が引き継がれます/)
    ).toBeTruthy();
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).toBe(screen.getByLabelText("メールアドレス"));
  });

  test("Esc で閉じる", () => {
    const h = setup();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(h.onClose).toHaveBeenCalled();
  });

  test("閉じる・完了のどちらでも閉じられる", () => {
    const h = setup();
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    fireEvent.click(screen.getByRole("button", { name: "完了" }));
    expect(h.onClose).toHaveBeenCalledTimes(2);
  });

  test("引き継ぎ行は読み取り専用でバッジが出て、操作部品がない", () => {
    setup();
    const row = screen.getByText("a@example.com").closest("li") as HTMLElement;
    expect(within(row).getByText("営業から引き継ぎ")).toBeTruthy();
    expect(within(row).queryByRole("button")).toBeNull();
  });

  test("引き継ぎ元の名前が空なら「上のフォルダから引き継ぎ」", () => {
    setup({
      direct: [],
      inherited: [{ ...base.inherited[0], sourceDirectoryName: "" } as never]
    });
    expect(screen.getByText("上のフォルダから引き継ぎ")).toBeTruthy();
  });

  test("自分の行は権限を文字だけで出す", () => {
    setup(base, null, "a@example.com");
    const row = screen.getByText("a@example.com").closest("li") as HTMLElement;
    expect(within(row).getByText("管理できる")).toBeTruthy();
    expect(within(row).queryByRole("button")).toBeNull();
  });

  test("直接共有の行で権限変更と外すができる", () => {
    const h = setup();
    pick("b@example.comの権限", "公開もできる");
    expect(h.onChangeRole).toHaveBeenCalledWith("s1", "editor");
    fireEvent.click(screen.getByRole("button", { name: "b@example.comの権限" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "この人を外す" }));
    expect(h.onRemove).toHaveBeenCalledWith("s1");
  });

  test("候補内のメールは onAddMember、空なら押せない", () => {
    const h = setup();
    const options = Array.from(document.querySelectorAll("datalist option")).map((o) =>
      o.getAttribute("value")
    );
    expect(options).toEqual(["c@example.com"]);
    const add = screen.getByRole("button", { name: "追加" }) as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("メールアドレス"), {
      target: { value: "c@example.com" }
    });
    pick("追加する人のできること", "管理できる");
    fireEvent.click(add);
    expect(h.onAddMember).toHaveBeenCalledWith("c@example.com", "manager");
  });

  test("候補外のメールは送らずに案内を出す", () => {
    const h = setup();
    fireEvent.change(screen.getByLabelText("メールアドレス"), {
      target: { value: "z@example.com" }
    });
    fireEvent.click(screen.getByRole("button", { name: "追加" }));
    expect(h.onAddMember).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe(
      "この人はまだチームに入っていません。先に「メンバー」から招待してください。"
    );
  });

  test("もう使える人には案内を出す", () => {
    const h = setup();
    fireEvent.change(screen.getByLabelText("メールアドレス"), {
      target: { value: "b@example.com" }
    });
    fireEvent.click(screen.getByRole("button", { name: "追加" }));
    expect(h.onAddMember).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe("この人はもう使えます");
  });

  test("チーム全員: 設定なしから作成できる", () => {
    const h = setup();
    fireEvent.click(screen.getByRole("button", { name: "チーム全体の公開範囲" }));
    expect(
      screen.getByRole("menuitemradio", { name: /共有した人だけ/ }).getAttribute("aria-checked")
    ).toBe("true");
    fireEvent.click(screen.getByRole("menuitemradio", { name: /公開もできる/ }));
    expect(h.onCreateAllMembers).toHaveBeenCalledWith("editor");
  });

  test("チーム全員: 直接設定ありなら変更と解除ができる", () => {
    const h = setup(allShare("viewer"));
    pick("チーム全体の公開範囲", "管理できる");
    expect(h.onChangeRole).toHaveBeenCalledWith("s2", "manager");
    pick("チーム全体の公開範囲", "共有した人だけ");
    expect(h.onRemove).toHaveBeenCalledWith("s2");
  });

  test("チーム全員: 引き継ぎのみなら説明が出て「共有した人だけ」は選べない", () => {
    const h = setup(inheritedAll);
    expect(screen.getByText(/全体から引き継ぎ/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "チーム全体の公開範囲" }));
    expect(screen.queryByRole("menuitemradio", { name: /共有した人だけ/ })).toBeNull();
    fireEvent.click(screen.getByRole("menuitemradio", { name: /公開もできる/ }));
    expect(h.onCreateAllMembers).toHaveBeenCalledWith("editor");
  });

  test("チーム全員: 引き継ぎと直接設定の両方があれば解除できる", () => {
    const h = setup({ ...inheritedAll, direct: [share("s2", "all_members", "", "editor")] });
    pick("チーム全体の公開範囲", "共有した人だけ");
    expect(h.onRemove).toHaveBeenCalledWith("s2");
  });

  test("エラーを alert で表示する", () => {
    setup(base, "権限がありません");
    expect(screen.getByRole("alert").textContent).toContain("権限がありません");
  });

  test("読み込み中は灰色バーと閉じるボタンだけを出し、閉じられる", () => {
    const onClose = mock(() => {});
    render(
      <ShareDialog
        directoryName="提案"
        shares={undefined}
        loading={true}
        members={members}
        onAddMember={() => {}}
        onChangeRole={() => {}}
        onRemove={() => {}}
        onCreateAllMembers={() => {}}
        onClose={onClose}
      />
    );
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByText("「提案」を共有")).toBeTruthy();
    expect(document.querySelectorAll('[aria-busy="true"]').length).toBe(1);
    expect(screen.getAllByText("共有設定を読み込んでいます").length).toBe(1);
    expect(document.querySelectorAll(".share-skeleton-row").length).toBe(3);
    expect(screen.queryByText("共有設定を読み込んでいます…")).toBeNull();
    expect(screen.queryByLabelText("メールアドレス")).toBeNull();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  test("読み込みに失敗したときは alert を出し、閉じられる", () => {
    const onClose = mock(() => {});
    render(
      <ShareDialog
        directoryName="提案"
        shares={undefined}
        loadError="共有設定を読み込めませんでした"
        members={members}
        onAddMember={() => {}}
        onChangeRole={() => {}}
        onRemove={() => {}}
        onCreateAllMembers={() => {}}
        onClose={onClose}
      />
    );
    expect(screen.getByRole("alert").textContent).toContain("共有設定を読み込めませんでした");
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(onClose).toHaveBeenCalled();
  });
});
