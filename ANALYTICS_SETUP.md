# MovieStream analytics and admin setup

## Analytics
- Dashboard: `https://admin.movie-stream.site`.
- Analytics storage: aggregated daily totals in the existing D1 database, table `analytics_daily`.
- Country, browser, device, site, page-view and approximate active-time aggregates.
- No IP addresses, raw user-agent strings, cookies, account identifiers or visitor/session IDs are stored in analytics.
- Unique people and returning individuals are deliberately not measured. Counts are page views, not unique visitors.
- Cloudflare itself still processes visitor IP addresses for network delivery and country derivation.

### Analytics database migration
The Worker now writes anonymous daily aggregates directly to D1. No Analytics Engine dataset or Analytics SQL binding is required.
After deploying the updated Worker, open the existing D1 database console and execute only this SQL (the statement is safe to run more than once):

```sql
CREATE TABLE IF NOT EXISTS analytics_daily (
  day TEXT NOT NULL,
  event TEXT NOT NULL CHECK (event IN ('view', 'time')),
  country TEXT NOT NULL,
  browser TEXT NOT NULL,
  device TEXT NOT NULL,
  site TEXT NOT NULL,
  page TEXT NOT NULL,
  visits INTEGER NOT NULL DEFAULT 0,
  active_seconds INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, event, country, browser, device, site, page)
);
CREATE INDEX IF NOT EXISTS idx_analytics_daily_day_event ON analytics_daily(day, event);
```

The system stores daily grouped totals rather than individual visitor event records. Dashboard ranges are 1, 7, 30 and 90 days.

## Custom admin authentication

The admin dashboard uses three separate login fields:
1. Authorized email address.
2. Password, stored as a PBKDF2-HMAC-SHA-256 hash with a unique random salt.
3. One-time passphrase, stored separately as its own PBKDF2 hash and salt.

A successful login atomically consumes the submitted one-time passphrase, creates a random 30-day session and issues a fresh one-time passphrase for your next login. The new passphrase is displayed once immediately after login. The session token is stored only as a SHA-256 hash in D1 and sent in a `Secure; HttpOnly; SameSite=Strict; Path=/` cookie. A used passphrase cannot be reused. While signed in, **Generate next passphrase** can replace the pending passphrase if you need a new one. Save the displayed value before the session expires or you sign out.

Login attempts are rate-limited by a keyed hash of the email address. No client IP is stored for this feature. The admin API rejects cross-origin POST requests. Public registration is not available.

### Required Cloudflare setup

1. Add `admin.movie-stream.site` as a custom domain on the existing `moviestream-catalogue` Worker.
2. Create a Cloudflare D1 database, for example `moviestream-admin`.
3. Open the D1 database console and execute the complete SQL in `worker/admin-schema.sql`.
4. Add a D1 binding to the Worker named `MS_ADMIN_DB`, pointing to that database. If deployments are driven by `wrangler.toml`, add the database's actual ID to the config:
   ```toml
   [[d1_databases]]
   binding = "MS_ADMIN_DB"
   database_name = "moviestream-admin"
   database_id = "YOUR_REAL_D1_DATABASE_ID"
   ```
   Do not deploy a placeholder database ID.
5. Add a Worker secret named `ADMIN_SETUP_TOKEN`. Generate a long random value (at least 32 random bytes) and keep it private. Do not put it in GitHub or frontend code.
6. Ensure the existing Analytics Engine binding `MS_ANALYTICS` and Analytics SQL binding `ANALYTICS_SQL` remain configured.
7. Deploy the Worker after the D1 binding and secret are configured.
8. Visit `https://admin.movie-stream.site`, choose **First-time setup**, enter the setup token, your admin email and a strong password. The Worker generates your first one-time passphrase and signs you in. Save that passphrase immediately.
9. Once setup succeeds, the setup token cannot create another account because the admin credential row already exists. Keep the D1 database private.

### Login and recovery notes
- Every fresh login requires a new passphrase. A successful login consumes it.
- While a 30-day session is active, generate and save the next passphrase before signing out or allowing the session to expire.
- If you lose both your active session and unused passphrase, recovery requires an administrator-controlled D1 recovery procedure. Do not add a public password-reset route or bypass the passphrase check.
- To invalidate all sessions, delete the rows from `admin_sessions` in D1.
- To reset the admin account in an emergency, first remove existing sessions and credential records in D1, then rotate `ADMIN_SETUP_TOKEN` before repeating the one-time setup. This is destructive; verify the database before running it.

## Before public launch
- Test setup, login, passphrase single-use behavior, session expiry, logout and analytics API access.
- Confirm an unauthenticated browser cannot retrieve dashboard analytics.
- Add a clear analytics disclosure and retention explanation to the public privacy notice, especially for visitors in Spain and Latin America.
- Review Worker secrets, D1 access, rate limits and data handling before launch. Functional code is not automatically safe code.
