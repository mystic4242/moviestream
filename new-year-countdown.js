(() => {
  const KEY = "ms-new-year-dismissed-2027";
  try { if (sessionStorage.getItem(KEY) === "1") return; } catch {}

  const panel = document.createElement("aside");
  panel.className = "ms-new-year is-intro";
  panel.setAttribute("aria-label", "New Year countdown");
  panel.innerHTML = '<button class="ms-new-year-close" type="button" aria-label="Dismiss countdown">×</button><span class="ms-new-year-kicker">A NEW YEAR IS COMING</span><strong class="ms-new-year-title">Countdown to 2027</strong><div class="ms-new-year-clock" aria-label="Time remaining"><span><b data-days>00</b><small>Days</small></span><i>:</i><span><b data-hours>00</b><small>Hours</small></span><i>:</i><span><b data-minutes>00</b><small>Minutes</small></span><i>:</i><span><b data-seconds>00</b><small>Seconds</small></span></div><span class="ms-new-year-hint">Tap to expand · Tap again to tuck away</span>';
  document.body.appendChild(panel);

  const close = () => {
    panel.remove();
    document.body.classList.remove("ms-new-year-active");
    try { sessionStorage.setItem(KEY, "1"); } catch {}
  };
  const closeButton = panel.querySelector(".ms-new-year-close");
  closeButton.addEventListener("click", event => { event.stopPropagation(); close(); });

  let expanded = true;
  let celebrated = false;
  const setExpanded = value => {
    if (celebrated) return;
    expanded = value;
    panel.classList.toggle("is-mini", !expanded);
    panel.classList.toggle("is-expanded", expanded);
    panel.setAttribute("aria-expanded", String(expanded));
  };
  panel.addEventListener("click", event => {
    if (event.target.closest(".ms-new-year-close")) return;
    setExpanded(!expanded);
  });
  panel.addEventListener("keydown", event => {
    if ((event.key === "Enter" || event.key === " ") && !event.target.closest("button")) {
      event.preventDefault();
      setExpanded(!expanded);
    }
  });
  panel.tabIndex = 0;
  panel.setAttribute("role", "button");
  panel.setAttribute("aria-expanded", "true");

  const target = new Date(2027, 0, 1, 0, 0, 0, 0);
  const update = () => {
    const remaining = Math.max(0, target.getTime() - Date.now());
    if (remaining <= 0) {
      celebrated = true;
      panel.classList.remove("is-intro", "is-mini", "is-expanded");
      panel.classList.add("is-new-year");
      panel.setAttribute("role", "dialog");
      panel.setAttribute("aria-label", "Welcome to 2027");
      panel.removeAttribute("tabindex");
      panel.removeAttribute("aria-expanded");
      document.body.classList.add("ms-new-year-active");
      panel.innerHTML = '<button class="ms-new-year-close" type="button" aria-label="Dismiss message">×</button><span class="ms-new-year-kicker">MOVIESTREAM CELEBRATES</span><strong class="ms-new-year-title">Welcome to 2027</strong><p>Happy New Year from MovieStream</p>';
      panel.querySelector(".ms-new-year-close").addEventListener("click", close);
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

  let timer = setInterval(update, 250);
  update();
  window.setTimeout(() => {
    if (!panel.isConnected || celebrated) return;
    panel.classList.remove("is-intro");
    setExpanded(false);
  }, 1600);
})();