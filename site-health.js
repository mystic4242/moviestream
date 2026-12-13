(() => {
  "use strict";

  const GATE_ID = "ms-adblock-gate";
  const CHECK_MS = 1600;
  let adScriptFailed = false;
  let finished = false;

  const style = document.createElement("style");
  style.textContent = `
    html.ms-ad-checking body > *{visibility:hidden!important;pointer-events:none!important}
    #${GATE_ID}{position:fixed!important;inset:0!important;z-index:2147483647!important;display:flex!important;align-items:center!important;justify-content:center!important;padding:24px!important;background:rgba(3,9,6,.98)!important;color:#f3f7f4!important;visibility:visible!important;pointer-events:auto!important;font-family:Inter,"DM Sans",system-ui,sans-serif!important}
    #${GATE_ID} *{box-sizing:border-box}
    #${GATE_ID} .ms-gate-panel{width:min(100%,480px);padding:clamp(25px,5vw,42px);background:#0d1913;border:1px solid rgba(255,255,255,.12);box-shadow:0 24px 80px rgba(0,0,0,.45);text-align:center}
    #${GATE_ID} .ms-gate-mark{width:54px;height:54px;margin:0 auto 22px;display:grid;place-items:center;background:rgba(23,200,117,.13);color:#45df98;font-size:22px;font-weight:900}
    #${GATE_ID} .ms-gate-kicker{margin:0 0 10px;color:#45df98;font-size:10px;font-weight:800;letter-spacing:2px;text-transform:uppercase}
    #${GATE_ID} h1{margin:0 0 13px;color:#fff;font-size:clamp(24px,5vw,32px);line-height:1.15;letter-spacing:-.8px}
    #${GATE_ID} .ms-gate-copy{margin:0 auto;color:#b7c4bb;font-size:14px;line-height:1.75;max-width:390px}
    #${GATE_ID} .ms-gate-steps{margin:22px 0 0;padding:15px 17px;background:#101f17;text-align:left;color:#cbd6ce;font-size:12px;line-height:1.8}
    #${GATE_ID} .ms-gate-actions{display:flex;gap:10px;margin-top:22px}
    #${GATE_ID} .ms-gate-actions button{flex:1;min-height:46px;border:0;padding:0 16px;background:#27d887;color:#04150c;font-size:13px;font-weight:800;cursor:pointer}
    #${GATE_ID} .ms-gate-actions button:focus-visible{outline:2px solid #fff;outline-offset:3px}
    #${GATE_ID} .ms-gate-foot{margin:17px 0 0;color:#829188;font-size:11px;line-height:1.6}
    @media(max-width:420px){#${GATE_ID}{padding:16px}#${GATE_ID} .ms-gate-panel{padding:25px 19px}#${GATE_ID} .ms-gate-actions{flex-direction:column}}
  `;
  (document.head || document.documentElement).appendChild(style);
  document.documentElement.classList.add("ms-ad-checking");

  function addGate() {
    if (document.getElementById(GATE_ID)) return;
    const gate = document.createElement("section");
    gate.id = GATE_ID;
    gate.setAttribute("role", "alertdialog");
    gate.setAttribute("aria-modal", "true");
    gate.setAttribute("aria-labelledby", "ms-gate-title");
    gate.innerHTML = `
      <div class="ms-gate-panel">
        <div class="ms-gate-mark" aria-hidden="true">M</div>
        <p class="ms-gate-kicker">MovieStream · Access paused</p>
        <h1 id="ms-gate-title">Please disable your ad blocker</h1>
        <p class="ms-gate-copy">MovieStream is supported by advertising. Our check detected that advertising content may be blocked, so browsing and streaming are paused until ads are allowed.</p>
        <div class="ms-gate-steps">
          <strong>To continue:</strong><br>
          1. Turn off your ad blocker for this website.<br>
          2. If your browser has built-in ad or tracking protection, allow ads for this site.<br>
          3. Reload MovieStream.
        </div>
        <div class="ms-gate-actions">
          <button type="button" id="ms-gate-recheck">I've disabled it — reload</button>
        </div>
        <p class="ms-gate-foot">If you don't use an ad blocker, check your browser's content protection or network filtering settings, then reload.</p>
      </div>`;
    document.body.appendChild(gate);
    document.getElementById("ms-gate-recheck").addEventListener("click", () => location.reload());
    document.getElementById("ms-gate-recheck").focus();
  }

  function finish(blocked) {
    if (finished) return;
    finished = true;
    if (blocked) {
      addGate();
      return;
    }
    document.documentElement.classList.remove("ms-ad-checking");
    style.remove();
  }

  function runCheck() {
    if (!document.body) {
      document.addEventListener("DOMContentLoaded", runCheck, { once: true });
      return;
    }

    const bait = document.createElement("div");
    bait.className = "adsbox ad-unit ad-placement";
    bait.setAttribute("aria-hidden", "true");
    bait.style.cssText = "position:absolute!important;left:-10000px!important;top:-10000px!important;width:12px!important;height:12px!important;overflow:hidden!important;pointer-events:none!important";
    document.body.appendChild(bait);

    window.setTimeout(() => {
      const css = getComputedStyle(bait);
      const baitBlocked = css.display === "none" || css.visibility === "hidden" ||
        Number.parseFloat(css.opacity) === 0 || bait.offsetWidth === 0 || bait.offsetHeight === 0;
      bait.remove();

      // A failed ad request alone can also mean a temporary provider/network outage.
      // The ad-bait test is an independent signal; online status avoids gating offline visitors.
      const online = navigator.onLine !== false;
      finish(online && (baitBlocked || adScriptFailed));
    }, CHECK_MS);
  }

  document.addEventListener("error", event => {
    const target = event.target;
    if (target instanceof HTMLScriptElement &&
        /(?:abscloud\.org|bauval\.org)/i.test(target.src)) {
      adScriptFailed = true;
    }
  }, true);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", runCheck, { once: true });
  } else {
    runCheck();
  }
})();
