import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';
import { ROOT } from './helpers.mjs';

const read = file => readFileSync(path.join(ROOT, file), 'utf8');
const DB = JSON.parse(read('app/src/main/assets/master_wr_7.3g.json'));
const items = Object.fromEntries(DB.items.map(it => [it.name, it]));
const paths = [
  ['Whispering Circlet', 'Diadem of Songs'],
  ['Manamune', 'Muramana'],
  ["Archangel's Staff", "Seraph's Embrace"],
  ["Winter's Approach", 'Fimbulwinter']
];

function setup() {
  const panel = { innerHTML: '' };
  const context = vm.createContext({
    DB, ITEMS_BY_NAME: items, CHAMPS_BY_NAME: {}, SKILL_DATA_CACHE: {}, DD_UNAVAILABLE_CHAMPS: new Set(),
    document: { getElementById: id => id === 'item-modal-panel' ? panel : null },
    escapeHtml: value => String(value),
    renderItemImg: name => `icon:${name}`,
    animateModalOpen: () => {}, sourceTag: value => value,
    getItemUrls: name => ({ primary: items[name]?.icon?.file || name, fallback: '' }),
    getInitials: name => name[0], getRushHint: () => '', reasonLine: () => '',
    getChampUrls: () => ({}), computeWrSkillLevels: () => ({ seq: [] }),
    getDdVer: () => '', getLegacyVer: () => '',
  });
  context.window = context;
  for (const file of ['web/engine/item-rules.js', 'web/ui/item-modals.js', 'web/ui/overlay-bridge.js']) {
    vm.runInContext(read(file), context);
  }
  return { context, panel };
}

test('all four Tear upgrade forms map to the real shop purchase, with both forms retaining Tear exclusivity', () => {
  const { context: c } = setup();
  for (const [purchase, upgrade] of paths) {
    assert.ok(items[purchase] && items[upgrade]);
    assert.equal(c.getShopItemName(upgrade), purchase);
    assert.equal(c.getShopItemName(purchase), purchase);
    assert.equal(c.getWrfItemPurchasePath(purchase).upgraded, upgrade);
    assert.ok(c.getWrfExclusiveGroups(upgrade).has('TEAR_STACK'));
    assert.ok(c.getWrfExclusiveGroups(purchase).has('TEAR_STACK'));
  }
  assert.equal(c.getShopItemName('Infinity Edge'), 'Infinity Edge');
  assert.equal(c.getShopItemHint('Infinity Edge'), '');
});

test('the item modal distinguishes the buyable cost from the final stats and retains evidence', () => {
  const { context: c, panel } = setup();
  for (const [purchase, upgrade] of paths) {
    c.openItemModal(upgrade, { answers: 'Measured build', basis: { source: 'Real games', text: 'Evidence' } });
    assert.ok(panel.innerHTML.includes('NOT SOLD DIRECTLY'));
    assert.ok(panel.innerHTML.includes(`Buy ${purchase} · ${items[purchase].cost}g`));
    assert.ok(panel.innerHTML.includes(`Automatically upgrades to ${upgrade}`));
    assert.ok(panel.innerHTML.includes('Fully Stacked Stats'));
    assert.ok(panel.innerHTML.includes(items[upgrade].stats));
    assert.ok(panel.innerHTML.includes('Measured build Evidence'));
    c.openItemModal(purchase);
    assert.ok(!panel.innerHTML.includes('NOT SOLD DIRECTLY'));
    assert.ok(panel.innerHTML.includes(upgrade));
  }
  c.openItemModal('Infinity Edge');
  assert.ok(!panel.innerHTML.includes('Shop purchase'));
  assert.ok(!panel.innerHTML.includes('Fully Stacked Stats'));
});

test('native HUD has actual shop item names/icons for core and spares without changing underlying recommendation', () => {
  const { context: c } = setup();
  const build = {
    champion: 'Sona', items: paths.map(p => p[1]), swappedItems: [false, true],
    spareItems: [{ item: 'Diadem of Songs', tag: 'FLEX', reason: 'Sustain', targetIdx: 2, replaceItem: 'Infinity Edge' }]
  };
  const before = JSON.stringify(build);
  const hud = c.buildAndroidOverlayPayload(build);
  for (let i = 0; i < paths.length; i++) {
    const [purchase, upgrade] = paths[i];
    assert.equal(hud.slots[i].name, purchase);
    assert.equal(hud.slots[i].url, items[purchase].icon.file);
    assert.ok(hud.slots[i].rushTip.includes(upgrade));
  }
  assert.equal(hud.slots[1].isSwapped, true);
  assert.equal(hud.spareSlots[0].name, 'Whispering Circlet');
  assert.equal(hud.spareSlots[0].swapSlot, 2);
  assert.equal(JSON.stringify(build), before);
});

const questPaths = [
  ['Spectral Sickle', 'Black Mist Scythe'],
  ['Relic Shield', 'Bulwark of the Mountain']
];
const bootPaths = [
  ["Berserker's Greaves", 'Gunmetal Greaves'],
  ['Gluttonous Greaves', 'Immortal Treads'],
  ["Mercury's Treads", 'Chainlaced Crushers'],
  ['Plated Steelcaps', 'Armored Advance'],
  ['Boots of Dynamism', 'Armorcrusher Boots'],
  ['Ionian Boots of Lucidity', 'Crimson Lucidity'],
  ['Boots of Mana', "Spellslinger's Shoes"]
];

test('support quest items show the 500g starter and correct quest condition', () => {
  const { context: c, panel } = setup();
  for (const [purchase, upgrade] of questPaths) {
    assert.equal(c.getShopItemName(upgrade), purchase);
    assert.equal(c.getShopItemName(purchase), purchase);
    assert.equal(c.getWrfItemPurchasePath(upgrade).kind, 'quest');
    assert.equal(c.getShopUpgradeLabel(upgrade), 'QUEST UPGRADE');
    assert.ok(c.getWrfExclusiveGroups(upgrade).has('SUPPORT_STARTER'));
    assert.ok(c.getWrfExclusiveGroups(purchase).has('SUPPORT_STARTER'));
    assert.match(c.getShopItemHint(upgrade), /Support Quest/);
    assert.doesNotMatch(c.getShopItemHint(upgrade), /Mana Charge/);
    c.openItemModal(upgrade);
    assert.ok(panel.innerHTML.includes('Buy ' + purchase + ' · 500g'));
    assert.ok(panel.innerHTML.includes('Upgraded Stats'));
    assert.ok(panel.innerHTML.includes('Support Quest'));
    const hud = c.buildAndroidOverlayPayload({ champion: 'Sona', items: [upgrade] });
    assert.equal(hud.slots[0].name, purchase);
    assert.equal(hud.slots[0].url, items[purchase].icon.file);
  }
});

test('all seven tier 3 boots describe an actual paid upgrade at 10:00+, not an automatic upgrade', () => {
  const { context: c, panel } = setup();
  for (const [purchase, upgrade] of bootPaths) {
    assert.ok(items[purchase] && items[upgrade]);
    assert.equal(c.getWrfItemPurchasePath(upgrade).kind, 'boots');
    assert.equal(c.getShopItemName(upgrade), purchase);
    assert.equal(c.getShopItemName(purchase), purchase);
    assert.equal(items[upgrade].cost - items[purchase].cost, 1000);
    assert.equal(c.getShopUpgradeLabel(upgrade), 'TIER 3 · 10:00+');
    const hint = c.getShopItemHint(upgrade);
    assert.match(hint, /10:00\+ buy upgrade/);
    assert.match(hint, /\+1000g/);
    assert.doesNotMatch(hint, /automatically/);
    c.openItemModal(upgrade);
    assert.ok(panel.innerHTML.includes('Buy ' + purchase + ' · ' + items[purchase].cost + 'g'));
    assert.ok(panel.innerHTML.includes('Tier 3 Stats'));
    assert.ok(panel.innerHTML.includes('10:00+ buy the upgrade'));
    assert.ok(!panel.innerHTML.includes('NOT SOLD DIRECTLY'));
    assert.ok(!panel.innerHTML.includes('Mana Charge'));
    const hud = c.buildAndroidOverlayPayload({ champion: 'Sona', items: [], bootT2: purchase, bootT3: upgrade });
    assert.equal(hud.slots[0].name, purchase);
    assert.equal(hud.slots[0].tier, 'II');
    assert.equal(hud.slots[0].url, items[purchase].icon.file);
    assert.ok(hud.slots[0].rushTip.includes(upgrade));
  }
});

test('an unavailable analysis cannot create or pin an invalid overlay payload', () => {
  const { context: c } = setup();
  assert.equal(c.buildOverlayPayloadFromAnalysis({ champ: null }), null);
  c.AndroidBridge = { pinToOverlay() { assert.fail('must not pin missing champion'); } };
  assert.equal(c.syncToAndroidSystemHud(null), false);
  assert.doesNotThrow(() => c.syncOverlayPayloadSilent(null));
});
