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
function rankList(target, rows, key, total) {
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
    const response = await fetch("/api/analytics/dashboard?range=" + encodeURIComponent($("range").value), { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
    if (response.status === 401 || response.status === 403) { location.reload(); return; }
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Unable to load analytics.");
    $("visits").textContent = number(data.summary.visits);
    $("active-time").textContent = duration(data.summary.activeSeconds);
    $("average-time").textContent = duration(data.summary.averageSeconds);
    $("countries-count").textContent = number((data.countries || []).length);
    rankList("countries", data.countries, "country");
    rankList("browsers", data.browsers, "browser");
    rankList("devices", data.devices, "device");
    rankList("sites", data.sites, "site");
    renderPages(data.pages);
    renderDaily(data.daily);
  } catch (error) {
    $("error").textContent = error.message || "Analytics could not be loaded.";
    $("error").hidden = false;
  } finally { $("refresh").disabled = false; }
}
$("refresh").addEventListener("click", load);
$("range").addEventListener("change", load);
$("logout").addEventListener("click", () => { location.href = "/cdn-cgi/access/logout"; });
load();
})();