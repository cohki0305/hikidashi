import { copyObject, presignPut, type R2S3Config } from "@/server/lib/r2/presign";
import { conflict, invalid, notFound, ok, type Result, upstream } from "@/server/lib/result";
import { r2RangeSource } from "@/server/lib/zip";
import { inspectSkillZip } from "@/server/lib/zip/inspect-skill";
import type { SkillFileRepository } from "@/server/repositories/skill-file-repository";
import type { SkillRepository } from "@/server/repositories/skill-repository";
import type { SkillVersionRepository } from "@/server/repositories/skill-version-repository";
import type { UploadRepository, UploadRow } from "@/server/repositories/upload-repository";
import type { PermissionService } from "@/server/services/permission-service";
import {
  type FinishPublishResult,
  MAX_UPLOAD_BYTES,
  type PublishTicket
} from "@/shared/schemas/mcp";
import {
  authorizeOverwrite,
  buildStatements,
  resolveBeginTarget,
  resolveNewSkillDirectory
} from "./statements";

/** アップロード先の署名の有効期限（30 分）。 */
const UPLOAD_TTL_SECONDS = 1800;
/** 期限切れの受け皿を片付ける件数の上限。 */
const CLEANUP_LIMIT = 100;
/** 同時公開で UNIQUE 違反になったときの文言。 */
const CONFLICT_MESSAGE = "同時に公開されました。もう一度公開してください。";
/** 受け皿が使えないとき・S3 の設定が無いときの文言。 */
const EXPIRED_MESSAGE = "受け皿の期限が切れました。もう一度 begin_publish からやり直してください";
const MISSING_CONFIG_MESSAGE = "R2 の S3 の設定が足りません";

type FetchLike = (request: Request) => Promise<Response>;

export type PublishServiceDeps = {
  skills: SkillRepository;
  versions: SkillVersionRepository;
  files: SkillFileRepository;
  uploads: UploadRepository;
  permissions: Pick<
    PermissionService,
    "listWritableDirectories" | "requireDirectoryRole" | "requireSkillRole"
  >;
  bucket: R2Bucket;
  s3?: R2S3Config;
  fetchImpl?: FetchLike;
  now?: () => Date;
};

/** 公開の受け皿づくり・zip の検査・版の登録・期限切れの掃除。 */
export class PublishService {
  constructor(private readonly deps: PublishServiceDeps) {}

  /** 受け皿を作り、アップロード用の署名付き URL を返す。 */
  async begin(
    email: string,
    sizeBytes: number,
    directoryId?: string
  ): Promise<Result<PublishTicket>> {
    const config = this.deps.s3;
    if (config === undefined) return invalid(MISSING_CONFIG_MESSAGE, { missingConfig: true });

    if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > MAX_UPLOAD_BYTES)
      return invalid("zip のサイズは 1 バイトから 200MB までです");

    // 署名付き URL を出す前に書き込み権限を確かめる（閲覧のみの人に置き場を渡さない）。
    const target = await resolveBeginTarget(this.deps.permissions, email, directoryId);
    if (!target.ok) return target;

    const uploadId = crypto.randomUUID();
    const r2Key = `uploads/${uploadId}.zip`;
    const createdAt = (this.deps.now ?? (() => new Date()))().toISOString();
    const expiresAt = new Date(
      new Date(createdAt).getTime() + UPLOAD_TTL_SECONDS * 1000
    ).toISOString();

    let uploadUrl: string;
    try {
      uploadUrl = await presignPut(config, r2Key, sizeBytes, UPLOAD_TTL_SECONDS);
    } catch {
      return upstream("アップロード用の URL を作れませんでした");
    }

    const inserted = await this.deps.uploads.insertPending({
      id: uploadId,
      r2Key,
      createdBy: email,
      expiresAt,
      createdAt,
      targetDirectoryId: target.value
    });
    if (!inserted.ok) return inserted;

    return ok({ uploadId, uploadUrl, expiresAt, maxBytes: MAX_UPLOAD_BYTES });
  }

  /** アップロードされた zip を検査し、新しい版として登録する。 */
  async finish(
    email: string,
    uploadId: string,
    note?: string,
    directoryId?: string
  ): Promise<Result<FinishPublishResult>> {
    const config = this.deps.s3;
    if (config === undefined) return invalid(MISSING_CONFIG_MESSAGE, { missingConfig: true });

    const now = this.deps.now ?? (() => new Date());
    const uploadResult = await this.deps.uploads.findById(uploadId);
    if (!uploadResult.ok) return uploadResult;
    const upload = uploadResult.value;
    if (upload === null || upload.createdBy !== email)
      return notFound("この受け皿は見つかりません");
    if (upload.status !== "pending" || Date.parse(upload.expiresAt) <= now().getTime())
      return invalid(EXPIRED_MESSAGE);

    const head = await this.head(upload);
    if (!head.ok) return head;
    if (head.value === null) return invalid("zip がまだ届いていません");
    if (head.value > MAX_UPLOAD_BYTES) return invalid("zip が大きすぎます（200MB まで）");

    const versionId = crypto.randomUUID();
    const versionKey = `versions/${versionId}.zip`;
    const copied = await copyObject(config, upload.r2Key, versionKey, this.deps.fetchImpl ?? fetch);
    if (!copied.ok) return copied;
    const result = await this.registerCopy({
      email,
      upload,
      versionId,
      versionKey,
      date: now(),
      note,
      directoryId
    });
    if (!result.ok || result.value.status === "unchanged") await this.deleteObject(versionKey);
    return result;
  }

  private async registerCopy(input: {
    email: string;
    upload: UploadRow;
    versionId: string;
    versionKey: string;
    date: Date;
    note?: string;
    directoryId?: string;
  }): Promise<Result<FinishPublishResult>> {
    const { email, upload, versionId, versionKey, date, note } = input;
    const source = await r2RangeSource(this.deps.bucket, versionKey);
    if (!source.ok) return source;
    if (source.value.size > MAX_UPLOAD_BYTES) return invalid("zip が大きすぎます（200MB まで）");
    const inspected = await inspectSkillZip(source.value);
    if (!inspected.ok) return inspected;
    const skill = inspected.value;

    const skillResult = await this.deps.skills.findByName(skill.name);
    if (!skillResult.ok) return skillResult;
    const existing = skillResult.value;

    // 公開の直前に最新の権限で確かめ直す（begin 後の共有解除・降格・フォルダ削除に備える）。
    let targetDirectory: string;
    if (existing === null) {
      const resolved = await resolveNewSkillDirectory(
        this.deps.permissions,
        email,
        input.directoryId ?? upload.targetDirectoryId
      );
      if (!resolved.ok) return resolved;
      targetDirectory = resolved.value;
    } else {
      const allowed = await authorizeOverwrite(
        this.deps.permissions,
        email,
        existing,
        input.directoryId ?? upload.targetDirectoryId ?? undefined
      );
      if (!allowed.ok) return allowed;
      targetDirectory = existing.directoryId;
    }

    const latestResult =
      existing === null
        ? ok(null)
        : await this.deps.versions.findBySkillIdAndVersion(existing.id, existing.latestVersion);
    if (!latestResult.ok) return latestResult;
    const latest = latestResult.value;

    if (latest !== null && latest.fingerprint === skill.fingerprint) {
      return this.unchanged(upload.id, upload.r2Key, skill.name, latest.version, targetDirectory);
    }

    const skillId = existing?.id ?? crypto.randomUUID();
    const version = (existing?.latestVersion ?? 0) + 1;
    const createdAt = date.toISOString();

    const statements = buildStatements(this.deps, {
      skillId,
      versionId,
      version,
      versionKey,
      createdAt,
      publishedBy: email,
      note: note ?? null,
      directoryId: targetDirectory,
      existing,
      skill
    });
    // 受け皿を used にする文も同じ batch に入れ、版の記録とまとめて成功・失敗させる。
    // 同時に公開されたときは skills.name か (skill_id, version) の一意制約で片方だけが通る。
    // 版の zip のキーは版 ID を含むので、負けた側が消すのは自分のコピーだけ。
    statements.push(this.deps.uploads.markUsedStatement(upload.id));
    const committed = await this.deps.uploads.commit(statements);
    if (!committed.ok) {
      return committed.details?.unique === true ? conflict(CONFLICT_MESSAGE) : committed;
    }

    await this.deleteObject(upload.r2Key);
    return ok({
      status: "published",
      name: skill.name,
      version,
      fingerprint: skill.fingerprint,
      fileCount: skill.fileCount,
      sizeBytes: skill.sizeBytes,
      directoryId: targetDirectory
    });
  }

  /** 期限切れの受け皿を最大 100 件片付ける。 */
  async cleanupExpired(now: Date): Promise<{ expired: number }> {
    const nowIso = now.toISOString();
    const expiredResult = await this.deps.uploads.listExpiredPending(nowIso, CLEANUP_LIMIT);
    if (!expiredResult.ok) return { expired: 0 };

    let expired = 0;
    for (const upload of expiredResult.value) {
      try {
        await this.deps.bucket.delete(upload.r2Key);
      } catch {
        continue;
      }
      const marked = await this.deps.uploads.markExpired(upload.id);
      if (!marked.ok || !marked.value) continue;
      expired += 1;
    }
    return { expired };
  }

  private async unchanged(
    uploadId: string,
    r2Key: string,
    name: string,
    version: number,
    directoryId: string
  ): Promise<Result<FinishPublishResult>> {
    const marked = await this.deps.uploads.markUsedIfPending(uploadId);
    if (!marked.ok) return marked;
    if (!marked.value) return invalid(EXPIRED_MESSAGE);
    await this.deleteObject(r2Key);
    return ok({ status: "unchanged", name, version, directoryId });
  }
  private async head(upload: UploadRow): Promise<Result<number | null>> {
    try {
      const object = await this.deps.bucket.head(upload.r2Key);
      return ok(object === null ? null : object.size);
    } catch {
      return upstream("zip を確かめられませんでした");
    }
  }
  private async deleteObject(key: string): Promise<void> {
    try {
      await this.deps.bucket.delete(key);
    } catch {
      return;
    }
  }
}
