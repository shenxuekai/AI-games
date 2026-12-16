import { buffer } from 'node:stream/consumers';
import { crc32 } from 'node:zlib';
import { fromBufferPromise } from 'yauzl';
import { isBundlePath } from './bundle-paths.mjs';
import { maxExpandedZipBytes, maxGameBytes, maxZipBytes } from './config.mjs';
import { FormError } from './forms';

interface GamePackage {
  html: Buffer;
  files: Map<string, Buffer>;
}

function validateHtml(html: Buffer) {
  try {
    if (/<[a-z!]/i.test(new TextDecoder('utf-8', { fatal: true }).decode(html))) return;
  } catch {
    // The form displays the same message for malformed or non-UTF-8 entries.
  }
  throw new FormError('请提供有效的 UTF-8 HTML 入口文件。');
}

async function unpackZip(bytes: Buffer): Promise<GamePackage> {
  try {
    const archive = await fromBufferPromise(bytes, { strictFileNames: true, validateEntrySizes: true });
    try {
      if (archive.entryCount > 256) throw new FormError('ZIP 最多包含 256 个文件或目录项。');

      const files = new Map<string, Buffer>();
      let expandedSize = 0;
      for await (const entry of archive.eachEntry()) {
        const directory = entry.fileName.endsWith('/');
        const name = directory ? entry.fileName.slice(0, -1) : entry.fileName;
        const isSymlink = ((entry.externalFileAttributes >>> 16) & 0xf000) === 0xa000;
        if (!isBundlePath(name) || isSymlink) throw new FormError('ZIP 包含无效的资源路径。');

        expandedSize += entry.uncompressedSize;
        if (expandedSize > maxExpandedZipBytes) throw new FormError('ZIP 解包后最多 15 MB。');
        if (directory) continue;
        if (files.has(name)) throw new FormError('ZIP 包含重复文件名。');

        const contents = await buffer(await archive.openReadStreamPromise(entry));
        if (crc32(contents) !== entry.crc32) throw new FormError('ZIP 中有文件损坏，请重新打包。');
        files.set(name, contents);
      }

      const html = files.get('index.html');
      if (!html) throw new FormError('请将 index.html 放在 ZIP 根目录。');
      validateHtml(html);
      files.delete('index.html');
      return { html, files };
    } finally {
      archive.close();
    }
  } catch (error) {
    if (error instanceof FormError) throw error;
    throw new FormError('无法读取 ZIP，请检查文件路径、压缩格式和文件完整性。');
  }
}

export async function readGamePackage(file: FormDataEntryValue | null): Promise<GamePackage> {
  if (!file || typeof file === 'string' || file.size === 0) {
    throw new FormError('请选择 HTML 或 ZIP 游戏包。');
  }
  if (/\.zip$/i.test(file.name)) {
    if (file.size > maxZipBytes) throw new FormError('ZIP 上传大小最多 5 MB。');
    return unpackZip(Buffer.from(await file.arrayBuffer()));
  }
  if (!/\.html?$/i.test(file.name) || file.size > maxGameBytes) {
    throw new FormError('请选择 2 MB 以内的单文件 HTML，或上传 ZIP 游戏包。');
  }
  const html = Buffer.from(await file.arrayBuffer());
  validateHtml(html);
  return { html, files: new Map() };
}
