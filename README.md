# MovieStream

A responsive, dark-cinematic movie and TV discovery frontend powered by TMDB, with playback opened through the configured AniMate embed endpoints.

## What's included

- Emerald-accented desktop layout with a fixed left navigation rail.
- Compact floating six-item mobile navigation.
- Featured title carousel, Trending Now, Top 10 Today, Popular Movies and Popular TV Shows.
- Two-column movie/series poster grid on mobile, with ratings on poster artwork.
- Search, genre browsing, top-rated titles, watchlist and local watch history.
- Details modal with synopsis, rating, release year/runtime and TV season/episode selection.
- AniMate player is requested only after the visitor selects **Watch Now** / **Watch Episode**.
- No sign-in, account system or premium/upgrade screens.
- TMDB token remains server-side as a Cloudflare Worker secret.

## Cloudflare configuration

Worker secret:

- `TMDB_READ_ACCESS_TOKEN` — TMDB API Read Access Token (not the v3 API key).

The Worker proxies only the catalogue routes used by the frontend. It also supports genre listing and `discover` requests. Do not place the token in `index.html`, `app.js`, or any public repository file.

## Deploy

This project is configured for a Cloudflare Worker with static assets:

- Worker entry: `worker/index.js`
- Assets directory: project root (`.`)
- API prefix: `/api/tmdb/*`

If Cloudflare is connected to GitHub, commit and push the updated project files and let the configured deployment run. Confirm the Worker secret remains configured after deployment.

## Local checks

```sh
node --check app.js
node --check worker/index.js
npm test
```

## Notes

- Watchlist and watch history are stored in the visitor's browser using local storage. Clearing browser storage clears those lists.
- MovieStream uses TMDB data but is not endorsed or certified by TMDB. See https://www.themoviedb.org/documentation/api/terms-of-use.
- Confirm that you have permission to embed and publicly distribute any playback source before launching publicly. Functional code does not automatically mean a public service is safe or authorized.
