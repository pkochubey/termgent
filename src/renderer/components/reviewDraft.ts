import { useSyncExternalStore } from 'react';
import type { GitDiffFile, GitDiffLine, ReviewComment } from '../../shared/types.js';

export function anchor(file: GitDiffFile, line: GitDiffLine): ReviewComment {
  const removed = line.type === 'delete';
  return {
    path: (removed && file.oldPath) || file.filePath,
    line: (removed ? line.oldLineNumber : line.newLineNumber)!,
    side: line.type, code: line.content, text: '',
  };
}

export function anchorKey(c: ReviewComment) {
  return JSON.stringify([c.path, c.line, c.side, c.code]);
}

function message(comments: ReviewComment[]) {
  return 'Address the review comments and verify the changes. File paths are relative to the repository root.\n\n' + comments.map((c, i) => {
    const side = { delete: 'removed line, before the change', add: 'added line', context: 'context' }[c.side];
    return `${i + 1}. ${c.path}:${c.line} (${side})\nLine: ${c.code}\nComment: ${c.text.trim()}`;
  }).join('\n\n');
}

const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
const notify = () => listeners.forEach(fn => fn());
const sending = new Set<string>();

export function useReviewDraft(ptyId: string, cwd: string) {
  const key = 'termgent.review.' + JSON.stringify([ptyId, cwd]);
  const raw = useSyncExternalStore(subscribe, () => localStorage.getItem(key));
  const busy = useSyncExternalStore(subscribe, () => sending.has(key));
  const comments: ReviewComment[] = raw ? JSON.parse(raw) : [];

  function save(next: ReviewComment[]) {
    if (next.length) localStorage.setItem(key, JSON.stringify(next));
    else localStorage.removeItem(key);
    notify();
  }

  async function send() {
    const ready = comments.filter(c => c.text.trim());
    if (!ready.length || sending.has(key)) return;
    sending.add(key);
    notify();
    try {
      const result = await window.electronAPI.sendReview(ptyId, cwd, message(ready), ready);
      if (!result.ok) throw new Error(result.error);
      save([]);
      return result.review;
    } finally {
      sending.delete(key);
      notify();
    }
  }
  return { comments, busy, save, send };
}
