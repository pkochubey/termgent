const assert = require('node:assert/strict');
const { test } = require('node:test');
const { TerminalActivity } = require('../dist/main/terminalActivity.js');

test('cmd prompt updates its pane directory even when the OSC terminator is split', () => {
  const dirs = [];
  const activity = new TerminalActivity(() => assert.fail('cwd changed activity'), () => {}, cwd => dirs.push(cwd));
  for (const ch of '\x1b]9;9;"C:\\work tree\\проект"\x1b\\C:\\work tree\\проект>') activity.read(ch);
  activity.read('\x1b]9;9;D:\\src\x07\x1b]9;9;relative\x07');
  assert.deepEqual(dirs, ['C:\\work tree\\проект', 'D:\\src']);
});

test('a split capability probe receives exactly one reply on the originating PTY', () => {
  const replies = [];
  const activity = new TerminalActivity(() => assert.fail('probe changed status'), data => replies.push(data));
  for (const char of '\x1b]7501;?\x1b\\') activity.read(char);
  activity.read(replies[0]);
  assert.deepEqual(replies, ['\x1b]7501;?:states=idle,working,done,blocked,error:kinds=permission,question,auth\x1b\\']);
});

for (const app of ['claude-code', 'antigravity', 'qwen-code', 'codex', 'copilot']) {
  test(`${app} uses the same states for work, approval, cancellation and failure`, () => {
    const transitions = [];
    const activity = new TerminalActivity(() => transitions.push(activity.state));
    for (const state of ['working', 'blocked', 'working', 'idle', 'working', 'error', 'clear']) {
      activity.read(`\x1b]7501;app=${app}:state=${state}\x07`);
    }
    assert.deepEqual(transitions, ['working', 'blocked', 'working', undefined, 'working', 'error', undefined]);
  });
}

test('clearing a child or parent reveals the next highest priority state', () => {
  const activity = new TerminalActivity(() => {});
  const report = body => activity.read(`\x1b]7501;${body}\x07`);
  report('state=working');
  report('state=blocked:id=jobs');
  report('state=error:id=jobs/one');
  assert.equal(activity.state, 'error');
  report('state=idle:id=jobs/one');
  assert.equal(activity.state, 'blocked');
  report('state=clear:id=jobs');
  assert.equal(activity.state, 'working');
  activity.read('\x1b]133;A\x07');
  assert.equal(activity.state, undefined);
});
