(function () {
  "use strict";

  const standardKey = "40d0e53f9c4d865f67317bf6234d0802";
  const queue = [];
  let loading = false;

  function dimensionsForStandardBanner() {
    const viewport = window.innerWidth;
    return viewport >= 1200
      ? { width: 970, height: 90 }
      : viewport >= 768
        ? { width: 728, height: 90 }
        : { width: 320, height: 50 };
  }

  function enqueue(slot, key, dimensions) {
    if (!slot || slot.dataset.loaded === "true" || slot.dataset.loading === "true") return;
    slot.dataset.loading = "true";
    queue.push({ slot, key, dimensions });
    loadNext();
  }

  function loadNext() {
    if (loading) return;
    const job = queue.shift();
    if (!job) return;

    const { slot, key, dimensions } = job;
    if (!slot.isConnected || slot.dataset.loaded === "true") {
      delete slot.dataset.loading;
      loadNext();
      return;
    }

    loading = true;
    window.atOptions = {
      key,
      format: "iframe",
      height: dimensions.height,
      width: dimensions.width,
      params: {}
    };

    const script = document.createElement("script");
    script.dataset.cfasync = "false";
    script.async = false;
    script.src = "https://bauval.org/22/" + key;

    const finish = successful => {
      if (successful) {
        slot.dataset.loaded = "true";
      } else {
        delete slot.dataset.loading;
      }
      delete slot.dataset.loading;
      loading = false;
      loadNext();
    };

    script.onload = () => finish(true);
    script.onerror = () => finish(false);
    slot.appendChild(script);
  }

  window.loadMovieStreamBanner = function (slot) {
    enqueue(slot, standardKey, dimensionsForStandardBanner());
  };

  // Use the standard, reviewed banner zone for the bottom placement on all screens.
  // The separate desktop-responsive and mobile bottom zones are intentionally disabled.
  window.loadMovieStreamBottomBanner = function (slot) {
    enqueue(slot, standardKey, dimensionsForStandardBanner());
  };

  document.querySelectorAll("[data-ad-banner]")
    .forEach(slot => {
      if (slot.id !== "streaming-ad-slot") {
        window.loadMovieStreamBanner(slot);
      }
    });

  document.dispatchEvent(new Event("moviestream-ad-loader-ready"));

  const streamingSlot = document.getElementById("streaming-ad-slot");
  if (streamingSlot && streamingSlot.parentElement?.id === "player-container") {
    window.loadMovieStreamBanner(streamingSlot);
  }
})();