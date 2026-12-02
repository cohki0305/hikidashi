import { notFound, ok, type Result, upstream } from "@/server/lib/result";
import { openEntryStream, r2RangeSource, readCentralDirectory } from "@/server/lib/zip";
import type { SkillFileRow } from "@/server/repositories/skill-file-repository";

/** プレビューで返すテキストの上限（256KB）。 */
export const PREVIEW_MAX_BYTES = 256 * 1024;

async function readAll(
  stream: ReadableStream<Uint8Array>,
  maxBytes: number
): Promise<Uint8Array | null> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

/** 版の zip から、1 ファイルを範囲読み出しで取り出してテキストにする。 */
export async function readPreviewText(
  bucket: R2Bucket,
  r2Key: string,
  file: Pick<SkillFileRow, "zipOffset">,
  path: string
): Promise<Result<string>> {
  const sourceResult = await r2RangeSource(bucket, r2Key);
  if (!sourceResult.ok) return sourceResult;

  const entriesResult = await readCentralDirectory(sourceResult.value);
  if (!entriesResult.ok) return entriesResult;
  const entry = entriesResult.value.find(
    (candidate) => candidate.localHeaderOffset === file.zipOffset
  );
  if (entry === undefined || entry.path !== path || entry.isSymlink)
    return notFound("プレビューできるファイルではありません");
  // DB の size_bytes と zip の実体がずれていても、展開後の大きさで弾く（zip bomb 対策）。
  if (entry.uncompressedSize > PREVIEW_MAX_BYTES)
    return notFound("プレビューできるファイルではありません");

  const opened = await openEntryStream(sourceResult.value, entry);
  if (!opened.ok) return opened;

  try {
    const bytes = await readAll(opened.value, PREVIEW_MAX_BYTES);
    if (bytes === null) return notFound("プレビューできるファイルではありません");
    return ok(new TextDecoder("utf-8", { fatal: false }).decode(bytes));
  } catch {
    return upstream("ファイルの中身を読めませんでした");
  }
}
