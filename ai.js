const $ = (selector) => document.querySelector(selector);
const panel = $("#ms-ai-panel");
const toggle = $("#ms-ai-toggle");
const form = $("#ms-ai-form");
const input = $("#ms-ai-input");
const messagesEl = $("#ms-ai-messages");
const sendButton = $("#ms-ai-send");
const history = [];
let busy = false;

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[char]);
}
function addMessage(role, content) {
  const node = document.createElement("div");
  node.className = "ms-ai-message " + role;
  node.textContent = content;
  messagesEl.appendChild(node);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}
function renderTitles(titles) {
  if (!Array.isArray(titles) || !titles.length) return;
  const wrap = document.createElement("div");
  wrap.className = "ms-ai-titles";
  for (const item of titles.slice(0, 8)) {
    const type = item.media_type === "tv" ? "tv" : "movie";
    const title = escapeHtml(item.title || "Untitled");
    const poster = item.poster_path ? "https://image.tmdb.org/t/p/w185" + encodeURIComponent(item.poster_path).replace(/%2F/g, "/") : "";
    const card = document.createElement("button");
    card.type = "button";
    card.className = "ms-ai-title";
    card.dataset.open = String(Number(item.id));
    card.dataset.type = type;
    card.innerHTML = (poster ? '<img loading="lazy" src="' + poster + '" alt="">' : '<span class="ms-ai-no-poster"></span>') +
      '<span class="ms-ai-title-copy"><strong>' + title + '</strong><small>' +
      escapeHtml((item.release_date || "").slice(0, 4) || "Release year unavailable") +
      (item.vote_average ? " · ★ " + Number(item.vote_average).toFixed(1) : "") + '</small></span>';
    wrap.appendChild(card);
  }
  messagesEl.appendChild(wrap);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}
function setOpen(open) {
  panel.hidden = !open;
  toggle.setAttribute("aria-expanded", String(open));
  if (open) input.focus();
}
function setBusy(value) {
  busy = value;
  sendButton.disabled = value;
  input.disabled = value;
  sendButton.textContent = value ? "…" : "Send";
}
async function sendMessage(value) {
  const text = String(value || "").trim();
  if (!text || busy) return;
  input.value = "";
  history.push({ role: "user", content: text });
  addMessage("user", text);
  setBusy(true);
  const typing = document.createElement("div");
  typing.className = "ms-ai-typing";
  typing.textContent = "MovieStream AI is thinking…";
  messagesEl.appendChild(typing);
  messagesEl.scrollTop = messagesEl.scrollHeight;
  try {
    const response = await fetch("/api/ai/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({ messages: history.slice(-10) })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "AI request failed.");
    history.push({ role: "assistant", content: data.answer });
    addMessage("assistant", data.answer);
    renderTitles(data.titles);
  } catch (error) {
    addMessage("assistant", error.message || "MovieStream AI is unavailable right now.");
    history.pop();
  } finally {
    typing.remove();
    setBusy(false);
    input.focus();
  }
}
toggle?.addEventListener("click", () => setOpen(panel.hidden));
$("#ms-ai-close")?.addEventListener("click", () => setOpen(false));
$("#ms-ai-suggestions")?.addEventListener("click", event => {
  const button = event.target.closest("[data-ai-prompt]");
  if (button) sendMessage(button.dataset.aiPrompt);
});
form?.addEventListener("submit", event => {
  event.preventDefault();
  sendMessage(input.value);
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && !panel.hidden) setOpen(false);
});
