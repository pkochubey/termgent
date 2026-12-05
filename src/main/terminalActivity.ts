import { highestActivity, type ActivityState } from '../shared/types.js';

const DONE_SETTLE_MS = 400;
const PROBE_REPLY = '\x1b]7501;?:states=idle,working,done,blocked,error:kinds=permission,question,auth\x1b\\';

export class TerminalActivity {
  state?: ActivityState;
  atShellPrompt = false;
  private records = new Map<string, ActivityState>();
  private pendingDone = new Map<string, ReturnType<typeof setTimeout>>();
  private packet: string | null = null;
  private escaped = false;

  constructor(private readonly onChange: () => void, private readonly reply: (data: string) => void,
    private readonly onCwd?: (cwd: string) => void) {}

  dispose(): void {
    for (const timeout of this.pendingDone.values()) clearTimeout(timeout);
    this.pendingDone.clear();
  }

  read(data: string): void {
    for (const char of data) {
      if (this.escaped) {
        this.escaped = false;
        if (char === 'c' && this.packet === null) this.clear('');
        if (char === '\\') this.finish();
        this.packet = char === ']' ? '' : null;
        if (char === ']' || char === '\\') continue;
      }

      switch (char) {
        case '\x1b':
          this.escaped = true;
          break;
        case '\x9d':
          this.packet = '';
          break;
        case '\x07':
        case '\x9c':
          this.finish();
          this.packet = null;
          break;
        default:
          if (this.packet !== null) {
            this.packet = char < ' ' || this.packet.length >= 4096 ? null : this.packet + char;
          }
      }
    }
  }

  private finish(): void {
    if (this.packet?.startsWith('9;9;')) {
      const cwd = this.packet.slice(4).replace(/^"(.*)"$/, '$1');
      if (/^[A-Za-z]:[\\/]/.test(cwd)) this.onCwd?.(cwd);
      return;
    }
    if (this.packet?.startsWith('0;') || this.packet?.startsWith('2;')) {
      const title = this.packet.slice(2);
      this.atShellPrompt = /^(?:[a-z]:\\[^|]*\\)?cmd\.exe$/i.test(title);
      return;
    }
    if (this.packet === '7501;?') {
      this.reply(PROBE_REPLY);
      return;
    }
    if (this.packet === '133;A' || this.packet?.startsWith('133;A;')) {
      this.atShellPrompt = true;
      for (const [id, state] of this.records) {
        if (state !== 'error') this.remove(id);
      }
      this.refresh();
      return;
    }
    if (!this.packet?.startsWith('7501;')) return;
    const fields = new Map<string, string>();
    for (const field of this.packet.slice(5).split(':')) {
      const match = /^\s*([a-z]{1,16})\s*=\s*([A-Za-z0-9_.,+/=-]*)\s*$/.exec(field);
      if (match) fields.set(match[1], match[2]);
    }
    const id = fields.get('id') ?? '';
    if (fields.has('id') && (id.length > 128 || !/^[\w.+-]{1,32}(\/[\w.+-]{1,32}){0,7}$/.test(id))) return;
    const state = fields.get('state');
    if (state !== 'clear' && ['codex', 'claude-code', 'qwen-code', 'antigravity', 'copilot'].includes(fields.get('app') ?? '')) {
      this.atShellPrompt = false;
    }
    if (state === 'clear') {
      this.clear(id);
    } else if (state === 'done' && fields.get('app') === 'qwen-code' && this.records.get(id) === 'working') {
      if (!this.pendingDone.has(id)) {
        this.pendingDone.set(id, setTimeout(() => {
          this.remove(id);
          this.refresh();
        }, DONE_SETTLE_MS));
      }
    } else if (state === 'idle' || state === 'done') {
      this.remove(id);
      this.refresh();
    } else if (state === 'working' || state === 'blocked' || state === 'error') {
      this.remove(id);
      if (this.records.size >= 256) this.remove(this.records.keys().next().value!);
      this.records.set(id, state);
      this.refresh();
    }
  }

  private clear(parent: string): void {
    for (const id of this.records.keys()) {
      if (!parent || id === parent || id.startsWith(parent + '/')) this.remove(id);
    }
    this.refresh();
  }

  private remove(id: string): void {
    clearTimeout(this.pendingDone.get(id));
    this.pendingDone.delete(id);
    this.records.delete(id);
  }

  private refresh(): void {
    const next = highestActivity(this.records.values());
    if (next !== this.state) {
      this.state = next;
      this.onChange();
    }
  }
}
