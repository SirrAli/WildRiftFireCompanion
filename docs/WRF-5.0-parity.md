# WRF stable-to-native parity gate

Scope: WRF only; the production application and its Live Sync contract remain unchanged.
The stable repository is the authoritative baseline, not a reduced preview.
A feature is complete only after source comparison, native implementation, and acceptance tests.
The action inventory below is a regression checklist, not a claim of completion.

| Area | Alpha 5 implementation | Still to verify / migrate |
|---|---|---|
| Native navigation | unchanged alpha 4 pager and thresholds | keep all gesture regressions; real device frame timings |
| Guides | lane filters, favorites, verified filter, tier/win/name sorting, base/personalized/on-hit/custom slots, ability reference, engine matchup cards & situational rune advice | exact source/ability coverage, contextual item swap previews, guide source links, remaining sorting choices, persistent per-lane modes |
| Draft | shared session, both teams, picker switching and explicit Done, long-hold swapping, own Auto, manual threats, fed enemies, pool-only, exclusions, team needs, partner spell, same engine, bans/damage/gameplan/rune explanations, inventory recommendations | remaining picker sort/history, clear-team, match/strategy locks, manual spare swaps and core order editing, focus mode, full UI regression against stable |
| HUD | user-started reference and interactive shared-session native Draft HUD | real-game overlay keyboard/orientation/drag, quick settings tile, all stable minimized/expanded/layout/pin behavior |
| Stats | brackets, roles, search, sort win/pick/ban/name/lane, multi-champion comparison and recorded history | complete daily/live history merge and all edge cases |
| Items / Runes / Tiers / Patch | offline lookup, tier/category modes, descriptions, tier search and lane views, notes, engine Damage Lab | full item and rune inspector actions, patch filter controls, lab custom-core editing |
| Sync | validated manual HTTPS data-only sync, atomic local cache | auto-sync schedule and live stats, offline retention and recovery, signed update contract |
| Upgrade | isolated debug preview; stable unaffected | migrate existing local preferences, signature/release process, backup/rollback, security and performance review |

Do not merge or replace stable until all applicable entries, including every stable user action, are covered by corresponding tests. Existing engine outputs are reused, not recreated from assumptions.

## Stable action inventory (static source extraction)

### web/page.html

- [ ] `add-next-enemy`
- [ ] `back-picker`
- [ ] `clear-ally-partner`
- [ ] `clear-enemies`
- [ ] `clear-my-champ`
- [ ] `close-editor-backdrop`
- [ ] `close-guide-backdrop`
- [ ] `close-item-backdrop`
- [ ] `close-link-drawer`
- [ ] `close-picker`
- [ ] `close-picker-backdrop`
- [ ] `close-picker-search`
- [ ] `copy-drawer-url`
- [ ] `hide-hud`
- [ ] `jump-draft-counters`
- [ ] `jump-draft-enemies`
- [ ] `jump-to-enemy-board`
- [ ] `launch-wr-hud`
- [ ] `minimize-hud`
- [ ] `open-external`
- [ ] `open-picker`
- [ ] `refresh-live-stats`
- [ ] `replay-splash`
- [ ] `reset-all-draft`
- [ ] `reset-ota`
- [ ] `restore-hud`
- [ ] `run-analysis`
- [ ] `select-auto-champ`
- [ ] `set-items-view-mode`
- [ ] `switch-picker-team`
- [ ] `switch-tab`
- [ ] `sync-ota`
- [ ] `sync-wrf-live`
- [ ] `toggle-draft-setup`
- [ ] `toggle-draft-threats`
- [ ] `toggle-guide-sort`
- [ ] `toggle-hud`
- [ ] `toggle-ingame-focus`
- [ ] `toggle-picker-sort`
- [ ] `toggle-pool-only`
- [ ] `toggle-swap-enemies`
- [ ] `toggle-verified-only`

### web/ui/app.js

- [ ] `add-wrf-compare`
- [ ] `picker-clear-ally-slot`
- [ ] `picker-clear-enemy-slot`
- [ ] `switch-picker-team`

### web/ui/build-editor.js

- [ ] `close-editor`
- [ ] `editor-close-item-picker`
- [ ] `editor-copy-base`
- [ ] `editor-item-cat`
- [ ] `editor-move-item`
- [ ] `editor-open-item-slot`
- [ ] `editor-open-spell-slot`
- [ ] `editor-pick-boot`
- [ ] `editor-pick-item`
- [ ] `editor-pick-keystone`
- [ ] `editor-pick-primary-rune`
- [ ] `editor-pick-primary-tree`
- [ ] `editor-pick-secondary-rune`
- [ ] `editor-pick-secondary-tree`
- [ ] `editor-pick-skill-order`
- [ ] `editor-pick-spell`
- [ ] `editor-reset-default`
- [ ] `editor-save`
- [ ] `editor-switch-slot`

### web/ui/draft-board.js

- [ ] `apply-ally-partner`
- [ ] `cancel-swap-enemies`
- [ ] `clear-team-ally`
- [ ] `close-picker`
- [ ] `hud-build-choice`
- [ ] `hud-build-lane`
- [ ] `open-guide`
- [ ] `open-picker`
- [ ] `pick-champ`
- [ ] `picker-clear-all-enemies`
- [ ] `picker-clear-ally-slot`
- [ ] `picker-clear-enemy-slot`
- [ ] `picker-done`
- [ ] `picker-jump-ally-slot`
- [ ] `picker-jump-enemy-slot`
- [ ] `remove-enemy`
- [ ] `set-ally-partner-spell`
- [ ] `set-my-role`
- [ ] `set-picker-role`
- [ ] `set-team-fit-need`
- [ ] `swap-enemy-slot`
- [ ] `toggle-fed-enemy`
- [ ] `toggle-picker-ally-swap`
- [ ] `toggle-picker-search`
- [ ] `toggle-picker-swap`
- [ ] `toggle-threat`

### web/ui/draft-results.js

- [ ] `apply-ally-partner`
- [ ] `apply-counter-pick`
- [ ] `apply-spare-swap`
- [ ] `clear-excluded-counters`
- [ ] `clear-spare-swap`
- [ ] `enable-adc-playstyle`
- [ ] `exclude-counter-pick`
- [ ] `inspect-item`
- [ ] `open-build-editor`
- [ ] `restore-counter-pick`
- [ ] `save-adc-playstyle`
- [ ] `send-analysis-hud`
- [ ] `set-loadout-mode`
- [ ] `toggle-draft-counters`
- [ ] `toggle-draft-runes`
- [ ] `toggle-pool-only`
- [ ] `unlock-my-champ`

### web/ui/guide-modal.js

- [ ] `close-guide`
- [ ] `enable-adc-playstyle`
- [ ] `inspect-item`
- [ ] `open-build-editor`
- [ ] `open-wrf`
- [ ] `pin-modal-hud`
- [ ] `refresh-live-ranks`
- [ ] `set-loadout-mode`
- [ ] `set-modal-role`
- [ ] `set-modal-swap`
- [ ] `set-stats-tier`
- [ ] `sync-champ-guide-live`
- [ ] `toggle-favorite`

### web/ui/guides-tab.js

- [ ] `inspect-item`
- [ ] `open-guide`
- [ ] `open-wrf`
- [ ] `pin-card-hud`
- [ ] `set-lane-filter`
- [ ] `set-loadout-mode`
- [ ] `toggle-favorite`

### web/ui/item-modals.js

- [ ] `close-item-modal`

### web/ui/items-tab.js

- [ ] `inspect-item`
- [ ] `open-guide`
- [ ] `set-item-cat`
- [ ] `set-tierlist-role`

### web/ui/matchups-and-abilities.js

- [ ] `open-guide`
- [ ] `select-modal-ability`

### web/ui/meta-tab.js

- [ ] `inspect-item`
- [ ] `inspect-rune`
- [ ] `inspect-spell`
- [ ] `open-guide`

### web/ui/motion.js

- [ ] `open-guide`
- [ ] `switch-tab`
- [ ] `toggle-fav`
- [ ] `toggle-favorite`

### web/ui/reasons.js

- [ ] `toggle-why`

### web/ui/rune-spell-icons.js

- [ ] `inspect-rune`
- [ ] `inspect-spell`

### web/ui/runes-tab.js

- [ ] `inspect-rune`
- [ ] `set-rune-filter`

### web/ui/skills.js

- [ ] `toggle-draft-skills`

### web/ui/stats-tab.js

- [ ] `open-guide`
- [ ] `remove-wrf-compare`
- [ ] `set-wrf-chart-metric`
- [ ] `set-wrf-stats-bracket`
- [ ] `set-wrf-stats-role`
- [ ] `sort-wrf-stats`
- [ ] `toggle-wrf-compare`
