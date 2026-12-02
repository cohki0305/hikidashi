import { describe, expect, test } from "bun:test";
import { makeZip } from "@/tests/helpers/make-zip";
import { createFakeR2Bucket } from "@/tests/helpers/seed-skill";
import { PREVIEW_MAX_BYTES, readPreviewText } from "./preview-text";

describe("readPreviewText", () => {
  test("zip に無い位置のファイルは notFound", async () => {
    const fake = createFakeR2Bucket();
    fake.objects.set("k.zip", makeZip([{ path: "a.md", data: "中身" }]));
    const result = await readPreviewText(fake.bucket, "k.zip", { zipOffset: 99999 }, "a.md");
    expect(result).toMatchObject({ ok: false, kind: "not_found" });
  });

  test("上限は 256KB", () => {
    expect(PREVIEW_MAX_BYTES).toBe(262144);
  });
});
