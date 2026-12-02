import {
  mockDetail,
  mockDirectories,
  mockFileBody,
  mockInvites,
  mockMe,
  mockMembers,
  mockShares,
  mockSkills
} from "./data";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" }
  });
}

/** 開発用の偽の fetch。本物のサーバーを呼ばずに画面を確かめるために使う。 */
export const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(typeof input === "string" ? input : String(input), "http://localhost");
  const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  const method = init?.method ?? "GET";
  if (parts[0] !== "api") return json({ error: "not_found" }, 404);

  if (parts[1] === "me" && parts.length === 2) return json(mockMe);

  if (parts[1] === "members" && parts.length === 2 && method === "GET") {
    return json({ members: mockMembers });
  }

  if (parts[1] === "directories") {
    if (parts.length === 2) {
      if (method === "GET") return json({ directories: mockDirectories });
      if (method === "POST") return json({ id: "dir-mock-new" }, 201);
    }
    const id = parts[2] ?? "";
    if (parts.length === 3) {
      if (method === "PATCH") return json({ id });
      if (method === "DELETE") return new Response(null, { status: 204 });
    }
    if (parts[3] === "shares") {
      if (parts.length === 4 && method === "GET") {
        const shares = mockShares[id];
        return shares ? json(shares) : json({ error: "not_found" }, 404);
      }
      if (parts.length === 4 && method === "POST") return json({ id: "share-mock-new" }, 201);
      if (parts.length === 5 && method === "PATCH") return json({ id: parts[4] ?? "" });
      if (parts.length === 5 && method === "DELETE") return new Response(null, { status: 204 });
    }
  }

  if (parts[1] === "members" && parts.length === 3 && method === "PATCH") {
    return json({ email: parts[2] ?? "" });
  }

  if (parts[1] === "skills" && parts.length === 3 && method === "PATCH") {
    return json({ name: parts[2] ?? "" });
  }

  if (parts[1] === "skills" && parts.length === 3 && method === "DELETE") {
    return mockDetail(parts[2] ?? "")
      ? new Response(null, { status: 204 })
      : json({ error: "not_found" }, 404);
  }

  if (parts[1] === "members" && parts.length === 3 && method === "DELETE") {
    return new Response(null, { status: 204 });
  }

  if (
    parts[1] === "invites" &&
    parts.length === 3 &&
    parts[2] === "redemptions" &&
    method === "POST"
  ) {
    return json({ joined: true });
  }

  if (parts[1] === "invites" && parts.length === 2) {
    if (method === "GET") return json({ invites: mockInvites });
    if (method === "POST") {
      return json(
        {
          id: "iv-mock-new",
          url: "https://hikidashi.example.test/join?key=hkd_iv_mock",
          expiresAt: "2026-11-19T00:00:00.000Z"
        },
        201
      );
    }
  }

  if (parts[1] === "invites" && parts.length === 3 && method === "DELETE") {
    return new Response(null, { status: 204 });
  }

  if (parts[1] === "skills" && parts.length === 2) {
    const q = (url.searchParams.get("query") ?? "").trim();
    const dirId = url.searchParams.get("directoryId")?.trim() ?? "";
    if (dirId && !mockDirectories.some((d) => d.id === dirId)) {
      return json({ error: "フォルダが見つかりません", kind: "not_found", details: null }, 404);
    }
    const inDir = dirId ? mockSkills.filter((s) => s.directoryId === dirId) : mockSkills;
    const skills = q ? inDir.filter((s) => (s.title + s.description).includes(q)) : inDir;
    return json({ skills });
  }

  if (parts[1] === "skills" && parts.length === 3) {
    const detail = mockDetail(parts[2] ?? "");
    return detail ? json(detail) : json({ error: "not_found" }, 404);
  }

  if (parts[1] === "skills" && parts[3] === "versions" && parts[5] === "files") {
    const body = mockFileBody(url.searchParams.get("path") ?? "");
    return body === null
      ? json({ error: "not_found" }, 404)
      : new Response(body, { headers: { "content-type": "text/plain; charset=utf-8" } });
  }

  return json({ error: "not_found" }, 404);
}) as typeof fetch;
