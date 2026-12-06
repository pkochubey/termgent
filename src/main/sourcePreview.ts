import { open } from 'node:fs/promises';
import path from 'node:path';
import type { SourcePreview } from '../shared/sourceLocation.js';

const MAX_BYTES = 2 * 1024 * 1024;

export async function readSourcePreview(cwd: string, file: string): Promise<SourcePreview> {
  if (typeof file !== 'string' || !file || file.length > 32767 || /[\x00-\x1f<>|?*"]/.test(file) ||
      /^[\\/]{2}/.test(file) || /:/.test(file.replace(/^[a-z]:[\\/]/i, '')) ||
      /(?:^|[\\/])(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:[. ]|[\\/]|$)/i.test(file)) {
    return { error: 'Choose a local file path.' };
  }
  const resolved = path.resolve(cwd, file);
  try {
    const handle = await open(resolved, 'r');
    try {
      const stat = await handle.stat();
      if (!stat.isFile()) return { error: 'This path is not a regular file.' };
      if (stat.size > MAX_BYTES) return { error: 'This file exceeds the 2 MiB preview limit.' };
      const bytes = Buffer.alloc(stat.size);
      let offset = 0;
      while (offset < bytes.length) {
        const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset);
        if (!bytesRead) break;
        offset += bytesRead;
      }
      const contents = bytes.subarray(0, offset);
      if (contents.includes(0)) return { error: 'This file is not UTF-8 text.' };
      try {
        return { path: resolved, text: new TextDecoder('utf-8', { fatal: true }).decode(contents) };
      } catch {
        return { error: 'This file is not UTF-8 text.' };
      }
    } finally {
      await handle.close();
    }
  } catch {
    return { error: `Could not read ${resolved}.` };
  }
}
