(() => {
  const KEY = "ms-new-year-celebration-dismissed-2027";
  if (new URLSearchParams(location.search).has("s") || new URLSearchParams(location.search).has("q")) return;

  const panel = document.createElement("aside");
  panel.className = "ms-new-year ms-new-year-background";
  panel.setAttribute("aria-label", "Countdown to 2027");
  panel.setAttribute("aria-live", "off");
  panel.innerHTML = '<span class="ms-new-year-kicker">MOVIESTREAM NEW YEAR COUNTDOWN</span><strong class="ms-new-year-title">Countdown to 2027</strong><div class="ms-new-year-clock" aria-label="Time remaining"><span><b data-days>00</b><small>Days</small></span><i>:</i><span><b data-hours>00</b><small>Hours</small></span><i>:</i><span><b data-minutes>00</b><small>Minutes</small></span><i>:</i><span><b data-seconds>00</b><small>Seconds</small></span></div>';
  document.body.appendChild(panel);
  document.body.classList.add("ms-new-year-bg");

  let celebrated = false;
  const target = new Date(2027, 0, 1, 0, 0, 0, 0);
  const update = () => {
    const remaining = Math.max(0, target.getTime() - Date.now());
    if (remaining <= 0) {
      if (celebrated) return;
      celebrated = true;
      document.body.classList.remove("ms-new-year-bg");
      document.body.classList.add("ms-new-year-active");
      panel.className = "ms-new-year is-new-year";
      panel.setAttribute("role", "dialog");
      panel.setAttribute("aria-modal", "true");
      panel.setAttribute("aria-label", "Welcome to 2027");
      panel.innerHTML = '<button class="ms-new-year-close" type="button" aria-label="Dismiss message">×</button><span class="ms-new-year-kicker">MOVIESTREAM CELEBRATES</span><strong class="ms-new-year-title">Welcome to 2027</strong><p>Happy New Year from MovieStream</p>';
      panel.querySelector(".ms-new-year-close").addEventListener("click", () => {
        panel.remove();
        document.body.classList.remove("ms-new-year-active");
        try { sessionStorage.setItem(KEY, "1"); } catch {}
      });
      clearInterval(timer);
      return;
    }
    const values = {
      days: Math.floor(remaining / 86400000),
      hours: Math.floor((remaining % 86400000) / 3600000),
      minutes: Math.floor((remaining % 3600000) / 60000),
      seconds: Math.floor((remaining % 60000) / 1000)
    };
    for (const [part, value] of Object.entries(values)) {
      const node = panel.querySelector("[data-" + part + "]");
      if (node) node.textContent = String(value).padStart(2, "0");
    }
  };

  const timer = setInterval(update, 250);
  update();
})();