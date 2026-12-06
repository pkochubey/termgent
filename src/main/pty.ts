import { existsSync } from 'fs';
import os from 'os';
import path from 'path';
import { app } from 'electron';
import { TerminalActivity } from './terminalActivity.js';
import { findChatProcess } from './reviewChat.js';
import type { ActivityState } from '../shared/types.js';

// Direct require for native CJS node-pty module in Electron
// eslint-disable-next-line @typescript-eslint/no-var-requires
const pty = require('node-pty');

export interface PtyInstance {
  id: string;
  process: any;
  cols: number;
  rows: number;
  buffer: string[];
  currentLine: string;
  maxBufferLines: number;
  terminalActivity: TerminalActivity;
}

export class PtyManager {
  private pties: Map<string, PtyInstance> = new Map();
  private sendingReview = new Set<string>();
  private onDataEmitter?: (sessionId: string, data: string) => void;

  constructor(private readonly onActivityChange: () => void, private readonly onCwdChange: (id: string, cwd: string) => void) {}

  public getActivity(): Record<string, ActivityState> {
    const result: Record<string, ActivityState> = {};
    for (const pty of this.pties.values()) {
      if (pty.terminalActivity.state) result[pty.id] = pty.terminalActivity.state;
    }
    return result;
  }

  public setOnDataListener(cb: (sessionId: string, data: string) => void): void {
    this.onDataEmitter = cb;
  }

  public spawn(
    sessionId: string,
    cwd?: string,
    cols = 80,
    rows = 24
  ): PtyInstance {
    // If already spawned, return existing process so state/cwd is preserved!
    const existing = this.pties.get(sessionId);
    if (existing) {
      return existing;
    }

    // Determine shell on Windows
    const shell = process.env.COMSPEC || 'powershell.exe';
    const targetCwd = cwd && cwd.trim() ? cwd : process.env.USERPROFILE || os.homedir();

    // Automatically inject Termgent CLI tools directory into PATH for this terminal
    const cliDir = path.resolve(__dirname, '../cli');
    const userTermgentBin = path.join(process.env.USERPROFILE || os.homedir(), '.termgent', 'bin');
    const existingPath = process.env.PATH || process.env.Path || '';
    const newPath = `${cliDir};${userTermgentBin};${existingPath}`;

    const env: Record<string, string> = {
      ...process.env,
      PATH: newPath,
      Path: newPath,
      TERM: 'xterm-256color',
      COLORTERM: 'truecolor',
      TERM_PROGRAM: 'termgent',
      TERM_PROGRAM_VERSION: app.getVersion(),
      FORCE_COLOR: '1',
      TERMGENT_SESSION_ID: sessionId,
    };

    if (process.platform === 'win32' && !env.QWEN_CODE_SYSTEM_DEFAULTS_PATH) {
      const systemSettings = env.QWEN_CODE_SYSTEM_SETTINGS_PATH || 'C:\\ProgramData\\qwen-code\\settings.json';
      if (!existsSync(path.join(path.dirname(systemSettings), 'system-defaults.json'))) {
        const resourceRoot = app.isPackaged ? process.resourcesPath : path.resolve(__dirname, '../..');
        env.QWEN_CODE_SYSTEM_DEFAULTS_PATH = path.join(resourceRoot, 'resources', 'qwen-defaults.json');
      }
    }

    if (path.basename(shell).toLowerCase() === 'cmd.exe') {
      env.PROMPT = '$E]9;9;"$P"$E\\' + (env.PROMPT || '$P$G');
    }

    const ptyProcess = pty.spawn(shell, [], {
      name: 'xterm-256color',
      cols,
      rows,
      cwd: targetCwd,
      env,
      useConpty: true,
      useConptyDll: true,
      conptyInheritCursor: false,
    });

    const instance: PtyInstance = {
      id: sessionId,
      process: ptyProcess,
      cols,
      rows,
      buffer: [],
      currentLine: '',
      maxBufferLines: 2000,
      terminalActivity: new TerminalActivity(this.onActivityChange, reply => ptyProcess.write(reply), cwd => this.onCwdChange(sessionId, cwd)),
    };

    this.pties.set(sessionId, instance);
    ptyProcess.onData((data: string) => {
      if (this.pties.get(sessionId) !== instance) return;
      instance.terminalActivity.read(data);
      // Accumulate streaming text into proper lines
      const fullChunk = instance.currentLine + data;
      const parts = fullChunk.split(/\r?\n/);
      instance.currentLine = parts.pop() || '';

      for (const line of parts) {
        instance.buffer.push(line);
        if (instance.buffer.length > instance.maxBufferLines) {
          instance.buffer.shift();
        }
      }

      if (this.onDataEmitter) {
        this.onDataEmitter(sessionId, data);
      }
    });

    ptyProcess.onExit(() => this.forget(instance));
    return instance;
  }

  public write(sessionId: string, data: string): void {
    const instance = this.pties.get(sessionId);
    if (instance) {
      instance.process.write(data);
    }
  }

  public async sendReview(id: string, message: string): Promise<void> {
    const pane = this.pties.get(id);
    if (!pane) throw new Error('The terminal pane is closed.');
    if (this.sendingReview.has(id)) throw new Error('A review is already being sent.');
    this.sendingReview.add(id);
    try {
      const chatPid = await findChatProcess(pane.process.pid);
      if (!chatPid || this.pties.get(id) !== pane || pane.terminalActivity.atShellPrompt) {
        throw new Error('Open an agent chat in this pane and try again.');
      }
      if (pane.terminalActivity.state === 'blocked' || pane.terminalActivity.state === 'working') {
        throw new Error('Wait until the chat is ready for input, then try again.');
      }
      const plain = message.replace(/\r\n?/g, '\n').replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '');
      pane.process.write('\x1b[200~' + plain + '\x1b[201~');
      await new Promise(resolve => setTimeout(resolve, 750));
      if (this.pties.get(id) !== pane || pane.terminalActivity.atShellPrompt) throw new Error('The chat closed while the review was being sent.');
      process.kill(chatPid, 0);
      pane.process.write('\r');
    } finally {
      this.sendingReview.delete(id);
    }
  }

  public resize(sessionId: string, cols: number, rows: number): void {
    const instance = this.pties.get(sessionId);
    if (instance) {
      // Avoid triggering full ConPTY screen buffer repaints if dimensions have not changed
      if (instance.cols === cols && instance.rows === rows) {
        return;
      }
      instance.cols = cols;
      instance.rows = rows;
      try {
        instance.process.resize(cols, rows);
      } catch (e) {
        // Ignore resize errors if pty is exiting
      }
    }
  }

  public getText(sessionId: string, linesCount = 100): string {
    const instance = this.pties.get(sessionId);
    if (!instance) return '';
    const lines = [...instance.buffer.slice(-linesCount)];
    if (instance.currentLine) {
      lines.push(instance.currentLine);
    }
    return lines.join('\n');
  }

  public kill(sessionId: string): void {
    const instance = this.pties.get(sessionId);
    if (instance) {
      try {
        instance.process.kill();
      } catch (e) {
        // Ignore kill errors
      }
      this.forget(instance);
    }
  }

  private forget(instance: PtyInstance): void {
    if (this.pties.get(instance.id) !== instance) return;
    instance.terminalActivity.dispose();
    this.pties.delete(instance.id);
    if (instance.terminalActivity.state) this.onActivityChange();
  }

  public killAll(): void {
    for (const [id] of this.pties) {
      this.kill(id);
    }
  }
}
