# R09 UI Redesign Report (`feat/r09-ui-overhaul`)

## Summary

This report documents the completion of the R09 UI overhaul in `feat/r09-ui-overhaul`, integrating the Codex Safari/iOS audit (`ca7abf6`) and mobile header-reveal findings (`8f34691`), preventing virtualized logo 403 request storms, fixing mobile player auto-scroll positioning, and verifying the built production bundle via Playwright screenshots across mobile, desktop, and 10-foot TV viewports.

## Key UI & Engineering Changes

1. **R09 visual overhaul (preserved across worktree)**
   - Modernized surface hierarchy, rounded cards, clean typography (`Space Grotesk` / sans), restrained crimson accent strictly for live indicators/progress, and collapsible technical details across `apps/web/src/shells/{MobileShell,DesktopShell,Tv10FootShell}.tsx`, `apps/web/src/components/*`, `apps/web/src/index.css`, and `packages/ui-tokens/src/tokens.css`.
   - Removed legacy noisy visual elements (halftones, skews, watermarks) and moved `.vito-logo-plate` into `@layer components` in `apps/web/src/index.css` so responsive Tailwind visibility utilities (e.g., `hidden sm:flex`) apply reliably.

2. **Logo 403 circuit-breaker cache (`ca7abf6` remediation)**
   - Context: In Codex audit `ca7abf6`, WebKit logged 134 HTTP 403 responses from `i.imgur.com` and 2 from `a.jsrdn.com` because `VirtualizedCatalogGrid` unmounts/remounts `CompactMediaCard` and reset local `useState(false)`.
   - Added `apps/web/src/utils/imageFallbackCache.ts` with module-level `failedImageUrls` (`Set<string>`) and `failedImageHostCounts` (`Map<string, number>`) using `HOST_FAILURE_THRESHOLD = 3`, exporting `isImageBlocked`, `recordImageFailure`, and `resetImageFailureCacheForTest`. Duplicate failures for the same URL are counted at most once per host so a single bad asset cannot trip a healthy CDN host.
   - Reused `imageFallbackCache` across every image-rendering surface:
     - `apps/web/src/components/CompactMediaCard.tsx` (independent poster and logo blocking with clean monogram/initials fallback)
     - `apps/web/src/components/StreamingHomeView.tsx` (hero logo)
     - `apps/web/src/components/WebVideoStage.tsx` (channel logo)
     - `apps/web/src/components/MediaDetailModal.tsx` (modal artwork)
     - `apps/web/src/shells/Tv10FootShell.tsx` (`TvMediaCard` poster/logo and hero logo, also adding `referrerPolicy="no-referrer"`)
   - Added unit tests in `apps/web/src/utils/imageFallbackCache.test.ts` covering empty/null URLs, single-URL blocking, host circuit-breaker tripping after 3 distinct failures, duplicate URL deduplication, healthy host isolation, and reset behavior.

3. **Mobile auto-scroll & sticky header reveal (`8f34691` integration)**
   - Added `useLayoutEffect` in `apps/web/src/shells/MobileShell.tsx` watching `[activeChannelId, activeItemId]` to reveal the sticky header (`setHeaderHidden(false)`) synchronously whenever a channel or item becomes active, without jumping `window.scrollTo(0, 0)` prematurely inside `MobileShell` so `usePlayerScrollFocus` remains the single scroll owner.
   - Added a 700ms `suppressAutoHideUntilRef` guard in `MobileShell`'s scroll listener so browser scroll-anchoring jumps caused by expanding the player above the catalog do not immediately re-hide the sticky header.
   - Updated `apps/web/src/hooks/usePlayerScrollFocus.ts`:
     - Removed the `data-hidden === 'true'` early return in `measureStickyHeaderOffset()` and measured `Math.max(rect.height, header.offsetHeight)` + `--safe-top` so the offset always reflects the revealed sticky header height (139 px at 390×844).
     - Captured `savedScrollYRef` synchronously in `useLayoutEffect` before paint/auto-scroll.
     - Snapped small `targetTop <= 24` values to `0` so the initial 10 px `vitoSlideUp` entrance transform does not strand the player 2 px under the sticky header.
   - Preserved the always-mounted `<video>` slot inside `WebVideoStage.tsx`.

4. **Visual polish fixes found during screenshot review**
   - **`WebVideoStage.tsx` mobile header stacking:** Switched the player header from `flex-wrap` to `flex-col sm:flex-row sm:items-center sm:justify-between` with `shrink-0` on the action group and `whitespace-nowrap` on the live badge so the channel title (`KiKA (ARD/ZDF)`), live pill, and controls (`CH-`, `CH+`, mute, `Fechar`) never squish or overlap at 390 px.
   - **`.vito-logo-plate` CSS cascade fix (`index.css`):** Wrapped `.vito-logo-plate` in `@layer components` so `hidden sm:flex` hides the redundant logo plate inside the mobile player header.
   - **`StreamingHomeView.tsx` mobile hero CTAs:** Adjusted mobile padding (`p-4 sm:p-7 lg:p-8`) and CTA spacing/size (`text-[13px] sm:text-sm`) so `Assistir agora`, `TV ao vivo`, and `Addons` fit cleanly on one row at 390 px.

## Verification Results

### Unit Tests, Typecheck & Build
- `npm --prefix apps/web test` (Vitest 4.1.12): **8/8 test files passed, 47/47 tests passed** (including 4 tests in `src/utils/imageFallbackCache.test.ts` and 8 tests in `src/adapters/playerAdapter.test.ts`).
- `npm --prefix apps/web run build` (`tsc --noEmit && vite build`): **passed** (0 TypeScript errors, 724 modules transformed, legacy + modern bundles emitted).

### Playwright Preview Capture (`vite preview` serving `apps/web/dist`, Chromium 1255)
Screenshots saved to `/home/antigravity/VictorGHss/vito-iptv/artifacts/r09/screenshots/ui-preview/`:
- `mobile-390-home.png` (390×844) — clean hero with single-row CTAs, crisp `LR` monogram fallback, zero horizontal overflow (`390/390`).
- `mobile-390-player.png` (390×844, opened `KiKA (ARD/ZDF)` from scrolled live catalog at `scrollY = 760`) — `scrollAfter: 0`, `headerHidden: "false"` (`headerBottom: 127 px`), `scrollMarginTop: "139px"`, `playerTop: 141 px` (14 px clear gap below sticky header), `playerBottom: 533.6 px` (above `navTop: 785 px`), `videoTop: 286 px`, `videoBottom: 471.6 px`, `controlsVisible: true`, `clippedButtons: []`.
- `mobile-320-live.png` (320×700) — clean single-column layout, legible logo plates, zero horizontal overflow (`320/320`).
- `desktop-1440-home.png` (1440×900) — balanced sidebar, hero logo plate, horizontal rails, zero horizontal overflow (`1440/1440`).
- `tv-1080p-home.png` (1920×1080, toggled via `Modo TV`) — clean 10-foot overscan layout, D-pad focus highlight, zero horizontal overflow (`1920/1920`).

### Telemetry & Known Observations
- **Live preview image errors (Chromium):** `0` HTTP 403 image responses, `0` broken `<img>` elements, `0` `pageerror`s, `0` console errors across all 4 viewports and live catalog scrolling.
- **Simulated `i.imgur.com` 403 circuit-breaker check (390×844):** Intercepted `https://i.imgur.com/**` with HTTP 403. Initial mount batch issued `16` concurrent requests before the 3rd failure returned; across 8 subsequent virtualized scroll jumps (`600 → 1400 → 2600 → 1200 → 0 → 1800 → 3200 → 0`), **`0`** further requests were issued to `i.imgur.com`.
- **Known follow-up:** In Chromium, browser scroll anchoring shifts `window.scrollY` from `760` to `~1176` when the player stage expands above the catalog before `useLayoutEffect` reads `window.scrollY`, so closing the player restored `scrollY` to `1176` instead of `760`. Capturing the pre-click `scrollY` inside the card click handler or evaluating `overflow-anchor: none` can refine restore precision in a follow-up, and physical iPhone/WebKit 27.2 validation remains pending.
