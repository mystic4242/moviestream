/*!
 * MovieStream browser and ad-block notice
 * First-party, non-invasive checks. No blocking or browser-setting changes.
 */
(() => {
  "use strict";

  const NOTICE_ID = "ms-adblock-notice";
  const AD_SCRIPT_HOST = "abscloud.org";
  const CHECK_TIMEOUT_MS = 5000;
  let dismissed = false;
  let adScriptFailed = false;
  let adScriptLoaded = false;

  // Observe the real ad script request before the page's footer scripts execute.
  document.addEventListener("error", event => {
    const target = event.target;
    if (target && target.tagName === "SCRIPT" &&
        typeof target.src === "string" && target.src.includes(AD_SCRIPT_HOST)) {
      adScriptFailed = true;
    }
  }, true);

  document.addEventListener("load", event => {
    const target = event.target;
    if (target && target.tagName === "SCRIPT" &&
        typeof target.src === "string" && target.src.includes(AD_SCRIPT_HOST)) {
      adScriptLoaded = true;
    }
  }, true);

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

  async function detectBrave() {
    try {
      if (navigator.brave && typeof navigator.brave.isBrave === "function") {
        return Boolean(await navigator.brave.isBrave());
      }
    } catch (_) {}
    // User-agent fallback only; some Brave versions intentionally omit the token.
    return /Brave/i.test(navigator.userAgent || "");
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
        const blocked = !bait.isConnected || bait.offsetHeight === 0 ||
          bait.offsetWidth === 0 || css.display === "none" ||
          css.visibility === "hidden";
        bait.remove();
        resolve(blocked);
      });
    });
  }

  function waitForAdScriptResult() {
    return new Promise(resolve => {
      const started = Date.now();
      const poll = () => {
        if (adScriptFailed) return resolve("failed");
        if (adScriptLoaded) return resolve("loaded");
        if (Date.now() - started >= CHECK_TIMEOUT_MS) return resolve("unknown");
        window.setTimeout(poll, 150);
      };
      poll();
    });
  }

  function showNotice(browser, isBlocked) {
    if (dismissed || document.getElementById(NOTICE_ID) || !document.body) return;

    const notice = document.createElement("aside");
    notice.id = NOTICE_ID;
    notice.setAttribute("role", "status");
    const copy = document.createElement("div");
    copy.className = "ms-notice-copy";

    const title = document.createElement("strong");
    title.textContent = "Support MovieStream";
    const message = document.createElement("span");

    if (browser === "Brave") {
      message.textContent = "Brave Shields may block ads. If you'd like to support MovieStream, consider allowing ads for this site.";
    } else if (isBlocked) {
      message.textContent = "It looks like an ad blocker may be blocking our ads. Consider allowing ads on this site to support MovieStream.";
    } else {
      message.textContent = "Ads help keep MovieStream free. Thanks for supporting the site.";
    }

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

  async function init() {
    const browser = await detectBrave().then(isBrave => isBrave ? "Brave" :
      (/Edg\//.test(navigator.userAgent) ? "Edge" :
       (/Firefox\//.test(navigator.userAgent) ? "Firefox" :
        (/Safari\//.test(navigator.userAgent) && !/Chrome\//.test(navigator.userAgent) ? "Safari" : "Other"))));

    const [baitBlocked, scriptResult] = await Promise.all([
      checkBaitElement(),
      waitForAdScriptResult()
    ]);

    // The hidden bait and a failed first-party-configured ad script are the
    // strongest signals. A timeout is treated as unknown, not as ad blocking.
    const isBlocked = Boolean(baitBlocked || scriptResult === "failed");
    const signals = [];
    if (baitBlocked) signals.push("bait-element");
    if (scriptResult === "failed") signals.push("ad-script-error");

    // Expose a page-local diagnostic flag only; no fingerprint or remote logging.
    window.__MOVIESTREAM_ADBLOCK__ = {
      browser,
      detected: isBlocked,
      signals
    };
    document.documentElement.dataset.msAdblock = isBlocked ? "detected" : "not-detected";
    document.documentElement.dataset.msBrowser = browser.toLowerCase();

    // Brave gets a gentle reminder even when its Shields do not block this page.
    if (browser === "Brave" || isBlocked) showNotice(browser, isBlocked);
  }

  function start() {
    if (document.body) init();
    else document.addEventListener("DOMContentLoaded", init, { once: true });
  }

  start();
})();
