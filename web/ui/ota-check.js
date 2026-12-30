// === APP UPDATE CHECK: newer page or database on GitHub ===
const CURRENT_OTA_ENGINE_VER = '{{ENGINE_VERSION}}';
const OTA_DB_FILE = 'master_wr_7.3g.json';
const OTA_BASE_URL = 'https://raw.githubusercontent.com/SirrAli/WildRiftFireCompanion/main/app/src/main/assets/';
const OTA_CHECK_EVERY_MS = 15 * 60 * 1000;
const OTA_CHECK_TIMEOUT_MS = 20 * 1000;

// What the loaded database said before the live overlay renamed its patch. Comparing GitHub with the
// renamed patch would report an update on every check until the daily sync catches up.
let _loadedDbStamp = {};
let _otaCheck = null;

function rememberLoadedDatabase(db) {
  _loadedDbStamp = { schemaVersion: db.schemaVersion, patch: db.patch, statsDate: db.statsDate, syncedAt: db.syncedAt };
}

function compareVersions(a, b) {
  const pa = String(a || '').split('.').map(x => parseInt(x, 10) || 0);
  const pb = String(b || '').split('.').map(x => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d !== 0) return d;
  }
  return 0;
}

function isNewerDatabase(remote, loaded) {
  const schemaCmp = (remote.schemaVersion && loaded.schemaVersion) ? compareVersions(remote.schemaVersion, loaded.schemaVersion) : 0;
  if (schemaCmp !== 0) return schemaCmp > 0;
  return remote.patch !== loaded.patch
    || Boolean(remote.statsDate && remote.statsDate !== loaded.statsDate)
    || Boolean(remote.syncedAt && remote.syncedAt !== loaded.syncedAt);
}

// Some networks cannot reach raw.githubusercontent.com. api.github.com serves the same files, but allows
// only 60 requests an hour from one network, so it is used only when the first address fails.
function backupUpdateUrl(url) {
  const m = url.match(/^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\/(.+)$/);
  return m ? `https://api.github.com/repos/${m[1]}/${m[2]}/contents/${m[4]}?ref=${m[3]}` : '';
}

async function fetchUpdateFile(url) {
  try {
    return await downloadUpdateFile(url);
  } catch (error) {
    const backup = backupUpdateUrl(url);
    if (!backup) throw error;
    return downloadUpdateFile(backup);
  }
}

async function downloadUpdateFile(url) {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), OTA_CHECK_TIMEOUT_MS);
  try {
    const resp = await fetch(url, { cache: 'no-store', redirect: 'error', signal: abort.signal, headers: { Accept: 'application/vnd.github.raw, */*' } });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    return await resp.text();
  } finally {
    clearTimeout(timer);
  }
}

// An update replaces the app's own code, so it only ever comes from the app's own GitHub page.
const OTA_DB_URL = OTA_BASE_URL + OTA_DB_FILE;

async function findAppUpdate() {
  const url = OTA_DB_URL;
  const htmlUrl = OTA_BASE_URL + 'wrf_companion.html';
  const [html, json] = await Promise.all([fetchUpdateFile(htmlUrl), fetchUpdateFile(url)]);
  const remote = JSON.parse(json);
  if (!remote || !remote.patch || !Array.isArray(remote.champions)) throw new Error('Unexpected database');
  const pageVer = html.slice(0, 600).match(/OTA_ENGINE_VER\s*:\s*([0-9]+(?:\.[0-9]+)*)/)?.[1] || '';
  return {
    url,
    patch: remote.patch,
    pageVer: pageVer && compareVersions(pageVer, CURRENT_OTA_ENGINE_VER) > 0 ? pageVer : '',
    dbNewer: isNewerDatabase(remote, _loadedDbStamp)
  };
}

// Resolves to 'updating' (the phone is downloading it and the page will reload), 'current' or 'failed'.
function checkForAppUpdate() {
  if (!_otaCheck) {
    _otaCheck = (async () => {
      try {
        const found = await findAppUpdate();
        localStorage.setItem('wrf_ota_last_check', String(Date.now()));
        if (!found.pageVer && !found.dbNewer) return 'current';
        if (!(window.AndroidBridge && typeof window.AndroidBridge.syncOtaDatabase === 'function')) return 'current';
        if (found.pageVer) localStorage.setItem('wrf_update_target', found.pageVer);
        showToast(found.pageVer ? `⬇ Updating app to v${found.pageVer}...` : `⬇ Updating Patch ${found.patch} data...`, 15000);
        window.AndroidBridge.syncOtaDatabase(found.url);
        return 'updating';
      } catch (_) {
        return 'failed';
      }
    })();
    // While the phone downloads, further checks get the same answer; onOtaSyncComplete ends that.
    _otaCheck.then(result => { if (result !== 'updating') _otaCheck = null; });
  }
  return _otaCheck;
}

// APKs up to 4.11.0 answer the page's request for GitHub's files with the copy saved on the phone, so the
// check above fails there after the first update. Their Android side can still download the real files.
function downloadWithoutCheck() {
  if (!(window.AndroidBridge && typeof window.AndroidBridge.syncOtaDatabase === 'function')) return false;
  _otaCheck = Promise.resolve('updating');
  showToast('⬇ Downloading the latest version...', 15000);
  window.AndroidBridge.syncOtaDatabase(OTA_DB_URL);
  return true;
}

async function silentDailyOtaCheck(force = false) {
  if (IS_OVERLAY_MODE) return;
  if (!force) {
    if (!state.autoSync) return;
    const last = Number(localStorage.getItem('wrf_ota_last_check') || '0');
    if (Date.now() - last < OTA_CHECK_EVERY_MS) return;
  }
  await checkForAppUpdate();
}

// The Live Sync button: the app itself first, then tiers and builds. The update check must not wait for
// a sync that is already running, because opening the app starts one.
async function runManualLiveSync() {
  if (state.isCheckingAppUpdate) {
    showToast('🔄 Still checking for a new version...');
    return;
  }
  state.isCheckingAppUpdate = true;
  setHeaderSyncSpinning(true, 'Check');
  showToast(`🔄 Checking for a new version (you have v${CURRENT_OTA_ENGINE_VER})...`, OTA_CHECK_TIMEOUT_MS);
  let result = 'failed';
  try {
    result = await checkForAppUpdate();
  } finally {
    state.isCheckingAppUpdate = false;
  }
  if (result === 'updating' || (result === 'failed' && downloadWithoutCheck())) {
    localStorage.setItem('wrf_sync_after_update', '1');
    return;
  }
  const versionNote = result === 'current'
    ? `✓ App v${CURRENT_OTA_ENGINE_VER} is the latest`
    : `⚠ Could not check for a new version (you have v${CURRENT_OTA_ENGINE_VER})`;
  syncDataAfterUpdateCheck(versionNote);
}

function syncDataAfterUpdateCheck(versionNote) {
  if (state.isSyncingWrfLive || state.isBatchSyncingGuides) {
    setHeaderSyncSpinning(true, '');
    showToast(`${versionNote} • builds are already syncing...`, 4000);
    return;
  }
  setHeaderSyncSpinning(false, '');
  triggerWrfLiveSync(false, versionNote);
}

window.onOtaSyncComplete = function (success, msg) {
  _otaCheck = null;
  if (success) {
    showToast(localStorage.getItem('wrf_update_target') ? '✓ Update downloaded — reopening...' : (msg || 'OTA Database updated! Reloading...'), 3200);
    setTimeout(() => window.location.reload(), 900);
    return;
  }
  const manual = localStorage.getItem('wrf_sync_after_update');
  localStorage.removeItem('wrf_update_target');
  localStorage.removeItem('wrf_sync_after_update');
  if (manual) syncDataAfterUpdateCheck('⚠ The update did not download');
  else showToast(msg || 'OTA sync failed.', 3200);
};

// After a reload: say which version is running now, and finish the sync the button was pressed for.
function reportAppUpdateOnStart() {
  if (IS_OVERLAY_MODE) return;
  const previous = localStorage.getItem('wrf_page_version');
  const target = localStorage.getItem('wrf_update_target');
  const manual = localStorage.getItem('wrf_sync_after_update');
  localStorage.removeItem('wrf_update_target');
  localStorage.removeItem('wrf_sync_after_update');
  localStorage.setItem('wrf_page_version', CURRENT_OTA_ENGINE_VER);
  // Pages before 4.14.0 did not store their version, but they did store when they last checked.
  const updated = previous ? previous !== CURRENT_OTA_ENGINE_VER : Boolean(localStorage.getItem('wrf_ota_last_check'));
  let note = '';
  if (target && compareVersions(CURRENT_OTA_ENGINE_VER, target) < 0) note = `⚠ Still on v${CURRENT_OTA_ENGINE_VER} — v${target} did not install`;
  else if (updated) note = `✓ App updated to v${CURRENT_OTA_ENGINE_VER}`;
  if (manual) syncDataAfterUpdateCheck(note || `✓ App v${CURRENT_OTA_ENGINE_VER} is the latest`);
  else if (note) showToast(note, 5000);
}

function renderAppVersion() {
  document.querySelectorAll('[data-patch]').forEach(el => { el.textContent = DB.patch; });
  const badge = document.getElementById('patch-badge');
  if (badge) badge.textContent = `${DB.patch} • v${CURRENT_OTA_ENGINE_VER}`;
  document.title = `Wild Rift Fire Companion v${CURRENT_OTA_ENGINE_VER} • Patch ${DB.patch}`;
  const label = document.getElementById('ota-status-label');
  if (label) label.textContent = `App v${CURRENT_OTA_ENGINE_VER} • Patch ${DB.patch} • Stats ${DB.statsDate || DB.rosterCutoff}`;
}
