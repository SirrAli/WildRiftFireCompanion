# WRF 5.0 native migration

## Alpha 1 — test the interaction architecture
The existing signed WRF application is unchanged. :nativepreview builds as
`com.wildriftfire.companion.preview`, with its own data sandbox and an
independent launcher. It requests no permissions and includes no WebView, JS
runtime, network client, overlay service, or executable OTA content. Its bundled
catalog and icons come from the same repository assets as stable WRF.

Native Compose screens cover Guides, base guide details, Draft and Tiers.
Draft supports own lane/champion, both teams, off-role picks, explicit Done,
duplicate exclusion, clearing and deliberate slot swapping. The state is saved
across normal activity recreation. Counter computation, personalization, HUD,
Live Sync, other tabs and long-hold drag swapping are not implemented in alpha 1.
The app does not claim these features or simulate recommendations.

## Motion and visual design
- Retain the original WRF midnight, jade and champagne identity. Crimson is
  reserved for enemy selections and danger. Maintain readable contrast.
- Gesture navigation must track the user's finger, accept starts on ordinary
  cards/content, and leave vertical scrolling and interactive horizontal
  controls to the native gesture system. Use the Compose pager.
- Keep adjacent pages composed. Avoid parsing, image decoding, layout churn or
  network work on the UI thread during gestures.
- Use small spring press feedback and a single coordinated motion for each
  action. Do not block input with an intro or delay draft selection.
- Follow Android's animation duration scale. Use native haptics only for
  meaningful selection, and honor the system setting.
- Keep the existing data truthful: no estimated win rates, made-up builds,
  or simulated counter results. Use a visible unavailable value for absent data.
- Request the highest same-resolution display mode; measure actual frames on
  hardware instead of assuming the advertised refresh rate is achieved.

## Acceptance gates
1. Build side-by-side debug APK and run model/catalog tests. Instrumented tests
   cover trusted touch navigation and team picker state. Run on emulator or
   device before claiming gesture success. Compare on Ali's actual phone.
2. Establish frame timing and input-latency baseline on hardware, including fast
   reversals, cancellation, scroll arbitration, picker and lower-end devices.
3. Integrate the existing tested engine through a narrow data/command boundary.
   Preserve all prior verified behaviors and snapshot parity before any port.
   Keep executable OTA content out of the native UI; design a validated data-only
   update mechanism with rollback. Migrate remaining screens and HUD.
4. Only after feature parity, release signing, migration/rollback and security
   review, consider switching the production launcher. No stable release from
   this alpha and no change to its Live Sync contract.

## Alpha 2 — video feedback
- The native pager uses a 24% slow-drag commit threshold with a one-page
  velocity-aware fling and non-bouncy spring. Pages remain full-scale and opaque;
  the bottom indicator follows the live pager offset. Lane controls no longer
  own horizontal scroll gestures. Real-device refresh rate remains unmeasured.
- Landscape uses a side navigation rail, two-column library and guide grids,
  compact tier tiles and side-by-side draft teams. The team picker uses a
  scrollable slot sidebar with inline clear and an independent champion grid.
  Portrait retains fixed-height controls and the picker stays open until Done.
- Cards reuse existing champion portraits as background art. Picks animate in
  place, and hold-and-drag plus the explicit Swap button support both teams.
- Rune and spell images use bundled local mappings. The two items with Data
  Dragon references are downloaded from the versioned catalog URLs during CI
  setup and checked by an offline bitmap-decode device test. No network
  permission is added to the preview. Local offline builds without those assets
  show a labelled unavailable icon instead of an unrelated image.
- The alpha is still an isolated preview, pending hardware confirmation and
  engine/HUD/personalization/Live Sync feature parity. Stable WRF is unaffected.

## Alpha 3 — light swipes
- Slow horizontal drags use the smaller of 6% of the pager width and 18 dp
  after Android touch slop. The landscape rail is excluded from the width.
  The existing native pager still handles velocity, direction and settling.
- Exercise 32 dp slow swipes both ways, a 36 dp flick, a 14 dp slow nudge,
  diagonal list scrolling, and a 32 dp landscape swipe into the draft.
  Keep the long-press swap and picker checks. No changes to stable WRF.

## Native feature migration — alpha 4
- Keep the alpha 3 light swipe behavior and add the remaining four top-level
  destinations (Items, Runes, Stats, Patch).
- Package the same stable engine source files as a restricted, non-UI Android
  JavaScript sandbox. Render its actual counter hero, item, spell and rune
  output using Compose; manually trigger computation after picking. No
  executable download. Golden draft parity is checked on Android.
- Data-only HTTPS Live Sync validates the catalog shape, known schema, time
  and required references before atomic replacement. The bundled database
  remains the recovery path. No changes to stable WRF.
- Native pinned reference HUD with explicit overlay permission, foreground
  notification, drag, minimize and close; Play launches an installed Wild Rift
  package. Guide loadout choices, local custom build slots validated by the
  existing engine, ADC controls and favorite filters preserve offline usage.
- Full in-game interactive draft HUD, detailed ability/matchup and stats
  history views, advanced draft advice/inventory UI, automatic update
  scheduling, and migration of stable preferences remain parity work.
