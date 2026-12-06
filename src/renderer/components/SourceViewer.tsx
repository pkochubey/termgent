import React, { useEffect, useRef, useState } from 'react';
import type { SourceLocation, SourcePreview } from '../../shared/sourceLocation';

export function SourceViewer({ ptyId, location, onClose }: {
  ptyId: string;
  location: SourceLocation;
  onClose: () => void;
}) {
  const [preview, setPreview] = useState<SourcePreview>();
  const panel = useRef<HTMLElement>(null);
  const target = useRef<HTMLElement>(null);

  useEffect(() => {
    let active = true;
    panel.current?.focus();
    window.electronAPI.readSource(ptyId, location.path).then(
      result => { if (active) setPreview(result); },
      () => { if (active) setPreview({ error: 'Could not load the source file.' }); },
    );
    return () => { active = false; };
  }, [ptyId, location]);

  useEffect(() => {
    target.current?.scrollIntoView({ block: 'center', inline: 'center' });
  }, [preview]);

  const lines = preview && 'text' in preview ? preview.text.split(/\r\n|\n|\r/) : [];
  const line = lines[location.line - 1];
  const offset = Math.min((location.column ?? 1) - 1, line?.length ?? 0);
  const path = preview && 'path' in preview ? preview.path : location.path;
  return <section className="source-viewer" aria-label="Source preview" role="dialog" tabIndex={-1}
    ref={panel} onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose(); }
    }}>
    <header>
      <strong title={path}>{path}:{location.line}{location.column && `:${location.column}`}</strong>
      <button onClick={onClose} aria-label="Close source preview" title="Close (Esc)">×</button>
    </header>
    {!preview ? <p>Loading file…</p> : 'error' in preview ? <p role="alert">{preview.error}</p> :
      line === undefined ? <p role="alert">Line {location.line} is outside this file ({lines.length} lines).</p> :
      <pre tabIndex={0}>{location.line > 1 && lines.slice(0, location.line - 1).join('\n') + '\n'}<span
        className="source-line">{line.slice(0, offset)}<mark ref={target}>{line[offset] || ' '}</mark>{line.slice(offset + 1)}</span>{
        location.line < lines.length && '\n' + lines.slice(location.line).join('\n')
      }</pre>}
  </section>;
}
