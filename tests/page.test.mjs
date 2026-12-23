// The page is what installed phones download, so these are the rules an old APK checks it against
// (MainActivity.kt) plus the page's own update check (web/ui/ota-check.js).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { ROOT } from './helpers.mjs';

const read = (file) => readFileSync(path.join(ROOT, file), 'utf8');
const page = read('app/src/main/assets/wrf_companion.html');
const version = read('web/engine-version.txt').trim();

test('the page was rebuilt after the last change in web/', () => {
  execFileSync(process.execPath, [path.join(ROOT, 'scripts/build_page.mjs'), '--check'], { stdio: 'pipe' });
});

test('installed apps accept the page', () => {
  assert.ok(page.length > 150_000 && page.length < 3_000_000, `${page.length} characters`);
  assert.ok(page.trimStart().startsWith('<!DOCTYPE html>'));
  assert.ok(page.includes('</html>'));
  assert.ok(page.includes('applyThreatsToBuild'));
});

test('the page names its version where phones look for it', () => {
  assert.match(version, /^\d+\.\d+\.\d+$/);
  assert.equal(page.slice(0, 600).match(/OTA_ENGINE_VER:\s*([\d.]+)/)?.[1], version);
  assert.equal(page.match(/CURRENT_OTA_ENGINE_VER = '([\d.]+)'/)?.[1], version);
  assert.ok(!page.includes('{{'), 'a placeholder was not filled in');
});

test('the script in the page has no syntax error', () => {
  const scripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  assert.ok(scripts.length);
  scripts.forEach(code => new Function(code));
});
