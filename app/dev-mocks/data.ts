import type { DirectoryItem, DirectorySharesResponse } from "@/shared/schemas/directories";
import type { InviteItem, MemberView } from "@/shared/schemas/members";
import type { SkillDetailResponse, SkillSummary } from "@/shared/schemas/skills";

// 開発用の架空データ。作者も架空の名前。
const MB = 1024 * 1024;

export const mockSkills: SkillSummary[] = [
  {
    name: "minutes-summary",
    title: "議事録まとめ",
    description: "会議の文字起こしから、決まったこと・宿題・期限を表にまとめる。",
    latestVersion: 3,
    updatedAt: "2026-11-10T09:00:00.000Z",
    author: "suzuki@example.com",
    sizeBytes: 3 * 1024,
    claudeCodeOnly: false,
    directoryId: "dir-mock-default",
    directoryPath: "全体",
    directoryRole: "manager"
  },
  {
    name: "proposal-review",
    title: "提案書の見直し",
    description: "提案書を顧客の立場で読み、わかりにくい所と足りない数字を指摘する。",
    latestVersion: 5,
    updatedAt: "2026-11-08T09:00:00.000Z",
    author: "kimura@example.com",
    sizeBytes: 5 * 1024,
    claudeCodeOnly: false,
    directoryId: "dir-mock-default",
    directoryPath: "全体",
    directoryRole: "manager"
  },
  {
    name: "quote-pdf",
    title: "見積書PDF",
    description: "品目と金額を伝えると、会社の書式の見積書を1枚のPDFで作る。",
    latestVersion: 2,
    updatedAt: "2026-11-02T09:00:00.000Z",
    author: "suzuki@example.com",
    sizeBytes: 40 * 1024,
    claudeCodeOnly: false,
    directoryId: "dir-mock-default",
    directoryPath: "全体",
    directoryRole: "manager"
  },
  {
    name: "hearing-prep",
    title: "ヒアリング準備",
    description: "訪問先の会社名から、事前に聞くことの一覧と仮説を作る。",
    latestVersion: 1,
    updatedAt: "2026-10-30T09:00:00.000Z",
    author: "tanaka@example.com",
    sizeBytes: 2 * 1024,
    claudeCodeOnly: false,
    directoryId: "dir-mock-default",
    directoryPath: "全体",
    directoryRole: "manager"
  },
  {
    name: "work-inventory",
    title: "業務の棚卸し",
    description: "社員へのアンケート結果から、AIで楽にできそうな仕事を洗い出す。",
    latestVersion: 4,
    updatedAt: "2026-10-27T09:00:00.000Z",
    author: "kimura@example.com",
    sizeBytes: 6 * 1024,
    claudeCodeOnly: false,
    directoryId: "dir-mock-default",
    directoryPath: "全体",
    directoryRole: "manager"
  },
  {
    name: "weekly-report",
    title: "週次報告",
    description: "1週間のメモから、顧客向けの週次報告メールの下書きを作る。",
    latestVersion: 2,
    updatedAt: "2026-10-21T09:00:00.000Z",
    author: "tanaka@example.com",
    sizeBytes: 2 * 1024,
    claudeCodeOnly: false,
    directoryId: "dir-mock-default",
    directoryPath: "全体",
    directoryRole: "manager"
  },
  {
    name: "video-subtitles",
    title: "動画の字幕入れ",
    description: "動画の話し声から字幕を作り、動画に焼き込む。",
    latestVersion: 1,
    updatedAt: "2026-10-15T09:00:00.000Z",
    author: "kimura@example.com",
    sizeBytes: 95 * MB,
    claudeCodeOnly: true,
    directoryId: "dir-mock-default",
    directoryPath: "全体",
    directoryRole: "manager"
  }
];

const textBodies: Record<string, string> = {
  "SKILL.md": "# 手順\n\n1. 内容を読む\n2. 要点をまとめる\n3. 書式に合わせて出す\n",
  "template.md": "# {題名}\n\n## 要約\n\n## 本文\n"
};

type MockFile = SkillDetailResponse["files"][number];

/** 大規模スキル（proposal-review）用の偽のファイル一式。 */
const largeSkillFiles: MockFile[] = (() => {
  const text = (path: string, sizeBytes: number): MockFile => ({ path, sizeBytes, isText: true });
  const size = (i: number) => 200 + ((i * 937) % 7800);
  const files: MockFile[] = [text("SKILL.md", 600), text("README.md", 1200)];
  const refs = [
    "guide-intro.md",
    "checklist.md",
    "missing-note.md",
    "tone-guide.md",
    "numbers-guide.md",
    "customer-view.md",
    "summary-rules.md",
    "wording-examples.md",
    "faq.md",
    "glossary.md",
    "quarterly-review-guideline-for-long-running-customer-projects.md"
  ];
  refs.forEach((n, i) => {
    files.push(text(`references/${n}`, size(i)));
  });
  files.push(text("references/notes.md", 300));
  for (let n = 1; n <= 20; n++) {
    files.push(text(`shared/cases/case-${String(n).padStart(2, "0")}.md`, size(n + 20)));
  }
  for (let n = 1; n <= 6; n++) {
    files.push(text(`shared/frames/frame-${n}.md`, size(n + 50)));
  }
  for (const n of ["report-template.md", "comment-template.md", "summary-template.md"]) {
    files.push(text(`templates/${n}`, 400));
  }
  files.push({ path: "assets/overview-diagram.png", sizeBytes: 8 * 1024, isText: false });
  return files;
})();

/** 詳細の偽の応答。 */
export function mockDetail(name: string): SkillDetailResponse | null {
  const skill = mockSkills.find((s) => s.name === name);
  if (!skill) return null;
  const files =
    skill.name === "proposal-review"
      ? largeSkillFiles
      : skill.claudeCodeOnly
        ? [
            { path: "SKILL.md", sizeBytes: 600, isText: true },
            { path: "assets/intro.mp4", sizeBytes: skill.sizeBytes - 600, isText: false }
          ]
        : [
            { path: "SKILL.md", sizeBytes: 600, isText: true },
            { path: "template.md", sizeBytes: 200, isText: true }
          ];
  const versions = Array.from({ length: skill.latestVersion }, (_, i) => ({
    version: skill.latestVersion - i,
    note: i === 0 ? "最新の内容に更新" : null,
    publishedBy: skill.author,
    createdAt: skill.updatedAt,
    fingerprint: `fp-${skill.name}-${skill.latestVersion - i}`,
    sizeBytes: skill.sizeBytes,
    fileCount: files.length
  }));
  return { skill, files, versions };
}

/** ファイルのプレビュー本文。 */
export function mockFileBody(path: string): string | null {
  const fixed = textBodies[path];
  if (fixed !== undefined) return fixed;
  if (path === "references/missing-note.md") return null;
  const isLargeText = largeSkillFiles.some((f) => f.path === path && f.isText);
  if (!isLargeText) return null;
  const name = path.split("/").pop() ?? path;
  return `# ${name}\n\nこのファイルは画面確認用の見本です。\n\n- 内容を読んで要点を整理します\n- 気になる点を書き出します\n- 最後に結果をまとめます\n`;
}

export const mockMe = { email: "sato@example.com", isMember: true, role: "admin" as const };

/** 開発用の架空のメンバー。 */
export const mockMembers: MemberView[] = [
  {
    email: "sato@example.com",
    joinedAt: "2026-11-01T00:00:00.000Z",
    isOwner: true,
    role: "admin",
    isMe: true
  },
  {
    email: "suzuki@example.com",
    joinedAt: "2026-11-05T00:00:00.000Z",
    isOwner: false,
    role: "member",
    isMe: false
  },
  {
    email: "tanaka@example.com",
    joinedAt: "2026-11-08T00:00:00.000Z",
    isOwner: false,
    role: "member",
    isMe: false
  }
];

/** 開発用の架空の招待リンク。 */
export const mockInvites: InviteItem[] = [
  {
    id: "iv-mock-1",
    createdAt: "2026-11-09T00:00:00.000Z",
    expiresAt: "2026-11-16T00:00:00.000Z"
  }
];

/** 開発用の架空のフォルダ。 */
export const mockDirectories: DirectoryItem[] = [
  {
    id: "dir-mock-default",
    name: "全体",
    description: "",
    parentId: null,
    depth: 0,
    isDefault: true,
    path: "全体",
    role: "manager",
    skillCount: mockSkills.length
  },
  {
    id: "dir-mock-sales",
    name: "営業",
    description: "",
    parentId: "dir-mock-default",
    depth: 1,
    isDefault: false,
    path: "全体/営業",
    role: "manager",
    skillCount: 0
  }
];

/** 開発用の架空の共有。フォルダごとに直接の共有と引き継ぎを返す。 */
export const mockShares: Record<string, DirectorySharesResponse> = {
  "dir-mock-default": {
    direct: [
      {
        id: "share-mock-all",
        directoryId: "dir-mock-default",
        principalType: "all_members",
        principalId: "*",
        role: "viewer",
        createdAt: "2026-11-01T00:00:00.000Z",
        updatedAt: "2026-11-01T00:00:00.000Z"
      }
    ],
    inherited: []
  },
  "dir-mock-sales": {
    direct: [
      {
        id: "share-mock-suzuki",
        directoryId: "dir-mock-sales",
        principalType: "member",
        principalId: "suzuki@example.com",
        role: "editor",
        createdAt: "2026-11-02T00:00:00.000Z",
        updatedAt: "2026-11-02T00:00:00.000Z"
      }
    ],
    inherited: [
      {
        sourceDirectoryId: "dir-mock-default",
        sourceDirectoryName: "全体",
        sourceDirectoryPath: "全体",
        principalType: "all_members",
        principalId: "*",
        role: "viewer"
      }
    ]
  }
};
