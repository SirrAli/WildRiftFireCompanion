// The Live Sync button and the update check (web/ui/ota-check.js), run without a page.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';
import { ROOT } from './helpers.mjs';

const source = readFileSync(path.join(ROOT, 'web/ui/ota-check.js'), 'utf8').replaceAll('{{ENGINE_VERSION}}', '4.14.0');
const DATABASE = { schemaVersion: '4.7.0', patch: '7.3h', statsDate: '2026-12-22', syncedAt: 'a', champions: [] };

function phone({ published = '4.14.0', remote = DATABASE, offline = false, rawBlocked = false, stored = {}, syncing = false } = {}) {
  const store = new Map(Object.entries(stored));
  const seen = { toasts: [], downloads: [], fetched: [], syncs: 0 };
  const context = vm.createContext({
    AbortController, setTimeout: (fn, ms) => setTimeout(fn, ms).unref(), clearTimeout,
    IS_OVERLAY_MODE: false,
    DB: { ...DATABASE, patch: '7.3i' }, // the live overlay has already renamed the patch
    state: { autoSync: true, isSyncingWrfLive: false, isBatchSyncingGuides: syncing },
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) },
    fetch: async (url) => {
      seen.fetched.push(url);
      if (offline || (rawBlocked && url.startsWith('https://raw.'))) throw new TypeError('Failed to fetch');
      return { ok: true, text: async () => (url.includes('.html') ? `<!DOCTYPE html>\n<!-- OTA_ENGINE_VER: ${published} -->` : JSON.stringify(remote)) };
    },
    showToast: msg => seen.toasts.push(msg),
    setHeaderSyncSpinning: () => {},
    triggerWrfLiveSync: () => { seen.syncs++; },
    AndroidBridge: { syncOtaDatabase: url => seen.downloads.push(url) },
  });
  context.window = context;
  vm.runInContext(source, context);
  context.rememberLoadedDatabase(DATABASE);
  return { context, seen, store };
}

test('the button updates the app even while builds are syncing', async () => {
  const { context, seen, store } = phone({ published: '4.15.0', syncing: true });
  await context.runManualLiveSync();
  assert.equal(seen.downloads.length, 1);
  assert.match(seen.toasts.at(-1), /v4\.15\.0/);
  assert.equal(store.get('wrf_sync_after_update'), '1');
});

test('a patch name from the live site is not mistaken for an update', async () => {
  const { context, seen } = phone();
  await context.runManualLiveSync();
  assert.equal(seen.downloads.length, 0);
  assert.equal(seen.syncs, 1);
});

test('new data on GitHub is downloaded, an older database is not', async () => {
  const newer = phone({ remote: { ...DATABASE, syncedAt: 'b' } });
  assert.equal(await newer.context.checkForAppUpdate(), 'updating');
  const older = phone({ remote: { ...DATABASE, schemaVersion: '4.6.0', syncedAt: 'b' } });
  assert.equal(await older.context.checkForAppUpdate(), 'current');
});

test('when the check fails the button downloads anyway, and says so if that fails too', async () => {
  const { context, seen, store } = phone({ offline: true, syncing: true });
  await context.runManualLiveSync();
  assert.equal(seen.downloads.length, 1);
  context.onOtaSyncComplete(false, 'OTA sync error');
  assert.match(seen.toasts.at(-1), /did not download/);
  assert.equal(store.has('wrf_ota_last_check'), false);
});

test('a network that cannot reach the first address still finds the update', async () => {
  const { context, seen } = phone({ published: '4.15.0', rawBlocked: true });
  assert.equal(await context.checkForAppUpdate(), 'updating');
  assert.ok(seen.fetched.includes('https://api.github.com/repos/SirrAli/WildRiftFireCompanion/contents/app/src/main/assets/wrf_companion.html?ref=main'));
  const reachable = phone();
  await reachable.context.checkForAppUpdate();
  assert.ok(reachable.seen.fetched.every(url => url.startsWith('https://raw.')));
});

test('a failed download is reported and the next press tries again', async () => {
  const { context, seen } = phone({ published: '4.15.0' });
  await context.runManualLiveSync();
  context.onOtaSyncComplete(false, 'OTA sync error');
  assert.equal(seen.syncs, 1);
  await context.runManualLiveSync();
  assert.equal(seen.downloads.length, 2);
});

test('after the reload the app says which version runs', () => {
  const updated = phone({ stored: { wrf_page_version: '4.13.0', wrf_update_target: '4.14.0', wrf_sync_after_update: '1' } });
  updated.context.reportAppUpdateOnStart();
  assert.equal(updated.seen.syncs, 1);
  const stuck = phone({ stored: { wrf_page_version: '4.14.0', wrf_update_target: '4.15.0' } });
  stuck.context.reportAppUpdateOnStart();
  assert.match(stuck.seen.toasts.at(-1), /Still on v4\.14\.0/);
  const firstRun = phone();
  firstRun.context.reportAppUpdateOnStart();
  assert.equal(firstRun.seen.toasts.length, 0);
});

test('an update address saved by an older version is ignored', async () => {
  const { context, seen } = phone({ published: '4.15.0', stored: { wrf_ota_url: 'https://evil.example/master_wr_7.3g.json' } });
  await context.checkForAppUpdate();
  assert.ok(JSON.stringify(seen).includes('raw.githubusercontent.com'));
  assert.ok(!JSON.stringify(seen).includes('evil.example'));
});
