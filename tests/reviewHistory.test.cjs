const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('node:test');
const { GitService } = require('../dist/main/gitService.js');
const { ReviewHistory } = require('../dist/main/reviewHistory.js');

test('a sent review compares against the files at send time across edits, commits and failed retries', async t => {
  const temp = await fs.mkdtemp(path.join(__dirname, '.review-history-'));
  t.after(() => fs.rm(temp, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 }));
  const repo = path.join(temp, 'repo');
  await fs.mkdir(repo);
  const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8', stdio: 'pipe' }).trim();
  const write = (name, value) => fs.writeFile(path.join(repo, name), value);
  const open = () => new ReviewHistory(path.join(temp, 'reviews'), new GitService());
  const comment = { path: 'example', side: 'delete', line: 2, code: 'removed', text: 'Restore this line' };

  git('init', '-q');
  git('config', 'user.name', 'Review Test');
  git('config', 'user.email', 'test@example.invalid');
  await write('example', 'first\nremoved\nlast\n');
  await write('other', 'before\n');
  git('add', '.');
  git('commit', '-qm', 'initial');
  await write('other', 'already staged\n');
  git('add', 'other');
  await write('example', 'first\nlast\n');
  await write('draft', 'already present\n');
  const index = git('ls-files', '--stage');
  const history = open();
  const sent = await history.send('pane', repo, [comment], async () => {
    await write('example', 'first\nrestored\nlast\n');
    await write('new-file', 'added after review\n');
  });

  assert.equal(sent.comments[0].snapshotLine, 2);
  assert.equal(git('ls-files', '--stage'), index);
  assert.deepEqual(await open().last('pane', repo), sent);
  assert.equal(await history.last('different-pane', repo), null);
  const changes = () => open().changes('pane', repo, sent.id);
  const delta = await changes();
  assert.deepEqual(delta.map(f => f.filePath).sort(), ['example', 'new-file']);
  const edits = delta.find(f => f.filePath === 'example').hunks[0].lines.filter(l => l.type !== 'context');
  assert.deepEqual(edits.map(l => l.content), ['restored']);
  assert.equal(git('ls-files', '--stage'), index);
  git('add', '.');
  git('commit', '-qm', 'apply review');
  assert.deepEqual(await changes(), delta);

  await assert.rejects(history.send('pane', repo, [comment], async () => { throw Error('chat closed'); }), /chat closed/);
  assert.deepEqual(await open().last('pane', repo), sent);
  assert.deepEqual(await changes(), delta);
  const next = await history.send('pane', repo, [comment], async () => {});
  assert.notEqual(next.id, sent.id);
  assert.deepEqual(await history.changes('pane', repo, next.id), []);
});
