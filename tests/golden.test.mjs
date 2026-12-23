import assert from 'node:assert/strict';
import { test } from 'node:test';
import { playGoldenDrafts, recordedDrafts } from './golden.mjs';

test('recorded drafts get the same answers as before', () => {
  assert.deepEqual(playGoldenDrafts(), recordedDrafts());
});
