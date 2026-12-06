export interface SourceLocation {
  path: string;
  line: number;
  column?: number;
}

export type SourcePreview = { path: string; text: string } | { error: string };

export function findSourceLocations(text: string) {
  const pattern = /(?<![^\s(`'"\[<])(?:(["'`])((?:[a-zA-Z]:[\\/])?[^"'\x60:<>|?*\r\n]+?)(?:\1:(\d+)(?::(\d+))?|:(\d+)(?::(\d+))?\1)|((?:[A-Za-z]:[\\/])?[\p{L}\p{M}\p{N}_.@+~$/\\-]+):(\d+)(?::(\d+))?)(?![\p{L}\p{N}_/\\]|:\d)/gu;
  const matches = [];
  for (const match of text.matchAll(pattern)) {
    const path = match[2] ?? match[7];
    const line = Number(match[3] ?? match[5] ?? match[8]);
    const columnText = match[4] ?? match[6] ?? match[9];
    const column = columnText === undefined ? undefined : Number(columnText);
    if (!/[\p{L}_]/u.test(path) || !Number.isSafeInteger(line) || line < 1 ||
        (column !== undefined && (!Number.isSafeInteger(column) || column < 1))) continue;
    matches.push({ index: match.index!, text: match[0], location: { path, line, column } });
  }
  return matches;
}
