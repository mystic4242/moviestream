(() => {
  "use strict";

  const DISMISS_KEY = "ms-ad-notice-dismissed";
  const NOTICE_ID = "ms-ad-support-notice";
  let adResourceFailed = false;
  let checked = false;

  function wasDismissed() {
    try {
      return sessionStorage.getItem(DISMISS_KEY) === "1";
    } catch {
      return false;
    }
  }

  function addNotice() {
    if (document.getElementById(NOTICE_ID) || wasDismissed()) return;

    const style = document.createElement("style");
    style.textContent = `
      #${NOTICE_ID}{position:fixed;z-index:99999;left:50%;bottom:22px;transform:translateX(-50%);width:min(500px,calc(100vw - 28px));display:flex;align-items:flex-start;gap:13px;padding:15px 16px;background:#171b16;color:#f6f1e7;border:1px solid rgba(255,255,255,.13);box-shadow:0 12px 40px rgba(0,0,0,.38);font:13px/1.5 Inter,system-ui,sans-serif}
      #${NOTICE_ID} .ms-ad-notice-mark{flex:0 0 28px;width:28px;height:28px;display:grid;place-items:center;background:rgba(200,240,74,.13);color:#c8f04a;font-weight:800}
      #${NOTICE_ID} .ms-ad-notice-copy{flex:1;min-width:0}
      #${NOTICE_ID} strong{display:block;margin-bottom:3px;font-size:13px;color:#fff}
      #${NOTICE_ID} p{margin:0;color:#c4c0b7}
      #${NOTICE_ID} button{flex:0 0 auto;border:0;background:transparent;color:#c8f04a;font:700 19px/1 system-ui;cursor:pointer;padding:2px 4px}
      #${NOTICE_ID} button:focus-visible{outline:2px solid #c8f04a;outline-offset:3px}
      @media(max-width:650px){#${NOTICE_ID}{bottom:82px;padding:13px;gap:10px}}
      @media(prefers-reduced-motion:no-preference){#${NOTICE_ID}{animation:ms-ad-notice-in .22s ease-out}@keyframes ms-ad-notice-in{from{opacity:0;translate:0 8px}to{opacity:1;translate:0 0}}}
    `;
    document.head.appendChild(style);

    const notice = document.createElement("aside");
    notice.id = NOTICE_ID;
    notice.setAttribute("role", "status");
    notice.setAttribute("aria-live", "polite");
    notice.innerHTML = '<span class="ms-ad-notice-mark" aria-hidden="true">M</span><div class="ms-ad-notice-copy"><strong>Support MovieStream</strong><p>Some advertising resources aren’t loading. If you use an ad blocker, consider allowing ads on this site. You can keep browsing either way.</p></div><button type="button" aria-label="Dismiss notice">×</button>';
    notice.querySelector("button").addEventListener("click", () => {
      try { sessionStorage.setItem(DISMISS_KEY, "1"); } catch {}
      notice.remove();
    });
    document.body.appendChild(notice);
  }

  function checkAdBait() {
    if (checked || !document.body || wasDismissed()) return;
    checked = true;

    const bait = document.createElement("div");
    bait.className = "adsbox ad-unit ad-banner";
    bait.setAttribute("aria-hidden", "true");
    bait.style.cssText = "position:absolute;left:-10000px;top:-10000px;width:12px;height:12px;overflow:hidden;pointer-events:none";
    document.body.appendChild(bait);

    window.setTimeout(() => {
      const css = window.getComputedStyle(bait);
      const baitBlocked = css.display === "none" || css.visibility === "hidden" ||
        Number.parseFloat(css.opacity) === 0 || bait.offsetWidth === 0 || bait.offsetHeight === 0;
      bait.remove();

      if (baitBlocked || adResourceFailed) addNotice();
    }, 1200);
  }

  document.addEventListener("error", event => {
    const target = event.target;
    if (target instanceof HTMLScriptElement &&
        /(?:abscloud\.org|bauval\.org)/i.test(target.src)) {
      adResourceFailed = true;
      if (checked) addNotice();
    }
  }, true);

  window.addEventListener("online", () => {
    adResourceFailed = false;
    checked = false;
    window.setTimeout(checkAdBait, 700);
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", checkAdBait, { once: true });
  } else {
    checkAdBait();
  }
})();
