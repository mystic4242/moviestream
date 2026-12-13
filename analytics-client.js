(() => {
"use strict";
if (!["movie-stream.site", "anime.movie-stream.site"].includes(location.hostname)) return;
const endpoint = "/api/analytics/event";
const ua = navigator.userAgent || "";
let browser = (() => {
  if (navigator.brave && /Brave/i.test(ua)) return "Brave";
  if (/Edg\//.test(ua)) return "Edge";
  if (/OPR\//.test(ua)) return "Opera";
  if (/Firefox\//.test(ua)) return "Firefox";
  if (/CriOS|Chrome\//.test(ua)) return "Chrome";
  if (/Safari\//.test(ua)) return "Safari";
  return "Other";
})();
const device = /Android/i.test(ua) ? "Android" : /iPhone|iPad|iPod/i.test(ua) ? "iOS" : /Windows/i.test(ua) ? "Windows" : /Macintosh|Mac OS X/i.test(ua) ? "macOS" : /Linux/i.test(ua) ? "Linux" : "Other";
const currentPage = () => {
  const hash = location.hash.replace(/^#\/?/, "");
  const first = hash.split(/[/?&]/)[0];
  const allowed = ["home","movies","tv","watchlist","history","genres","toprated","trending","popular","search","details"];
  return "/" + (allowed.includes(first) ? first : (location.pathname.startsWith("/anime") ? "anime" : "home"));
};
function send(event, seconds) {
  const payload = { event, browser, device, page: currentPage() };
  if (event === "time") payload.seconds = seconds;
  try {
    const body = JSON.stringify(payload);
    if (navigator.sendBeacon) {
      const blob = new Blob([body], { type: "application/json" });
      if (navigator.sendBeacon(endpoint, blob)) return;
    }
    fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true, credentials: "same-origin" }).catch(() => {});
  } catch (_) {}
}
let lastPage = "";
let activeSeconds = 0;
let lastTick = Date.now();
let lastActivity = Date.now();
let lastSent = Date.now();
function pageView() {
  const page = currentPage();
  if (page === lastPage) return;
  flush();
  lastPage = page;
  send("view");
}
function flush() {
  const seconds = Math.min(60, Math.floor(activeSeconds));
  if (seconds > 0) send("time", seconds);
  activeSeconds = 0;
  lastSent = Date.now();
}
function tick() {
  const now = Date.now();
  const elapsed = Math.min(5, (now - lastTick) / 1000);
  if (!document.hidden && now - lastActivity < 60000) activeSeconds += elapsed;
  lastTick = now;
  if (now - lastSent >= 15000) flush();
}
["pointerdown","keydown","scroll","touchstart"].forEach(type => addEventListener(type, () => { lastActivity = Date.now(); }, { passive: true }));
addEventListener("hashchange", pageView);
document.addEventListener("click", event => {
  const view = event.target.closest("[data-view]");
  if (view) {
    activeView = String(view.dataset.view || "home").replace(/[^a-z0-9_-]/gi, "").slice(0, 24) || "home";
    detailOpen = false;
    setTimeout(pageView, 0);
    return;
  }
  const detail = event.target.closest("[data-open], [data-id]");
  if (detail) {
    detailOpen = true;
    setTimeout(pageView, 0);
    return;
  }
  if (event.target.closest("#close-modal, #close-modal-button")) {
    detailOpen = false;
    setTimeout(pageView, 0);
  }
});
addEventListener("keydown", event => {
  if (event.key === "Escape" && detailOpen) {
    detailOpen = false;
    setTimeout(pageView, 0);
  }
});
if (navigator.brave && typeof navigator.brave.isBrave === "function") {
  navigator.brave.isBrave().then(isBrave => { if (isBrave) browser = "Brave"; }).catch(() => {});
}
addEventListener("pageshow", () => { lastTick = Date.now(); pageView(); });
addEventListener("pagehide", flush);
document.addEventListener("visibilitychange", () => { if (document.hidden) flush(); else { lastTick = Date.now(); lastActivity = Date.now(); } });
pageView();
setInterval(tick, 5000);
})();