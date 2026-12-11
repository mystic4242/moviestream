# MovieStream

A responsive, no-account streaming discovery frontend. MovieStream uses TMDB for catalogue metadata and the documented AniMate Embed endpoints for playback.

## Included

- Responsive dark cinematic interface
- Trending, popular movies and popular TV
- Poster-first Top 10 section and provider browsing (Nigeria region)
- Multi-search and movie/TV filters
- Detail views and TV season/episode selector
- AniMate iframe playback
- Local watchlist and recently opened titles
- Server-side TMDB token proxy (Cloudflare Worker)
- Unit tests for playback URLs, poster URLs and HTML escaping

## Important launch gates

1. **TMDB commercial permission:** This project is intended to earn advertising revenue. TMDB says revenue-generating applications are commercial and asks developers to contact `sales@themoviedb.org` for commercial licensing. Do not enable live TMDB data on a public monetized site until the appropriate permission is confirmed.
2. **AniMate rights:** The supplied API reference documents player embedding, but confirm the provider's agreement expressly allows your independent domain, audience and ad-supported model.
3. **Advertising:** Apply for ad networks with accurate site details. Never incentivize clicks, create artificial traffic, or place deceptive ads.
4. **Security:** The TMDB read token belongs only in the Worker secret, never in frontend files. Add platform-level rate limiting before public launch. Review privacy, terms, cookie/consent requirements and applicable Nigerian rules.

## Local preview

The UI loads catalogue data through `/api/tmdb`. For a full local preview, deploy the Worker or use Wrangler locally:

```sh
npm test
npx wrangler dev
```

Set the token as a local Worker secret (Wrangler prompts securely). This secret is required or the catalogue will return `503`:

```sh
npx wrangler secret put TMDB_READ_ACCESS_TOKEN
```

For production, deploy with:

```sh
npx wrangler deploy
npx wrangler secret put TMDB_READ_ACCESS_TOKEN
```

Use a TMDB API Read Access Token from the TMDB API settings. It is sent as an Authorization Bearer token by the Worker. Never commit it to Git.

## Deployment note

This project uses Cloudflare Workers Static Assets. `wrangler.toml` serves the root static files and runs the Worker first for `/api/*`. Check current Cloudflare deployment settings for your account before publishing.

## API behavior

Catalogue calls used:
- `/trending/all/week`
- `/movie/popular`
- `/tv/popular`
- `/search/multi`
- `/watch/providers/movie?watch_region=NG` and `/discover/movie` for provider browsing
- `/{movie|tv}/{id}?append_to_response=credits,videos`
- `/tv/{id}/season/{season}`

Playback uses only the documented AniMate endpoints:
- `https://embed.getanimate.tech/embed/movie/{tmdb_id}`
- `https://embed.getanimate.tech/embed/tv/{tmdb_id}/{season}/{episode}`
- Optional resume query: `?t={seconds}`

The app never resolves, stores, or hotlinks signed video stream URLs.

## Attribution

The About & credits panel contains the TMDB attribution notice. Use the official approved TMDB logo and follow current branding instructions if the TMDB permission agreement requires it.

## Test

Run `npm test`. Tests use Node's built-in test runner and need no third-party packages.
