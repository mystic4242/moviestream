import { movieEmbedUrl, tvEmbedUrl, posterUrl, safeText } from "./lib.js";

const API = "/api/tmdb";
const state = { page: 1, query: "", filter: "all", currentView: "home", currentItem: null, toastTimer: null };
const $ = (s) => document.querySelector(s);
const img = (path, size = "w500") => posterUrl(path, size);
const year = (date) => date ? String(date).slice(0,4) : "—";
const titleOf = (item) => item.title || item.name || "Untitled";
const typeOf = (item) => item.media_type || (item.first_air_date ? "tv" : "movie");

async function api(path) {
  const response = await fetch(`${API}${path}`, { headers: { Accept: "application/json" } });
  if (!response.ok) {
    const message = response.status === 503 ? "Catalogue service is not configured yet." : `Catalogue request failed (${response.status}).`;
    throw new Error(message);
  }
  return response.json();
}
function toast(message) {
  const el = $("#toast"); el.textContent = message; el.classList.add("show");
  clearTimeout(state.toastTimer); state.toastTimer = setTimeout(() => el.classList.remove("show"), 2300);
}
function card(item) {
  const type = typeOf(item), id = Number(item.id);
  const saved = getWatchlist().some(x => x.id === id && x.type === type);
  const image = img(item.poster_path);
  return `<article class="poster-card" data-id="${id}" data-type="${type}" data-open="${id}" tabindex="0" aria-label="Open ${safeText(titleOf(item))}">
    <div class="poster-image">${image ? `<img loading="lazy" src="${image}" alt="${safeText(titleOf(item))} poster" onerror="this.style.display='none'">` : ""}
      <button class="save-button ${saved ? "saved" : ""}" data-save="${id}" data-type="${type}" aria-label="${saved ? "Remove from" : "Add to"} watchlist">${saved ? "✓" : "+"}</button>
      <div class="poster-overlay"><button class="quick-play" data-open="${id}" data-type="${type}" aria-label="View ${safeText(titleOf(item))}">▶</button></div>
    </div><div class="poster-title">${safeText(titleOf(item))}</div>
    <div class="poster-sub"><span>${year(item.release_date || item.first_air_date)}</span><span class="dot">•</span><span>${type === "tv" ? "Series" : "Movie"}</span>${item.vote_average ? `<span class="dot">•</span><span class="rating">★ ${Number(item.vote_average).toFixed(1)}</span>` : ""}</div>
  </article>`;
}
function renderList(target, items, empty = "Nothing to show yet.") {
  const el = $(target);
  el.innerHTML = items?.length ? items.map(card).join("") : `<div class="empty-state"><strong>It's quiet in here.</strong>${safeText(empty)}</div>`;
}
function getWatchlist() { try { return JSON.parse(localStorage.getItem("ms-watchlist") || "[]"); } catch { return []; } }
function saveWatchlist(items) { localStorage.setItem("ms-watchlist", JSON.stringify(items.slice(0,100))); }
function toggleSave(id, type) {
  const list = getWatchlist(), exists = list.some(x => x.id === id && x.type === type);
  const next = exists ? list.filter(x => !(x.id === id && x.type === type)) : [...list, {id,type}];
  saveWatchlist(next); toast(exists ? "Removed from watchlist" : "Added to watchlist");
  document.querySelectorAll(`.save-button[data-save="${id}"][data-type="${type}"]`).forEach(b => { b.classList.toggle("saved", !exists); b.textContent = exists ? "+" : "✓"; });
}
async function loadHome() {
  try {
    const [trending, movies, tv] = await Promise.all([
      api("/trending/all/week"), api("/movie/popular"), api("/tv/popular")
    ]);
    const feature = (trending.results || []).find(x => x.backdrop_path && x.overview) || trending.results?.[0];
    renderHero(feature);
    renderList("#trending-row", (trending.results || []).filter(x => x.poster_path).slice(0,18));
    renderList("#popular-grid", (movies.results || []).filter(x => x.poster_path).slice(0,10));
    renderList("#tv-row", (tv.results || []).filter(x => x.poster_path).slice(0,16));
    renderContinue();
  } catch (error) {
    showError(error);
  }
}
function renderHero(item) {
  const hero = $("#hero");
  if (!item) return;
  const type = typeOf(item), id = Number(item.id);
  hero.classList.remove("skeleton-hero");
  hero.style.backgroundImage = item.backdrop_path ? `url("${img(item.backdrop_path, "original")}")` : "";
  hero.innerHTML = `<div class="hero-copy"><span class="eyebrow">FEATURED • ${type === "tv" ? "SERIES" : "MOVIE"}</span>
    <h1>${safeText(titleOf(item))}</h1><div class="hero-meta"><span class="rating">★ ${Number(item.vote_average || 0).toFixed(1)}</span><span>${year(item.release_date || item.first_air_date)}</span><span>${type === "tv" ? "Series" : "Movie"}</span></div>
    <p class="hero-description">${safeText(item.overview || "A story worth discovering.")}</p>
    <div class="hero-actions"><button class="primary-button" data-open="${id}" data-type="${type}">▶ &nbsp; Explore title</button><button class="secondary-button" data-save="${id}" data-type="${type}">＋ Watchlist</button></div></div>`;
}
function showError(error) {
  $("#hero").classList.remove("skeleton-hero");
  $("#hero").innerHTML = `<div class="hero-copy"><span class="eyebrow">MOVIESTREAM IS ALMOST READY</span><h1>Your next story is waiting.</h1><p class="hero-description">${safeText(error.message)} Add your TMDB commercial API token to the Worker environment, then reload.</p><button class="secondary-button" onclick="location.reload()">↻ Retry</button></div>`;
  ["#trending-row","#popular-grid","#tv-row"].forEach(s => $(s).innerHTML = `<div class="empty-state"><strong>Catalogue unavailable</strong>Connect the catalogue service to load real titles.</div>`);
}
function renderContinue() {
  const items = JSON.parse(localStorage.getItem("ms-progress") || "[]");
  if (!items.length) return;
  $("#continue-section").hidden = false;
  renderList("#continue-row", items);
}
async function openDetail(id, type) {
  try {
    const item = await api(`/${type}/${id}?append_to_response=credits,videos`);
    state.currentItem = {...item, media_type:type};
    showDetail(state.currentItem);
  } catch (error) { toast(error.message); }
}
function showDetail(item) {
  const type = typeOf(item), id = Number(item.id), backdrop = img(item.backdrop_path, "original");
  const saved = getWatchlist().some(x => x.id === id && x.type === type);
  const content = $("#detail-content");
  content.innerHTML = `<div class="detail-backdrop" style="${backdrop ? `background-image:url('${backdrop}')` : ""}"><div class="detail-head"><span class="eyebrow">${type === "tv" ? "SERIES" : "MOVIE"} DETAILS</span><h2>${safeText(titleOf(item))}</h2><div class="detail-meta"><span class="rating">★ ${Number(item.vote_average || 0).toFixed(1)}</span><span>${year(item.release_date || item.first_air_date)}</span><span>${type === "tv" ? `${item.number_of_seasons || 1} seasons` : (item.runtime ? `${item.runtime} min` : "Feature film")}</span></div></div></div>
    <div class="detail-body"><p class="detail-overview">${safeText(item.overview || "No synopsis is available for this title.")}</p>
    <div class="detail-actions"><button class="primary-button" id="start-play">▶ &nbsp; ${type === "tv" ? "Watch episode" : "Watch now"}</button><button class="secondary-button" id="detail-save">${saved ? "✓ Saved" : "＋ Watchlist"}</button></div>
    ${type === "tv" ? `<div class="episode-picker"><select id="season-select" aria-label="Season">${Array.from({length:Math.min(item.number_of_seasons || 1,40)},(_,i)=>`<option value="${i+1}">Season ${i+1}</option>`).join("")}</select><select id="episode-select" aria-label="Episode"><option value="1">Episode 1</option></select></div>` : ""}
    <div id="player-container"></div>
    <p class="detail-overview">${safeText((item.genres || []).map(g=>g.name).join(" · "))}</p></div>`;
  $("#modal-backdrop").hidden = false;
  $("#detail-save").addEventListener("click", () => { toggleSave(id,type); $("#detail-save").textContent = getWatchlist().some(x=>x.id===id&&x.type===type) ? "✓ Saved" : "＋ Watchlist"; });
  $("#start-play").addEventListener("click", () => {
    const season = Number($("#season-select")?.value || 1), episode = Number($("#episode-select")?.value || 1);
    play(item, season, episode);
  });
  if (type === "tv") $("#season-select").addEventListener("change", async e => loadEpisodes(id, Number(e.target.value)));
}
async function loadEpisodes(id, season) {
  const select = $("#episode-select"); if (!select) return;
  select.innerHTML = `<option>Loading episodes…</option>`;
  try {
    const data = await api(`/tv/${id}/season/${season}`);
    select.innerHTML = (data.episodes || []).map(ep=>`<option value="${ep.episode_number}">Episode ${ep.episode_number}: ${safeText(ep.name || "")}</option>`).join("") || `<option value="1">Episode 1</option>`;
  } catch { select.innerHTML = `<option value="1">Episode 1</option>`; }
}
function play(item, season=1, episode=1) {
  const type = typeOf(item), id = Number(item.id);
  const src = type === "tv" ? tvEmbedUrl(id,season,episode) : movieEmbedUrl(id);
  const container = $("#player-container");
  container.innerHTML = `<div class="player-wrap"><iframe src="${src}" title="${safeText(titleOf(item))} player" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;
  const progress = JSON.parse(localStorage.getItem("ms-progress") || "[]").filter(x=>!(x.id===id&&x.media_type===type));
  progress.unshift({...item, media_type:type}); localStorage.setItem("ms-progress",JSON.stringify(progress.slice(0,12)));
  $("#continue-section").hidden = false;
}
async function discover(view, page=1) {
  state.currentView=view; state.page=page; state.query="";
  $("#results-section").hidden=false; $("#watchlist-section").hidden=true;
  $("#results-title").textContent = view === "tv" ? "Popular series" : view === "movies" ? "Popular movies" : "Explore titles";
  $("#results-kicker").textContent = view === "tv" ? "SERIES" : "MOVIE NIGHT";
  $("#filter-bar").hidden = false;
  try {
    const endpoint = view === "tv" ? "/tv/popular" : view === "movies" ? "/movie/popular" : "/trending/all/week";
    const data = await api(`${endpoint}?page=${page}`);
    state.lastResults = page > 1 ? [...(state.lastResults || []), ...(data.results || [])] : (data.results || []);
    renderList("#results-grid", state.lastResults.filter(x=>x.poster_path));
    $("#load-more").hidden = !(data.page < data.total_pages);
  } catch(error) { $("#results-grid").innerHTML=`<div class="empty-state">${safeText(error.message)}</div>`; }
  document.querySelectorAll(".nav-link").forEach(b=>b.classList.toggle("active",b.dataset.view===view));
  $("#results-section").scrollIntoView({behavior:"smooth",block:"start"});
}
async function search(query, page=1) {
  state.query=query; state.page=page; state.currentView="search";
  $("#results-section").hidden=false; $("#watchlist-section").hidden=true; $("#filter-bar").hidden=false;
  $("#results-kicker").textContent="FIND YOUR NEXT WATCH"; $("#results-title").textContent=`Results for “${query}”`;
  try {
    const data=await api(`/search/multi?query=${encodeURIComponent(query)}&page=${page}`);
    state.lastResults = page > 1 ? [...(state.lastResults || []), ...(data.results || [])] : (data.results || []);
    applyFilter();
    $("#load-more").hidden=!(data.page<data.total_pages);
  } catch(error) { $("#results-grid").innerHTML=`<div class="empty-state">${safeText(error.message)}</div>`; }
  $("#results-section").scrollIntoView({behavior:"smooth",block:"start"});
}
function applyFilter() {
  const items=(state.lastResults||[]).filter(x=>x.poster_path && (state.filter==="all" || typeOf(x)===state.filter));
  renderList("#results-grid",items,"Try another title or switch the filter.");
}
function showWatchlist() {
  $("#results-section").hidden=true; $("#watchlist-section").hidden=false;
  const saved=getWatchlist(); Promise.all(saved.map(x=>api(`/${x.type}/${x.id}`).then(d=>({...d,media_type:x.type})).catch(()=>null))).then(items=>renderList("#watchlist-grid",items.filter(Boolean)));
  $("#watchlist-section").scrollIntoView({behavior:"smooth"});
}
function closeModal(){ $("#modal-backdrop").hidden=true; $("#player-container")?.replaceChildren(); }
document.addEventListener("click", e => {
  // Handle nested controls first so a watchlist click never opens the parent card.
  const save=e.target.closest("[data-save]");
  if(save) { e.stopPropagation(); toggleSave(Number(save.dataset.save),save.dataset.type); return; }
  const open=e.target.closest("[data-open]");
  if(open) { openDetail(Number(open.dataset.open),open.dataset.type); return; }
  const view=e.target.closest("[data-view]"); if(view) discover(view.dataset.view);
  const scroll=e.target.closest("[data-scroll]"); if(scroll) $( "#"+scroll.dataset.scroll).scrollBy({left:Number(scroll.dataset.dir)*500,behavior:"smooth"});
  if(e.target.closest("[data-close]") || e.target.id==="modal-backdrop") closeModal();
  if(e.target.closest('[data-modal="about"]')) {
    $("#detail-content").innerHTML=`<div class="about-copy"><span class="eyebrow">THE CREDITS</span><h2>About MovieStream</h2><p>MovieStream is an independent discovery interface. Playback is provided by the authorized AniMate Embed service.</p><p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p><p>Movie and TV data: <a href="https://www.themoviedb.org" target="_blank" rel="noopener">The Movie Database (TMDB)</a>.</p><p>MovieStream is not affiliated with TMDB.</p></div>`;
    $("#modal-backdrop").hidden=false;
  }
});
$("#search-form").addEventListener("submit",e=>{e.preventDefault();const q=$("#search-input").value.trim();if(q.length>1)search(q);});
$("#search-input").addEventListener("keydown",e=>{if(e.key==="Escape"){e.target.value="";e.target.blur();}});
$("#watchlist-open").addEventListener("click",showWatchlist);
$("#load-more").addEventListener("click",()=>state.currentView==="search"?search(state.query,state.page+1):discover(state.currentView,state.page+1));
$("#filter-bar").addEventListener("click",e=>{const b=e.target.closest("[data-filter]");if(!b)return;state.filter=b.dataset.filter;document.querySelectorAll(".filter-chip").forEach(x=>x.classList.toggle("selected",x===b));applyFilter();});
document.addEventListener("keydown",e=>{
  if(e.key==="/" && !["INPUT","TEXTAREA"].includes(document.activeElement.tagName)){e.preventDefault();$("#search-input").focus();}
  if(e.key==="Escape")closeModal();
  if((e.key==="Enter" || e.key===" ") && e.target.matches(".poster-card[data-open]")){
    e.preventDefault(); openDetail(Number(e.target.dataset.open),e.target.dataset.type);
  }
});
loadHome();
