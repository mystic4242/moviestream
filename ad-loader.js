(function () {
  "use strict";
  const slots = Array.from(document.querySelectorAll("[data-ad-banner]"));
  const key = "40d0e53f9c4d865f67317bf6234d0802";
  let index = 0;

  function loadNext() {
    if (index >= slots.length) return;
    const slot = slots[index++];
    if (!slot || slot.dataset.loaded === "true") return loadNext();
    slot.dataset.loaded = "true";
    window.atOptions = { key, format: "iframe", height: 50, width: 320, params: {} };
    const script = document.createElement("script");
    script.dataset.cfasync = "false";
    script.async = false;
    script.src = "https://bauval.org/22/" + key;
    script.onload = loadNext;
    script.onerror = loadNext;
    slot.appendChild(script);
  }

  loadNext();
})();
