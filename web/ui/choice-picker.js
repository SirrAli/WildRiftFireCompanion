// A service WebView cannot rely on the platform select popup. Keep the select
// as the value and event source, but give touch and keyboard a DOM-only trigger.
let draftChoice = null;
function closeDraftChoice() {
  if (!draftChoice) return false;
  const {dialog, trigger, input} = draftChoice;
  draftChoice = null;
  const typing = document.activeElement === input;
  input.blur();
  dialog.close?.();
  dialog.remove();
  if (trigger.isConnected) trigger.focus({preventScroll:true});
  if (typing) {
    try { window.AndroidBridge?.hideKeyboard?.(); } catch (_) {}
  }
  return true;
}

function enhanceDraftChoices(root) {
  if (draftChoice && !draftChoice.select.isConnected) closeDraftChoice();
  for (const select of root.querySelectorAll('select[data-team-lane],select[data-inventory-add],select[data-lab]')) {
    const lane = select.dataset.teamLane;
    if (!lane && !IS_OVERLAY_MODE) continue;
    const title = lane ? 'Ally · ' + lane :
      select.getAttribute('aria-label') || select.parentElement.firstChild.textContent.trim();
    const field = document.createElement('span');
    field.className = 'choice-field';
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.setAttribute('aria-haspopup','dialog');
    trigger.textContent = lane ? 'Search' : '▾';
    const announce = () => trigger.setAttribute('aria-label',
      title + ' · ' + (select.selectedOptions[0]?.textContent || '') + (lane ? ' · Search' : ''));
    announce();
    select.addEventListener('change', announce);
    select.before(field);
    field.append(trigger, select);
    select.tabIndex = -1;
    select.setAttribute('aria-hidden','true');
    select.setAttribute('inert','');
    trigger.onclick = () => openDraftChoice(select, trigger, title);
  }
}

function openDraftChoice(select, trigger, title) {
  closeDraftChoice();
  const dialog = document.createElement('dialog');
  dialog.id = 'draft-choice';
  dialog.setAttribute('aria-label', title);
  dialog.innerHTML = `<div class="choice-head"><strong></strong>
    <input type="search" aria-label="Search" placeholder="Search" autocomplete="off"
      autocapitalize="none" spellcheck="false" enterkeyhint="search">
    <button type="button" data-clear>Clear</button>
    <button type="button" data-close aria-label="Close">✕</button></div>
    <div class="choice-list"></div>`;
  const input = dialog.querySelector('input');
  const list = dialog.querySelector('.choice-list');
  const clear = dialog.querySelector('[data-clear]');
  const close = dialog.querySelector('[data-close]');
  dialog.querySelector('strong').textContent = title;
  const searchable = !!(select.dataset.teamLane || select.dataset.inventoryAdd);
  input.hidden = clear.hidden = !searchable;
  close.autofocus = true;
  draftChoice = {select, trigger, dialog, input};
  const normalize = s => s.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f\s'’.-]/g,'');
  const options = Array.from(select.options).filter(o=>!o.disabled && (!select.dataset.inventoryAdd || o.value));
  const rows = options.map(option => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = option.text;
    button.setAttribute('aria-pressed', String(option.selected));
    button.onclick = () => {
      closeDraftChoice();
      if (!select.isConnected || !select.contains(option) || option.selected) return;
      select.selectedIndex = option.index;
      select.dispatchEvent(new Event('change',{bubbles:true}));
    };
    list.append(button);
    return {button, key:normalize(option.text.replace(/ \(off-role\)$/,''))};
  });
  const empty = document.createElement('p');
  empty.setAttribute('role','status');
  empty.textContent = 'No matches';
  list.append(empty);
  function filter() {
    const query = normalize(input.value);
    let count = 0;
    for (const row of rows) {
      row.button.hidden = !row.key.includes(query);
      if (!row.button.hidden) count++;
    }
    empty.hidden = count > 0;
    clear.disabled = !input.value;
    list.scrollTop = 0;
  }
  filter();
  input.oninput = filter;
  clear.onclick = () => { input.value = ''; filter(); input.focus(); };
  close.onclick = closeDraftChoice;
  dialog.oncancel = e => { e.preventDefault(); closeDraftChoice(); };
  dialog.onkeydown = e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeDraftChoice(); }
    if (e.key === 'Enter' && e.target === input && !e.isComposing) {
      e.preventDefault();
      const matches = list.querySelectorAll('button:not([hidden])');
      if (matches.length === 1) matches[0].click();
      else input.blur();
    }
  };
  dialog.onclick = e => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeDraftChoice();
  };
  document.body.append(dialog);
  if (dialog.showModal) dialog.showModal();
  else dialog.setAttribute('open','');
  if (select.dataset.teamLane) input.focus();
}
