// What each of these items is swapped in for. Once all five enemies are known, it is no spare unless at
// least one of them causes that need. Items that are not here help against any team.
const SPARE_NEEDS = {
  'Maw of Malmortius': ['ap'], "Wit's End": ['ap'], 'Force of Nature': ['ap'], 'Kaenic Rookern': ['ap'],
  "Banshee's Veil": ['ap', 'cc'],
  'Mercurial Scimitar': ['cc'], 'Edge of Night': ['cc'], "Mikael's Blessing": ['cc'],
  'Mortal Reminder': ['healing'], 'Chempunk Chainsword': ['healing'], Morellonomicon: ['healing'], Thornmail: ['healing'],
  "Serpent's Fang": ['shields'], "Oceanid's Trident": ['shields'],
  "Lord Dominik's Regard": ['tanks'], Terminus: ['tanks'], 'Black Cleaver': ['tanks'], 'Void Staff': ['tanks'],
  "Liandry's Torment": ['tanks'],
  "Randuin's Omen": ['crit']
};

/** Up to three items to swap in later in the game. */
function suggestSpares(ctx) {
  const {
    items, draftEnemyList, draftAdBurstCount, draftApBurstCount, group, isCritMeleeBuild, isCritCore2,
    isSupportRole, isCritItem, threatSet, effArchetype, hasSuppressionEnemy, heldBack, overLimit, draftCtx
  } = ctx;

  // ==================== 7. SPARE / FLEX COUNTER ITEMS (ALL 144 CHAMPS × ALL SCENARIOS) ====================
  const spareItems = (() => {
    const curNames = items.map(x => x.item);
    const curSet = new Set(curNames);
    const LW_ITEMS = ARMOR_PEN_PCT_ITEMS;
    const ANTI_HEAL_SET = new Set(['Mortal Reminder', 'Morellonomicon', 'Thornmail', 'Chempunk Chainsword']);
    const SHIELD_BREAK_SET = new Set(["Serpent's Fang", "Oceanid's Trident"]);
    const blacklistSet = new Set((DB?.blacklist?.items || []));

    const enList = draftEnemyList;
    const spApCnt = enList.filter(e => (e.tags || []).includes('ap') || String(e.archetype || '').startsWith('AP')).length;
    const spAdBurstCnt = draftAdBurstCount;
    const spApBurstCnt = draftApBurstCount;
    const spCcCnt = enList.filter(e => (e.tags || []).includes('cc')).length;
    const spPokeCnt = enList.filter(e => (e.tags || []).includes('poke')).length;

    const behind = {
      ap: enList.filter(dealsMagicDamage),
      cc: enList.filter(hasAnswerableCc),
      healing: enList.filter(healsInFights),
      shields: enList.filter(shieldsInFights),
      tanks: enList.filter(e => e.archetype === 'Tank' || e.archetype === 'Engage Support' || (e.tags || []).includes('tanks')),
      crit: enList.filter(isCritEnemyChamp),
      burst: enList.filter(e => (e.tags || []).includes('burst') || /Assassin/.test(e.archetype))
    };
    const isCaused = (need) => behind[need].length > 0 || Boolean(draftCtx?.manualThreats?.has(need));
    const isTeamKnown = enList.length >= 5;
    const isPointless = (name) => !(ctx.b.core.includes(ON_HIT_FLEX) && name===ON_HIT_FLEX) && isTeamKnown && SPARE_NEEDS[name] && !SPARE_NEEDS[name].some(isCaused);

    const isProtectedSpareTarget = (idx) => {
      if (idx === 0) return true;
      if ((group === 'ADC' || isCritMeleeBuild || isCritCore2) && idx === 1) return true;
      if (group === 'ENCHANTER' && isSupportRole && idx === 1) return true;
      if (isSupportRole && idx === 0 && SUPPORT_STARTER_ITEMS.has(curNames[idx])) return true;
      return false;
    };

    const hasActiveInBuild = curNames.some(nm => isWrfActiveItem(nm));
    const pickSpareTargetSlot = (candName) => {
      if (ctx.onHitPreset) return validOnHitFlex(candName) ? 4 : -1;
      // Wild Rift allows only 1 Active item: never show a 2nd Active item in FLEX HUD once an Active is in the build!
      if (isWrfActiveItem(candName) && hasActiveInBuild) return -1;
      const exclIdx = findWrfExclusiveConflictIdx(candName, curNames);
      const isDuplicate = (test) => test(candName) && curNames.some((nm, idx) => idx !== exclIdx && test(nm));
      if (isDuplicate(isWrfAntiHeal) || isDuplicate(isWrfAntiShield)) return -1;
      if (exclIdx !== -1) return isProtectedSpareTarget(exclIdx) ? -1 : exclIdx;

      const incomingCrit = isCritItem(candName);
      const scanOrder = [4, 3, 2, 1];
      const scan = (nonCritOnly) => {
        for (const idx of scanOrder) {
          if (idx >= curNames.length || isProtectedSpareTarget(idx)) continue;
          const old = curNames[idx];
          if (old === 'Infinity Edge' && (group === 'ADC' || isCritMeleeBuild)) continue;
          if (old === "Rabadon's Deathcap" && group === 'AP') continue;
          if (nonCritOnly && !incomingCrit && isCritItem(old)) continue;
          return idx;
        }
        return -1;
      };
      const hit = scan(true);
      return hit !== -1 ? hit : scan(false);
    };

    const cands = [];
    const addSpare = (prio, name, tag, reason) => {
      if (!name || !ITEMS_BY_NAME[name] || blacklistSet.has(name) || curSet.has(name) || isPointless(name)) return;
      if (cands.some(c => c.item === name)) return;
      const tIdx = pickSpareTargetSlot(name);
      if (tIdx === -1) return;
      cands.push({
        prio,
        item: name,
        tag,
        reason,
        targetIdx: tIdx,
        replaceItem: curNames[tIdx]
      });
    };

    // On-Hit's default is useful for DPS even without AP; Maw is a distinct anti-magic-burst option.
    if(ctx.onHitPreset || witsFits(ctx)) {
      const f=ctx.flexThreatEvidence || flexThreatEvidence(ctx);
      if(ctx.b.core.includes(ON_HIT_FLEX)) addSpare(97,ON_HIT_FLEX,'ON-HIT DEFAULT','Return to attack speed, on-hit damage, MR and Tenacity.');
      if(f.magicBurst.length) addSpare(ctx.onHitPreset?98:84,'Maw of Malmortius','VS AP BURST',
        'Magic Lifeline if '+f.magicBurst.map(e=>e.name).join(', ')+' burst becomes decisive.');
    }
    // 1) AP / Magic Defense (key in Mixed AP+AD games like Kai'Sa vs 3 AP + Master Yi!)
    if (behind.ap.length >= 1 || threatSet.has('ap') || spApBurstCnt >= 1) {
      const p = (spApCnt >= 3 || threatSet.has('ap')) ? 96 : (spApCnt >= 1 ? 80 : 71);
      const ifFed = spApCnt === 0 && behind.ap.length ? `If ${behind.ap.map(e => e.name).join(' or ')} gets fed` : `If AP fed (${spApCnt || 2}+ AP)`;
      if (group === 'ADC') {
        if (effArchetype === 'On-Hit') {
          addSpare(p, "Wit's End", 'VS AP', `${ifFed}: +45 MR, +50% AS & 20% Tenacity`);
          addSpare(p - 8, "Amaranth's Twinguard", 'MIXED DEF', 'Late-game Armor + MR + 20% Tenacity vs mixed burst');
        } else {
          addSpare(p, 'Maw of Malmortius', 'VS AP', `${ifFed}: +45 MR & Magic Lifeline Shield`);
          addSpare(p - 10, "Wit's End", 'VS AP', 'If AP fed & Lifeline taken: +45 MR, +50% AS & Tenacity');
        }
      } else if (group === 'AD_MELEE') {
        addSpare(p, 'Maw of Malmortius', 'VS AP', `${ifFed}: +45 MR & Magic Lifeline Shield`);
        addSpare(p - 8, 'Force of Nature', 'VS AP', 'High MR + Move Speed if AP dominates late fights');
      } else if (group === 'AP') {
        addSpare(p, "Banshee's Veil", 'VS AP/CC', 'Spell Shield + 40 MR blocks AP catch & burst');
      } else if (group === 'TANK') {
        addSpare(p, 'Kaenic Rookern', 'VS AP', '+80 MR + 14% Max HP Magic Shield vs AP poke/burst');
        addSpare(p - 6, 'Force of Nature', 'VS AP', 'Scaling MR + Move Speed vs sustained Magic DPS');
      } else if (group === 'ENCHANTER') {
        addSpare(p, 'Locket of the Iron Solari', 'VS AP', 'Team-wide Shield + MR absorbs AoE AP burst');
        addSpare(p - 6, "Banshee's Veil", 'VS AP', 'Spell Shield + 40 MR protects backline positioning');
        addSpare(p - 10, 'Harmonic Echo', 'HEAL AMP', 'Amplifies heals & shields across teammates vs AoE magic');
      }
    }

    // 2) AD Burst / Dive / Assassin Survival
    if (spAdBurstCnt >= 1 || threatSet.has('burst') || behind.crit.length >= 1) {
      const p = (spAdBurstCnt >= 1 || threatSet.has('burst')) ? 92 : 74;
      if (group === 'ADC') {
        addSpare(p, 'Guardian Angel', 'VS DIVE', 'If AD assassin/diver fed: +40 Armor & Revive Stasis');
        if (effArchetype === 'Crit') addSpare(p - 6, 'Immortal Shieldbow', 'VS BURST', 'Lifeline Shield + 25% Crit keeps Crit floor intact');
        else if (effArchetype === 'On-Hit') addSpare(p - 8, "Amaranth's Twinguard", 'SURVIVE', 'Mixed Armor/MR + 20% Tenacity vs dive comps');
      } else if (group === 'AP') {
        addSpare(p, "Zhonya's Hourglass", 'VS DIVE', '2.5s Stasis + 40 Armor denies dive & reset combos');
        addSpare(p - 6, "Banshee's Veil", 'SPELL SHIELD', 'Spell Shield + 40 MR blocks dive engage (non-active)');
        addSpare(p - 10, 'Cosmic Drive', 'KITE MS', '+300 HP + 25 AH + Move Speed to kite divers (non-active)');
      } else if (group === 'AD_MELEE') {
        addSpare(p, "Death's Dance", 'VS AD', 'Delays 30% burst as bleed + heal on takedown');
        addSpare(p - 5, 'Guardian Angel', 'REVIVE', 'Late-game Revive Stasis vs heavy burst');
        addSpare(p - 8, "Sterak's Gage", 'VS BURST', 'Lifeline Shield + 20% Tenacity when engaging');
      } else if (group === 'TANK') {
        if (behind.crit.length >= 1 || threatSet.has('crit')) addSpare(p + 2, "Randuin's Omen", 'VS CRIT', '-30% Crit Damage taken + 75 Armor vs crit carries');
        addSpare(p - 4, 'Gargoyle Stoneplate', 'VS BURST', 'Huge Active Shield absorbs engage burst');
        addSpare(p - 8, 'Frozen Heart', 'VS AS', 'Cuts enemy ADC/On-Hit Attack Speed aura');
      } else if (group === 'ENCHANTER') {
        addSpare(p, "Knight's Vow", 'PEEL CARRY', '+40 Armor + 200 HP & redirects 10% of carry damage (non-active)');
        addSpare(p - 4, "Zhonya's Hourglass", 'VS DIVE', '2.5s Stasis survives assassin dive');
        addSpare(p - 6, 'Locket of the Iron Solari', 'TEAM SHIELD', 'Team-wide Anti-Burst Shield');
        if (behind.crit.length >= 1 || threatSet.has('crit')) addSpare(p - 8, 'Frozen Heart', 'VS CRIT/AS', '+80 Armor + 20 AH & -25% enemy Attack Speed aura');
      }
    }

    // 3) Hard CC / Suppression
    if (hasSuppressionEnemy || behind.cc.length >= 1 || threatSet.has('cc')) {
      const p = hasSuppressionEnemy ? 98 : ((spCcCnt >= 2 || threatSet.has('cc')) ? 86 : 70);
      if (group === 'ADC') {
        addSpare(p, 'Mercurial Scimitar', 'QSS CLEANSE', hasSuppressionEnemy ? 'Rush QSS (1100g) to break Suppression!' : 'Rush QSS (1100g) if CC locks you down');
      } else if (group === 'AD_MELEE') {
        if (hasSuppressionEnemy) addSpare(p, 'Mercurial Scimitar', 'QSS CLEANSE', 'Active QSS breaks Suppression (Cleanse cannot)');
        else if (effArchetype === 'AD Assassin') addSpare(p - 2, 'Edge of Night', 'SPELL SHIELD', 'Blocks key CC spell while diving backline');
        else addSpare(p - 4, "Sterak's Gage", 'TENACITY', '+20% Tenacity + Lifeline Shield vs CC chains');
      } else if (group === 'AP') {
        addSpare(p - 2, "Banshee's Veil", 'SPELL SHIELD', 'Blocks engage CC spell + 105 AP & 40 MR');
      } else if (group === 'TANK') {
        addSpare(p - 2, "Amaranth's Twinguard", 'TENACITY', '+20% Tenacity + 30% bonus Armor/MR in long fights');
      } else if (group === 'ENCHANTER') {
        addSpare(p, "Mikael's Blessing", 'CLEANSE ALLY', 'Active Cleanse + Heal saves your carry from CC');
      }
    }

    // 4) Healing / Sustain
    const healers = behind.healing;
    // Always offered when the build has no room for it, and against one fed enemy who heals.
    const needsAntiHeal = threatSet.has('healing') || healers.some(e => draftCtx?.fedEnemies?.has(e.name));
    if (healers.length >= 1 || needsAntiHeal) {
      const p = threatSet.has('healing') ? 90 : 78;
      const who = healers.length ? ` vs ${healers.map(e => e.name).join(', ')}` : '';
      if (ctx.onHitPreset) addSpare(p, ON_HIT_ANTI_HEAL, 'ANTI-HEAL', '50% Grievous Wounds; preserves Terminus' + who);
      else if (group === 'ADC') addSpare(p, 'Mortal Reminder', 'ANTI-HEAL', `If healing snowballs: 50% GW + 30% Armor Pen${who}`);
      else if (group === 'AD_MELEE') {
        addSpare(p, 'Mortal Reminder', 'ANTI-HEAL', `50% Grievous Wounds + 30% Armor Pen${who}`);
        addSpare(p - 4, 'Chempunk Chainsword', 'ANTI-HEAL', `50% Grievous Wounds + HP/AD/Haste${who}`);
      } else if (group === 'AP' || group === 'ENCHANTER') {
        addSpare(p, 'Morellonomicon', 'ANTI-HEAL', `50% Grievous Wounds${who || ' vs enemy healers'} (2550g)`);
      } else if (group === 'TANK') {
        addSpare(p, 'Thornmail', 'ANTI-HEAL', `50% Grievous Wounds + Armor${who || ' vs healing carries'}`);
      }
    }

    // 5) Shields
    if (behind.shields.length >= 1 || threatSet.has('shields')) {
      const p = threatSet.has('shields') ? 85 : 72;
      if (group === 'ADC' || group === 'AD_MELEE') addSpare(p, "Serpent's Fang", 'ANTI-SHIELD', 'If enemy shields feel unbreakable: cuts shields up to 60% Melee / 45% Ranged');
      else if (group === 'AP' || group === 'ENCHANTER') addSpare(p, "Oceanid's Trident", 'ANTI-SHIELD', 'If enemy shields dominate fights: cuts shields up to 60% Single / 45% AoE');
    }

    // 6) Tanks / Frontline Shred
    if (behind.tanks.length >= 1 || threatSet.has('tanks')) {
      const p = threatSet.has('tanks') ? 88 : 73;
      const hasMortalForHeal = curSet.has('Mortal Reminder') && threatSet.has('healing');
      const altPenPrio = hasMortalForHeal ? Math.min(62, p - 26) : p;
      if (group === 'ADC') {
        if (effArchetype === 'On-Hit') {
          addSpare(altPenPrio, 'Terminus', 'TANK SHRED', hasMortalForHeal ? 'Only if team covers Anti-Heal: 30% Dual Pen + resists (replaces Mortal Reminder)' : '30% Armor/Magic Pen + hybrid resists vs tanks');
          addSpare(p - 4, 'Blade of the Ruined King', '%HP SHRED', '7% Current HP On-Hit melts high-HP tanks');
        } else {
          addSpare(altPenPrio, "Lord Dominik's Regard", 'ARMOR PEN', hasMortalForHeal ? 'Only if team covers Anti-Heal: 35% Armor Pen + Giant Slayer (replaces Mortal Reminder)' : '35% Armor Pen + Giant Slayer + 25% Crit shreds armor stackers');
          addSpare(p - 6, 'Blade of the Ruined King', '%HP SHRED', '7% Current HP damage vs Heartsteel/HP stackers');
        }
      } else if (group === 'AP') {
        addSpare(p, "Liandry's Torment", '%HP BURN', '2% Max HP/s burn melts tanky frontline');
        addSpare(p - 4, 'Void Staff', 'MAGIC PEN', '40% Magic Pen cuts MR stackers');
      } else if (group === 'AD_MELEE') {
        addSpare(p, 'Black Cleaver', 'ARMOR SHRED', '30% Armor Shred helps whole team melt tanks');
        addSpare(p - 4, 'Blade of the Ruined King', '%HP SHRED', '9% Current HP On-Hit shred in extended duels');
      } else if (group === 'TANK') {
        addSpare(p - 4, 'Sunfire Aegis', 'EXTENDED DMG', 'AoE burn wins long frontline brawls');
      }
    }

    // 7) Poke / Sustain & Always-Ready Flex Fallbacks (guarantees 2-3 spares for ALL 144 champions!)
    if (spPokeCnt >= 1 || threatSet.has('poke') || cands.length < 2) {
      const p = (spPokeCnt >= 2 || threatSet.has('poke')) ? 76 : 55;
      if (group === 'ADC') {
        if (effArchetype === 'On-Hit') {
          addSpare(p, 'Blade of the Ruined King', 'SUSTAIN', '+12% Lifesteal + slow vs poke & kiting');
          addSpare(p - 8, "Wit's End", 'FLEX MR/AS', '+45 MR + 50% AS + 20% Tenacity');
          addSpare(p - 12, 'Guardian Angel', 'FLEX REVIVE', 'Late-game Revive insurance for teamfights');
        } else {
          addSpare(p, 'Bloodthirster', 'SUSTAIN', '+15% Lifesteal + Overheal Shield vs poke');
          addSpare(p - 8, 'Guardian Angel', 'FLEX REVIVE', 'Late-game Revive insurance for teamfights');
          addSpare(p - 12, 'Maw of Malmortius', 'FLEX MR', '+45 MR + Magic Shield if AP becomes fed');
        }
      } else if (group === 'AP') {
        addSpare(p, "Zhonya's Hourglass", 'FLEX STASIS', '2.5s Stasis + Armor for clutch teamfights');
        addSpare(p - 6, "Banshee's Veil", 'FLEX SHIELD', 'Spell Shield + MR vs catch/poke');
        addSpare(p - 12, 'Riftmaker', 'SUSTAIN', 'Omnivamp + True Damage for extended fights');
      } else if (group === 'AD_MELEE') {
        addSpare(p, 'Sundered Sky', 'SUSTAIN', 'Guaranteed crit heal on first hit in skirmishes');
        addSpare(p - 4, "Death's Dance", 'FLEX DEF', 'Burst bleed delay + reset sustain');
        addSpare(p - 8, 'Guardian Angel', 'FLEX REVIVE', 'Late-game Revive Stasis');
        addSpare(p - 10, "Sterak's Gage", 'FLEX TENACITY', 'Lifeline Shield + 20% Tenacity in teamfights');
        addSpare(p - 12, 'Maw of Malmortius', 'FLEX MR', '+45 MR + Magic Shield if AP gets fed');
        addSpare(p - 14, 'Black Cleaver', 'ARMOR SHRED', '30% Armor Shred + HP & Haste vs frontline');
        addSpare(p - 16, 'Edge of Night', 'SPELL SHIELD', 'Spell Shield blocks key engage CC');
      } else if (group === 'TANK') {
        addSpare(p, "Warmog's Armor", 'REGEN', 'Out-of-combat regen negates siege poke');
        addSpare(p - 6, "Amaranth's Twinguard", 'FLEX DEF', 'Mixed Armor/MR + 20% Tenacity');
        addSpare(p - 12, 'Gargoyle Stoneplate', 'FLEX SHIELD', 'Teamfight active shield');
      } else if (group === 'ENCHANTER') {
        addSpare(p, 'Harmonic Echo', 'HEAL AMP', 'Transfers 30% heal / 35% shield to injured allies');
        addSpare(p - 4, "Knight's Vow", 'PEEL CARRY', '+40 Armor + 200 HP & absorbs 10% of carry damage');
        addSpare(p - 6, 'Staff of Flowing Waters', 'AP + HASTE', 'Grants carry +40 AP & +15 Ability Haste on heal/shield');
        addSpare(p - 8, 'Diadem of Songs', 'SUSTAIN AURA', 'Continuous AoE healing aura in extended teamfights');
        addSpare(p - 10, 'Redemption', 'TEAM HEAL', 'AoE Heal stabilizes team vs poke/siege');
        addSpare(p - 12, 'Locket of the Iron Solari', 'TEAM SHIELD', 'AoE Shield saves carries from burst');
        addSpare(p - 14, "Mikael's Blessing", 'CLEANSE ALLY', 'Cleanse + Heal for carry safety');
      }
    }

    // A few builds already hold most of what their class would swap in.
    if (cands.length < 2) {
      const more = {
        ADC: [['Guardian Angel', 'FLEX REVIVE', 'Late-game Revive insurance for teamfights'], ['Bloodthirster', 'SUSTAIN', '+15% Lifesteal + Overheal Shield'], ['Immortal Shieldbow', 'VS BURST', 'Lifeline Shield + 25% Crit when low on health']],
        AP: [['Cosmic Drive', 'KITE MS', '+300 HP + 25 AH + Move Speed to kite divers'], ["Liandry's Torment", '%HP BURN', '2% Max HP/s burn melts tanky frontline'], ['Infinity Orb', 'FLEX DAMAGE', '+110 AP + 15 Magic Pen to finish low-health targets']],
        TANK: [["Randuin's Omen", 'VS CRIT', '-30% Crit Damage taken + 75 Armor vs crit carries'], ["Dead Man's Plate", 'FLEX ARMOR', '+70 Armor + Move Speed to reach carries']]
      }[group] || [];
      more.forEach(([name, tag, reason], i) => addSpare(40 - i, name, tag, reason));
    }

    // A core lifeline item, such as Immortal Shieldbow, rules Sterak's Gage out. The spell shield is left then.
    if (group === 'AD_MELEE' && behind.cc.length && !cands.some(c => c.item === "Sterak's Gage")) {
      addSpare(38, 'Edge of Night', 'SPELL SHIELD', 'Spell Shield blocks key engage CC');
    }

    // An item this draft asks for but the build has no room for comes first.
    const isHeldBack = (c) => heldBack.includes(c.item) || overLimit.includes(c.item);
    cands.sort((a, z) => isHeldBack(z) - isHeldBack(a) || z.prio - a.prio);
    // Even one enemy is worth a spare, so a need nothing answers yet goes before a second answer to another.
    const isAnswer = (need, name) => (need === 'burst'
      ? BURST_ITEMS.has(name)
      : ANSWERS_LEFT[need].isAnswer(name, ITEMS_BY_NAME[name]?.stats || ''));
    const open = new Set(Object.keys(behind).filter(need => isCaused(need) && !curNames.some(name => isAnswer(need, name))));
    const spares = [];
    for (const c of cands) {
      const answered = [...open].filter(need => (SPARE_NEEDS[c.item] ? SPARE_NEEDS[c.item].includes(need) : isAnswer(need, c.item)));
      if (spares.length >= 3 || !answered.length) continue;
      answered.forEach(need => open.delete(need));
      spares.push(c);
    }
    spares.push(...cands.filter(c => !spares.includes(c)).slice(0, 3 - spares.length));
    if (needsAntiHeal && !spares.some(c => isWrfAntiHeal(c.item))) {
      const antiHeal = cands.find(c => isWrfAntiHeal(c.item));
      if (antiHeal) { if(spares.length<3) spares.push(antiHeal); else spares[2] = antiHeal; }
    }
    const maw=cands.find(c=>c.item==='Maw of Malmortius');
    if(maw && ctx.onHitPreset && ctx.flexThreatEvidence?.magicBurst.length &&
        !spares.some(c=>c.item===maw.item)) {
      if(spares.length<3) spares.push(maw);
      else {
        const at=spares.findLastIndex(c=>!isWrfAntiHeal(c.item)&&c.item!==ON_HIT_FLEX);
        if(at>=0) spares[at]=maw;
      }
    }
    if (ctx.onHitPreset && !curSet.has(ON_HIT_FLEX) && !spares.some(c=>c.item===ON_HIT_FLEX)) {
      const restore=cands.find(c=>c.item===ON_HIT_FLEX);
      if(restore) {
        if(spares.length<3) spares.push(restore);
        else {
          const at=spares.findLastIndex(c=>!isWrfAntiHeal(c.item)&&c.item!=='Maw of Malmortius');
          if(at>=0) spares[at]=restore;
        }
      }
    }
    return spares;
  })();

  Object.assign(ctx, { spareItems });
}
