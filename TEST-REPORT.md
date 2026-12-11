# MovieStream test report

Last checked: 2026-12-11

## Automated checks

- JavaScript syntax: `app.js` and `worker/index.js` — passed.
- Node test suite: 12 tests passed, 0 failed.
- Coverage includes playback URL construction and validation, poster URL validation, HTML escaping, Worker asset fallback, HTTP method restrictions, missing-token handling, API allowlisting, Bearer token forwarding, safe query filtering, Nigerian provider lookup/discovery, and provider-filter validation.

## Not verified in this environment

- A live TMDB token and live upstream responses.
- Cloudflare deployment configuration and production secret availability.
- Real provider catalogue availability for each service in Nigeria.
- AniMate iframe playback and browser/device visual QA.

If the catalogue still does not load after deployment, open `/api/tmdb/movie/popular` on the deployed site. A `503` means the Worker secret is missing; `401`/`403` means TMDB rejected the token; `502` means the Worker could not reach TMDB.
