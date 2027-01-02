// Automatic 3-Tier Image Fallback Handler (Primary -> Arena/Legacy Fallback -> Hextech Monogram)
document.addEventListener('error', (e) => {
  const img = e.target;
  if (!img || img.tagName !== 'IMG') return;
  if (img.dataset.isSplash === '1') {
    img.style.display = 'none';
    return;
  }
  const fb = img.getAttribute('data-fallback');
  if (fb && img.dataset.triedFallback !== '1') {
    img.dataset.triedFallback = '1';
    img.src = fb;
    return;
  }
  const initials = img.getAttribute('data-initials') || getInitials(img.getAttribute('alt'));
  const wrapper = document.createElement('div');
  wrapper.className = 'hex-emblem';
  wrapper.title = img.getAttribute('alt') || '';
  wrapper.innerHTML = `<span class="hex-emblem-initials">${escapeHtml(initials)}</span><span class="hex-emblem-wr">WR</span>`;
  if (img.parentNode) img.parentNode.replaceChild(wrapper, img);
}, true);

function triggerHaptic(style = 'light') {
  if (typeof Motion !== 'undefined' && !Motion.haptic()) return;
  try {
    if (window.AndroidBridge && typeof window.AndroidBridge.haptic === 'function') {
      window.AndroidBridge.haptic(style);
    }
  } catch (_) {}
}

function animateModalOpen(modalEl) {
  if (!modalEl) return;
  clearTimeout(modalEl._closeTimer);
  modalEl.classList.remove('hidden', 'modal-backdrop-closing', 'modal-backdrop-open');
  requestAnimationFrame(() => modalEl.classList.add('modal-backdrop-open'));
}

function animateModalClose(modalEl, onDone) {
  if (!modalEl || modalEl.classList.contains('hidden')) {
    if (typeof onDone === 'function') onDone();
    return;
  }
  clearTimeout(modalEl._closeTimer);
  modalEl.classList.remove('modal-backdrop-open');
  modalEl.classList.add('modal-backdrop-closing');
  modalEl._closeTimer = setTimeout(() => {
    modalEl.classList.add('hidden');
    modalEl.classList.remove('modal-backdrop-closing');
    if (typeof onDone === 'function') onDone();
  }, 125);
}

function showToast(msg, duration = 2600) {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.classList.remove('hidden', 'toast-animate-in');
  requestAnimationFrame(() => toast.classList.add('toast-animate-in'));
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => toast.classList.add('hidden'), duration);
}

function copyTextToClipboard(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(() => copyBySelection(text));
      return;
    }
  } catch (_) {}
  copyBySelection(text);
}

function copyBySelection(text) {
  const field = document.createElement('textarea');
  field.value = text;
  field.style.cssText = 'position:fixed;opacity:0';
  document.body.appendChild(field);
  field.select();
  try { document.execCommand('copy'); } catch (_) {}
  field.remove();
}

function openWildRiftFire(url, label = 'WildRiftFire') {
  if (window.AndroidBridge && typeof window.AndroidBridge.openExternalUrl === 'function') {
    window.AndroidBridge.openExternalUrl(url);
    showToast(`Opening ${label} on WildRiftFire...`);
    return;
  }
  try { window.open(url, '_blank', 'noopener,noreferrer'); } catch (_) {}
  copyTextToClipboard(url);
  state.drawerUrl = url;
  document.getElementById('link-drawer-title').textContent = `${label} — WildRiftFire Guide`;
  document.getElementById('link-drawer-input').value = url;
  document.getElementById('link-drawer-open').href = url;
  document.getElementById('link-drawer').classList.remove('hidden');
}

function closeLinkDrawer() { document.getElementById('link-drawer').classList.add('hidden'); }

function tierBadgeClass(tier) {
  if (tier === 'S+') return 'bg-hexGold/25 text-hexGold border border-hexGold/60';
  if (tier === 'S')  return 'bg-hexCyan/20 text-hexCyan border border-hexCyan/50';
  if (tier === 'A')  return 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40';
  if (tier === 'B')  return 'bg-sky-500/15 text-sky-300 border border-sky-500/40';
  if (tier === 'D')  return 'bg-threatRed/20 text-rose-300 border border-threatRed/50';
  return 'bg-slate-700/60 text-slate-300 border border-slate-600';
}
