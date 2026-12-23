const RUNE_ICON_MAP = {
  // 13 Keystones
  'Electrocute':          { tree: 'Domination', slot: -1, local: 'icons/rune_electrocute.png', dd: 'Styles/Domination/Electrocute/Electrocute.png' },
  'Dark Harvest':         { tree: 'Domination', slot: -1, local: 'icons/rune_dark_harvest.png', dd: 'Styles/Domination/DarkHarvest/DarkHarvest.png' },
  'Empowerment':          { tree: 'Precision',  slot: -1, local: 'icons/rune_empowerment.png', dd: 'Styles/Precision/PressTheAttack/PressTheAttack.png' },
  'Lethal Tempo':         { tree: 'Precision',  slot: -1, local: 'icons/rune_lethal_tempo.png', dd: 'Styles/Precision/LethalTempo/LethalTempoTemp.png' },
  'Fleet Footwork':       { tree: 'Precision',  slot: -1, local: 'icons/rune_fleet_footwork.png', dd: 'Styles/Precision/FleetFootwork/FleetFootwork.png' },
  'Conqueror':            { tree: 'Precision',  slot: -1, local: 'icons/rune_conqueror.png', dd: 'Styles/Precision/Conqueror/Conqueror.png' },
  'Grasp of the Undying': { tree: 'Resolve',    slot: -1, local: 'icons/rune_grasp_of_the_undying.png', dd: 'Styles/Resolve/GraspOfTheUndying/GraspOfTheUndying.png' },
  'Guardian':             { tree: 'Resolve',    slot: -1, local: 'icons/rune_guardian.png', dd: 'Styles/Resolve/Guardian/Guardian.png' },
  'Aery':                 { tree: 'Sorcery',    slot: -1, local: 'icons/rune_aery.png', dd: 'Styles/Sorcery/SummonAery/SummonAery.png' },
  'Arcane Comet':         { tree: 'Sorcery',    slot: -1, local: 'icons/rune_arcane_comet.png', dd: 'Styles/Sorcery/ArcaneComet/ArcaneComet.png' },
  'Phase Rush':           { tree: 'Sorcery',    slot: -1, local: 'icons/rune_phase_rush.png', dd: 'Styles/Sorcery/PhaseRush/PhaseRush.png' },
  'First Strike':         { tree: 'Sorcery',    slot: -1, local: 'icons/rune_first_strike.png', dd: 'Styles/Inspiration/FirstStrike/FirstStrike.png' },
  'Ice Overlord':         { tree: 'Resolve',    slot: -1, local: 'icons/rune_ice_overlord.png', dd: '' },

  // Domination Minor (9)
  'Cheap Shot':         { tree: 'Domination', slot: 0, local: 'icons/rune_cheap_shot.png', dd: 'Styles/Domination/CheapShot/CheapShot.png' },
  'Sudden Impact':      { tree: 'Domination', slot: 0, local: 'icons/rune_sudden_impact.png', dd: 'Styles/Domination/SuddenImpact/SuddenImpact.png' },
  'Empowered Attack':   { tree: 'Domination', slot: 0, local: 'icons/rune_empowered_attack.png', dd: '' },
  'Chain Assault':      { tree: 'Domination', slot: 1, local: 'icons/rune_chain_assault.png', dd: '' },
  'Tyrant':             { tree: 'Domination', slot: 1, local: 'icons/rune_tyrant.png', dd: '' },
  'Hubris':             { tree: 'Domination', slot: 1, local: 'icons/rune_hubris.png', dd: '' },
  'Eyeball Collection': { tree: 'Domination', slot: 2, local: 'icons/rune_eyeball_collection.png', dd: 'Styles/Domination/EyeballCollection/EyeballCollection.png' },
  'Relentless Hunter':  { tree: 'Domination', slot: 2, local: 'icons/rune_relentless_hunter.png', dd: 'Styles/Domination/RelentlessHunter/RelentlessHunter.png' },
  'Zombie Ward':        { tree: 'Domination', slot: 2, local: 'icons/rune_zombie_ward.png', dd: 'Styles/Domination/ZombieWard/ZombieWard.png' },

  // Precision Minor (9)
  'Brutal':            { tree: 'Precision', slot: 0, local: 'icons/rune_brutal.png', dd: '' },
  'Triumph':           { tree: 'Precision', slot: 0, local: 'icons/rune_triumph.png', dd: 'Styles/Precision/Triumph.png' },
  'Battle Zeal':       { tree: 'Precision', slot: 0, local: 'icons/rune_battle_zeal.png', dd: '' },
  'Last Stand':        { tree: 'Precision', slot: 1, local: 'icons/rune_last_stand.png', dd: 'Styles/Sorcery/LastStand/LastStand.png' },
  'Cut Down':          { tree: 'Precision', slot: 1, local: 'icons/rune_cut_down.png', dd: 'Styles/Precision/CutDown/CutDown.png' },
  'Coup de Grace':     { tree: 'Precision', slot: 1, local: 'icons/rune_coup_de_grace.png', dd: 'Styles/Precision/CoupDeGrace/CoupDeGrace.png' },
  'Legend: Alacrity':  { tree: 'Precision', slot: 2, local: 'icons/rune_legend_alacrity.png', dd: 'Styles/Precision/LegendAlacrity/LegendAlacrity.png' },
  'Legend: Bloodline': { tree: 'Precision', slot: 2, local: 'icons/rune_legend_bloodline.png', dd: 'Styles/Precision/LegendBloodline/LegendBloodline.png' },
  'Legend: Haste':     { tree: 'Precision', slot: 2, local: 'icons/rune_legend_haste.png', dd: 'Styles/Precision/LegendHaste/LegendHaste.png' },

  // Resolve Minor (10)
  'Demolish':                { tree: 'Resolve', slot: 0, local: 'icons/rune_demolish.png', dd: 'Styles/Resolve/Demolish/Demolish.png' },
  'Font of Life':            { tree: 'Resolve', slot: 0, local: 'icons/rune_font_of_life.png', dd: 'Styles/Resolve/FontOfLife/FontOfLife.png' },
  'Courage of the Colossus': { tree: 'Resolve', slot: 0, local: 'icons/rune_courage_of_the_colossus.png', dd: '' },
  'Unshakeable':             { tree: 'Resolve', slot: 0, local: 'icons/rune_unshakeable.png', dd: '' },
  'Second Wind':             { tree: 'Resolve', slot: 1, local: 'icons/rune_second_wind.png', dd: 'Styles/Resolve/SecondWind/SecondWind.png' },
  'Nullifying Orb':          { tree: 'Resolve', slot: 1, local: 'icons/rune_nullifying_orb.png', dd: 'Styles/Sorcery/NullifyingOrb/Pokeshield.png' },
  'Bone Plating':            { tree: 'Resolve', slot: 1, local: 'icons/rune_bone_plating.png', dd: 'Styles/Resolve/BonePlating/BonePlating.png' },
  'Overgrowth':              { tree: 'Resolve', slot: 2, local: 'icons/rune_overgrowth.png', dd: 'Styles/Resolve/Overgrowth/Overgrowth.png' },
  'Revitalize':              { tree: 'Resolve', slot: 2, local: 'icons/rune_revitalize.png', dd: 'Styles/Resolve/Revitalize/Revitalize.png' },
  'Perseverance':            { tree: 'Resolve', slot: 2, local: 'icons/rune_perseverance.png', dd: '' },

  // Sorcery Minor (11)
  'Axiom Arcanist':        { tree: 'Sorcery', slot: 0, local: 'icons/rune_axiom_arcanist.png', dd: 'Styles/Sorcery/AxiomArcanist/AxiomArcanist.png' },
  'Manaflow Band':         { tree: 'Sorcery', slot: 0, local: 'icons/rune_manaflow_band.png', dd: 'Styles/Sorcery/ManaflowBand/ManaflowBand.png' },
  'Botanist':              { tree: 'Sorcery', slot: 0, local: 'icons/rune_botanist.png', dd: '' },
  'Hextech Flashtraption': { tree: 'Sorcery', slot: 0, local: 'icons/rune_hextech_flashtraption.png', dd: 'Styles/Inspiration/HextechFlashtraption/HextechFlashtraption.png' },
  'Transcendence':         { tree: 'Sorcery', slot: 1, local: 'icons/rune_transcendence.png', dd: 'Styles/Sorcery/Transcendence/Transcendence.png' },
  'Celerity':              { tree: 'Sorcery', slot: 1, local: 'icons/rune_celerity.png', dd: 'Styles/Sorcery/Celerity/CelerityTemp.png' },
  'Absolute Focus':        { tree: 'Sorcery', slot: 1, local: 'icons/rune_absolute_focus.png', dd: 'Styles/Sorcery/AbsoluteFocus/AbsoluteFocus.png' },
  'Scorch':                { tree: 'Sorcery', slot: 2, local: 'icons/rune_scorch.png', dd: 'Styles/Sorcery/Scorch/Scorch.png' },
  'Nimbus Cloak':          { tree: 'Sorcery', slot: 2, local: 'icons/rune_nimbus_cloak.png', dd: 'Styles/Sorcery/NimbusCloak/6361.png' },
  'Gathering Storm':       { tree: 'Sorcery', slot: 2, local: 'icons/rune_gathering_storm.png', dd: 'Styles/Sorcery/GatheringStorm/GatheringStorm.png' },
  'Ixtali Seedjar':        { tree: 'Sorcery', slot: 2, local: 'icons/rune_ixtali_seedjar.png', dd: '' }
};
