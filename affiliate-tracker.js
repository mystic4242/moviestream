(() => {
  const COOKIE = "ms_ref_code";
  const VISIT_COOKIE = "ms_aff_visit";
  const read = name => document.cookie.split(";").map(x => x.trim()).find(x => x.startsWith(name + "="))?.slice(name.length + 1) || "";
  const write = (name, value, maxAge) => { document.cookie = name + "=" + encodeURIComponent(value) + "; Domain=.movie-stream.site; Path=/; Max-Age=" + maxAge + "; Secure; SameSite=Lax"; };
  const params = new URLSearchParams(location.search);
  const incoming = (params.get("ref") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20);
  if (incoming.length >= 6) write(COOKIE, incoming, 30 * 86400);
  const code = decodeURIComponent(read(COOKIE));
  if (!/^[A-Z0-9]{6,20}$/.test(code)) return;
  const platform = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) ? "iOS" : /Android/i.test(navigator.userAgent) ? "Android" : "Other";
  if (navigator.webdriver || document.visibilityState !== "visible") return;
  if (decodeURIComponent(read(VISIT_COOKIE)) === code) return;

  const startedAt = Date.now();
  let visibleMs = 0, lastTick = startedAt, visitId = null, completed = false;
  const tick = () => {
    const now = Date.now();
    if (document.visibilityState === "visible" && document.hasFocus()) visibleMs += Math.max(0, now - lastTick);
    lastTick = now;
    if (!completed && visitId && visibleMs >= 60000) {
      completed = true;
      fetch("/api/affiliate/track", {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phase: "complete", visitId })
      }).then(response => response.ok ? response.json() : null).then(result => {
        if (result?.qualified) write(VISIT_COOKIE, code, 12 * 60 * 60);
      }).catch(() => { completed = false; });
    }
  };

  fetch("/api/affiliate/track", {
    method: "POST", credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phase: "start", code, platform })
  }).then(response => response.ok ? response.json() : null).then(result => {
    if (!result?.pending || !result.visitId) return;
    visitId = result.visitId;
    lastTick = Date.now();
    setInterval(tick, 1000);
    document.addEventListener("visibilitychange", () => { lastTick = Date.now(); });
    window.addEventListener("focus", () => { lastTick = Date.now(); });
    window.addEventListener("blur", () => { lastTick = Date.now(); });
  }).catch(() => {});
})();