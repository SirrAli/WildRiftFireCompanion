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
