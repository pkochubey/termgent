const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { findSourceLocations } = require('../dist/shared/sourceLocation.js');
const { readSourcePreview } = require('../dist/main/sourcePreview.js');

test('finds compiler and agent locations without taking web URLs or timestamps', () => {
  // Arrange
  const text = 'Ошибка (src/тест.ts:12:8), `C:\\work dir\\foo.ts:3` and "a b.ts":4 at 12:45 https://example.org/a.ts:9';

  // Act
  const matches = findSourceLocations(text);

  // Assert
  assert.deepEqual(matches.map(m => m.location), [
    { path: 'src/тест.ts', line: 12, column: 8 },
    { path: 'C:\\work dir\\foo.ts', line: 3, column: undefined },
    { path: 'a b.ts', line: 4, column: undefined },
  ]);
  for (const match of matches) assert.equal(text.slice(match.index, match.index + match.text.length), match.text);
  assert.equal(findSourceLocations('a.ts:0 b.ts:2:0 c.ts:9999999999999999999').length, 0);
});

test('resolves locations against the originating directory and handles unavailable previews', async t => {
  // Arrange
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'termgent-source-'));
  t.after(() => fs.rm(cwd, { recursive: true, force: true }));
  await fs.writeFile(path.join(cwd, 'example.ts'), 'one\r\ntwo');
  await fs.writeFile(path.join(cwd, 'binary'), Buffer.from([0, 1, 2]));
  await fs.writeFile(path.join(cwd, 'large'), Buffer.alloc(2 * 1024 * 1024 + 1));

  // Act
  const relative = await readSourcePreview(cwd, 'example.ts');
  const absolute = await readSourcePreview(os.tmpdir(), path.join(cwd, 'example.ts'));
  const unavailable = await Promise.all(['missing', 'binary', 'large', '.', 'NUL', '\\\\host\\share\\a.ts'].map(p => readSourcePreview(cwd, p)));

  // Assert
  assert.deepEqual(relative, { path: path.join(cwd, 'example.ts'), text: 'one\r\ntwo' });
  assert.deepEqual(absolute, relative);
  for (const result of unavailable) assert.ok(result.error);
});
