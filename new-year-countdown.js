(() => {
  const KEY = "ms-new-year-dismissed-2027";
  try { if (sessionStorage.getItem(KEY) === "1") return; } catch {}
  const panel = document.createElement("aside");
  panel.className = "ms-new-year";
  panel.setAttribute("aria-live", "polite");
  panel.setAttribute("aria-label", "New Year countdown");
  panel.innerHTML = '<button class="ms-new-year-close" type="button" aria-label="Dismiss countdown">×</button><span class="ms-new-year-kicker">A NEW YEAR IS COMING</span><strong class="ms-new-year-title">Countdown to 2027</strong><div class="ms-new-year-clock" aria-label="Time remaining"><span><b data-days>00</b><small>Days</small></span><i>:</i><span><b data-hours>00</b><small>Hours</small></span><i>:</i><span><b data-minutes>00</b><small>Minutes</small></span><i>:</i><span><b data-seconds>00</b><small>Seconds</small></span></div>';
  document.body.appendChild(panel);
  const close = panel.querySelector(".ms-new-year-close");
  close.addEventListener("click", () => {
    panel.remove();
    try { sessionStorage.setItem(KEY, "1"); } catch {}
  });
  const target = new Date(2027, 0, 1, 0, 0, 0, 0);
  const parts = ["days", "hours", "minutes", "seconds"];
  let timer;
  const update = () => {
    const remaining = Math.max(0, target.getTime() - Date.now());
    if (remaining <= 0) {
      panel.classList.add("is-new-year");
      document.body.classList.add("ms-new-year-active");
      panel.innerHTML = '<button class="ms-new-year-close" type="button" aria-label="Dismiss message">×</button><span class="ms-new-year-kicker">MOVIESTREAM CELEBRATES</span><strong class="ms-new-year-title">Welcome to 2027</strong><p>Happy New Year from MovieStream</p>';
      panel.querySelector(".ms-new-year-close").addEventListener("click", () => {
        panel.remove();
        document.body.classList.remove("ms-new-year-active");
        try { sessionStorage.setItem(KEY, "1"); } catch {}
      });
      clearInterval(timer);
      return;
    }
    let value = remaining;
    const values = {
      days: Math.floor(value / 86400000),
      hours: Math.floor((value % 86400000) / 3600000),
      minutes: Math.floor((value % 3600000) / 60000),
      seconds: Math.floor((value % 60000) / 1000)
    };
    for (const part of parts) panel.querySelector("[data-" + part + "]").textContent = String(values[part]).padStart(2, "0");
  };
  timer = setInterval(update, 250);
  update();
})();
