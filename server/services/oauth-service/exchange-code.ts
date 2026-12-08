import { verifyS256 } from "@/server/lib/oauth/pkce";
import { generateToken, hashToken } from "@/server/lib/oauth/token";
import { invalid, ok, type Result } from "@/server/lib/result";
import type { OAuthServiceDeps, TokenSet } from "./types";

export const ACCESS_TTL_SECONDS = 3600;
export const REFRESH_TTL_MS = 30 * 24 * 60 * 60_000;

/** RFC 6749 のエラーは message にコード（`invalid_grant` など）を入れて返す。 */
export const grantError = () => invalid("invalid_grant");

export type CodeExchangeInput = {
  code: string;
  resource?: string;
  codeVerifier: string;
  clientId: string;
  redirectUri: string;
};

function logError(deps: OAuthServiceDeps, message: string, context: Record<string, unknown>): void {
  if (deps.logError) deps.logError(message, context);
  else console.error(message, context);
}

/**
 * 使い済みのコードがもう一度来たときの後始末。取り消しに失敗しても呼び出し側の応答は変えない。
 * 1 回目がつながりを記録する前に 2 回目が来ると grantId はまだ無く、取り消せない。この隙間は許容する。
 */
async function revokeReused(
  deps: OAuthServiceDeps,
  request: { id: string; usedAt: string | null; grantId: string | null },
  now: string
): Promise<void> {
  // 引き直しても未使用なら、期限切れで引き換えられなかっただけで再使用ではない
  if (request.usedAt === null) return;
  const context = { requestId: request.id, grantId: request.grantId };
  logError(deps, "oauth_code_reused", context);
  if (!request.grantId) return;
  const revoked = await deps.grants.revoke(request.grantId, now);
  if (!revoked.ok) logError(deps, "oauth_code_reuse_revoke_failed", context);
}

/**
 * コードを引き換えて、アクセストークン・refresh・つながりを作る。
 * 失敗はすべて invalid_grant（RFC 6749）。
 * 使い済みのコードがもう一度来たら、1 回目で作ったつながりを取り消す（RFC 6749 §4.1.2）。
 */
export async function exchangeCode(
  deps: OAuthServiceDeps,
  clock: () => Date,
  input: CodeExchangeInput
): Promise<Result<TokenSet>> {
  const now = clock();
  const codeHash = await hashToken(input.code);
  const resource = `${deps.issuer}/mcp`;
  const found = await deps.requests.findByCodeHash(codeHash);
  if (!found.ok) return found;
  const request = found.value;
  // 再使用は、resource・verifier・client_id・戻り先・期限を見る前に取り消す
  if (request && request.usedAt !== null) {
    await revokeReused(deps, request, now.toISOString());
    return grantError();
  }
  if (input.resource !== undefined && input.resource !== resource) return invalid("invalid_target");
  if (!request) return grantError();
  if (
    !request.email ||
    (request.resource !== null && request.resource !== resource) ||
    request.expiresAt <= now.toISOString() ||
    request.clientId !== input.clientId ||
    request.redirectUri !== input.redirectUri ||
    !(await verifyS256(input.codeVerifier, request.codeChallenge))
  )
    return grantError();

  const consumed = await deps.requests.consumeCode(codeHash, clock().toISOString());
  if (!consumed.ok) return consumed;
  if (!consumed.value) {
    // 同時に 2 回来て負けた側。引き直して、記録済みのつながりがあれば取り消す
    const latest = await deps.requests.findByCodeHash(codeHash);
    if (latest.ok && latest.value) await revokeReused(deps, latest.value, now.toISOString());
    else if (!latest.ok) logError(deps, "oauth_code_reuse_check_failed", { requestId: request.id });
    return grantError();
  }
  const refreshToken = generateToken("refresh");
  const grant = await deps.grants.create({
    resource,
    email: request.email,
    clientId: request.clientId,
    refreshTokenHash: await hashToken(refreshToken),
    refreshExpiresAt: new Date(now.getTime() + REFRESH_TTL_MS).toISOString(),
    createdAt: now.toISOString()
  });
  if (!grant.ok) return grant;
  if (!grant.value) return grantError();
  // 記録できないつながりは再使用で取り消せないので、トークンを出さずに終える
  const linked = await deps.requests.setGrantId(request.id, grant.value.id);
  if (!linked.ok) return linked;

  const accessToken = generateToken("access");
  const saved = await deps.accessTokens.create({
    tokenHash: await hashToken(accessToken),
    grantId: grant.value.id,
    expiresAt: new Date(now.getTime() + ACCESS_TTL_SECONDS * 1000).toISOString()
  });
  if (!saved.ok) return saved;

  return ok({ accessToken, refreshToken, expiresIn: ACCESS_TTL_SECONDS });
}
