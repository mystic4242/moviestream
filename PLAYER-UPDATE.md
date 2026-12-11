# MovieStream player update

## Changes
- Expanded the detail/player dialog to use up to 96vw and 1180px on desktop.
- Increased the playback viewport and gave it a dedicated toolbar and viewing frame.
- Added a Landscape button. It requests fullscreen and then asks the browser to lock the device orientation to landscape where the browser/device supports the Screen Orientation API. Unsupported browsers fall back to fullscreen and ask the viewer to rotate the device manually.
- Added TMDB movie/TV recommendations below the player, using the current title's recommendation endpoint.
- Extended the Worker allowlist for `/movie/{id}/recommendations` and `/tv/{id}/recommendations`.
- Kept AniMate's documented embed URL as the playback source.

## Player-control limitation
The video is rendered inside a cross-origin AniMate iframe. MovieStream cannot safely restyle or control the controls inside that iframe unless AniMate provides a documented player SDK or postMessage API. The iframe's own playback controls remain in charge; MovieStream provides the larger viewing frame and fullscreen/landscape action around it.

## Verification
- `node --check app.js` passed.
- `node --check worker/index.js` passed.
- `npm test` passed: 12 tests, 0 failures, including movie and TV recommendation proxy routes.
- Live playback and physical-device orientation behavior still need verification on the deployed Worker and an Android browser.
