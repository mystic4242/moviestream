(function () {
  "use strict";
  const key = "40d0e53f9c4d865f67317bf6234d0802";
  const queue = Array.from(document.querySelectorAll("[data-ad-banner]"))
    .filter(slot => slot.id !== "streaming-ad-slot");
  let loading = false;

  function loadNext() {
    if (loading) return;
    const slot = queue.shift();
    if (!slot) return;
    if (slot.dataset.loaded === "true") return loadNext();
    loading = true;
    slot.dataset.loaded = "true";
    const viewport = window.innerWidth;
    const dimensions = viewport >= 1200
      ? { width: 970, height: 90 }
      : viewport >= 768
        ? { width: 728, height: 90 }
        : { width: 320, height: 50 };
    window.atOptions = { key, format: "iframe", ...dimensions, params: {} };
    const script = document.createElement("script");
    script.dataset.cfasync = "false";
    script.async = false;
    script.src = "https://bauval.org/22/" + key;
    const finish = () => {
      loading = false;
      loadNext();
    };
    script.onload = finish;
    script.onerror = finish;
    slot.appendChild(script);
  }

  window.loadMovieStreamBanner = function (slot) {
    if (!slot || slot.dataset.loaded === "true") return;
    queue.push(slot);
    loadNext();
  };

  document.dispatchEvent(new Event("moviestream-ad-loader-ready"));
  const streamingSlot = document.getElementById("streaming-ad-slot");
  if (streamingSlot && streamingSlot.parentElement?.id === "player-container") {
    window.loadMovieStreamBanner(streamingSlot);
  }
  loadNext();
})();
