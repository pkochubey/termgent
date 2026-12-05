import React, { useEffect, useRef, useState } from 'react';
import type { ActivityState, GitDiffFile, GitDiffHunk, SentReview } from '../../shared/types.js';

interface Props {
  ptyId: string;
  cwd: string;
  review: SentReview;
  activity?: ActivityState;
  active: boolean;
  refresh: number;
}

function Patch({ file, hunk }: { file: GitDiffFile; hunk?: GitDiffHunk }) {
  return (
    <div className="review-patch">
      <div className="review-patch-path">{file.oldPath ? file.oldPath + ' → ' : ''}{file.filePath}</div>
      {hunk ? <pre>{hunk.lines.map((line, i) => <span key={i} data-side={line.type}>
        <small>{line.oldLineNumber ?? ''}</small><small>{line.newLineNumber ?? ''}</small>
        {line.type === 'add' ? '+' : line.type === 'delete' ? '−' : ' '}{line.content}
      </span>)}</pre> : <div>{file.isBinary ? 'Binary file changed' : 'File path or properties changed'}</div>}
    </div>
  );
}

export function ReviewChanges({ ptyId, cwd, review, activity, active, refresh }: Props) {
  const [files, setFiles] = useState<GitDiffFile[] | null>(null);
  const [error, setError] = useState('');
  const sawActivity = useRef(false);
  useEffect(() => {
    if (!active) return;
    if (activity === 'working' || activity === 'blocked') {
      sawActivity.current = true;
      return;
    }
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function read() {
      try {
        const changes = await window.electronAPI.reviewChanges(ptyId, cwd, review.id);
        if (!stopped) { setFiles(changes); setError(''); }
      } catch (e) {
        if (!stopped) setError(e instanceof Error ? e.message : 'Could not compare changes.');
      } finally {
        if (!stopped && !sawActivity.current) timer = setTimeout(read, 5000);
      }
    }
    void read();
    return () => { stopped = true; clearTimeout(timer); };
  }, [ptyId, cwd, review.id, activity, active, refresh]);

  const patches = (files ?? []).flatMap(file => (file.hunks.length ? file.hunks : [undefined]).map(hunk => ({ file, hunk })));
  const attached = new Set<typeof patches[number]>();
  const comments = review.comments.map((comment, i) => {
    const matches = patches.filter(({ file, hunk }) => {
      if ((file.oldPath || file.filePath) !== comment.snapshotPath || comment.snapshotLine === undefined) return false;
      if (!hunk) return file.status === 'renamed' || file.status === 'deleted';
      const last = hunk.oldStart + Math.max(1, hunk.oldLines) - 1 + (comment.side === 'delete' ? 1 : 0);
      return comment.snapshotLine >= Math.max(1, hunk.oldStart) && comment.snapshotLine <= Math.max(1, last);
    });
    matches.forEach(p => attached.add(p));
    return <article className="review-followup" key={i}>
      <strong>{comment.path}:{comment.line}</strong>
      <pre className="review-original">{comment.code}</pre>
      <p>{comment.text}</p>
      {matches.map((p, index) => <Patch key={index} {...p} />)}
      {!matches.length && files && <small>{comment.snapshotLine === undefined
        ? 'The original line could not be found in the snapshot.' : 'No changes near this line.'}</small>}
    </article>;
  });
  const other = patches.filter(p => !attached.has(p));
  return <section className="review-followups">
    {error && <p role="alert">{error}</p>}
    {activity === 'working' ? <p role="status">The agent is working…</p> :
      activity === 'blocked' ? <p role="status">The agent is waiting for input.</p> :
      !files && !error ? <p role="status">Comparing with the review snapshot…</p> : null}
    {comments}
    {other.length > 0 && <><h4>Other changes since review</h4>{other.map((p, i) => <Patch key={i} {...p} />)}</>}
  </section>;
}
