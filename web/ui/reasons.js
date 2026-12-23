// ==================== WHY A PICK OR AN ITEM IS RECOMMENDED ====================
// Draws what engine/evidence.js decides. The Wild Rift and Mobile Legends apps look the same here.
const sourceDot = source => `<i class="src-dot src-${source}" aria-hidden="true"></i>`;
const sourceTag = source => `<span class="src-tag src-${source}">${sourceDot(source)}${SOURCE_LABELS[source]}</span>`;

function confidenceChip(level, long) {
  return `<span class="conf conf-${level}" title="How sure the app is"><span class="conf-bars" aria-hidden="true"><i></i><i></i><i></i></span>${CONFIDENCE_LABELS[level]}${long ? ' confidence' : ''}</span>`;
}

const reasonRow = r => `<div class="why-row${r.points < 0 ? ' why-against' : ''}"><span class="why-text">${escapeHtml(r.text)}</span>${sourceTag(r.source)}</div>`;

const REASONS_SHOWN = 2;
/** The confidence and the two strongest reasons; a tap shows the rest and what the words mean. */
function whyBox({ confidence, basis, reasons }, open) {
  const rows = open ? reasons : reasons.slice(0, REASONS_SHOWN), more = reasons.length - REASONS_SHOWN;
  return `<button type="button" data-action="toggle-why" aria-expanded="${!!open}" class="why-box">
    <span class="why-head">${confidenceChip(confidence, true)}<span class="why-basis">${escapeHtml(basis)}</span><span class="why-more">${open ? 'Less ▴' : `${more > 0 ? `+${more} more` : 'Why?'} ▾`}</span></span>
    ${rows.map(reasonRow).join('')}
    ${open ? `<span class="why-legend">${WHY_LEGEND}</span>` : ''}
  </button>`;
}

/** For small cards: the confidence, the best reason against an enemy, and a serious drawback if there is one. */
const SERIOUS_DRAWBACK = -2;
function whyLine({ confidence, reasons }) {
  const best = reasons.find(r => r.enemy && r.points > 0) || reasons.find(r => r.points > 0);
  const drawback = reasons.find(r => r.points <= SERIOUS_DRAWBACK);
  return `<div class="why-line">${confidenceChip(confidence)}${[best, drawback].filter(Boolean).map(r =>
    `<span class="why-line-text${r.points < 0 ? ' why-against' : ''}">${sourceDot(r.source)}<span>${escapeHtml(r.text)}</span></span>`).join('')}</div>`;
}

/** The lines under an item: what it answers in this draft, and what it rests on. */
const itemWhy = ({ answers, basis }) => `${answers ? `<div class="item-answers">${escapeHtml(answers)}</div>` : ''}<div class="item-basis${basis.losing ? ' why-against' : ''}">${sourceDot(basis.source)}<span>${escapeHtml(basis.short)}</span></div>`;

const WHY_LEGEND = 'Real games: counted in Diamond+ matches. Guide: written advice from WildRiftFire. Estimate: the app\'s own prediction, not measured. High confidence means strong evidence, not a sure win.';
