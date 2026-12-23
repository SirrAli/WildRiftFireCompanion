// =======================================================================
// 1. UTILITIES & 3-TIER ZERO-404 IMAGE RESOLVER
// =======================================================================
function escapeHtml(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function renderLaneIcon(lane, cls = 'w-4 h-4') {
  const key = String(lane || '').toLowerCase();
  if (key === 'favorites' || key === 'pool') {
    return `<svg class="${cls} shrink-0" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 2.4l2.92 5.92 6.53.95-4.72 4.6 1.11 6.5L12 17.3l-5.84 3.07 1.11-6.5-4.72-4.6 6.53-.95L12 2.4z" fill="currentColor"/></svg>`;
  }
  let iconFile = 'icons/lane_all.png';
  if (key === 'baron' || key === 'top') iconFile = 'icons/lane_baron.png';
  else if (key === 'jungle') iconFile = 'icons/lane_jungle.png';
  else if (key === 'mid') iconFile = 'icons/lane_mid.png';
  else if (key === 'duo' || key === 'bot' || key === 'adc' || key === 'dragon') iconFile = 'icons/lane_duo.png';
  else if (key === 'support') iconFile = 'icons/lane_support.png';
  return `<span class="inline-block shrink-0 ${cls}" style="background-color:currentColor;-webkit-mask-image:url('${iconFile}');-webkit-mask-size:contain;-webkit-mask-repeat:no-repeat;-webkit-mask-position:center;mask-image:url('${iconFile}');mask-size:contain;mask-repeat:no-repeat;mask-position:center;" aria-hidden="true"></span>`;
}

function renderLanePill(lane, opts = {}) {
  const sizeCls = opts.compact ? 'w-3 h-3' : 'w-3.5 h-3.5';
  const padCls = opts.compact ? 'px-1.5 py-0.5 text-[9px] gap-1' : 'px-2 py-0.5 text-[10px] gap-1.5';
  const toneCls = opts.active
    ? 'bg-hexCyan/18 border-hexCyan/60 text-hexCyan'
    : 'bg-obsidian/85 border-hexGold/35 text-hexGold';
  return `<span class="inline-flex items-center ${padCls} rounded-md border ${toneCls} font-extrabold leading-none whitespace-nowrap">${renderLaneIcon(lane, sizeCls)}<span>${escapeHtml(lane)}</span></span>`;
}
