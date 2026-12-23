// === SILENT DAILY AUTO-OTA PATCH CHECK ===
async function silentDailyOtaCheck(force = false) {
  if (IS_OVERLAY_MODE) return;
  try {
    if (!force && !state.autoSync) return;
    const url = (localStorage.getItem('wrf_ota_url') || '').trim() || 'https://raw.githubusercontent.com/SirrAli/WildRiftFireCompanion/main/app/src/main/assets/master_wr_7.3g.json';
    if (!url.startsWith('https://')) return;
    const last = Number(localStorage.getItem('wrf_ota_last_check') || '0');
    if (!force && Date.now() - last < 60 * 60 * 1000) return;
    localStorage.setItem('wrf_ota_last_check', String(Date.now()));
    const resp = await fetch(url, { cache: 'no-store' });
    if (!resp.ok) return;
    const remote = await resp.json();
    if (!remote || !remote.patch || !Array.isArray(remote.champions)) return;
    const cmpSem = (a, b) => {
      const pa = String(a || '').split('.').map(x => parseInt(x, 10) || 0);
      const pb = String(b || '').split('.').map(x => parseInt(x, 10) || 0);
      for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        const d = (pa[i] || 0) - (pb[i] || 0);
        if (d !== 0) return d;
      }
      return 0;
    };
    const CURRENT_OTA_ENGINE_VER = '{{ENGINE_VERSION}}';
    const schemaCmp = (remote.schemaVersion && DB.schemaVersion) ? cmpSem(remote.schemaVersion, DB.schemaVersion) : 0;
    let htmlNewer = false;
    try {
      const htmlUrl = url.endsWith('master_wr_7.3g.json')
        ? url.slice(0, -'master_wr_7.3g.json'.length) + 'wrf_companion.html'
        : 'https://raw.githubusercontent.com/SirrAli/WildRiftFireCompanion/main/app/src/main/assets/wrf_companion.html';
      const hResp = await fetch(htmlUrl, { cache: 'no-store' });
      if (hResp.ok) {
        const hHead = (await hResp.text()).slice(0, 600);
        const hm = hHead.match(/OTA_ENGINE_VER\s*:\s*([0-9]+(?:\.[0-9]+)*)/);
        if (hm && cmpSem(hm[1], CURRENT_OTA_ENGINE_VER) > 0) htmlNewer = true;
      }
    } catch (_) {}
    const dbNewer = schemaCmp >= 0 && (
      schemaCmp > 0
      || remote.patch !== DB.patch
      || (remote.statsDate && remote.statsDate !== DB.statsDate)
      || (remote.syncedAt && remote.syncedAt !== DB.syncedAt)
    );
    if (dbNewer || htmlNewer) {
      if (window.AndroidBridge && typeof window.AndroidBridge.syncOtaDatabase === 'function') {
        showToast(htmlNewer ? '⚡ New Hot-OTA Engine & Patch found — updating...' : `New Patch ${remote.patch} found — auto-syncing...`, 3500);
        window.AndroidBridge.syncOtaDatabase(url);
      } else {
        showToast(`New Patch ${remote.patch} available on GitHub! Tap Sync Live JSON in Meta tab.`, 4200);
      }
    }
  } catch (_) {}
}
