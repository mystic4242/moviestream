(() => {
"use strict";
const $ = id => document.getElementById(id);
const number = value => new Intl.NumberFormat().format(Math.round(Number(value) || 0));
const duration = seconds => {
  const n = Math.max(0, Math.round(Number(seconds) || 0));
  if (n < 60) return n + "s";
  const m = Math.floor(n / 60), s = n % 60;
  if (m < 60) return m + "m " + s + "s";
  return Math.floor(m / 60) + "h " + (m % 60) + "m";
};
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
async function api(path, options = {}) {
  const response = await fetch(path, { credentials: "same-origin", cache: "no-store", ...options, headers: { "Content-Type": "application/json", ...(options.headers || {}) } });
  const data = response.status === 204 ? {} : await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data;
}
function authMessage(message, isError = true) {
  $("auth-message").textContent = message || "";
  $("auth-message").classList.toggle("is-error", !!isError);
}
function showDashboard() {
  $("auth-view").hidden = true;
  $("dashboard-view").hidden = false;
  load();
}
function showLogin() {
  $("dashboard-view").hidden = true;
  $("auth-view").hidden = false;
}
function rankList(target, rows, key) {
  const root = $(target);
  if (!rows || !rows.length) { root.innerHTML = '<div class="empty">No data in this period yet.</div>'; return; }
  rows = rows.slice(0, 10);
  const max = Math.max(1, ...rows.map(row => Number(row.visits) || 0));
  root.innerHTML = rows.map(row => {
    const value = Number(row.visits) || 0, width = Math.max(2, value / max * 100);
    return '<div class="rank-row"><div><div class="rank-top"><span>' + esc(row[key] || "Unknown") + '</span><strong>' + number(value) + '</strong></div><div class="bar"><i style="width:' + width + '%"></i></div></div></div>';
  }).join("");
}
function renderPages(rows) {
  if (!rows || !rows.length) { $("pages").innerHTML = '<div class="empty">No page data yet.</div>'; return; }
  $("pages").innerHTML = '<table class="data-table"><thead><tr><th>Page</th><th>Visits</th></tr></thead><tbody>' + rows.map(row => '<tr><td>' + esc(row.page || "/") + '</td><td>' + number(row.visits) + '</td></tr>').join("") + '</tbody></table>';
}
function renderFunnel(rows, homeViews) {
  const counts = Object.fromEntries((rows || []).map(row => [String(row.page || "").replace("/funnel/", ""), Number(row.visits) || 0]));
  const steps = [
    ["Homepage views", Number(homeViews) || 0, "Starting point"],
    ["Title details opened", counts["title-open"] || 0, "Interest in a title"],
    ["Watch Now clicks", counts["watch-click"] || 0, "Intent to play"],
    ["Player iframe loaded", counts["embed-loaded"] || 0, "Iframe loaded; playback is not confirmed"]
  ];
  const max = Math.max(1, ...steps.map(step => step[1]));
  $("funnel").innerHTML = steps.map((step, index) => {
    const pct = index === 0 ? 100 : (steps[0][1] ? step[1] / steps[0][1] * 100 : 0);
    return '<div class="funnel-step"><div class="funnel-top"><span>' + esc(step[0]) + '</span><strong>' + number(step[1]) + '</strong></div><div class="bar"><i style="width:' + Math.max(step[1] ? 2 : 0, step[1] / max * 100) + '%"></i></div><small>' + (index ? pct.toFixed(1) + '% of homepage views' : esc(step[2])) + '</small></div>';
  }).join("");
}
function renderDaily(rows) {
  if (!rows || !rows.length) { $("daily").innerHTML = '<div class="empty">No activity recorded yet.</div>'; return; }
  const max = Math.max(1, ...rows.map(row => Number(row.visits) || 0));
  $("daily").innerHTML = rows.map(row => {
    const v = Number(row.visits) || 0, h = Math.max(2, v / max * 100);
    const label = String(row.day || "").slice(5);
    return '<div class="day-col" title="' + esc(row.day) + ': ' + number(v) + ' visits"><div class="day-bar" style="height:' + h + '%"></div><span>' + esc(label) + '</span></div>';
  }).join("");
}
async function load() {
  $("error").hidden = true;
  $("refresh").disabled = true;
  try {
    const data = await api("/api/analytics/dashboard?range=" + encodeURIComponent($("range").value));
    $("visits").textContent = number(data.summary.visits);
    $("active-time").textContent = duration(data.summary.activeSeconds);
    $("average-time").textContent = duration(data.summary.averageSeconds);
    $("countries-count").textContent = number((data.countries || []).length);
    rankList("countries", data.countries, "country");
    rankList("browsers", data.browsers, "browser");
    rankList("devices", data.devices, "device");
    rankList("sites", data.sites, "site");
    renderPages(data.pages);
    renderFunnel(data.funnel, (data.pages || []).find(row => row.page === "/home")?.visits || 0);
    renderDaily(data.daily);
  } catch (error) {
    if (/authentication required/i.test(error.message)) { showLogin(); return; }
    $("error").textContent = error.message || "Analytics could not be loaded.";
    $("error").hidden = false;
  } finally { $("refresh").disabled = false; }
}
document.addEventListener("click", event => {
  const toggle = event.target.closest("[data-password-toggle]");
  if (!toggle) return;
  const input = toggle.parentElement.querySelector("input");
  if (!input) return;
  const reveal = input.type === "password";
  input.type = reveal ? "text" : "password";
  const label = reveal ? "Hide" : "Show";
  const fieldName = input.name === "passphrase" ? "passphrase" : input.name === "setupToken" ? "setup token" : "password";
  toggle.setAttribute("aria-label", label + " " + fieldName);
  toggle.title = label + " " + fieldName;
  toggle.innerHTML = reveal
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8"/><path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a16 16 0 0 1-3.1 3.8M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7a10 10 0 0 0 4-.8"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
});
$("login-form").addEventListener("submit", async event => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const button = event.currentTarget.querySelector("button[type=submit]");
  button.disabled = true; authMessage("Checking credentials…", false);
  try {
    const data = await api("/api/admin/login", { method: "POST", body: JSON.stringify({ email: form.get("email"), password: form.get("password"), passphrase: form.get("passphrase") }) });
    event.currentTarget.reset();
    $("next-phrase-value").textContent = data.nextPassphrase;
    $("next-phrase").hidden = false;
    authMessage(""); showDashboard();
  } catch (error) { authMessage(error.message); }
  finally { button.disabled = false; }
});
$("toggle-setup").addEventListener("click", () => {
  const setup = $("setup-form").hidden;
  $("setup-form").hidden = !setup; $("login-form").hidden = setup;
  $("toggle-setup").textContent = setup ? "Back to sign in" : "First-time setup";
  $("auth-title").textContent = setup ? "Create admin account" : "Admin sign in";
  $("auth-copy").textContent = setup ? "One-time initialization. The setup token is configured as a Worker secret and becomes unusable after the account is created." : "Enter all three credentials. Your one-time passphrase is consumed after a successful login.";
  authMessage("");
});
$("setup-form").addEventListener("submit", async event => {
  event.preventDefault();
  const form = new FormData(event.currentTarget), button = event.currentTarget.querySelector("button[type=submit]");
  button.disabled = true; authMessage("Creating your admin account…", false);
  try {
    const data = await api("/api/admin/setup", { method: "POST", body: JSON.stringify({ setupToken: form.get("setupToken"), email: form.get("email"), password: form.get("password") }) });
    $("next-phrase-value").textContent = data.initialPassphrase;
    $("next-phrase").hidden = false;
    $("toggle-setup").hidden = true;
    event.currentTarget.reset();
    authMessage("Account created. Save the one-time passphrase below before continuing.", false);
    showDashboard();
  } catch (error) { authMessage(error.message); }
  finally { button.disabled = false; }
});
async function copyValue(value, button) {
  try { await navigator.clipboard.writeText(value); button.textContent = "Copied"; setTimeout(() => { button.textContent = "Copy passphrase"; }, 1600); }
  catch (_) { authMessage("Clipboard unavailable. Select and copy the passphrase manually."); }
}
$("copy-initial-phrase").addEventListener("click", () => copyValue($("initial-phrase-value").textContent, $("copy-initial-phrase")));
$("copy-next-phrase").addEventListener("click", () => copyValue($("next-phrase-value").textContent, $("copy-next-phrase")));
$("new-passphrase").addEventListener("click", async () => {
  $("new-passphrase").disabled = true;
  try {
    const data = await api("/api/admin/passphrase", { method: "POST", body: "{}" });
    $("next-phrase-value").textContent = data.passphrase;
    $("next-phrase").hidden = false;
  } catch (error) { $("error").textContent = error.message; $("error").hidden = false; }
  finally { $("new-passphrase").disabled = false; }
});
$("logout").addEventListener("click", async () => {
  try { await api("/api/admin/logout", { method: "POST", body: "{}" }); } finally { $("next-phrase").hidden = true; $("next-phrase-value").textContent = ""; showLogin(); }
});
$("refresh").addEventListener("click", load);
$("range").addEventListener("change", load);
api("/api/admin/session").then(() => showDashboard()).catch(() => showLogin());
})();