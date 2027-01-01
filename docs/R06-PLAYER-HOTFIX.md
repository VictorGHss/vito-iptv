# R06 player hotfix

Base: `integration/r05-full-mvp` at `47f635ce6856eea02155380434065481a10da0d9`.
Work branch: `fix/r06-playback`.

## Changes

- The callback attaching the `<video>` node is stable across React renders.
- `WebVideoStage` now attaches or detaches only when the video node is mounted or unmounted. A direct-channel switch leaves that node attached; `PlayerPort.play()` owns HLS replacement.
- HLS and media callbacks are guarded by a playback generation and active instance. Late events from a prior channel cannot update the current session.
- A 20 second startup watchdog reports a recoverable network timeout. Fatal HLS and native HLS errors clear the watchdog and show a diagnostic.
- Rejected `video.play()` calls now set a paused state and show an actionable autoplay message. `resume()` reports failures too.
- Norigin initializes synchronously when the TV shell first renders, before child `useFocusable` registrations. This prevents registration from calling an unset layout adapter.
- The page declares an empty data favicon to avoid a default `/favicon.ico` 404.

## Playback verification

The Playwright Chromium tests use an original synthetic HLS fixture: 30 seconds, H.264 video at 426×240 and AAC sine audio, produced from FFmpeg `testsrc2` and `sine` sources. Its segments remain under `apps/web/tests/fixtures/hls` and are not copied into the production build.

Desktop and `?mode=tv` tests verify `videoWidth > 0`, `readyState >= 2`, playback advancing more than 10 seconds, channel change from Fixture A to Fixture B, and no page or console errors. The final run measured advances of 10.932233 s on desktop and 10.900282 s in TV mode; both reported `videoWidth=426` and `readyState=4`. TV mode also exercises D-pad focus navigation.

The real source smoke test tries the approved TV Câmara and Mux origins. In this cloud Chromium run, each master manifest request failed with `net::ERR_CONNECTION_REFUSED`, and the UI surfaced `CORS_BLOCKED` with `videoWidth=0` and `readyState=0` instead of remaining in loading. A separate shell HTTP probe received HTTP 200 and `Access-Control-Allow-Origin: *` from both origins. This is an environment-specific browser network limitation; playback of those two remote streams is not claimed as validated here.

## Network and policy findings

- R05 has no Content-Security-Policy meta tag or `_headers` policy, so CSP was not blocking playback in the local preview. This hotfix does not weaken or add broad CSP permissions.
- The service worker now returns immediately for every cross-origin request. Cross-origin manifests and segments remain direct browser requests and cannot use the app shell cache.
- Shell HTTP probes at validation time returned HTTP 200 with `Access-Control-Allow-Origin: *` for the approved TV Câmara and Mux master manifests. Chromium in this cloud run could not establish its external media requests and surfaced a CORS/network diagnostic; therefore playback of those remote sources in this browser environment is not claimed as validated. The local HLS fixture did decode and play in Chromium.
- Playback continues to use browser CORS enforcement and the existing origin allowlist. No authentication, DRM, CORS, or CSP control was bypassed.

## Scope and build

Only web source, web tests, web test fixture, and this note changed. `native/android-capacitor` and the R05 APK were not modified. Build with `cd apps/web && npm run build`; tests with `npm test` and `npm run test:e2e`.
