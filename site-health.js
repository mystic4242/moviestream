/*!
 * MovieStream browser and ad-block notice
 * Uses the locally hosted just-detect-adblock library plus first-party checks.
 * Non-blocking: visitors can always dismiss the reminder and keep streaming.
 */
(() => {
  "use strict";

  const NOTICE_ID = "ms-adblock-notice";
  const AD_SCRIPT_HOST = "abscloud.org";
  const CHECK_TIMEOUT_MS = 5000;
  let dismissed = false;
  let adScriptFailed = false;
  let adScriptLoaded = false;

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
    return /Brave/i.test(navigator.userAgent || "");
  }

  function getBrowser(isBrave) {
    if (isBrave) return "Brave";
    const ua = navigator.userAgent || "";
    if (/Edg\//.test(ua)) return "Edge";
    if (/Firefox\//.test(ua)) return "Firefox";
    if (/Safari\//.test(ua) && !/Chrome\//.test(ua)) return "Safari";
    if (/OPR\//.test(ua)) return "Opera";
    return "Other";
  }

  function loadDetectorLibrary() {
    if (window.justDetectAdblock) return Promise.resolve(true);
    return new Promise(resolve => {
      const script = document.createElement("script");
      let settled = false;
      const finish = value => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      };
      const timer = window.setTimeout(() => finish(false), 3000);
      script.src = "/vendor/just-detect-adblock.js";
      script.async = true;
      script.onload = () => finish(Boolean(window.justDetectAdblock));
      script.onerror = () => finish(false);
      (document.head || document.documentElement).appendChild(script);
    });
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

  async function checkWithLibrary() {
    if (!await loadDetectorLibrary()) return null;
    try {
      return await Promise.race([
        window.justDetectAdblock.detectAnyAdblocker(),
        new Promise(resolve => window.setTimeout(() => resolve(null), 4500))
      ]);
    } catch (_) {
      return null;
    }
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
      message.textContent = isBlocked
        ? "Brave Shields appears to be blocking ads. Consider allowing ads on this site to support MovieStream."
        : "Brave Shields can limit ads. If you'd like to support MovieStream, consider allowing ads for this site.";
    } else {
      message.textContent = "An ad blocker may be limiting our ads. Consider allowing ads on this site to support MovieStream.";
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
    const isBrave = await detectBrave();
    const browser = getBrowser(isBrave);

    const [libraryResult, baitBlocked, scriptResult] = await Promise.all([
      checkWithLibrary(),
      checkBaitElement(),
      waitForAdScriptResult()
    ]);

    const signals = [];
    if (libraryResult === true) signals.push("just-detect-adblock");
    if (baitBlocked) signals.push("bait-element");
    if (scriptResult === "failed") signals.push("ad-script-error");

    const isBlocked = signals.length > 0;
    window.__MOVIESTREAM_ADBLOCK__ = {
      browser,
      detected: isBlocked,
      libraryResult,
      adScript: scriptResult,
      signals
    };
    document.documentElement.dataset.msAdblock = isBlocked ? "detected" : "not-detected";
    document.documentElement.dataset.msBrowser = browser.toLowerCase();

    // Brave always gets the optional reminder; other browsers only get it
    // when at least one detector reports a likely block.
    if (isBrave || isBlocked) showNotice(browser, isBlocked);
  }

  function start() {
    if (document.body) init();
    else document.addEventListener("DOMContentLoaded", init, { once: true });
  }

  start();
})();
