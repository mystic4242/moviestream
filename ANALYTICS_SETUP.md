# MovieStream privacy-first analytics setup

## What is added
- A protected dashboard at `https://admin.movie-stream.site`.
- Cloudflare Workers Analytics Engine dataset `moviestream_visitors`.
- Country, browser, device, site, page-view and active-time aggregates.
- No IP address, raw user-agent, cookie, account, or visitor/session identifier is written to the analytics dataset.
- Movie and anime traffic are reported separately.
- Duration is accumulated only while the page is visible and has recent user activity; it is an estimate, not proof that someone is watching a video.

Unique people and returning individuals are deliberately not measured because that would require a persistent or pseudonymous identifier. Counts are visits/page views, not unique users.

## Cloudflare setup required

1. Deploy the Worker with the updated `wrangler.toml`. The Analytics Engine dataset is created automatically on its first write.
2. Add `admin.movie-stream.site` as a custom domain for the same Worker in Cloudflare Workers & Pages. Keep it proxied through Cloudflare.
3. In Cloudflare Zero Trust, create an Access application for `admin.movie-stream.site`. Use an allow policy for your own email address only. Do not use a public/bypass policy.
4. Copy the Access application's AUD (Application Audience) tag.
5. Add these Worker variables:
   - `ACCESS_TEAM_DOMAIN`: your full team issuer, e.g. `https://YOUR-TEAM.cloudflareaccess.com`.
   - `ACCESS_AUD`: the Access application's AUD tag.
   - `ADMIN_EMAILS`: your permitted email address (comma-separated if you intentionally add more).
6. Redeploy after adding variables. The Worker independently verifies the Access JWT signature, issuer, audience, expiry and email allowlist on every admin request.

## Important checks
- Test the admin URL in a private browser session: it must show the Cloudflare Access login before dashboard content.
- Test the dashboard while signed out: the API must return 401/403.
- Confirm a visit from each public site appears under the matching site.
- The Worker does not read or persist `CF-Connecting-IP`; Cloudflare itself still processes IPs to route traffic and derive country.
- Add an analytics disclosure and retention explanation to the public privacy notice before enabling collection for visitors.
- Functional code is not automatically safe code: review the deployed routes, Access policy, secrets and data handling before public launch.

## Data layout
Analytics Engine blobs:
1. event (`view` or `time`)
2. country code
3. browser family
4. device/OS family
5. site (`movies` or `anime`)
6. normalized page category

The only numeric field is page-view count (1) or active seconds (1–60). No raw URL query string is recorded.
