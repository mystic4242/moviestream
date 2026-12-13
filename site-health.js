/*!
 * MovieStream adblock notice
 * Multi-signal detection with a dismissible notice only.
 * No page lock, scroll lock, playback restriction, or tamper guard.
 */
(() => {
  "use strict";

  const NOTICE_ID = "ms-adblock-notice";
  const BAIT_URL = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js";
  const TIMEOUT_MS = 3000;
  let dismissed = false;

  const style = document.createElement("style");
  style.textContent = `
    #${NOTICE_ID}{position:fixed;left:16px;right:16px;bottom:16px;z-index:2147483646;margin:0 auto;width:min(560px,calc(100% - 32px));display:flex;align-items:center;gap:14px;padding:13px 14px 13px 16px;background:#101b15;color:#edf5ef;border:1px solid rgba(255,255,255,.12);box-shadow:0 12px 36px rgba(0,0,0,.32);font:13px/1.5 Inter,"DM Sans",system-ui,sans-serif}
    #${NOTICE_ID} .ms-notice-copy{flex:1;min-width:0}
    #${NOTICE_ID} strong{display:block;margin-bottom:2px;color:#fff;font-size:13px}
    #${NOTICE_ID} span{color:#bdc9c0}
    #${NOTICE_ID} button{flex:0 0 32px;width:32px;height:32px;padding:0;border:0;background:transparent;color:#cbd6ce;font-size:22px;line-height:1;cursor:pointer}
    #${NOTICE_ID} button:hover{background:rgba(255,255,255,.08);color:#fff}
    #${NOTICE_ID} button:focus-visible{outline:2px solid #45df98;outline-offset:2px}
    @media(max-width:480px){#${NOTICE_ID}{left:10px;right:10px;bottom:10px;width:auto;padding:11px 10px 11px 13px;font-size:12px}}
  `;
  (document.head || document.documentElement).appendChild(style);

  function timed(promise, fallback) {
    return Promise.race([
      promise,
      new Promise(resolve => window.setTimeout(() => resolve(fallback), TIMEOUT_MS))
    ]).catch(() => fallback);
  }

  function checkBaitElement() {
    return new Promise(resolve => {
      if (!document.body) return resolve(false);
      const bait = document.createElement("div");
      bait.className = "adsbox ad-banner ad-placement pub_300x250 textads banner-ads";
      bait.setAttribute("aria-hidden", "true");
      bait.style.cssText = "position:absolute!important;left:-10000px!important;top:-10000px!important;width:12px!important;height:12px!important;overflow:hidden!important;pointer-events:none!important";
      document.body.appendChild(bait);

      requestAnimationFrame(() => {
        const css = getComputedStyle(bait);
        const hidden = !bait.isConnected || bait.offsetHeight === 0 ||
          bait.offsetWidth === 0 || css.display === "none" ||
          css.visibility === "hidden";
        bait.remove();
        resolve(hidden);
      });
    });
  }

  function checkBaitRequest() {
    if (!window.fetch) return Promise.resolve(false);
    return timed(fetch(BAIT_URL, {
      method: "HEAD",
      mode: "no-cors",
      cache: "no-store"
    }).then(() => false).catch(() => true), false);
  }

  // Preloads the known ad script URL to test whether the request is blocked.
  // It does not execute the downloaded script.
  function checkBaitPreload() {
    return new Promise(resolve => {
      const link = document.createElement("link");
      link.rel = "preload";
      link.as = "script";
      link.href = BAIT_URL + "?ms_check=" + Date.now();
      link.crossOrigin = "anonymous";
      let settled = false;

      const finish = blocked => {
        if (settled) return;
        settled = true;
        link.remove();
        resolve(blocked);
      };

      link.onload = () => finish(false);
      link.onerror = () => finish(true);
      (document.head || document.documentElement).appendChild(link);
      window.setTimeout(() => finish(false), TIMEOUT_MS);
    });
  }

  function showNotice() {
    if (dismissed || document.getElementById(NOTICE_ID) || !document.body) return;

    const notice = document.createElement("aside");
    notice.id = NOTICE_ID;
    notice.setAttribute("role", "status");

    const copy = document.createElement("div");
    copy.className = "ms-notice-copy";

    const title = document.createElement("strong");
    title.textContent = "Support MovieStream";

    const message = document.createElement("span");
    message.textContent = "Ads help keep MovieStream free. If you use an ad blocker, consider allowing ads on this site.";

    const close = document.createElement("button");
    close.type = "button";
    close.setAttribute("aria-label", "Dismiss notice");
    close.title = "Dismiss";
    close.textContent = "×";
    close.addEventListener("click", () => {
      dismissed = true;
      notice.remove();
    });

    copy.append(title, message);
    notice.append(copy, close);
    document.body.appendChild(notice);
  }

  async function detect() {
    const results = await Promise.all([
      checkBaitElement(),
      checkBaitRequest(),
      checkBaitPreload()
    ]);
    return results.filter(Boolean).length >= 2;
  }

  function init() {
    detect().then(isBlocked => {
      if (isBlocked) showNotice();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
