const assert = require('node:assert/strict');
const { test } = require('node:test');
const { TerminalActivity } = require('../dist/main/terminalActivity.js');

function report(activity, state, app = 'codex') {
  const packet = `\x1b]7501;state=${state}:app=${app}\x1b\\`;
  for (const char of packet) activity.read(char);
}

test('Codex reports one busy period through repeated working packets', () => {
  // Arrange
  const transitions = [];
  const activity = new TerminalActivity(() => transitions.push(activity.state));

  // Act
  report(activity, 'idle');
  report(activity, 'working');
  activity.read('\x1b]0;codex | Ready\x07');
  report(activity, 'working');
  report(activity, 'unknown');
  report(activity, 'working');
  report(activity, 'done');
  report(activity, 'idle');

  // Assert
  assert.deepEqual(transitions, ['working', undefined]);
});

test('a pending Qwen completion cannot clear the Codex indicator', (t) => {
  // Arrange
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const transitions = [];
  const activity = new TerminalActivity(() => transitions.push(activity.state));

  // Act
  report(activity, 'working', 'qwen-code');
  report(activity, 'done', 'qwen-code');
  report(activity, 'working');
  t.mock.timers.tick(1000);
  report(activity, 'blocked');
  report(activity, 'working');
  report(activity, 'idle');
  report(activity, 'working');
  report(activity, 'error');

  // Assert
  assert.deepEqual(transitions, ['working', 'blocked', 'working', undefined, 'working', 'error']);
});
