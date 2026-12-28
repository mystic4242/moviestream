(() => {
"use strict";
if (!["movie-stream.site", "anime.movie-stream.site"].includes(location.hostname)) return;
const endpoint = "/api/analytics/event";
const ua = navigator.userAgent || "";
let browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /CriOS|Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Other";
if (navigator.brave && typeof navigator.brave.isBrave === "function") {
  navigator.brave.isBrave().then(value => { if (value) browser = "Brave"; }).catch(() => {});
}
const device = /Android/i.test(ua) ? "Android" : /iPhone|iPad|iPod/i.test(ua) ? "iOS" : /Windows/i.test(ua) ? "Windows" : /Macintosh|Mac OS X/i.test(ua) ? "macOS" : /Linux/i.test(ua) ? "Linux" : "Other";
let activeView = "home";
let detailOpen = false;
let playerOpen = false;
const currentPage = () => "/" + (playerOpen ? "player" : detailOpen ? "details" : activeView);
function send(event, seconds, page) {
  const payload = { event, browser, device, page: page || currentPage() };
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
function sendFunnel(step) { send("view", undefined, "/funnel/" + step); }
let lastPage = "";
let activeSeconds = 0;
let lastTick = Date.now();
let lastActivity = Date.now();
let lastSent = Date.now();
function flush() {
  const seconds = Math.min(60, Math.floor(activeSeconds));
  if (seconds > 0) send("time", seconds, lastPage || currentPage());
  activeSeconds = 0;
  lastSent = Date.now();
}
function pageView() {
  const page = currentPage();
  if (page === lastPage) return;
  flush();
  lastPage = page;
  send("view");
}
function tick() {
  const now = Date.now();
  const elapsed = Math.min(5, (now - lastTick) / 1000);
  if (!document.hidden && now - lastActivity < 60000) activeSeconds += elapsed;
  lastTick = now;
  if (now - lastSent >= 15000) flush();
}
["pointerdown", "keydown", "scroll", "touchstart"].forEach(type => addEventListener(type, () => { lastActivity = Date.now(); }, { passive: true }));
document.addEventListener("click", event => {
  const target = event.target;
  if (!target || typeof target.closest !== "function") return;
  if (target.closest("[data-save]")) return;
  const view = target.closest("[data-view]");
  if (view) {
    activeView = String(view.dataset.view || "home").replace(/[^a-z0-9_-]/gi, "").slice(0, 24) || "home";
    detailOpen = false;
    playerOpen = false;
    setTimeout(pageView, 0);
    return;
  }
  const detail = target.closest("[data-open], [data-id]");
  if (detail) {
    sendFunnel("title-open");
    detailOpen = true;
    playerOpen = false;
    setTimeout(pageView, 0);
    return;
  }
  if (target.closest("#start-play, #watch")) {
    sendFunnel("watch-click");
    detailOpen = true;
    playerOpen = true;
    setTimeout(pageView, 0);
    return;
  }
  if (target.closest("#close-modal, #close-modal-button") || target.id === "modal-backdrop") {
    detailOpen = false;
    playerOpen = false;
    setTimeout(pageView, 0);
  }
});
document.addEventListener("load", event => {
  const frame = event.target;
  if (frame && frame.tagName === "IFRAME" && frame.closest("#player-stage") && !frame.dataset.msAnalyticsLoaded) {
    frame.dataset.msAnalyticsLoaded = "1";
    sendFunnel("embed-loaded");
  }
}, true);
document.addEventListener("submit", event => {
  if (event.target && event.target.id === "search-form") {
    activeView = "search";
    detailOpen = false;
    playerOpen = false;
    setTimeout(pageView, 0);
  }
});
addEventListener("keydown", event => {
  if (event.key === "Escape" && detailOpen) {
    detailOpen = false;
    playerOpen = false;
    setTimeout(pageView, 0);
  }
});
addEventListener("pageshow", () => { lastTick = Date.now(); pageView(); });
addEventListener("hashchange", pageView);
addEventListener("pagehide", flush);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) flush();
  else { lastTick = Date.now(); lastActivity = Date.now(); }
});
pageView();
setInterval(tick, 5000);
})();