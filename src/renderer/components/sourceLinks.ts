import type { ILinkProvider, Terminal } from '@xterm/xterm';
import { findSourceLocations, type SourceLocation } from '../../shared/sourceLocation';

export function sourceLinks(term: Terminal, open: (location: SourceLocation) => void): ILinkProvider {
  return {
    provideLinks(row, done) {
      const buffer = term.buffer.active;
      let first = row - 1;
      let last = first;
      const rows = Math.ceil(4096 / term.cols);
      while (first > 0 && row - 1 - first < rows && buffer.getLine(first)?.isWrapped) first--;
      while (last - row + 1 < rows && buffer.getLine(last + 1)?.isWrapped) last++;

      let text = '';
      const cells: { x: number; y: number; width: number }[] = [];
      const cell = buffer.getNullCell();
      for (let y = first; y <= last; y++) {
        const line = buffer.getLine(y);
        if (!line) break;
        for (let x = 0; x < line.length; x++) {
          line.getCell(x, cell);
          const width = cell.getWidth();
          if (!width) continue;
          if (x === line.length - 1 && !cell.getChars() && y < last &&
              buffer.getLine(y + 1)?.getCell(0)?.getWidth() === 2) continue;
          const chars = cell.getChars() || ' ';
          text += chars;
          const position = { x: x + 1, y: y + 1, width };
          for (let i = 0; i < chars.length; i++) cells.push(position);
        }
      }
      done(findSourceLocations(text).map(match => {
        const start = cells[match.index];
        const end = cells[match.index + match.text.length - 1];
        return {
          text: match.text,
          range: { start, end: { x: end.x + end.width - 1, y: end.y } },
          activate(event: MouseEvent) {
            if (event.ctrlKey) open(match.location);
          },
        };
      }));
    },
  };
}
