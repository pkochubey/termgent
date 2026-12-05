import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { ActivityState, GitDiffResult, ReviewComment, SentReview } from '../../shared/types.js';
import { anchor, anchorKey, useReviewDraft } from './reviewDraft.js';
import { ReviewChanges } from './ReviewChanges.js';
import {
  FileCode,
  FileText,
  RotateCw,
  X,
  ChevronDown,
  ChevronRight,
  GitBranch,
  CheckCircle2,
  ChevronsDown,
  ChevronsUp,
  Maximize2,
  Minimize2,
  MessageSquarePlus,
  Send,
  Trash2,
} from 'lucide-react';

interface ReviewPanelProps {
  cwd: string;
  ptyId: string;
  activity?: ActivityState;
  active: boolean;
  onClose: () => void;
}

function getFileTypeBadge(filePath: string): { label: string; color: string; bg: string } {
  const ext = filePath.split('.').pop()?.toLowerCase() || '';
  switch (ext) {
    case 'ts':
    case 'tsx':
      return { label: 'TS', color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.15)' };
    case 'js':
    case 'jsx':
      return { label: 'JS', color: '#facc15', bg: 'rgba(250, 204, 21, 0.15)' };
    case 'py':
      return { label: 'PY', color: '#60a5fa', bg: 'rgba(96, 165, 250, 0.15)' };
    case 'rs':
      return { label: 'RS', color: '#fb923c', bg: 'rgba(251, 146, 60, 0.15)' };
    case 'go':
      return { label: 'GO', color: '#2dd4bf', bg: 'rgba(45, 212, 191, 0.15)' };
    case 'json':
      return { label: 'JSON', color: '#fbbf24', bg: 'rgba(251, 191, 36, 0.15)' };
    case 'md':
      return { label: 'MD', color: '#c084fc', bg: 'rgba(192, 132, 252, 0.15)' };
    case 'css':
    case 'scss':
      return { label: 'CSS', color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.15)' };
    case 'html':
      return { label: 'HTML', color: '#f87171', bg: 'rgba(248, 113, 113, 0.15)' };
    default:
      return { label: ext.toUpperCase().slice(0, 4) || 'FILE', color: '#a1a1aa', bg: 'rgba(161, 161, 170, 0.15)' };
  }
}

export const ReviewPanel: React.FC<ReviewPanelProps> = ({ cwd, ptyId, activity, active, onClose }) => {
  const { comments, busy, save, send } = useReviewDraft(ptyId, cwd);
  const [sent, setSent] = useState<SentReview | null>(null);
  const [compare, setCompare] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [clearError, setClearError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [feedback, setFeedback] = useState('');
  const [focusKey, setFocusKey] = useState('');
  const byKey = new Map(comments.map(c => [anchorKey(c), c]));
  const readyCount = comments.filter(c => c.text.trim()).length;
  const [diffResult, setDiffResult] = useState<GitDiffResult | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [diffError, setDiffError] = useState('');
  const [collapsedFiles, setCollapsedFiles] = useState<Record<string, boolean>>({});
  const [scrollableDiffs, setScrollableDiffs] = useState<boolean>(true);

  useEffect(() => {
    let current = true;
    if (!busy) void window.electronAPI.lastReview(ptyId, cwd).then(last => {
      if (current && last) {
        setSent(last);
        setCompare(!comments.length);
      }
    }).catch(e => { if (current) setFeedback(String(e)); });
    return () => { current = false; };
  }, [ptyId, cwd, busy]);

  const fetchDiff = useCallback(async () => {
    if (!cwd || !(window as any).electronAPI?.getGitDiff) return;
    setIsLoading(true);
    setDiffError('');
    try {
      const res: GitDiffResult = await (window as any).electronAPI.getGitDiff(cwd);
      setDiffResult(res);
    } catch (e) {
      setDiffError(e instanceof Error ? e.message : String(e));
    } finally {
      setIsLoading(false);
    }
  }, [cwd]);

  useEffect(() => {
    fetchDiff();
  }, [fetchDiff]);

  const toggleFileCollapse = (filePath: string) => {
    setCollapsedFiles((prev) => ({ ...prev, [filePath]: !prev[filePath] }));
  };

  const collapseAll = () => {
    if (!diffResult) return;
    const next: Record<string, boolean> = {};
    diffResult.files.forEach((f) => (next[f.filePath] = true));
    setCollapsedFiles(next);
  };

  const expandAll = () => {
    setCollapsedFiles({});
  };

  const editor = (comment: ReviewComment) => {
    const key = anchorKey(comment);
    return (
      <div className="review-editor">
        <textarea
          aria-label={`Comment on ${comment.path}:${comment.line}`}
          placeholder="What needs to change?"
          autoFocus={focusKey === key}
          disabled={busy}
          value={comment.text}
          onChange={e => save(comments.map(c => anchorKey(c) === key ? { ...c, text: e.target.value } : c))}
        />
        <button type="button" disabled={busy} aria-label="Delete comment"
          onClick={() => save(comments.filter(c => anchorKey(c) !== key))}><Trash2 size={14} /></button>
      </div>
    );
  };
  const visibleAnchors = useMemo(() => {
    const keys = new Set<string>();
    diffResult?.files.forEach(file => file.hunks.forEach(hunk => hunk.lines.forEach(line => {
      keys.add(anchorKey(anchor(file, line)));
    })));
    return keys;
  }, [diffResult]);

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        width: '100%',
        minHeight: 0,
        backgroundColor: '#0c0c0e',
        color: '#e4e4e7',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        borderLeft: '1px solid #1f1f23',
        overflow: 'hidden',
      }}
    >
      {/* Top Header Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '8px 14px',
          backgroundColor: '#141416',
          borderBottom: '1px solid #1f1f23',
          gap: '10px',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', overflow: 'hidden' }}>
          <div
            style={{
              fontWeight: 700,
              fontSize: '13px',
              backgroundColor: '#27272a',
              padding: '3px 9px',
              borderRadius: '4px',
              color: '#f4f4f5',
              letterSpacing: '0.3px',
            }}
          >
            Review
          </div>

          <div
            style={{
              fontSize: '11px',
              padding: '2px 7px',
              borderRadius: '4px',
              border: '1px solid #27272a',
              color: '#a1a1aa',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            <GitBranch size={11} />
            <span>{diffResult?.branch || 'HEAD'}</span>
          </div>

          {!compare && diffResult && (
            <div style={{ fontSize: '12px', fontWeight: 600, display: 'flex', gap: '6px', marginLeft: '4px' }}>
              <span style={{ color: '#4ade80' }}>+{diffResult.totalAdditions}</span>
              <span style={{ color: '#f87171' }}>-{diffResult.totalDeletions}</span>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          {!compare && <>
          <button
            onClick={() => setScrollableDiffs((prev) => !prev)}
            title={scrollableDiffs ? 'Show files at full height' : 'Scroll within each file'}
            style={{
              backgroundColor: scrollableDiffs ? 'rgba(59, 130, 246, 0.15)' : 'transparent',
              border: scrollableDiffs ? '1px solid rgba(59, 130, 246, 0.3)' : '1px solid transparent',
              color: scrollableDiffs ? '#60a5fa' : '#a1a1aa',
              cursor: 'pointer',
              padding: '4px',
              borderRadius: '4px',
              display: 'flex',
              alignItems: 'center',
            }}
          >
            {scrollableDiffs ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>

          <button
            onClick={expandAll}
            title="Expand all files"
            style={{
              backgroundColor: 'transparent',
              border: 'none',
              color: '#a1a1aa',
              cursor: 'pointer',
              padding: '4px',
              borderRadius: '4px',
              display: 'flex',
              alignItems: 'center',
            }}
          >
            <ChevronsDown size={14} />
          </button>

          <button
            onClick={collapseAll}
            title="Collapse all files"
            style={{
              backgroundColor: 'transparent',
              border: 'none',
              color: '#a1a1aa',
              cursor: 'pointer',
              padding: '4px',
              borderRadius: '4px',
              display: 'flex',
              alignItems: 'center',
            }}
          >
            <ChevronsUp size={14} />
          </button>
          </>}

          <button
            onClick={() => compare ? setRefresh(n => n + 1) : void fetchDiff()}
            title="Refresh changes"
            style={{
              backgroundColor: 'transparent',
              border: 'none',
              color: isLoading ? '#3b82f6' : '#a1a1aa',
              cursor: 'pointer',
              padding: '4px',
              borderRadius: '4px',
              display: 'flex',
              alignItems: 'center',
            }}
          >
            <RotateCw size={13} className={isLoading ? 'animate-spin' : ''} />
          </button>

          <button
            onClick={onClose}
            title="Close Review"
            style={{
              backgroundColor: 'transparent',
              border: 'none',
              color: '#a1a1aa',
              cursor: 'pointer',
              padding: '4px',
              borderRadius: '4px',
              display: 'flex',
              alignItems: 'center',
            }}
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {/* Main Diff Content Scroll Area */}
      {sent && <nav className="review-modes" aria-label="Review view">
        <button aria-pressed={!compare} onClick={() => { setCompare(false); void fetchDiff(); }}>Working changes</button>
        <button aria-pressed={compare} onClick={() => setCompare(true)}>Changes since review</button>
      </nav>}
      {compare && sent ? <>
        <ReviewChanges key={sent.id} review={sent} ptyId={ptyId} cwd={cwd} activity={activity} active={active} refresh={refresh} />
        <div className="review-send">
          <span role="alert">{clearError}</span>
          <button type="button" disabled={clearing || busy} title="Remove the saved comparison for this pane and folder" onClick={async () => {
            setClearing(true);
            setClearError('');
            try {
              await window.electronAPI.clearReview(ptyId, cwd, sent.id);
              setSent(null);
              setCompare(false);
              setFeedback('Comparison cleared');
              void fetchDiff();
            } catch (error) {
              setClearError(error instanceof Error ? error.message : 'Could not clear the comparison.');
            } finally {
              setClearing(false);
            }
          }}><Trash2 size={14} />Clear comparison</button>
        </div>
      </> : <>
      <div
        style={{
          flex: '1 1 0%',
          minHeight: 0,
          overflowY: 'auto',
          overflowX: 'hidden',
          backgroundColor: '#09090b',
          padding: '12px 14px',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
        }}
      >
        {isLoading && !diffResult && (
          <div style={{ color: '#71717a', fontSize: '13px', textAlign: 'center', marginTop: '40px' }}>
            Loading changes…
          </div>
        )}

        {diffError && <p role="alert">{diffError}</p>}
        {!isLoading && !diffError && diffResult && !diffResult.branch && (
          <p>Folder outside a Git repository: {cwd}</p>
        )}
        {!isLoading && !diffError && diffResult?.branch && diffResult.files.length === 0 && (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              marginTop: '60px',
              gap: '12px',
              color: '#71717a',
            }}
          >
            <CheckCircle2 size={36} style={{ color: '#10b981' }} />
            <div style={{ fontSize: '14px', fontWeight: 600, color: '#e4e4e7' }}>No uncommitted changes</div>
            <div style={{ fontSize: '12px', color: '#71717a' }}>
              Branch <span style={{ color: '#a1a1aa' }}>{diffResult.branch}</span>
            </div>
          </div>
        )}

        {diffResult &&
          diffResult.files.map((file) => {
            const isCollapsed = !!collapsedFiles[file.filePath];
            const badge = getFileTypeBadge(file.filePath);
            const pathParts = file.filePath.split(/[/\\]/);
            const fileName = pathParts.pop() || file.filePath;
            const dirPath = pathParts.join('/');

            return (
              <div
                key={file.filePath}
                style={{
                  borderRadius: '6px',
                  border: '1px solid #1f1f23',
                  backgroundColor: '#0d0d10',
                  overflow: 'hidden',
                  flexShrink: 0,
                  minHeight: '40px',
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                {/* File Header */}
                <div
                  onClick={() => toggleFileCollapse(file.filePath)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '0 12px',
                    minHeight: '40px',
                    height: '40px',
                    boxSizing: 'border-box',
                    backgroundColor: '#161619',
                    cursor: 'pointer',
                    userSelect: 'none',
                    borderBottom: isCollapsed ? 'none' : '1px solid #1f1f23',
                    flexShrink: 0,
                    position: 'sticky',
                    top: 0,
                    zIndex: 2,
                    transition: 'background-color 0.15s ease',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#1c1c20')}
                  onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#161619')}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1, overflow: 'hidden' }}>
                    <span
                      style={{
                        fontSize: '10px',
                        fontWeight: 700,
                        padding: '1px 5px',
                        borderRadius: '3px',
                        color: badge.color,
                        backgroundColor: badge.bg,
                        flexShrink: 0,
                      }}
                    >
                      {badge.label}
                    </span>

                    <span
                      style={{
                        fontWeight: 600,
                        fontSize: '13px',
                        color: '#f4f4f5',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        flexShrink: 0,
                      }}
                    >
                      {fileName}
                    </span>

                    {dirPath && (
                      <span
                        style={{
                          fontSize: '11px',
                          color: '#71717a',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          minWidth: 0,
                        }}
                      >
                        {dirPath}
                      </span>
                    )}

                    {file.status === 'added' && (
                      <span style={{ fontSize: '10px', color: '#4ade80', backgroundColor: 'rgba(74, 222, 128, 0.1)', padding: '1px 4px', borderRadius: '3px', flexShrink: 0 }}>
                        added
                      </span>
                    )}
                    {file.status === 'deleted' && (
                      <span style={{ fontSize: '10px', color: '#f87171', backgroundColor: 'rgba(248, 113, 113, 0.1)', padding: '1px 4px', borderRadius: '3px', flexShrink: 0 }}>
                        deleted
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0, marginLeft: '8px' }}>
                    <div style={{ fontSize: '12px', fontWeight: 600, display: 'flex', gap: '6px' }}>
                      <span style={{ color: '#4ade80' }}>+{file.additions}</span>
                      <span style={{ color: '#f87171' }}>-{file.deletions}</span>
                    </div>

                    {isCollapsed ? <ChevronRight size={14} color="#71717a" /> : <ChevronDown size={14} color="#71717a" />}
                  </div>
                </div>

                {/* Diff Lines Table */}
                {!isCollapsed && (
                  <div
                    style={{
                      fontFamily: '"JetBrains Mono", "Cascadia Code", Consolas, Menlo, monospace',
                      fontSize: '12px',
                      lineHeight: '20px',
                      overflowX: 'auto',
                      overflowY: scrollableDiffs ? 'auto' : 'visible',
                      maxHeight: scrollableDiffs ? '420px' : 'none',
                      backgroundColor: '#09090b',
                    }}
                  >
                    {file.isBinary ? (
                      <div style={{ padding: '16px', color: '#71717a', fontSize: '12px', fontStyle: 'italic' }}>
                        Binary file
                      </div>
                    ) : (
                      file.hunks.map((hunk, hIdx) => (
                        <div key={hIdx}>
                          {/* Hunk separator */}
                          {hIdx > 0 && (
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                padding: '6px 0',
                                backgroundColor: '#111114',
                                borderTop: '1px solid #1a1a1e',
                                borderBottom: '1px solid #1a1a1e',
                                color: '#71717a',
                                fontSize: '11px',
                                gap: '8px',
                              }}
                            >
                              <span style={{ color: '#52525b' }}>⋯</span>
                              <span>{hunk.header || 'Next hunk'}</span>
                              <span style={{ color: '#52525b' }}>⋯</span>
                            </div>
                          )}

                          {/* Lines */}
                          {hunk.lines.map(line => {
                            const isAdd = line.type === 'add';
                            const isDel = line.type === 'delete';
                            const target = anchor(file, line);
                            const key = anchorKey(target);
                            const comment = byKey.get(key);

                            const bg = isAdd
                              ? 'rgba(34, 197, 94, 0.12)'
                              : isDel
                              ? 'rgba(239, 68, 68, 0.12)'
                              : 'transparent';

                            const textColor = isAdd ? '#86efac' : isDel ? '#fca5a5' : '#e4e4e7';
                            const gutterColor = isAdd ? '#4ade80' : isDel ? '#f87171' : '#52525b';

                            return (
                              <React.Fragment key={key}>
                              <div
                                className="review-line"
                                style={{
                                  display: 'flex',
                                  alignItems: 'stretch',
                                  backgroundColor: bg,
                                  minWidth: 'fit-content',
                                }}
                              >
                                <button type="button" className="review-add" disabled={busy}
                                  aria-label={`Comment on ${target.path}:${target.line}`}
                                  title="Comment on this line"
                                  onClick={() => {
                                    setFeedback('');
                                    setFocusKey(key);
                                    if (!comment) save([...comments, target]);
                                  }}><MessageSquarePlus size={13} /></button>
                                {/* Old Line Number Column */}
                                <div
                                  style={{
                                    width: '38px',
                                    paddingRight: '6px',
                                    textAlign: 'right',
                                    color: gutterColor,
                                    userSelect: 'none',
                                    flexShrink: 0,
                                    fontSize: '11px',
                                    opacity: line.oldLineNumber ? 0.7 : 0,
                                  }}
                                >
                                  {line.oldLineNumber || ''}
                                </div>

                                {/* New Line Number Column */}
                                <div
                                  style={{
                                    width: '38px',
                                    paddingRight: '10px',
                                    textAlign: 'right',
                                    color: gutterColor,
                                    userSelect: 'none',
                                    flexShrink: 0,
                                    fontSize: '11px',
                                    borderRight: '1px solid #1f1f23',
                                    opacity: line.newLineNumber ? 0.7 : 0,
                                  }}
                                >
                                  {line.newLineNumber || ''}
                                </div>

                                {/* Line Indicator */}
                                <div
                                  style={{
                                    width: '16px',
                                    textAlign: 'center',
                                    color: gutterColor,
                                    fontWeight: 700,
                                    userSelect: 'none',
                                    flexShrink: 0,
                                  }}
                                >
                                  {isAdd ? '+' : isDel ? '-' : ' '}
                                </div>

                                {/* Line Content */}
                                <div
                                  style={{
                                    paddingLeft: '4px',
                                    paddingRight: '12px',
                                    whiteSpace: 'pre',
                                    color: textColor,
                                    flex: 1,
                                  }}
                                >
                                  {line.content || ' '}
                                </div>
                              </div>
                              {comment && editor(comment)}
                              </React.Fragment>
                            );
                          })}
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })}
        {diffResult && comments.filter(c => !visibleAnchors.has(anchorKey(c))).map(c => (
          <div className="review-outdated" key={anchorKey(c)}>
            <strong>{c.path}:{c.line}</strong> · Line has changed
            <pre>{c.code}</pre>
            {editor(c)}
          </div>
        ))}
      </div>
      <div className="review-send">
        <span role="status">{feedback}</span>
        <button type="button" disabled={busy || !readyCount} onClick={async () => {
          setFeedback('');
          try {
            const review = await send();
            if (review) { setSent(review); setCompare(true); setFeedback('Sent to chat'); }
          }
          catch (err) { setFeedback(err instanceof Error ? err.message : 'Could not send review comments.'); }
        }}>
          <Send size={14} />{busy ? 'Sending…' : 'Request changes'}{readyCount ? ` (${readyCount})` : ''}
        </button>
      </div>
      </>}
    </div>
  );
};
