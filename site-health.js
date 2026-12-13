(() => {
  "use strict";

  const NOTICE_ID = "ms-adblock-notice";
  const CHECK_MS = 1600;

  const style = document.createElement("style");
  style.textContent = `
    #${NOTICE_ID}{position:fixed;left:16px;right:16px;bottom:16px;z-index:2147483646;margin:0 auto;width:min(100% - 32px,560px);display:flex;align-items:center;gap:14px;padding:13px 14px 13px 16px;background:#101b15;color:#edf5ef;border:1px solid rgba(255,255,255,.12);box-shadow:0 12px 36px rgba(0,0,0,.32);font:13px/1.5 Inter,"DM Sans",system-ui,sans-serif}
    #${NOTICE_ID} .ms-notice-copy{flex:1;min-width:0}
    #${NOTICE_ID} strong{display:block;margin-bottom:2px;color:#fff;font-size:13px}
    #${NOTICE_ID} span{color:#bdc9c0}
    #${NOTICE_ID} button{flex:0 0 32px;width:32px;height:32px;padding:0;border:0;background:transparent;color:#cbd6ce;font-size:22px;line-height:1;cursor:pointer}
    #${NOTICE_ID} button:hover{background:rgba(255,255,255,.08);color:#fff}
    #${NOTICE_ID} button:focus-visible{outline:2px solid #45df98;outline-offset:2px}
    @media(max-width:480px){#${NOTICE_ID}{left:10px;right:10px;bottom:10px;width:auto;padding:11px 10px 11px 13px;font-size:12px}}
  `;
  (document.head || document.documentElement).appendChild(style);

  function showNotice() {
    if (document.getElementById(NOTICE_ID)) return;
    const notice = document.createElement("aside");
    notice.id = NOTICE_ID;
    notice.setAttribute("role", "status");
    notice.innerHTML = `
      <div class="ms-notice-copy">
        <strong>Support MovieStream</strong>
        <span>Ads help keep MovieStream free. If you use an ad blocker, consider allowing ads on this site.</span>
      </div>
      <button type="button" aria-label="Dismiss notice" title="Dismiss">×</button>
    `;
    notice.querySelector("button").addEventListener("click", () => notice.remove());
    document.body.appendChild(notice);
  }

  function runCheck() {
    if (!document.body) {
      document.addEventListener("DOMContentLoaded", runCheck, { once: true });
      return;
    }

    const bait = document.createElement("div");
    bait.className = "adsbox";
    bait.setAttribute("aria-hidden", "true");
    bait.style.cssText = "position:absolute!important;left:-10000px!important;top:-10000px!important;width:12px!important;height:12px!important;overflow:hidden!important;pointer-events:none!important";
    document.body.appendChild(bait);

    window.setTimeout(() => {
      const css = getComputedStyle(bait);
      const blocked = css.display === "none" || css.visibility === "hidden";
      bait.remove();

      // This is a dismissible notice only. Detection never blocks browsing or playback.
      if (blocked) showNotice();
    }, CHECK_MS);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", runCheck, { once: true });
  } else {
    runCheck();
  }
})();
