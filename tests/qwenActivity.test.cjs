const assert = require('node:assert/strict');
const { test } = require('node:test');
const { TerminalActivity } = require('../dist/main/terminalActivity.js');

function report(activity, state) {
  activity.read(`\x1b]7501;state=${state}:app=qwen-code\x1b\\`);
}

test('Qwen stays visibly active between a tool call and the next model response', (t) => {
  // Arrange
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const transitions = [];
  const activity = new TerminalActivity(() => transitions.push(activity.state));

  // Act
  report(activity, 'working');
  report(activity, 'done');
  t.mock.timers.tick(140);
  report(activity, 'working');
  t.mock.timers.tick(5000);
  report(activity, 'done');
  t.mock.timers.tick(400);

  // Assert
  assert.deepEqual(transitions, ['working', undefined]);
});

for (const state of ['blocked', 'idle', 'error']) {
  test(`${state} takes effect immediately and cancels any pending completion`, (t) => {
    // Arrange
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const activity = new TerminalActivity(() => {});
    report(activity, 'working');
    report(activity, 'done');

    // Act
    report(activity, state);
    const afterReport = activity.state;
    report(activity, 'working');
    t.mock.timers.tick(1000);

    // Assert
    assert.equal(afterReport, state === 'idle' ? undefined : state);
    assert.equal(activity.state, 'working');
  });
}
