// Runs web/engine/ on its own, without a browser, for the tests and the accuracy measurement.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { includedFiles } from './build_page.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATABASE = path.join(ROOT, 'app/src/main/assets/master_wr_7.3g.json');

const EXPORTS = [
  'labSimulate','labInputs','labPaths','LAB_PRESETS','LAB_RULES','LAB_PATCH',
  'ALL_ROLES', 'ENEMY_SLOT_LANES', 'state', 'CHAMPS', 'ITEMS', 'useDatabase',
  'computeLocalAnalysis', 'computeTop3Counters', 'confirmedTeamAllies', 'teamFitReasons', 'lockedMatchHero', 'purchasePlan', 'draftInventoryKey', 'trackedInventory', 'computeBestBotPartners', 'computeSmartBans',
  'canUseOnHitLane', 'validOnHitFlex', 'applyThreatsToBuild', 'previewCounterBuild', 'computeSituationalRuneCards', 'getCombinedThreats', 'getBaseDefaultBuild', 'getBaseBuild', 'getRecommendedBuild', 'getCounteredBy',
  'findWrfExclusiveConflict', 'isWrfAntiHeal', 'isWrfAntiShield', 'healsInFights', 'shieldsInFights', 'hasAnswerableCc', 'lockdownWeight', 'cleansableSeconds', 'CHAMPION_KITS', 'damageWeights', 'dealsMagicDamage', 'isCritEnemyChamp', 'resolveChampRankStats', 'isUsableLaneBuild', 'SUPPORT_STARTER_ITEMS',
  'HEAVY_LOCKDOWN_CC', 'SUPPRESSION_CHAMPS', 'CC_IMMUNE_CHAMPS',
  'RUNE_ICON_MAP', 'measuredLoss', 'divesOrBursts', 'harassesFromRange', 'HIGH_AS_ONHIT_NAMES',
];

/** A fresh engine with its own state, using the given database object. */
export function loadEngine(database) {
  const source = includedFiles()
    .filter(name => name.startsWith('engine/'))
    .map(name => readFileSync(path.join(ROOT, 'web', name), 'utf8'))
    .join('\n');
  // The page sets this one from its address before the engine files.
  const make = new Function(`'use strict'; const IS_OVERLAY_MODE = false;
    ${source}
    const CHAMPS = () => CHAMPS_BY_NAME, ITEMS = () => ITEMS_BY_NAME;
    return { ${EXPORTS.join(', ')} };`);
  const engine = make();
  engine.useDatabase(structuredClone(database));
  return engine;
}

/** The app's database, or any other JSON file, gzipped or not. */
export function readDatabase(file = DATABASE) {
  const bytes = readFileSync(file);
  return JSON.parse(file.endsWith('.gz') ? gunzipSync(bytes) : bytes);
}
