import { afterEach, describe, expect, test } from "bun:test";
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { setDefaultFetch } from "@/app/lib/api";
import { createQueryClient } from "@/app/lib/browser/query-client";
import { useDirectories, useDirectoryShares } from "./index";

afterEach(() => {
  cleanup();
  setDefaultFetch(null);
});

function setup() {
  const client = createQueryClient();
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

const directory = {
  id: "dir-1",
  name: "営業",
  description: "",
  parentId: null,
  depth: 0,
  isDefault: false,
  path: "営業",
  role: "manager",
  skillCount: 2
};

describe("useDirectories", () => {
  test("フォルダ一覧を取る", async () => {
    const urls: string[] = [];
    setDefaultFetch((async (input: unknown) => {
      urls.push(String(input));
      return new Response(JSON.stringify({ directories: [directory] }));
    }) as unknown as typeof fetch);
    const { result } = renderHook(() => useDirectories(), { wrapper: setup() });
    await waitFor(() => expect(result.current.data?.ok).toBe(true));
    expect(urls[0]).toBe("/api/directories");
    const data = result.current.data;
    if (data?.ok) expect(data.value.directories[0]?.name).toBe("営業");
  });
});

describe("useDirectoryShares", () => {
  test("共有一覧を取る", async () => {
    const urls: string[] = [];
    setDefaultFetch((async (input: unknown) => {
      urls.push(String(input));
      return new Response(JSON.stringify({ direct: [], inherited: [] }));
    }) as unknown as typeof fetch);
    const { result } = renderHook(() => useDirectoryShares("dir-1", true), { wrapper: setup() });
    await waitFor(() => expect(result.current.data?.ok).toBe(true));
    expect(urls[0]).toBe("/api/directories/dir-1/shares");
  });

  test("enabled が false なら取りに行かない", async () => {
    let called = 0;
    setDefaultFetch((async () => {
      called += 1;
      return new Response("{}");
    }) as unknown as typeof fetch);
    const { result } = renderHook(() => useDirectoryShares("dir-1", false), { wrapper: setup() });
    await new Promise((r) => setTimeout(r, 30));
    expect(called).toBe(0);
    expect(result.current.fetchStatus).toBe("idle");
  });
});
