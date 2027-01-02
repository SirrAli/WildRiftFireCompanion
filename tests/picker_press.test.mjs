import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';
import { ROOT } from './helpers.mjs';

const FILE = path.join(ROOT, 'web/ui/draft-board.js');

// The press guard: a tap counts only on what the finger went down on, and never on a picker that just opened.
function pressGuard() {
  const source = readFileSync(FILE, 'utf8').match(/const PICKER_SETTLE_MS[\s\S]*?\n\}, true\);\n/)[0];
  const on = {};
  const clock = { now: 1_000_000 };
  const setOpenedAt = vm.runInNewContext(`${source}; t => { _pickerOpenedAt = t; }`, {
    Date: { now: () => clock.now }, document: { addEventListener: (type, fn) => { on[type] = fn; } },
  });
  // What is under the finger: an action button on the board, or in the picker.
  const at = (action, inPicker = false) => ({
    closest: sel => (sel === '#picker-modal' ? (inPicker ? {} : null) : (action ? { dataset: { action } } : null)),
  });
  return {
    at,
    open: () => setOpenedAt(clock.now),
    wait: ms => { clock.now += ms; },
    press: target => on.pointerdown({ target }),
    cancel: () => on.pointercancel({}),
    clickCounts: (target, detail=1) => {
      let stopped = false;
      on.click({ target, detail, preventDefault() {}, stopPropagation() { stopped = true; } });
      return !stopped;
    },
  };
}

test('a tap held while the picker opens picks nothing', () => {
  const g = pressGuard();
  g.press(g.at('')); g.wait(40); g.open(); g.wait(60);
  assert.equal(g.clickCounts(g.at('pick', true)), false);
});

test('the second half of a double tap picks nothing', () => {
  const g = pressGuard();
  g.press(g.at('slot')); g.wait(30); assert.equal(g.clickCounts(g.at('slot')), true); g.open();
  g.wait(90); g.press(g.at('pick', true)); g.wait(30);
  assert.equal(g.clickCounts(g.at('pick', true)), false);
});

test('a tap whose button was replaced under the finger does nothing', () => {
  const g = pressGuard();
  g.press(g.at('compute')); g.wait(40);
  assert.equal(g.clickCounts(g.at('swap-build')), false);
});

test('a tap on the open picker, a click without a press, and a tap beside a button count', () => {
  const g = pressGuard();
  g.open(); assert.equal(g.clickCounts(g.at('pick', true)), true);
  g.wait(300); g.press(g.at('pick', true)); g.wait(50);
  assert.equal(g.clickCounts(g.at('pick', true)), true);
  g.press(g.at('')); g.wait(50);
  assert.equal(g.clickCounts(g.at('compute')), true);
});

test('a cancelled finger press cannot block the next Done action', () => {
  const g=pressGuard();
  g.press(g.at('hero'));
  g.cancel();
  g.open();
  assert.equal(g.clickCounts(g.at('done',true)),true);
});
test('keyboard or programmatic activation is not blocked by a stale touch press', () => {
  const g=pressGuard();
  g.press(g.at('hero'));
  g.open();
  assert.equal(g.clickCounts(g.at('done',true),0),true);
  // The genuine second tap opening guard still applies.
  g.press(g.at('pick',true));
  assert.equal(g.clickCounts(g.at('pick',true),1),false);
});
