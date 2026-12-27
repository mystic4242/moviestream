const ORIGIN = "https://affiliate.movie-stream.site";
const ADMIN_ORIGIN = "https://admin.movie-stream.site";
const COOKIE = "__Host-ms_affiliate";
const SESSION_SECONDS = 30 * 24 * 60 * 60;
const WINDOW_SECONDS = 12 * 60 * 60;
const RATES = { "NG:Android": 40, "OTHER:Android": 80, "NG:iOS": 52, "OTHER:iOS": 100 };
const MIN_WITHDRAWAL_KOBO = 100000;

function headers(extra = {}) {
  return {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
    ...extra
  };
}
function reply(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), { status, headers: headers(extra) });
}
function readCookie(request, name) {
  for (const part of (request.headers.get("Cookie") || "").split(";")) {
    const i = part.indexOf("=");
    if (i > -1 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return "";
}
function token(bytes = 32) {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  let s = ""; for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function hex(bytes) { return Array.from(bytes, x => x.toString(16).padStart(2, "0")).join(""); }
async function digest(value) { return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)))); }
function decode64(value) {
  const s = value.replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(s + "=".repeat((4 - s.length % 4) % 4));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}
async function hashPassword(password, salt) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: decode64(salt), iterations: 210000 }, key, 256);
  return hex(new Uint8Array(bits));
}
function cookie(value, age = SESSION_SECONDS) {
  return COOKIE + "=" + value + "; Path=/; Max-Age=" + age + "; Secure; HttpOnly; SameSite=Lax";
}
function clearCookie() { return COOKIE + "=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax"; }
function dbOf(env) { return env.MS_ADMIN_DB; }
async function bodyOf(request) {
  const raw = await request.text();
  if (raw.length > 6000) throw new Error("Payload too large");
  return JSON.parse(raw || "{}");
}
function cleanEmail(value) { return String(value || "").trim().toLowerCase().slice(0, 254); }
function cleanCode(value) { return String(value || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20); }
function validEmail(value) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value); }
function money(kobo) { return "₦" + (Number(kobo || 0) / 100).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

async function affiliateSession(request, env) {
  const raw = readCookie(request, COOKIE);
  if (!raw || raw.length > 100 || !env.MS_ADMIN_DB) return null;
  const hash = await digest(raw), now = Math.floor(Date.now() / 1000);
  const row = await env.MS_ADMIN_DB.prepare(
    "SELECT s.affiliate_id, a.email, a.ref_code, a.status FROM affiliate_sessions s JOIN affiliates a ON a.id=s.affiliate_id WHERE s.token_hash=? AND s.expires_at>?"
  ).bind(hash, now).first();
  if (!row) return null;
  await env.MS_ADMIN_DB.prepare("UPDATE affiliate_sessions SET last_seen_at=? WHERE token_hash=?").bind(now, hash).run();
  return row;
}
async function createAffiliateSession(db, id) {
  const raw = token(), now = Math.floor(Date.now() / 1000);
  await db.prepare("INSERT INTO affiliate_sessions (token_hash, affiliate_id, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?)")
    .bind(await digest(raw), id, now, now + SESSION_SECONDS, now).run();
  return raw;
}
async function payoutEncrypt(value, env) {
  if (!env.AFFILIATE_PAYOUT_KEY) throw new Error("Payout information storage is not configured yet.");
  const keyBytes = decode64(env.AFFILIATE_PAYOUT_KEY);
  if (keyBytes.length !== 32) throw new Error("Payout encryption key must be a base64-encoded 32-byte key.");
  const key = await crypto.subtle.importKey("raw", keyBytes, "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(value)));
  return tokenFromBytes(iv) + "." + tokenFromBytes(new Uint8Array(data));
}
function tokenFromBytes(bytes) {
  let s = ""; for (const x of bytes) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
async function payoutDecrypt(value, env) {
  if (!env.AFFILIATE_PAYOUT_KEY || !value) return null;
  const [ivText, dataText] = value.split(".");
  const key = await crypto.subtle.importKey("raw", decode64(env.AFFILIATE_PAYOUT_KEY), "AES-GCM", false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: decode64(ivText) }, key, decode64(dataText));
  return JSON.parse(new TextDecoder().decode(plain));
}
async function requireOrigin(request, origin) {
  return request.headers.get("Origin") === origin;
}
async function rateLimited(db, request, email, scope, limit) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const bucket = await digest(scope + "|" + email + "|" + ip);
  const now = Math.floor(Date.now() / 1000);
  await db.prepare("INSERT INTO affiliate_rate_limits (bucket,attempts,window_started_at,blocked_until) VALUES (?,1,?,0) ON CONFLICT(bucket) DO UPDATE SET attempts=CASE WHEN window_started_at<? THEN 1 ELSE attempts+1 END,window_started_at=CASE WHEN window_started_at<? THEN excluded.window_started_at ELSE window_started_at END,blocked_until=CASE WHEN window_started_at<? THEN 0 WHEN attempts+1>=? THEN ? ELSE blocked_until END")
    .bind(bucket, now, now-900, now-900, now-900, limit, now+900).run();
  const row = await db.prepare("SELECT attempts,blocked_until FROM affiliate_rate_limits WHERE bucket=?").bind(bucket).first();
  return !!(row && (row.blocked_until > now || row.attempts > limit));
}
async function register(request, env) {
  const db = dbOf(env); if (!db) return reply({ error: "Database unavailable." }, 503);
  let data; try { data = await bodyOf(request); } catch (_) { return reply({ error: "Invalid request." }, 400); }
  const email = cleanEmail(data.email), password = String(data.password || "");
  const inviteCode = cleanCode(data.inviteCode);
  if (!validEmail(email) || password.length < 10 || password.length > 128) return reply({ error: "Enter a valid email and a password between 10 and 128 characters." }, 400);
  if (!inviteCode || inviteCode.length < 12) return reply({ error: "A valid invite code is required." }, 400);
  if (data.acceptTerms !== true) return reply({ error: "Please accept the partnership program terms to continue." }, 400);
  const inviteHash = await digest(inviteCode);
  const invite = await db.prepare("SELECT id FROM affiliate_invites WHERE code_hash=? AND used_at IS NULL AND (expires_at IS NULL OR expires_at>?)").bind(inviteHash, Math.floor(Date.now()/1000)).first();
  if (!invite) return reply({ error: "This invite code is invalid, expired, or already used." }, 403);
  if (await rateLimited(db, request, email, "register", 5)) return reply({ error: "Too many registration attempts. Try again in 15 minutes." }, 429);
  const existing = await db.prepare("SELECT id FROM affiliates WHERE email=?").bind(email).first();
  if (existing) return reply({ error: "An account with this email already exists." }, 409);
  const salt = token(16), passwordHashValue = await hashPassword(password, salt);
  let refCode = "";
  for (let i = 0; i < 4; i++) {
    refCode = token(7).replace(/[^A-Z0-9]/g, "").slice(0, 9).toUpperCase();
    if (refCode.length >= 6 && !(await db.prepare("SELECT id FROM affiliates WHERE ref_code=?").bind(refCode).first())) break;
  }
  const now = Math.floor(Date.now() / 1000);
  try {
    const result = await db.prepare("INSERT INTO affiliates (email,password_salt,password_hash,ref_code,status,terms_accepted_at,created_at,updated_at) VALUES (?,?,?,?,'pending',?,?,?)")
      .bind(email, salt, passwordHashValue, refCode, now, now, now).run();
    const affiliateId = result.meta?.last_row_id;
    const claimed = await db.prepare("UPDATE affiliate_invites SET used_at=?,used_by=? WHERE id=? AND used_at IS NULL AND (expires_at IS NULL OR expires_at>?)")
      .bind(now, affiliateId, invite.id, now).run();
    if (!claimed.meta?.changes) {
      await db.prepare("DELETE FROM affiliates WHERE id=?").bind(affiliateId).run();
      return reply({ error: "This invite code has already been used." }, 409);
    }
    return reply({ success: true, status: "pending", message: "Your account has been created. You can now sign in." }, 201);
  } catch (error) { console.error("Affiliate registration failed:", error?.message || String(error)); return reply({ error: "Registration could not be completed. Try again." }, 503); }
}
async function login(request, env) {
  const db = dbOf(env); let data;
  try { data = await bodyOf(request); } catch (_) { return reply({ error: "Invalid request." }, 400); }
  const email = cleanEmail(data.email), password = String(data.password || "");
  if (!validEmail(email) || password.length > 128) return reply({ error: "Email or password is incorrect." }, 401);
  if (await rateLimited(db, request, email, "login", 8)) return reply({ error: "Too many login attempts. Try again in 15 minutes." }, 429);
  const row = await db.prepare("SELECT id,password_salt,password_hash,status FROM affiliates WHERE email=?").bind(email).first();
  if (!row || (await hashPassword(password, row.password_salt)) !== row.password_hash) return reply({ error: "Email or password is incorrect." }, 401);
  if (row.status === "banned") return reply({ error: "This account has been banned." }, 403);
  const session = await createAffiliateSession(db, row.id);
  return reply({ success: true, status: row.status }, 200, { "Set-Cookie": cookie(session) });
}
async function dashboard(db, session) {
  const id = session.affiliate_id;
  const [stats, earnings, payouts, breakdown] = await Promise.all([
    db.prepare("SELECT COUNT(*) AS clicks, SUM(CASE WHEN rewarded=1 THEN 1 ELSE 0 END) AS rewarded_visits, COUNT(DISTINCT CASE WHEN rewarded=1 THEN device_hash END) AS devices FROM affiliate_clicks WHERE affiliate_id=?").bind(id).first(),
    db.prepare("SELECT COALESCE(SUM(amount_kobo),0) AS total, COALESCE(SUM(CASE WHEN status='approved' THEN amount_kobo ELSE 0 END),0) AS approved, COALESCE(SUM(CASE WHEN status='pending' THEN amount_kobo ELSE 0 END),0) AS pending FROM affiliate_earnings WHERE affiliate_id=?").bind(id).first(),
    db.prepare("SELECT id,amount_kobo,status,created_at,updated_at FROM affiliate_payouts WHERE affiliate_id=? ORDER BY created_at DESC LIMIT 30").bind(id).all(),
    db.prepare("SELECT country,platform,COUNT(*) AS visits,SUM(CASE WHEN rewarded=1 THEN 1 ELSE 0 END) AS rewarded,COALESCE(SUM(CASE WHEN rewarded=1 THEN (SELECT amount_kobo FROM affiliate_earnings e WHERE e.click_id=affiliate_clicks.id) ELSE 0 END),0) AS earned_kobo FROM affiliate_clicks WHERE affiliate_id=? GROUP BY country,platform ORDER BY visits DESC").bind(id).all()
  ]);
  const reserved = await db.prepare("SELECT COALESCE(SUM(amount_kobo),0) AS amount FROM affiliate_payouts WHERE affiliate_id=? AND status IN ('pending','approved')").bind(id).first();
  const available = Math.max(0, Number(earnings.approved || 0) - Number(reserved?.amount || 0));
  return {
    affiliate: { email: session.email, code: session.ref_code, status: session.status },
    stats: { clicks: Number(stats?.clicks || 0), rewardedVisits: Number(stats?.rewarded_visits || 0), uniqueDevices: Number(stats?.devices || 0) },
    earnings: { totalKobo: Number(earnings?.total || 0), approvedKobo: Number(earnings?.approved || 0), pendingKobo: Number(earnings?.pending || 0), availableKobo: available, total: money(earnings?.total), approved: money(earnings?.approved), pending: money(earnings?.pending), available: money(available), minimumWithdrawal: money(MIN_WITHDRAWAL_KOBO) },
    payouts: payouts.results || [],
    breakdown: breakdown.results || []
  };
}
async function savePayout(request, env, session) {
  let data; try { data = await bodyOf(request); } catch (_) { return reply({ error: "Invalid request." }, 400); }
  const method = ["bank_transfer","mobile_money","other"].includes(data.method) ? data.method : "";
  const details = data.details && typeof data.details === "object" ? data.details : {};
  const clean = {};
  for (const key of ["accountName","bankName","accountNumber","provider","walletNumber","country","notes"]) {
    if (typeof details[key] === "string") clean[key] = details[key].trim().slice(0, 120);
  }
  if (!method || !clean.accountName || !(clean.accountNumber || clean.walletNumber)) return reply({ error: "Provide a payout method, account name and account or wallet number." }, 400);
  try {
    const encrypted = await payoutEncrypt({ method, details: clean }, env);
    await env.MS_ADMIN_DB.prepare("INSERT INTO affiliate_payout_info (affiliate_id, encrypted_details, updated_at) VALUES (?,?,?) ON CONFLICT(affiliate_id) DO UPDATE SET encrypted_details=excluded.encrypted_details, updated_at=excluded.updated_at")
      .bind(session.affiliate_id, encrypted, Math.floor(Date.now()/1000)).run();
    return reply({ success: true, message: "Payout information saved securely." });
  } catch (error) { return reply({ error: error.message || "Could not save payout information." }, 503); }
}
async function requestWithdrawal(request, env, session) {
  let data; try { data = await bodyOf(request); } catch (_) { return reply({ error: "Invalid request." }, 400); }
  const amount = Math.round(Number(data.amountNaira) * 100);
  if (!Number.isSafeInteger(amount) || amount < MIN_WITHDRAWAL_KOBO) return reply({ error: "Minimum withdrawal is ₦1,000.00." }, 400);
  const db = env.MS_ADMIN_DB;
  const info = await db.prepare("SELECT encrypted_details FROM affiliate_payout_info WHERE affiliate_id=?").bind(session.affiliate_id).first();
  if (!info?.encrypted_details) return reply({ error: "Add your payout information before requesting a withdrawal." }, 400);
  const now = Math.floor(Date.now()/1000);
  try {
    const result = await db.prepare("INSERT INTO affiliate_payouts (affiliate_id,amount_kobo,status,payout_info_snapshot,created_at,updated_at) SELECT ?,?,'pending',?,?,? WHERE ? <= (SELECT COALESCE(SUM(amount_kobo),0) FROM affiliate_earnings WHERE affiliate_id=? AND status='approved') - (SELECT COALESCE(SUM(amount_kobo),0) FROM affiliate_payouts WHERE affiliate_id=? AND status IN ('pending','approved'))")
      .bind(session.affiliate_id, amount, info.encrypted_details, now, now, amount, session.affiliate_id, session.affiliate_id).run();
    if (!result.meta?.changes) return reply({ error: "Your available balance is not enough for this withdrawal." }, 400);
    return reply({ success: true, message: "Withdrawal request submitted for admin review." }, 201);
  } catch (_) { return reply({ error: "Could not submit withdrawal request." }, 503); }
}
async function affiliateUserApi(request, env, path) {
  const db = dbOf(env);
  if (!db) return reply({ error: "Database unavailable." }, 503);
  if (request.method === "POST" && path === "/api/affiliate/register") return register(request, env);
  if (request.method === "POST" && path === "/api/affiliate/login") return login(request, env);
  if (request.method === "POST" && path === "/api/affiliate/logout") {
    const raw = readCookie(request, COOKIE);
    if (raw) await db.prepare("DELETE FROM affiliate_sessions WHERE token_hash=?").bind(await digest(raw)).run();
    return reply({ success: true }, 200, { "Set-Cookie": clearCookie() });
  }
  const session = await affiliateSession(request, env);
  if (!session) return reply({ error: "Please sign in." }, 401);
  if (session.status === "suspended") return reply({ error: "Your account is suspended. Contact MovieStream support." }, 403);
  if (request.method === "GET" && path === "/api/affiliate/me") return reply(await dashboard(db, session));
  if (request.method === "PUT" && path === "/api/affiliate/payout-info") return savePayout(request, env, session);
  if (request.method === "POST" && path === "/api/affiliate/withdrawals") {
    if (session.status !== "active") return reply({ error: "Your account must be approved before requesting withdrawals." }, 403);
    return requestWithdrawal(request, env, session);
  }
  return reply({ error: "Not found." }, 404);
}
async function affiliateAdminApi(request, env, path, adminSession) {
  if (!adminSession) return reply({ error: "Admin authentication required." }, 401);
  const db = dbOf(env);
  if (request.method === "GET" && path === "/api/affiliate/admin/overview") {
    const [summary, affiliates, payouts] = await Promise.all([
      db.prepare("SELECT COUNT(*) AS affiliates, SUM(status='pending') AS pending, SUM(status='active') AS active, SUM(status='suspended') AS suspended, SUM(status='banned') AS banned FROM affiliates").first(),
      db.prepare("SELECT a.id,a.email,a.ref_code,a.status,a.created_at,COUNT(c.id) AS clicks,SUM(CASE WHEN c.rewarded=1 THEN 1 ELSE 0 END) AS rewarded_visits,COALESCE((SELECT SUM(amount_kobo) FROM affiliate_earnings e WHERE e.affiliate_id=a.id),0) AS earnings_kobo FROM affiliates a LEFT JOIN affiliate_clicks c ON c.affiliate_id=a.id GROUP BY a.id ORDER BY a.created_at DESC LIMIT 200").all(),
      db.prepare("SELECT p.id,p.affiliate_id,a.email,a.ref_code,p.amount_kobo,p.status,p.created_at,p.updated_at FROM affiliate_payouts p JOIN affiliates a ON a.id=p.affiliate_id ORDER BY p.created_at DESC LIMIT 100").all()
    ]);
    const [earned, rewarded] = await Promise.all([
      db.prepare("SELECT COALESCE(SUM(amount_kobo),0) AS total FROM affiliate_earnings").first(),
      db.prepare("SELECT COUNT(*) AS total FROM affiliate_clicks WHERE rewarded=1").first()
    ]);
    return reply({ summary: { ...summary, earningsKobo: Number(earned?.total || 0), rewardedVisits: Number(rewarded?.total || 0) }, affiliates: affiliates.results || [], payouts: payouts.results || [] });
  }
  if (request.method === "POST" && path === "/api/affiliate/admin/invites") {
    const code = "MS" + hex(crypto.getRandomValues(new Uint8Array(9))).toUpperCase();
    const codeHash = await digest(cleanCode(code));
    const now = Math.floor(Date.now()/1000);
    try {
      await db.prepare("INSERT INTO affiliate_invites (code_hash,created_at,expires_at) VALUES (?,?,NULL)").bind(codeHash,now).run();
      await db.prepare("INSERT INTO affiliate_audit_logs (admin_id,action,target_type,target_id,details,created_at) VALUES (1,'invite_created','invite',0,?,?)").bind(JSON.stringify({createdAt:now}),now).run();
      return reply({success:true,code});
    } catch (_) { return reply({error:"Could not generate an invite code."},503); }
  }
  if (request.method === "GET" && path === "/api/affiliate/admin/invites") {
    const rows = await db.prepare("SELECT id,created_at,expires_at,used_at,used_by FROM affiliate_invites ORDER BY created_at DESC LIMIT 100").all();
    return reply({invites:rows.results||[]});
  }
  const statusMatch = path.match(/^\/api\/affiliate\/admin\/affiliates\/(\d+)\/status$/);
  if (request.method === "POST" && statusMatch) {
    let data; try { data = await bodyOf(request); } catch (_) { return reply({ error: "Invalid request." }, 400); }
    const status = ["active","suspended","banned","pending"].includes(data.status) ? data.status : "";
    if (!status) return reply({ error: "Invalid account status." }, 400);
    await db.prepare("UPDATE affiliates SET status=?,updated_at=? WHERE id=?").bind(status, Math.floor(Date.now()/1000), Number(statusMatch[1])).run();
    if (status === "banned" || status === "suspended") await db.prepare("DELETE FROM affiliate_sessions WHERE affiliate_id=?").bind(Number(statusMatch[1])).run();
    await db.prepare("INSERT INTO affiliate_audit_logs (admin_id,action,target_type,target_id,details,created_at) VALUES (1,?,?,?,?,?)")
      .bind("affiliate_status", "affiliate", Number(statusMatch[1]), JSON.stringify({status}), Math.floor(Date.now()/1000)).run();
    return reply({ success: true });
  }
  const payoutMatch = path.match(/^\/api\/affiliate\/admin\/withdrawals\/(\d+)$/);
  if (request.method === "POST" && payoutMatch) {
    let data; try { data = await bodyOf(request); } catch (_) { return reply({ error: "Invalid request." }, 400); }
    const status = ["approved","rejected","paid"].includes(data.status) ? data.status : "";
    const row = await db.prepare("SELECT id,status FROM affiliate_payouts WHERE id=?").bind(Number(payoutMatch[1])).first();
    if (!row) return reply({ error: "Withdrawal not found." }, 404);
    if (!status || row.status === "paid" || row.status === "rejected") return reply({ error: "This withdrawal cannot be changed." }, 409);
    if (status === "paid" && row.status !== "approved") return reply({ error: "Approve the request before marking it paid." }, 409);
    const now = Math.floor(Date.now()/1000);
    await db.prepare("UPDATE affiliate_payouts SET status=?,updated_at=?,admin_note=? WHERE id=?")
      .bind(status, now, String(data.note || "").slice(0,300), Number(payoutMatch[1])).run();
    await db.prepare("INSERT INTO affiliate_audit_logs (admin_id,action,target_type,target_id,details,created_at) VALUES (1,?,?,?,?,?)")
      .bind("withdrawal_" + status, "withdrawal", Number(payoutMatch[1]), JSON.stringify({note:String(data.note || "").slice(0,300)}), now).run();
    return reply({ success: true });
  }
  const payoutInfoMatch = path.match(/^\/api\/affiliate\/admin\/withdrawals\/(\d+)\/payout-info$/);
  if (request.method === "GET" && payoutInfoMatch) {
    const row = await db.prepare("SELECT payout_info_snapshot FROM affiliate_payouts WHERE id=?").bind(Number(payoutInfoMatch[1])).first();
    if (!row) return reply({ error: "Withdrawal not found." }, 404);
    try { return reply({ payoutInfo: await payoutDecrypt(row.payout_info_snapshot, env) }); }
    catch (_) { return reply({ error: "Could not decrypt payout information. Check AFFILIATE_PAYOUT_KEY." }, 503); }
  }
  return reply({ error: "Not found." }, 404);
}

export async function handleAffiliateRequest(request, env, context = {}) {
  const url = new URL(request.url), path = url.pathname;
  const isAdmin = path.startsWith("/api/affiliate/admin/");
  const expectedOrigin = isAdmin ? ADMIN_ORIGIN : ORIGIN;
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: headers({ "Access-Control-Allow-Origin": expectedOrigin, "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Vary": "Origin" }) });
  if (request.method !== "GET" && !(await requireOrigin(request, expectedOrigin))) return reply({ error: "Origin not allowed." }, 403);
  return isAdmin ? affiliateAdminApi(request, env, path, context.adminSession) : affiliateUserApi(request, env, path);
}

export async function handleAffiliateTracking(request, env, host) {
  const allowed = ["movie-stream.site","www.movie-stream.site","anime.movie-stream.site"];
  const origin = request.headers.get("Origin") || "";
  let originHost = ""; try { originHost = new URL(origin).hostname.toLowerCase(); } catch (_) {}
  if (!allowed.includes(host) || originHost !== host) return reply({ error: "Origin not allowed." }, 403);
  if (request.method !== "POST") return reply({ error: "Method not allowed." }, 405);
  const db = dbOf(env); if (!db) return reply({ error: "Tracking database unavailable." }, 503);
  let data; try { data = await bodyOf(request); } catch (_) { return reply({ error: "Invalid tracking event." }, 400); }
  const phase = data.phase === "complete" ? "complete" : "start";
  const device = readCookie(request, "ms_aff_device");
  const setDevice = !/^[A-Za-z0-9_-]{32,80}$/.test(device);
  const deviceToken = setDevice ? token(32) : device;
  const deviceHash = await digest(deviceToken);
  const extra = setDevice ? { "Set-Cookie": "ms_aff_device=" + deviceToken + "; Domain=.movie-stream.site; Path=/; Max-Age=31536000; Secure; HttpOnly; SameSite=Lax" } : {};
  const now = Math.floor(Date.now()/1000);

  if (phase === "complete") {
    const visitId = Number(data.visitId);
    if (!Number.isSafeInteger(visitId) || visitId < 1) return reply({ success: false }, 400, extra);
    try {
      const click = await db.prepare("SELECT c.id,c.affiliate_id,c.country,c.platform,c.created_at,a.status FROM affiliate_clicks c JOIN affiliates a ON a.id=c.affiliate_id WHERE c.id=? AND c.device_hash=?")
        .bind(visitId, deviceHash).first();
      if (!click || click.status !== "active" || click.created_at > now - 60) return reply({ success: false, qualified: false }, 200, extra);
      const rateKey = click.country === "NG" ? "NG:" + click.platform : click.country !== "XX" ? "OTHER:" + click.platform : "";
      const amount = RATES[rateKey] || 0;
      if (!amount) return reply({ success: true, qualified: true, rewarded: false }, 200, extra);
      const claim = await db.prepare("INSERT INTO affiliate_device_windows (device_hash,last_rewarded_at,affiliate_id) VALUES (?,?,?) ON CONFLICT(device_hash) DO UPDATE SET last_rewarded_at=excluded.last_rewarded_at,affiliate_id=excluded.affiliate_id WHERE affiliate_device_windows.last_rewarded_at<=?")
        .bind(deviceHash, now, click.affiliate_id, now - WINDOW_SECONDS).run();
      if (!claim.meta?.changes) return reply({ success: true, qualified: true, rewarded: false }, 200, extra);
      const award = await db.prepare("UPDATE affiliate_clicks SET rewarded=1 WHERE id=? AND rewarded=0 AND device_hash=?")
        .bind(visitId, deviceHash).run();
      if (!award.meta?.changes) return reply({ success: true, qualified: true, rewarded: false }, 200, extra);
      await db.prepare("INSERT INTO affiliate_earnings (affiliate_id,click_id,amount_kobo,country,platform,status,created_at) VALUES (?,?,?,?,?,'approved',?)")
        .bind(click.affiliate_id, visitId, amount, click.country, click.platform, now).run();
      return reply({ success: true, qualified: true, rewarded: true }, 200, extra);
    } catch (error) {
      console.error("Affiliate visit qualification failed:", error?.message || String(error));
      return reply({ error: "Could not qualify referral visit." }, 503, extra);
    }
  }

  const code = cleanCode(data.code);
  if (!code || code.length < 6) return reply({ success: false }, 200, extra);
  const affiliate = await db.prepare("SELECT id,status FROM affiliates WHERE ref_code=?").bind(code).first();
  if (!affiliate || affiliate.status !== "active") return reply({ success: false }, 200, extra);
  try {
    if (await rateLimited(db, request, code, "track", 300)) return reply({ error: "Too many referral events from this network. Try again later." }, 429, extra);
    const platform = ["Android","iOS"].includes(data.platform) ? data.platform : "Other";
    const countryValue = request.headers.get("CF-IPCountry") || request.cf?.country || "XX";
    const country = /^[A-Z]{2}$/.test(countryValue) ? countryValue : "XX";
    const clickResult = await db.prepare("INSERT INTO affiliate_clicks (affiliate_id,device_hash,country,platform,rewarded,created_at) VALUES (?,?,?,?,0,?)")
      .bind(affiliate.id, deviceHash, country, platform, now).run();
    return reply({ success: true, pending: true, visitId: clickResult.meta?.last_row_id || null }, 200, extra);
  } catch (error) {
    console.error("Affiliate visit start failed:", error?.message || String(error));
    return reply({ error: "Could not start referral visit." }, 503, extra);
  }
}