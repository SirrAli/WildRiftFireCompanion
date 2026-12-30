const LAB_LABELS = {"blade": "current HP", "rage": "Wrath + ramp + repeats", "terminus": "Shadow + dual pen", "edge": "crit damage"};
// Session-only controls. Keep a comparison through a draft redraw without changing the build.
let labSession;
function renderDamageLab(res) {
  const key = res.champ.name+'|'+state.myRole;
  if (labSession?.key !== key) labSession = {key, values:labInputs(), count:3, a:'Draft', b:'On-Hit'};
  const s = labSession;
  s.paths = labPaths(res);
  const pick = side => {
    if (!s.paths.some(([name])=>name===s[side])) s[side] = 'Draft';
    return `<label>Build ${side.toUpperCase()}<select data-lab="${side}">${s.paths.map(([name],idx)=>
      `<option value="${idx}"${s[side]===name?' selected':''}>${escapeHtml(name)}</option>`).join('')}</select></label>`;
  };
  const fields = LAB_FIELDS.map(([key,label,,min,max])=>
    `<label>${label}<input type="number" inputmode="decimal" step="any" min="${min}" max="${max}" required data-lab="${key}" value="${s.values[key]}"></label>`);
  return `<details class="damage-lab"${s.open?' open':''}>
    <summary>Damage Lab <small>Compare basic attacks</small></summary>
    <div class="lab-controls">${pick('a')}${pick('b')}
      <label>Core items<select data-lab="count">${[1,2,3].map(n=>`<option${n===s.count?' selected':''}>${n}</option>`).join('')}</select></label>
      <label>Target<select data-lab="preset"><option value="">Custom</option><option value="light">Light</option><option value="heavy">Tank</option></select></label>
      ${fields.slice(0,4).join('')}
    </div>
    <details><summary>Attacker &amp; model settings</summary>
      <div class="lab-controls">${fields.slice(4).join('')}<label>Attack type<select data-lab="melee"><option value="0">Ranged</option><option value="1"${s.values.melee?' selected':''}>Melee</option></select></label></div>
      <button type="button" data-lab-reset>Reset example stats</button>
    </details>
    <p>Training values, independent of hero level. Edit both sides above. Presets are examples only. No changes to your draft.</p>
    <div data-lab-result aria-live="polite">${labResults(s)}</div>
    <details><summary>How to read this</summary>
      <p>First core items in order, excluding boots and quest starters. Costs can differ. Crit uses its average. The first hit takes one attack interval. DPS counts damage through the kill or the full window, with no overkill.</p>
      <p>Damage multiplier = scale / (scale + nonnegative defense). EHP is your HP divided by this multiplier before enemy penetration. Speed = attacks/s + AS gain × bonus AS / 100, limited by the cap.</p>
      <p>Only listed effects and supported item stats count. No hero passives, skills, extra targets, healing, shields, runes, emblems or spells. Stacks assume continuous hits. Use training mode to check real timing.</p>
    </details>
  </details>`;
}

function labResults(s) {
  const results = [s.a,s.b].map(name=>{
    const ids = s.paths.find(([label])=>label===name)?.[1] || [];
    return ids.length>=s.count ? labSimulate(ids.slice(0,s.count),s.values) : null;
  });
  const best = Math.max(1,...results.map(r=>r?.dps||0));
  const pair = results.map((r,i)=>{
    const id = i?'B':'A';
    if (!r) return `<section>${id} · Missing or incompatible core. Choose another path or fewer items.</section>`;
    const shown = r.effects.map(k=>LAB_LABELS[k]).join(' · ');
    return `<section><strong>${id} · ${Math.round(r.dps)} DPS</strong> <small>${r.cost}g</small>
      <div class="lab-meter"><i style="width:${100*r.dps/best}%"></i></div>
      <b>${r.kill ? 'Kill in '+r.kill.toFixed(2)+'s' : Math.ceil(r.left)+' HP left'}</b> · ${r.hits} hits
      <p>${Math.round(r.physicalEhp)} physical EHP<br>${Math.round(r.magicEhp)} magic EHP</p>
      <p>${r.names.map(n=>escapeHtml(n)).join(' · ')}</p>
      <small>${shown ? 'Modeled · '+shown : 'Stats only'}</small></section>`;
  }).join('');
  const review = results.some(r=>r?.stale) ? '<p role="status">Patch or description changed. Unverified effects disabled.</p>' : '';
  return `${review}<div class="lab-pair">${pair}</div>`;
}

if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('toggle',e=>{
    if (labSession && e.target.classList?.contains('damage-lab')) labSession.open=e.target.open;
  },true);
  function updateLab(e) {
    const el=e.target, box=el.closest?.('.damage-lab'), s=labSession;
    if (!box || !s) return;
    const field=el.dataset.lab;
    if (el.hasAttribute('data-lab-reset') || field==='preset') {
      if (field && !el.value) return;
      if (field) Object.assign(s.values,el.value==='heavy'?{target:6500,armor:220,mr:130}:{target:2200,armor:60,mr:40});
      else s.values=labInputs();
      for (const input of box.querySelectorAll('input[data-lab]')) input.value=s.values[input.dataset.lab];
      const melee=box.querySelector('[data-lab=melee]');
      if (!field && melee) melee.value='0';
      if (!field) box.querySelector('[data-lab=preset]').value='';
    } else if (field==='a'||field==='b') s[field]=s.paths[el.value][0];
    else if (field==='count') s.count=Number(el.value);
    else if (field==='melee') s.values.melee=el.value==='1';
    else if (field && el.validity?.valid) {
      s.values[field]=Number(el.value);
      if (['target','armor','mr'].includes(field)) box.querySelector('[data-lab=preset]').value='';
    }
    const out=box.querySelector('[data-lab-result]'),bad=box.querySelector('input:invalid');
    if (bad) out.textContent='Enter '+bad.min+' to '+bad.max+' for '+bad.parentElement.textContent.trim()+'.';
    else out.innerHTML=labResults(s);
  }
  document.addEventListener('input',e=>{ if (e.target.matches?.('.damage-lab input')) updateLab(e); });
  document.addEventListener('change',e=>{ if (e.target.matches?.('.damage-lab select')) updateLab(e); });
  document.addEventListener('click',e=>{ if (e.target.hasAttribute?.('data-lab-reset')) updateLab(e); });
}
