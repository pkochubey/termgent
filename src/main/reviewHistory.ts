import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { GitService } from './gitService.js';
import type { GitDiffFile, ReviewComment, SentComment, SentReview } from '../shared/types.js';

const exec = promisify(execFile);

async function git(cwd: string, args: string[], env = process.env) {
  const config = ['-c', 'core.quotepath=false'];
  if (env.GIT_INDEX_FILE && env.GIT_OBJECT_DIRECTORY) {
    config.push('-c', 'core.hooksPath=' + env.GIT_OBJECT_DIRECTORY, '-c', 'core.splitIndex=false', '-c', 'core.fsmonitor=false');
  }
  const { stdout } = await exec('git', [...config, ...args], {
    cwd, env, windowsHide: true, timeout: 60000, maxBuffer: 64 * 1024 * 1024,
  });
  return stdout;
}

interface Baseline extends SentReview {
  tree: string;
  root: string;
  alternateObjects: string;
}

function position(comment: ReviewComment, files: GitDiffFile[]): SentComment {
  for (const file of files) {
    const originalPath = comment.side === 'delete' ? file.oldPath || file.filePath : file.filePath;
    if (originalPath !== comment.path) continue;
    for (const hunk of file.hunks) {
      let nextLine = Math.max(1, hunk.newStart);
      for (const row of hunk.lines) {
        const number = row.type === 'delete' ? row.oldLineNumber : row.newLineNumber;
        if (row.type === comment.side && number === comment.line && row.content.replace(/\r$/, '') === comment.code.replace(/\r$/, '')) {
          return { ...comment, snapshotPath: file.filePath, snapshotLine: nextLine };
        }
        if (row.type !== 'delete') nextLine++;
      }
    }
  }
  return comment;
}

export class ReviewHistory {
  private readonly updating = new Set<string>();
  constructor(private readonly directory: string, private readonly diffs: GitService) {}

  private folder(pty: string, cwd: string) {
    return path.join(this.directory, createHash('sha256').update(JSON.stringify([pty, cwd])).digest('hex'));
  }

  private async latest(folder: string): Promise<Baseline | null> {
    try {
      const saved = JSON.parse(await fs.readFile(path.join(folder, 'latest.json'), 'utf8')) as Baseline;
      if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(saved.id)) throw new Error('The review snapshot is corrupted.');
      return saved;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  async last(pty: string, cwd: string): Promise<SentReview | null> {
    const latest = await this.latest(this.folder(pty, cwd));
    return latest && { id: latest.id, comments: latest.comments };
  }

  private env(folder: string, index: string, alternateObjects: string) {
    return { ...process.env, GIT_INDEX_FILE: index, GIT_OBJECT_DIRECTORY: path.join(folder, 'objects'),
      GIT_ALTERNATE_OBJECT_DIRECTORIES: JSON.stringify(alternateObjects.replace(/\\/g, '/')) };
  }

  private async copyIndex(root: string, destination: string) {
    const source = (await git(root, ['rev-parse', '--path-format=absolute', '--git-path', 'index'])).trim();
    try { await fs.copyFile(source, destination); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  }

  async send(pty: string, cwd: string, comments: ReviewComment[], deliver: () => Promise<void>): Promise<SentReview> {
    const folder = this.folder(pty, cwd);
    return this.update(folder, () => this.captureAndSend(folder, cwd, comments, deliver));
  }

  async clear(pty: string, cwd: string, id: string): Promise<void> {
    const folder = this.folder(pty, cwd);
    await this.update(folder, async () => {
      const saved = await this.latest(folder);
      if (!saved) return;
      if (saved.id !== id) throw new Error('The review snapshot has changed. Reopen Review.');
      await fs.rm(path.join(folder, saved.id), { recursive: true, force: true, maxRetries: 4 });
      await fs.unlink(path.join(folder, 'latest.json'));
    });
  }

  private async update<T>(folder: string, action: () => Promise<T>): Promise<T> {
    if (this.updating.has(folder)) throw new Error('A review update is already in progress.');
    this.updating.add(folder);
    try { return await action(); }
    finally { this.updating.delete(folder); }
  }

  private async captureAndSend(folder: string, cwd: string, comments: ReviewComment[], deliver: () => Promise<void>): Promise<SentReview> {
    const previous = await this.latest(folder);
    const id = randomUUID();
    const snapshot = path.join(folder, id);
    const root = (await git(cwd, ['rev-parse', '--show-toplevel'])).trim();
    const alternateObjects = (await git(root, ['rev-parse', '--path-format=absolute', '--git-path', 'objects'])).trim();
    const index = path.join(snapshot, 'index');
    await fs.mkdir(path.join(snapshot, 'objects'), { recursive: true });
    const env = this.env(snapshot, index, alternateObjects);
    const temp = path.join(snapshot, 'metadata.json');
    try {
      await this.copyIndex(root, index);
      await git(root, ['add', '-A', '--', '.'], env);
      const tree = (await git(root, ['write-tree'], env)).trim();
      const raw = await git(root, ['diff', '--cached', '--no-color', '--no-ext-diff', '--no-textconv', '--find-renames', '--unified=3', '--'], env);
      const files = this.diffs.parseUnifiedDiff(raw);
      const baseline: Baseline = { id, tree, root, alternateObjects, comments: comments.map(c => position(c, files)) };
      await fs.writeFile(temp, JSON.stringify(baseline));
      const manifest = path.join(folder, 'latest.json');
      await fs.rename(temp, manifest);
      try {
        await deliver();
      } catch (error) {
        if (previous) {
          await fs.writeFile(temp, JSON.stringify(previous));
          await fs.rename(temp, manifest);
        } else {
          await fs.unlink(manifest);
        }
        throw error;
      }
      if (previous) await fs.rm(path.join(folder, previous.id), { recursive: true, force: true }).catch(() => {});
      return { id, comments: baseline.comments };
    } catch (error) {
      await fs.rm(snapshot, { recursive: true, force: true });
      throw error;
    }
  }

  async changes(pty: string, cwd: string, id: string): Promise<GitDiffFile[]> {
    const folder = this.folder(pty, cwd);
    const baseline = await this.latest(folder);
    if (!baseline || baseline.id !== id) throw new Error('The review snapshot has changed. Reopen Review.');
    const snapshot = path.join(folder, baseline.id);
    const index = path.join(snapshot, 'compare-' + randomUUID());
    const env = this.env(snapshot, index, baseline.alternateObjects);
    try {
      await this.copyIndex(baseline.root, index);
      await git(baseline.root, ['add', '-N', '-A', '--', '.'], env);
      const raw = await git(baseline.root, ['diff', '--no-color', '--no-ext-diff', '--no-textconv', '--find-renames', '--unified=2', baseline.tree, '--'], env);
      return this.diffs.parseUnifiedDiff(raw);
    } finally {
      await fs.rm(index, { force: true });
    }
  }
}
