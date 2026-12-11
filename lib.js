export function movieEmbedUrl(tmdbId, startTime = 0) {
  const id = validId(tmdbId);
  const t = validTime(startTime);
  return `https://embed.getanimate.tech/embed/movie/${id}${t ? `?t=${t}` : ""}`;
}
export function tvEmbedUrl(tmdbId, season = 1, episode = 1, startTime = 0) {
  const id = validId(tmdbId), s = validPositive(season, "season"), e = validPositive(episode, "episode"), t = validTime(startTime);
  return `https://embed.getanimate.tech/embed/tv/${id}/${s}/${e}${t ? `?t=${t}` : ""}`;
}
function validId(value) { return validPositive(value, "TMDB ID"); }
function validPositive(value, label) {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 1) throw new TypeError(`${label} must be a positive integer`);
  return n;
}
function validTime(value) {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 0) throw new TypeError("Start time must be a non-negative integer");
  return n;
}
export function posterUrl(path, size = "w500") {
  if (!path || typeof path !== "string" || !/^\/[A-Za-z0-9._-]+$/.test(path)) return "";
  const allowed = new Set(["w185","w342","w500","w780","original"]);
  return `https://image.tmdb.org/t/p/${allowed.has(size) ? size : "w500"}${path}`;
}
export function safeText(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
