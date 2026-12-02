import type { SkillDb } from "@/server/db";
import { type AccessVerifier, createAccessVerifier } from "@/server/lib/access/verify-access-jwt";
import { issuerOf } from "@/server/lib/oauth/issuer";
import { type R2S3Config, r2S3ConfigFrom } from "@/server/lib/r2/presign";
import { DirectoryRepository } from "@/server/repositories/directory-repository";
import { DirectoryShareRepository } from "@/server/repositories/directory-share-repository";
import { InviteLinkRepository } from "@/server/repositories/invite-link-repository";
import { MemberRepository } from "@/server/repositories/member-repository";
import { OauthAccessTokenRepository } from "@/server/repositories/oauth-access-token-repository";
import { OauthClientRepository } from "@/server/repositories/oauth-client-repository";
import { OauthGrantRepository } from "@/server/repositories/oauth-grant-repository";
import { OauthRequestRepository } from "@/server/repositories/oauth-request-repository";
import { OauthUsedRefreshTokenRepository } from "@/server/repositories/oauth-used-refresh-token-repository";
import { SkillFileRepository } from "@/server/repositories/skill-file-repository";
import { createSkillDb, SkillRepository } from "@/server/repositories/skill-repository";
import { SkillVersionRepository } from "@/server/repositories/skill-version-repository";
import { UploadRepository } from "@/server/repositories/upload-repository";
import { DirectoryService } from "@/server/services/directory-service";
import { McpService } from "@/server/services/mcp-service";
import { MemberService } from "@/server/services/member-service";
import { OauthService } from "@/server/services/oauth-service";
import { PermissionService } from "@/server/services/permission-service";
import { parseOwnerEmails } from "@/server/services/permission-service/roles";
import { PublishService } from "@/server/services/publish-service";
import { SkillService } from "@/server/services/skill-service";
import { type AppType, createApp } from "./app";

/** Workers の束縛。ASSETS は画面、DB・SKILLS はスキル、ACCESS_* は本人確認に使う。 */
export type BootstrapEnv = {
  ASSETS?: { fetch: (request: Request) => Promise<Response> };
  DB?: D1Database;
  SKILLS?: R2Bucket;
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  APP_ENV?: string;
  DEV_ACCESS_EMAIL?: string;
  CLAUDE_AI_MAX_BYTES?: string;
  /** hikidashi 自身の URL。OAuth と MCP が名乗る issuer になる。 */
  APP_URL?: string;
  /** 常にメンバーとみなす人。カンマ区切り。ここに居る人は外せない。 */
  OWNER_EMAILS?: string;
  R2_ACCOUNT_ID?: string;
  R2_BUCKET_NAME?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
};

/** Access の JWT 検証器を環境から組み立てる。設定が無ければ undefined。 */
export function accessVerifierFromEnv(env: BootstrapEnv): AccessVerifier | undefined {
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return undefined;
  return createAccessVerifier({
    teamDomain: env.ACCESS_TEAM_DOMAIN,
    audience: env.ACCESS_AUD
  });
}

function parseMaxBytes(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}

/** 署名の設定は、欠けていれば undefined にする（各 service が fail closed で断る）。 */
function s3ConfigFromEnv(env: BootstrapEnv): R2S3Config | undefined {
  const config = r2S3ConfigFrom(env);
  return config.ok ? config.value : undefined;
}

/** D1・R2 の束縛からスキル API の service を組み立てる。束縛が無ければ undefined。 */
export function skillServiceFromEnv(
  env: BootstrapEnv,
  permissions?: PermissionService
): SkillService | undefined {
  if (!env.DB || !env.SKILLS) return undefined;
  const db = createSkillDb(env.DB);
  return new SkillService({
    permissions,
    skills: new SkillRepository(db),
    versions: new SkillVersionRepository(db),
    files: new SkillFileRepository(db),
    bucket: env.SKILLS,
    claudeAiMaxBytes: parseMaxBytes(env.CLAUDE_AI_MAX_BYTES),
    s3: s3ConfigFromEnv(env)
  });
}

/** D1・R2 の束縛から公開・掃除の service を組み立てる。束縛が無ければ undefined。 */
export function publishServiceFromEnv(
  env: BootstrapEnv,
  permissions: PermissionService | undefined = permissionServiceFromEnv(env)
): PublishService | undefined {
  if (!env.DB || !env.SKILLS || !permissions) return undefined;
  const db = createSkillDb(env.DB);
  return new PublishService({
    skills: new SkillRepository(db),
    versions: new SkillVersionRepository(db),
    files: new SkillFileRepository(db),
    uploads: new UploadRepository(db),
    permissions,
    bucket: env.SKILLS,
    s3: s3ConfigFromEnv(env)
  });
}

/** 自分の URL として使える値だけを通す。仮の値や壊れた値なら OAuth と MCP を載せない。 */
export function appUrlFromEnv(env: BootstrapEnv): string | undefined {
  const value = env.APP_URL?.trim();
  if (!value || !URL.canParse(value)) return undefined;
  const { protocol } = new URL(value);
  return protocol === "https:" || protocol === "http:" ? value : undefined;
}

/** DB の束縛から OAuth の service を組み立てる。 */
export function oauthServiceFromDb(db: SkillDb, appUrl: string): OauthService {
  return new OauthService({
    db,
    clients: new OauthClientRepository(db),
    requests: new OauthRequestRepository(db),
    grants: new OauthGrantRepository(db),
    accessTokens: new OauthAccessTokenRepository(db),
    usedRefreshTokens: new OauthUsedRefreshTokenRepository(db),
    issuer: issuerOf(appUrl)
  });
}

/** 環境の束縛から OAuth の service を組み立てる。DB か APP_URL が無ければ undefined。 */
export function oauthServiceFromEnv(env: BootstrapEnv): OauthService | undefined {
  const appUrl = appUrlFromEnv(env);
  if (!env.DB || !appUrl) return undefined;
  return oauthServiceFromDb(createSkillDb(env.DB), appUrl);
}

/** OWNER_EMAILS を、小文字にそろえた重複なしの一覧にする。空なら誰も入れない。 */
export function ownerEmailsFromEnv(env: BootstrapEnv): string[] {
  return parseOwnerEmails(env.OWNER_EMAILS);
}

/** DB から権限の service を組み立てる。 */
export function permissionServiceFromDb(
  db: SkillDb,
  ownerEmails: readonly string[]
): PermissionService {
  return new PermissionService({
    directories: new DirectoryRepository(db),
    shares: new DirectoryShareRepository(db),
    members: new MemberRepository(db),
    ownerEmails
  });
}

/** DB の束縛から権限の service を組み立てる。DB が無ければ undefined。 */
export function permissionServiceFromEnv(env: BootstrapEnv): PermissionService | undefined {
  if (!env.DB) return undefined;
  return permissionServiceFromDb(createSkillDb(env.DB), ownerEmailsFromEnv(env));
}

/** DB からディレクトリの service を組み立てる。 */
export function directoryServiceFromDb(
  db: SkillDb,
  permissions: PermissionService
): DirectoryService {
  return new DirectoryService({
    directories: new DirectoryRepository(db),
    shares: new DirectoryShareRepository(db),
    skills: new SkillRepository(db),
    members: new MemberRepository(db),
    permissions
  });
}

/** DB の束縛からディレクトリの service を組み立てる。権限の service が無ければ undefined。 */
export function directoryServiceFromEnv(
  env: BootstrapEnv,
  permissions: PermissionService | undefined
): DirectoryService | undefined {
  if (!env.DB || !permissions) return undefined;
  return directoryServiceFromDb(createSkillDb(env.DB), permissions);
}

/** DB からメンバーの service を組み立てる。 */
export function memberServiceFromDb(
  db: SkillDb,
  ownerEmails: readonly string[],
  appUrl?: string
): MemberService {
  return new MemberService({
    members: new MemberRepository(db),
    inviteLinks: new InviteLinkRepository(db),
    directoryShares: new DirectoryShareRepository(db),
    grants: new OauthGrantRepository(db),
    ownerEmails,
    appUrl
  });
}

/** DB の束縛からメンバーの service を組み立てる。DB が無ければ undefined。 */
export function memberServiceFromEnv(env: BootstrapEnv): MemberService | undefined {
  if (!env.DB) return undefined;
  return memberServiceFromDb(createSkillDb(env.DB), ownerEmailsFromEnv(env), appUrlFromEnv(env));
}

/** スキルと OAuth が揃ったときだけ、MCP の service を組み立てる。 */
export function mcpServiceFromEnv(
  oauth: OauthService | undefined,
  skills: SkillService | undefined,
  publish: PublishService | undefined,
  isMember: (email: string) => Promise<boolean>,
  directories?: DirectoryService
): McpService | undefined {
  if (!oauth || !skills) return undefined;
  return new McpService({
    oauth,
    skills,
    install: skills,
    publish,
    isMember,
    ...(directories === undefined ? {} : { directories })
  });
}

/** 依存を組み立てて Hono アプリを返す。束縛はリクエストごとに渡る。 */
export function bootstrap(
  env: BootstrapEnv,
  _waitUntil?: (promise: Promise<unknown>) => void
): AppType {
  const logError = (message: string, context: Record<string, unknown>) =>
    console.error(message, context);
  // ASSETS は entry/worker.ts が直接使う。ここではアプリの組み立てだけを行う。
  void env.ASSETS;
  const permissions = permissionServiceFromEnv(env);
  const skillService = skillServiceFromEnv(env, permissions);
  const oauthService = oauthServiceFromEnv(env);
  const publishService = publishServiceFromEnv(env, permissions);
  const directoryService = directoryServiceFromEnv(env, permissions);
  const memberService = memberServiceFromEnv(env);
  const isMember = memberService
    ? (email: string) => memberService.isMember(email)
    : async () => false;
  return createApp({
    logError,
    skillService,
    accessVerifier: accessVerifierFromEnv(env),
    oauth: oauthService,
    mcp: mcpServiceFromEnv(oauthService, skillService, publishService, isMember, directoryService),
    isMember,
    getMemberRole: permissions ? (email) => permissions.getMemberRole(email) : async () => null,
    directoryService,
    memberService,
    appUrl: appUrlFromEnv(env)
  });
}
