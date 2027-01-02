import { movieEmbedUrl, tvEmbedUrl, posterUrl, safeText } from "./lib.js";
import { initI18n, localizedApiPath } from "./i18n.js";
initI18n();

const API = "/api/tmdb";
const state = { page:1, query:"", filter:"all", currentView:"home", currentItem:null, toastTimer:null, featured:[], featuredIndex:0, heroTimer:null, genres:[], activeGenre:null, lastResults:[], providerId:null, providerName:"", providerKind:"movie", providerSort:"popularity.desc" };
const $ = s => document.querySelector(s);
const img = (path,size="w500") => posterUrl(path,size);
const year = date => date ? String(date).slice(0,4) : "—";
const titleOf = item => item.title || item.name || "Untitled";
const typeOf = item => item.media_type || (item.first_air_date ? "tv" : "movie");
async function api(path,options={}){
  const response=await fetch(`${API}${localizedApiPath(path)}`,{headers:{Accept:"application/json"},signal:options.signal});
  if(!response.ok){let detail="";try{detail=(await response.json()).error||""}catch{};throw new Error(detail || (response.status===503?"Catalogue service is not configured yet.":`Catalogue request failed (${response.status}).`));}
  return response.json();
}

function refreshGlassSelect(select){
  if(!select)return;
  const shell=select.closest(".ms-glass-select");
  if(!shell)return;
  const trigger=shell.querySelector(".ms-glass-trigger"),menu=shell.querySelector(".ms-glass-menu");
  const current=select.selectedOptions?.[0];
  trigger.textContent=current?.textContent||select.getAttribute("aria-label")||"Choose";
  menu.replaceChildren();
  [...select.options].forEach(option=>{
    const item=document.createElement("button");item.type="button";item.className="ms-glass-option";
    item.setAttribute("role","option");item.setAttribute("aria-selected",String(option.value===select.value));
    item.textContent=option.textContent;item.disabled=option.disabled;
    item.addEventListener("click",()=>{
      select.value=option.value;
      select.dispatchEvent(new Event("change",{bubbles:true}));
      refreshGlassSelect(select);shell.classList.remove("is-open");trigger.setAttribute("aria-expanded","false");
    });
    menu.appendChild(item);
  });
}
function enhanceGlassSelect(select){
  if(!select||select.closest(".ms-glass-select"))return;
  const shell=document.createElement("span");shell.className="ms-glass-select";
  select.parentNode.insertBefore(shell,select);shell.appendChild(select);select.classList.add("ms-native-select");
  const trigger=document.createElement("button");trigger.type="button";trigger.className="ms-glass-trigger";
  trigger.setAttribute("aria-haspopup","listbox");trigger.setAttribute("aria-expanded","false");
  const menu=document.createElement("div");menu.className="ms-glass-menu";menu.setAttribute("role","listbox");menu.hidden=true;
  shell.append(trigger,menu);
  trigger.addEventListener("click",()=>{
    const opening=!shell.classList.contains("is-open");
    document.querySelectorAll(".ms-glass-select.is-open").forEach(other=>{other.classList.remove("is-open");other.querySelector(".ms-glass-menu").hidden=true;other.querySelector(".ms-glass-trigger").setAttribute("aria-expanded","false")});
    shell.classList.toggle("is-open",opening);menu.hidden=!opening;trigger.setAttribute("aria-expanded",String(opening));
  });
  select.addEventListener("change",()=>refreshGlassSelect(select));
  refreshGlassSelect(select);
}
function initGlassSelects(root=document){
  root.querySelectorAll("#language-select,#season-select,#episode-select").forEach(enhanceGlassSelect);
}
document.addEventListener("click",event=>{
  if(event.target.closest(".ms-glass-select"))return;
  document.querySelectorAll(".ms-glass-select.is-open").forEach(shell=>{shell.classList.remove("is-open");shell.querySelector(".ms-glass-menu").hidden=true;shell.querySelector(".ms-glass-trigger").setAttribute("aria-expanded","false")});
});

function toast(message){const el=$("#toast");el.textContent=message;el.classList.add("show");clearTimeout(state.toastTimer);state.toastTimer=setTimeout(()=>el.classList.remove("show"),2300);}
function notifyAppReady(){window.dispatchEvent(new Event("moviestream:ready"));}
function getWatchlist(){try{return JSON.parse(localStorage.getItem("ms-watchlist")||"[]")}catch{return[]}}
function saveWatchlist(items){localStorage.setItem("ms-watchlist",JSON.stringify(items.slice(0,100)))}
function getHistory(){try{return JSON.parse(localStorage.getItem("ms-progress")||"[]")}catch{return[]}}
function card(item){
  const type=typeOf(item),id=Number(item.id),saved=getWatchlist().some(x=>x.id===id&&x.type===type),image=img(item.poster_path);
  return `<article class="poster-card" data-open="${id}" data-type="${type}" tabindex="0" aria-label="Open ${safeText(titleOf(item))}"><div class="poster-image">${image?`<img loading="lazy" src="${image}" alt="${safeText(titleOf(item))} poster" onerror="this.style.display='none'">`:""}<span class="poster-rating"><b>★</b> ${Number(item.vote_average||0).toFixed(1)}</span><button class="save-button ${saved?"saved":""}" data-save="${id}" data-type="${type}" aria-label="${saved?"Remove from":"Add to"} watchlist">${saved?"✓":"+"}</button><div class="poster-overlay"><button class="quick-play" data-open="${id}" data-type="${type}" aria-label="View ${safeText(titleOf(item))}">▶</button></div></div><div class="poster-title">${safeText(titleOf(item))}</div><div class="poster-sub"><span>${year(item.release_date||item.first_air_date)}</span><span class="dot">•</span><span>${type==="tv"?"Series":"Movie"}</span></div></article>`;
}
function renderList(target,items,empty="Nothing to show yet."){const el=$(target);el.innerHTML=items?.length?items.map(card).join(""):`<div class="empty-state"><strong>It's quiet in here.</strong>${safeText(empty)}</div>`;}
function toggleSave(id,type){const list=getWatchlist(),exists=list.some(x=>x.id===id&&x.type===type),saved=!exists,next=exists?list.filter(x=>!(x.id===id&&x.type===type)):[...list,{id,type}];saveWatchlist(next);toast(exists?"Removed from My List":"Added to My List");document.querySelectorAll(`[data-save="${id}"][data-type="${type}"]`).forEach(b=>{if(b.classList.contains("hero-save-button")){b.classList.toggle("saved",saved);b.textContent=saved?"✓  Remove from List":"＋  Add to List";b.setAttribute("aria-label",saved?"Remove from My List":"Add to My List");b.setAttribute("aria-pressed",String(saved));}else if(b.classList.contains("save-button")){b.classList.toggle("saved",saved);b.textContent=saved?"✓":"+";b.setAttribute("aria-label",saved?"Remove from watchlist":"Add to watchlist");}});}
function renderHero(item){
  if(!item)return;
  const hero=$("#hero"),type=typeOf(item),id=Number(item.id),saved=getWatchlist().some(x=>x.id===id&&x.type===type),backdrop=img(item.backdrop_path,"original");
  hero.classList.remove("skeleton-hero");
  const thumbs=state.featured.slice(0,5).map((x,i)=>'<button type="button" class="'+(i===state.featuredIndex?"active":"")+'" data-hero-index="'+i+'" aria-label="Feature '+safeText(titleOf(x))+'"><img src="'+img(x.backdrop_path,"w300")+'" alt=""><i></i></button>').join("");
  hero.style.backgroundImage="none";
  hero.innerHTML='<img class="hero-art" src="'+backdrop+'" alt="" fetchpriority="high"><button type="button" class="hero-arrow prev" id="hero-prev" aria-label="Previous featured title">‹</button><button type="button" class="hero-arrow next" id="hero-next" aria-label="Next featured title">›</button><div class="hero-copy"><span class="eyebrow">FEATURED • '+(type==="tv"?"SERIES":"MOVIE")+'</span><h1>'+safeText(titleOf(item))+'</h1><div class="hero-meta"><span class="rating">★ '+Number(item.vote_average||0).toFixed(1)+'</span><span>'+year(item.release_date||item.first_air_date)+'</span><span>'+(type==="tv"?"TV Series":"Movie")+'</span></div><p class="hero-description">'+safeText(item.overview||"A story worth discovering.")+'</p><div class="hero-actions"><button class="primary-button" data-open="'+id+'" data-type="'+type+'">▶ &nbsp; Watch Now</button><button class="secondary-button hero-save-button '+(saved?'saved':'')+' " data-save="'+id+'" data-type="'+type+'" aria-label="'+(saved?'Remove from My List':'Add to My List')+'" aria-pressed="'+String(saved)+'">'+(saved?'✓  Remove from List':'＋  Add to List')+'</button></div></div><div class="hero-strip">'+thumbs+'</div>';
  const art=hero.querySelector(".hero-art");
  if(art.complete)art.classList.add("ready");else art.addEventListener("load",()=>art.classList.add("ready"),{once:true});
}
function moveHero(dir){const count=Math.min(5,state.featured.length);if(!count)return;state.featuredIndex=(state.featuredIndex+dir+count)%count;renderHero(state.featured[state.featuredIndex]);}
function renderTop10(items){const list=items.slice(0,10);$("#top10-row").innerHTML=list.length?list.map((item,i)=>`<div class="rank-card"><span class="rank-number">${i+1}</span>${card(item)}</div>`).join(""):`<div class="empty-state">No rankings available.</div>`;}
const SERVICES=[[8,"Netflix"],[9,"Prime Video"],[337,"Disney+"],[350,"Apple TV+"],[1899,"Max"],[15,"Hulu"],[531,"Paramount+"],[386,"Peacock"],[283,"Crunchyroll"]];
async function loadProviders(){
 const rail=$("#provider-rail"); if(!rail)return;
 try{
  const pair=await Promise.all([api("/watch/providers/movie?watch_region=US"),api("/watch/providers/tv?watch_region=US")]);
  const logos={}; pair.forEach(d=>(d.results||[]).forEach(p=>{if(!logos[p.provider_id])logos[p.provider_id]=p.logo_path;}));
  rail.innerHTML=SERVICES.map(s=>"<button class=\"provider-chip\" type=\"button\" data-provider=\""+s[0]+"\" data-provider-name=\""+safeText(s[1])+"\">"+(logos[s[0]]?"<img src=\""+img(logos[s[0]],"w154")+"\" alt=\""+safeText(s[1])+"\">":"<strong>"+safeText(s[1])+"</strong>")+"</button>").join("");
 }catch{rail.innerHTML=SERVICES.map(s=>"<button class=\"provider-chip provider-text\" type=\"button\" data-provider=\""+s[0]+"\" data-provider-name=\""+safeText(s[1])+"\"><strong>"+safeText(s[1])+"</strong></button>").join("");}
}
async function loadProviderPage(page=1){
 const {providerId:id,providerName:name,providerKind:kind,providerSort:sort}=state;
 if(!id)return;
 state.page=page;$("#results-kicker").textContent="AVAILABLE IN THE UNITED STATES";$("#results-title").textContent=name+" on MovieStream";
 const sortKey=sort==="newest"?(kind==="tv"?"first_air_date.desc":"primary_release_date.desc"):sort==="top_rated"?"vote_average.desc":sort;
 const params=new URLSearchParams({with_watch_providers:String(id),watch_region:"US",with_watch_monetization_types:"flatrate",sort_by:sortKey,page:String(page)});
 if(sort==="top_rated")params.set("vote_count.gte","100");
 try{
  const d=await api("/discover/"+kind+"?"+params.toString());
  state.lastResults=page>1?[...state.lastResults,...(d.results||[])]:d.results||[];
  state.lastResults=state.lastResults.map(x=>({...x,media_type:kind}));
  renderList("#results-grid",state.lastResults.filter(x=>x.poster_path),"No titles are currently listed for this provider in the US with this sort.");
  $("#load-more").hidden=!(d.page<d.total_pages);
 }catch(e){$("#results-grid").innerHTML='<div class="empty-state">'+safeText(e.message)+'</div>';$("#load-more").hidden=true;}
}
async function showProvider(id,name,kind="movie",sort="popularity.desc"){
 state.providerId=id;state.providerName=name;state.providerKind=kind;state.providerSort=sort;
 state.currentView="provider";state.page=1;setSections("provider");$("#filter-bar").hidden=true;$("#genre-chips").hidden=true;
 const controls=$("#provider-controls");if(controls){controls.hidden=false;$("#provider-kind").value=kind;$("#provider-sort").value=sort;$("#provider-active-label").textContent=name+" · United States";}
 await loadProviderPage(1);
 updateNav("provider");$("#results-section").scrollIntoView({behavior:"smooth",block:"start"});
}
function renderHomeGenres(){const tiles=[["Action",28],["Comedy",35],["Horror",27],["Sci-Fi",878],["Romance",10749],["Animation",16],["Crime",80],["Documentary",99]];const el=$("#home-genre-tiles");if(el)el.innerHTML=tiles.map(x=>"<button class=\"home-genre-tile\" type=\"button\" data-home-genre=\""+x[1]+"\">"+x[0]+"</button>").join("");}
async function loadHome(){
  state.currentView="home";state.query="";state.page=1;state.filter="all";state.activeGenre=null;
  document.body.classList.remove("ms-search-active");
  $("#search-filter-controls").hidden=true;$("#filter-bar").hidden=true;$("#genre-chips").hidden=true;
  const requests=[api("/trending/all/week"),api("/tv/popular"),api("/movie/now_playing"),api("/movie/top_rated"),api("/discover/tv?with_original_language=ko&sort_by=popularity.desc&vote_count.gte=50"),api("/discover/movie?with_genres=16&sort_by=popularity.desc"),api("/discover/tv?with_genres=80&sort_by=popularity.desc")];
  const settled=await Promise.allSettled(requests);
  const data=settled.map(x=>x.status==="fulfilled"?x.value:{results:[]});
  const [trending,tv,fresh,rated,kdrama,animated,crime]=data;
  const trendingItems=(trending.results||[]).filter(x=>x.poster_path),featured=(trending.results||[]).filter(x=>x.backdrop_path&&x.overview);
  if(featured.length||trendingItems.length){state.featured=(featured.length?featured:trendingItems).slice(0,10);state.featuredIndex=0;renderHero(state.featured[0]);if(state.heroTimer)clearInterval(state.heroTimer);state.heroTimer=setInterval(()=>{if(!document.hidden&&state.currentView==="home")moveHero(1)},6000);}
  else showError(new Error("The catalogue is temporarily unavailable. Please try again."));
  renderList("#trending-row",trendingItems.slice(0,18),"Trending titles are temporarily unavailable.");
  renderTop10(trendingItems.slice(0,10));
  renderList("#fresh-row",(fresh.results||[]).filter(x=>x.poster_path).slice(0,16),"New releases are temporarily unavailable.");
  renderList("#tv-row",(tv.results||[]).filter(x=>x.poster_path).slice(0,16),"Popular series are temporarily unavailable.");
  renderList("#rated-row",(rated.results||[]).filter(x=>x.poster_path).slice(0,16),"Top-rated titles are temporarily unavailable.");
  renderList("#kdrama-row",(kdrama.results||[]).filter(x=>x.poster_path).slice(0,16),"K-dramas are temporarily unavailable.");
  renderList("#animated-row",(animated.results||[]).filter(x=>x.poster_path).slice(0,16),"Animation is temporarily unavailable.");
  renderList("#crime-row",(crime.results||[]).filter(x=>x.poster_path).slice(0,16),"Crime series are temporarily unavailable.");
  loadProviders().catch(()=>{});renderHomeGenres();renderContinue();notifyAppReady();
}
function showError(error){$("#hero").classList.remove("skeleton-hero");$("#hero").innerHTML=`<div class="hero-copy"><span class="eyebrow">MOVIESTREAM</span><h1>Your next story is waiting.</h1><p class="hero-description">${safeText(error.message)}</p><button class="secondary-button" id="retry-home">↻ Retry</button></div>`;["#trending-row","#top10-row","#fresh-row","#tv-row","#rated-row","#kdrama-row","#animated-row","#crime-row"].forEach(s=>$(s).innerHTML=`<div class="empty-state"><strong>Catalogue unavailable</strong>Try again in a moment.</div>`);}
async function renderContinue(){const saved=getHistory();if(!saved.length)return;$("#continue-section").hidden=false;const items=await Promise.all(saved.map(x=>api(`/${x.type}/${x.id}`).then(d=>({...d,media_type:x.type})).catch(()=>null)));renderList("#continue-row",items.filter(Boolean),"Watch a title and it will appear here.");}
async function openDetail(id,type){try{const item=await api(`/${type}/${id}?append_to_response=credits,videos`);state.currentItem={...item,media_type:type};showDetail(state.currentItem);}catch(error){toast(error.message);}}
function showDetailLegacy(item){
  const type=typeOf(item),id=Number(item.id),backdrop=img(item.backdrop_path,"original"),saved=getWatchlist().some(x=>x.id===id&&x.type===type),content=$("#detail-content");
  const cast=Array.isArray(item.credits?.cast)?item.credits.cast.slice(0,12):[];
  const castMarkup=cast.map(person=>{
    const photo=img(person.profile_path,"w185");
    return `<button class="cast-card" type="button" data-person="${Number(person.id)}" aria-label="View ${safeText(person.name||"cast member")} profile">
      <span class="cast-photo">${photo?`<img loading="lazy" src="${photo}" alt="" onerror="this.style.display='none';this.parentElement.classList.add('no-photo')">`:'<span class="cast-photo-placeholder" aria-hidden="true"></span>'}</span>
      <strong>${safeText(person.name||"Unknown cast member")}</strong>
      <span>${safeText(person.character||"")}</span>
    </button>`;
  }).join("");
  const castSection=cast.length?`<section class="detail-cast" aria-label="Cast">
    <div class="detail-subheading"><h3>Cast</h3><span>Tap a person to explore</span></div>
    <div class="cast-row">${castMarkup}</div>
    <section id="person-profile" class="person-profile" hidden aria-live="polite"></section>
  </section>`:"";
  const videos=Array.isArray(item.videos?.results)?item.videos.results:[];
  const trailer=videos.filter(v=>v.site==="YouTube"&&v.key&&/^[A-Za-z0-9_-]{6,}$/.test(v.key)&&["Trailer","Teaser"].includes(v.type)).sort((x,y)=>(Number(y.official)-Number(x.official))||(["Trailer","Teaser"].indexOf(x.type)-["Trailer","Teaser"].indexOf(y.type)))[0];
  const trailerSection=trailer?`<section class="detail-trailer" aria-label="Official trailer">
    <div class="detail-subheading"><h3>Trailer</h3><span>${safeText(trailer.type)}${trailer.official?" · Official":""}</span></div>
    <button class="trailer-preview" id="play-trailer" type="button" data-trailer-key="${trailer.key}" aria-label="Play trailer for ${safeText(titleOf(item))}">
      <span class="trailer-play-icon" aria-hidden="true">▶</span><span>Watch trailer</span>
    </button>
  </section>`:"";
  content.innerHTML=`<div class="detail-backdrop" style="${backdrop?`background-image:url('${backdrop}')`:""}"><div class="detail-head"><span class="eyebrow">${type==="tv"?"SERIES":"MOVIE"} DETAILS</span><h2>${safeText(titleOf(item))}</h2><div class="detail-meta"><span class="rating">★ ${Number(item.vote_average||0).toFixed(1)}</span><span>${year(item.release_date||item.first_air_date)}</span><span>${type==="tv"?`${item.number_of_seasons||1} seasons`:(item.runtime?`${item.runtime} min`:"Feature film")}</span></div></div></div><div class="detail-body"><p class="detail-overview">${safeText(item.overview||"No synopsis is available for this title.")}</p>${trailerSection}${castSection}<div class="detail-actions"><button class="primary-button" id="start-play">▶ &nbsp; ${type==="tv"?"Watch Episode":"Watch Now"}</button><button class="secondary-button" id="detail-save">${saved?"✓ Saved":"＋ Add to List"}</button></div>${type==="tv"?`<div class="episode-picker"><select id="season-select" aria-label="Season">${(Array.isArray(item.seasons)&&item.seasons.length?item.seasons.filter(season=>Number.isInteger(Number(season.season_number))&&Number(season.season_number)>0):Array.from({length:Math.min(Number(item.number_of_seasons)||1,100)},(_,i)=>({season_number:i+1,name:`Season ${i+1}`}))).map(season=>`<option value="${Number(season.season_number)}">${safeText(season.name||`Season ${season.season_number}`)}</option>`).join("")}</select><select id="episode-select" aria-label="Episode"><option value="1">Episode 1</option></select></div>`:""}<div id="player-container"></div><section id="player-recommendations" class="player-recommendations" hidden><div class="section-heading"><h3><i></i>Recommended for you</h3><span class="recommendation-note">More stories to explore</span></div><div class="poster-row" id="player-recommendation-row"></div></section><p class="detail-overview detail-genres">${safeText((item.genres||[]).map(g=>g.name).join(" · "))}</p></div>`;
  initGlassSelects(content);$("#modal-backdrop").hidden=false;syncHomeBottomAd();$("#detail-save").addEventListener("click",()=>{toggleSave(id,type);$("#detail-save").textContent=getWatchlist().some(x=>x.id===id&&x.type===type)?"✓ Saved":"＋ Add to List";});
  content.querySelectorAll("[data-person]").forEach(button=>button.addEventListener("click",()=>loadPersonProfile(Number(button.dataset.person))));
  $("#play-trailer")?.addEventListener("click",event=>{
    const key=event.currentTarget.dataset.trailerKey;
    if(!/^[A-Za-z0-9_-]{6,}$/.test(key||""))return;
    event.currentTarget.outerHTML=`<div class="trailer-frame"><iframe src="https://www.youtube-nocookie.com/embed/${key}?autoplay=1&rel=0" title="${safeText(titleOf(item))} trailer" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>`;
  });
  $("#start-play").addEventListener("click",()=>play(item,Number($("#season-select")?.value||1),Number($("#episode-select")?.value||1)));
  if(type==="tv"){ const seasonSelect=$("#season-select");seasonSelect.addEventListener("change",e=>loadEpisodes(id,Number(e.target.value)));loadEpisodes(id,Number(seasonSelect.value||1)); }
}


async function loadPersonProfile(personId){
  const panel=$("#person-profile");if(!panel||!Number.isFinite(personId)||personId<=0)return;
  panel.hidden=false;panel.innerHTML='<p class="profile-loading">Loading profile…</p>';
  try{
    const person=await api(`/person/${personId}?append_to_response=combined_credits`);
    const photo=img(person.profile_path,"w185");
    const credits=(person.combined_credits?.cast||[]).filter(x=>x.poster_path&&x.id).sort((x,y)=>(Number(y.popularity)||0)-(Number(x.popularity)||0)).slice(0,8);
    panel.innerHTML=`<div class="person-profile-head">${photo?`<img src="${photo}" alt="" loading="lazy">`:""}<div><h4>${safeText(person.name||"Cast member")}</h4><span>${safeText(person.known_for_department||"")}</span></div></div>
      ${person.biography?`<p class="person-biography">${safeText(person.biography.length>620?person.biography.slice(0,620).trim()+"…":person.biography)}</p>`:"<p class='person-biography'>No biography is available.</p>"}
      <div class="person-filmography-heading">Known for</div><div class="person-filmography">${credits.map(credit=>{
        const media=credit.media_type==="tv"?"tv":"movie";
        return `<button type="button" class="person-credit" data-credit-id="${Number(credit.id)}" data-credit-type="${media}">${img(credit.poster_path,"w185")?`<img loading="lazy" src="${img(credit.poster_path,"w185")}" alt="">`:""}<span>${safeText(credit.title||credit.name||"Untitled")}</span></button>`;
      }).join("")||"<p>No filmography available.</p>"}</div>`;
    panel.querySelectorAll("[data-credit-id]").forEach(button=>button.addEventListener("click",()=>openDetail(Number(button.dataset.creditId),button.dataset.creditType)));
  }catch(error){panel.innerHTML='<p class="profile-loading">Could not load this profile. Try again.</p>';}
}

async function loadEpisodesLegacy(id,season){const select=$("#episode-select");if(!select)return;select.innerHTML="<option>Loading episodes…</option>";refreshGlassSelect(select);try{const data=await api(`/tv/${id}/season/${season}`);select.innerHTML=(data.episodes||[]).map(ep=>`<option value="${ep.episode_number}">Episode ${ep.episode_number}: ${safeText(ep.name||"")}</option>`).join("")||"<option value=\"1\">Episode 1</option>";}catch{select.innerHTML="<option value=\"1\">Episode 1</option>";}refreshGlassSelect(select);}
function playLegacy(item,season=1,episode=1){
  const type=typeOf(item),id=Number(item.id),src=type==="tv"?tvEmbedUrl(id,season,episode):movieEmbedUrl(id),container=$("#player-container");
  container.innerHTML=`<section class="watch-player" aria-label="Video player"><div class="player-toolbar"><div><span class="player-live-dot"></span><strong>NOW PLAYING</strong><span class="player-current-title">${safeText(titleOf(item))}${type==="tv"?` · S${season} E${episode}`:""}</span></div><button class="landscape-button" id="player-landscape" type="button" aria-label="Open player in landscape fullscreen"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="12" rx="2"/><path d="M8 3h8M8 21h8"/></svg><span>Landscape</span></button></div><div class="player-wrap" id="player-stage"><iframe
  src="${src}"
  title="${safeText(titleOf(item))} player"
  allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
  allowfullscreen
  loading="eager"
  referrerpolicy="strict-origin-when-cross-origin"
></iframe></div><div class="player-footnote">Playback controls are provided by the video source.</div></section>`;
  const streamAd=$("#streaming-ad-slot");if(streamAd){$("#player-container").appendChild(streamAd);const loadStreamAd=()=>window.loadMovieStreamBanner?.(streamAd);if(typeof window.loadMovieStreamBanner==="function")loadStreamAd();else document.addEventListener("moviestream-ad-loader-ready",loadStreamAd,{once:true});}
  $("#player-landscape").addEventListener("click",openLandscape);
  const progress=getHistory().filter(x=>!(x.id===id&&x.type===type));progress.unshift({id,type});localStorage.setItem("ms-progress",JSON.stringify(progress.slice(0,12)));$("#continue-section").hidden=false;
  loadRecommendations(type,id);
}

async function openLandscape(){
  const stage=$("#player-stage"),button=$("#player-landscape");if(!stage)return;
  try{
    if(!document.fullscreenElement&&stage.requestFullscreen)await stage.requestFullscreen();
    const orientation=screen.orientation;
    if(orientation&&typeof orientation.lock==="function")await orientation.lock("landscape");
    if(!orientation||typeof orientation.lock!=="function")toast("Fullscreen opened. Rotate your device to landscape.");
  }catch{toast("Landscape lock isn't supported here. Rotate your device after fullscreen opens.");if(!document.fullscreenElement&&stage.requestFullscreen){try{await stage.requestFullscreen()}catch{}}}
}
async function loadRecommendations(type,id){
  const section=$("#player-recommendations"),row=$("#player-recommendation-row");if(!section||!row)return;
  section.hidden=false;row.innerHTML=`<div class="recommendation-loading">Finding similar titles…</div>`;
  try{const data=await api(`/${type}/${id}/recommendations`);const items=(data.results||[]).filter(x=>x.poster_path&&Number(x.id)!==id).slice(0,10).map(x=>({...x,media_type:type}));
    if(!items.length){section.hidden=true;return;}row.innerHTML=items.map(card).join("");
  }catch{section.hidden=true;}
}
function syncHomeBottomAd(){
  const slot=$("#home-bottom-ad");
  if(!slot)return;
  const visible=state.currentView==="home"&&$("#modal-backdrop").hidden;
  slot.hidden=!visible;
  if(!visible||slot.dataset.loaded==="true"||slot.dataset.loading==="true")return;
  const load=()=>window.loadMovieStreamBottomBanner?.(slot);
  if(typeof window.loadMovieStreamBottomBanner==="function")load();
  else document.addEventListener("moviestream-ad-loader-ready",load,{once:true});
}
function setSections(view){if(view!=="search")document.body.classList.remove("ms-search-active");const searchControls=$("#search-filter-controls");if(searchControls)searchControls.hidden=view!=="search";syncHomeBottomAd();$("#provider-controls").hidden=view!=="provider";["#hero","#continue-section","#trending-section","#providers-section","#top10-section","#fresh-section","#tv-section","#genre-tiles-section","#rated-section","#kdrama-section","#animated-section","#crime-section","#anime-section","#results-section","#watchlist-section","#history-section"].forEach(s=>$(s).hidden=true);if(view==="home"){["#hero","#trending-section","#providers-section","#top10-section","#fresh-section","#tv-section","#genre-tiles-section","#rated-section","#kdrama-section","#animated-section","#crime-section","#anime-section"].forEach(s=>$(s).hidden=false);if(getHistory().length)$("#continue-section").hidden=false;}else if(view==="provider"){$("#providers-section").hidden=false;$("#results-section").hidden=false;}else if(view==="watchlist")$("#watchlist-section").hidden=false;else if(view==="history")$("#history-section").hidden=false;else $("#results-section").hidden=false;}
async function discover(view,page=1){state.currentView=view;state.page=page;state.query="";state.activeGenre=null;state.filter=view==="tv"?"tv":view==="movies"||view==="popular"?"movie":"all";document.querySelectorAll("[data-filter]").forEach(b=>b.classList.toggle("selected",b.dataset.filter===state.filter));setSections(view);$("#filter-bar").hidden=false;$("#genre-chips").hidden=true;$("#results-title").textContent=({tv:"Popular TV Shows",movies:"Popular Movies",trending:"Trending This Week",toprated:"Top Rated",popular:"Popular Movies",genres:"Browse by Genre"})[view]||"Explore titles";$("#results-kicker").textContent="DISCOVER";try{let endpoint=view==="tv"?"/tv/popular":view==="toprated"?"/movie/top_rated":view==="trending"?"/trending/all/week":view==="genres"?"/movie/popular":"/movie/popular";const data=await api(`${endpoint}?page=${page}`);state.lastResults=page>1?[...state.lastResults,...(data.results||[])]:data.results||[];if(view==="toprated"||view==="trending")state.filter="all";applyFilter();$("#load-more").hidden=!(data.page<data.total_pages);if(view==="genres")await loadGenres();}catch(error){$("#results-grid").innerHTML=`<div class="empty-state">${safeText(error.message)}</div>`;}updateNav(view);if(page===1)$("#results-section").scrollIntoView({behavior:"smooth",block:"start"});}
async function loadGenres(){try{const data=await api("/genre/movie/list");state.genres=data.genres||[];$("#genre-chips").hidden=false;$("#genre-chips").innerHTML=state.genres.map(g=>`<button class="genre-chip" data-genre="${g.id}">${safeText(g.name)}</button>`).join("");}catch{}}
async function genreSearch(id,page=1){
  const genreNames={28:"Action",35:"Comedy",27:"Horror",878:"Sci-Fi",10749:"Romance",16:"Animation",80:"Crime",99:"Documentary"};
  state.currentView="genre";
  state.activeGenre=id;
  state.page=page;
  state.query="";
  setSections("genre");
  $("#provider-controls").hidden=true;
  $("#filter-bar").hidden=false;
  $("#genre-chips").hidden=true;
  $("#results-kicker").textContent="BROWSE BY GENRE";
  $("#results-title").textContent=(genreNames[id]||state.genres.find(g=>g.id===id)?.name||"Genre")+" Movies";
  document.querySelectorAll(".genre-chip").forEach(b=>b.classList.toggle("selected",Number(b.dataset.genre)===id));
  if(page===1)$("#results-grid").innerHTML='<div class="loading-card"></div><div class="loading-card"></div><div class="loading-card"></div>';
  try{
    const data=await api(`/discover/movie?with_genres=${id}&sort_by=popularity.desc&page=${page}`);
    state.lastResults=page>1?[...state.lastResults,...(data.results||[])]:data.results||[];
    applyFilter();
    $("#load-more").hidden=!(data.page<data.total_pages);
  }catch(e){
    $("#results-grid").innerHTML=`<div class="empty-state">${safeText(e.message)}</div>`;
    $("#load-more").hidden=true;
  }
  updateNav("genres");
  if(page===1)$("#results-section").scrollIntoView({behavior:"smooth",block:"start"});
}
let searchController=null, suggestionController=null, searchDebounce=null, suggestionDebounce=null, activeSuggestion=-1;
const searchCache=new Map();
const searchFilters={yearFrom:"",yearTo:"",genre:"",rating:"",language:"",sort:"relevance"};
function searchCacheGet(key){if(searchCache.has(key))return searchCache.get(key);try{const raw=sessionStorage.getItem("ms-search:"+key);if(raw){const value=JSON.parse(raw);if(Date.now()-value.at<300000){searchCache.set(key,value.data);return value.data;}}}catch{}return null;}
function searchCacheSet(key,data){searchCache.set(key,data);if(searchCache.size>20)searchCache.delete(searchCache.keys().next().value);try{sessionStorage.setItem("ms-search:"+key,JSON.stringify({at:Date.now(),data}));}catch{}}
function updateSearchUrl(query,page=1){const url=new URL(location.href);if(query)url.searchParams.set("s",query);else url.searchParams.delete("s");url.searchParams.set("type",state.filter);if(page>1)url.searchParams.set("page",String(page));else url.searchParams.delete("page");for(const [key,param] of [["yearFrom","year_from"],["yearTo","year_to"],["genre","genre"],["rating","rating"],["language","lang"],["sort","sort"]]){if(searchFilters[key])url.searchParams.set(param,searchFilters[key]);else url.searchParams.delete(param);}history.replaceState({search:true},"",url.pathname+url.search+url.hash);}
function scoreSearchItem(item,query){
 const title=String(titleOf(item)).toLocaleLowerCase(), q=query.toLocaleLowerCase();
 const original=String(item.original_title||item.original_name||"").toLocaleLowerCase();
 let score=0;if(title===q)score+=10000;else if(title.startsWith(q))score+=5000;else if(title.includes(q))score+=1800;else if(original===q)score+=3500;else if(original.startsWith(q))score+=1600;
 score+=Math.log1p(Math.max(0,Number(item.popularity)||0))*24;
 score+=Math.log1p(Math.max(0,Number(item.vote_count)||0))*18;
 score+=Math.max(0,Number(item.vote_average)||0)*12;
 if(Number(item.vote_count||0)<8)score-=1800;
 if(Number(item.vote_average||0)===0)score-=900;
 if((navigator.language||"en").toLowerCase().startsWith("en")&&item.original_language==="en")score+=35;
 return score;
}
function sortedSearch(items,query){return [...items].sort((a,b)=>scoreSearchItem(b,query)-scoreSearchItem(a,query));}
function renderSearchSkeleton(){const grid=$("#results-grid");grid.innerHTML=Array.from({length:10},()=>'<div class="search-skeleton"><div class="loading-card"></div><div class="skeleton-line"></div><div class="skeleton-line short"></div></div>').join("");}
function filterSearchItems(items){
 let out=items.filter(x=>x.poster_path&&(state.filter==="all"||typeOf(x)===state.filter));
 const from=Number(searchFilters.yearFrom)||0,to=Number(searchFilters.yearTo)||9999,min=Number(searchFilters.rating)||0;
 out=out.filter(x=>{const y=Number(year(x.release_date||x.first_air_date))||0;return (!searchFilters.yearFrom||y>=from)&&(!searchFilters.yearTo||y<=to)&&Number(x.vote_average||0)>=min&&(!searchFilters.language||x.original_language===searchFilters.language)&&(!searchFilters.genre||(x.genre_ids||[]).includes(Number(searchFilters.genre)));});
 if(searchFilters.sort==="rating")out.sort((a,b)=>(b.vote_average||0)-(a.vote_average||0));
 else if(searchFilters.sort==="release")out.sort((a,b)=>String(b.release_date||b.first_air_date||"").localeCompare(String(a.release_date||a.first_air_date||"")));
 else if(searchFilters.sort==="popularity")out.sort((a,b)=>(b.popularity||0)-(a.popularity||0));
 return out;
}
async function search(query,page=1,options={}){
 query=String(query||"").trim();if(query.length<2)return;clearTimeout(suggestionDebounce);clearTimeout(searchDebounce);closeSuggestions();document.body.classList.add("ms-search-active");
 state.query=query;state.page=page;state.currentView="search";setSections("search");$("#filter-bar").hidden=false;$("#genre-chips").hidden=true;
 document.body.classList.add("ms-search-active");$("#results-kicker").textContent="FIND YOUR NEXT WATCH";$("#results-title").textContent='Results for “'+query+'”';$("#search-filter-controls").hidden=false;
 updateSearchUrl(query,page);
 if(page===1)renderSearchSkeleton();
 if(searchController)searchController.abort();searchController=new AbortController();
 const key=query.toLowerCase()+"|"+page;
 try{
  let data=searchCacheGet(key);
  if(!data){data=await api("/search/multi?query="+encodeURIComponent(query)+"&include_adult=false&page="+page,{signal:searchController.signal});searchCacheSet(key,data);}
  if(state.query!==query||state.page!==page)return;
  state.lastResults=page>1?[...state.lastResults,...(data.results||[])]:sortedSearch(data.results||[],query);
  applyFilter();$("#load-more").hidden=!(data.page<data.total_pages&&page<Math.min(data.total_pages,20));
 }catch(error){if(error.name==="AbortError")return;$("#results-grid").innerHTML='<div class="empty-state">'+safeText(error.message)+'</div>';$("#load-more").hidden=true;}
 updateNav("search");if(page===1&&!options.noScroll)$("#results-section").scrollIntoView({behavior:"smooth",block:"start"});notifyAppReady();
}
function applyFilter(){const items=filterSearchItems(state.lastResults);renderList("#results-grid",items,"Try another title or adjust your filters.");}
function closeSuggestions(){if(suggestionController){suggestionController.abort();suggestionController=null;}const box=$("#search-suggestions");if(box){box.hidden=true;box.innerHTML="";box._items=[];}activeSuggestion=-1;}
function renderSuggestions(items,query){
 const box=$("#search-suggestions");if(!box)return;activeSuggestion=-1;
 if(!items.length){closeSuggestions();return;}
 box.innerHTML=items.slice(0,7).map((item,i)=>{const type=typeOf(item),date=item.release_date||item.first_air_date;return '<button type="button" class="search-suggestion" role="option" aria-selected="false" data-suggestion="'+i+'" data-id="'+Number(item.id)+'" data-type="'+type+'"><img src="'+(item.poster_path?img(item.poster_path,"w92"):"")+'" alt="" loading="lazy"><span class="suggestion-copy"><strong>'+safeText(titleOf(item))+'</strong><small>'+year(date)+' · '+(type==="tv"?"TV series":"Movie")+'</small></span><span class="suggestion-arrow">↵</span></button>';}).join("");
 box.hidden=false;box._items=items.slice(0,7);
}
async function loadSuggestions(query){
 if(query.length<2){closeSuggestions();return;}
 if(suggestionController)suggestionController.abort();suggestionController=new AbortController();
 try{
  const data=await api("/search/multi?query="+encodeURIComponent(query)+"&include_adult=false&page=1",{signal:suggestionController.signal});
  if($("#search-input").value.trim()!==query)return;
  renderSuggestions(sortedSearch(data.results||[],query),query);
 }catch(error){if(error.name!=="AbortError")closeSuggestions();}
}
function chooseSuggestion(item){if(!item)return;$("#search-input").value=titleOf(item);closeSuggestions();search(titleOf(item));}
function syncSearchFilterControls(){
 const set=(id,value)=>{const el=$("#"+id);if(el)el.value=value;};
 set("search-year-from",searchFilters.yearFrom);set("search-year-to",searchFilters.yearTo);set("search-genre",searchFilters.genre);set("search-rating",searchFilters.rating);set("search-language",searchFilters.language);set("search-sort",searchFilters.sort);
}
function restoreSearchFromUrl(){
 const url=new URL(location.href),q=url.searchParams.get("s")||url.searchParams.get("q")||"";
 const type=url.searchParams.get("type");if(["all","movie","tv"].includes(type))state.filter=type;
 searchFilters.yearFrom=url.searchParams.get("year_from")||"";searchFilters.yearTo=url.searchParams.get("year_to")||"";searchFilters.genre=url.searchParams.get("genre")||"";searchFilters.rating=url.searchParams.get("rating")||"";searchFilters.language=url.searchParams.get("lang")||"";searchFilters.sort=url.searchParams.get("sort")||"relevance";
 const page=Math.max(1,Math.min(20,Number(url.searchParams.get("page"))||1));
 document.querySelectorAll("[data-filter]").forEach(b=>b.classList.toggle("selected",b.dataset.filter===state.filter));syncSearchFilterControls();
 if(q.length>1){$("#search-input").value=q;search(q,1,{noScroll:true}).then(async()=>{for(let p=2;p<=page;p++)await search(q,p,{noScroll:true});});return true;}return false;
}
async function showWatchlist(){state.currentView="watchlist";setSections("watchlist");const saved=getWatchlist();const items=await Promise.all(saved.map(x=>api(`/${x.type}/${x.id}`).then(d=>({...d,media_type:x.type})).catch(()=>null)));renderList("#watchlist-grid",items.filter(Boolean),"Titles you save will appear here.");updateNav("watchlist");$("#watchlist-section").scrollIntoView({behavior:"smooth"});}
async function showHistory(){state.currentView="history";setSections("history");const items=await Promise.all(getHistory().map(x=>api(`/${x.type}/${x.id}`).then(d=>({...d,media_type:x.type})).catch(()=>null)));renderList("#history-grid",items.filter(Boolean),"Start watching a title and it will appear here.");updateNav("history");$("#history-section").scrollIntoView({behavior:"smooth"});}
function updateNav(view){document.querySelectorAll("[data-view]").forEach(b=>b.classList.toggle("active",b.dataset.view===view||(view==="popular"&&b.dataset.view==="movies")||(view==="toprated"&&b.dataset.view==="trending")));}
function closeModal(){episodeLoadVersion++;$("#modal-backdrop").hidden=true;const streamAd=$("#streaming-ad-slot"),anchor=$("#streaming-ad-anchor");$("#player-container")?.replaceChildren();if(streamAd&&anchor)anchor.after(streamAd);syncHomeBottomAd();try{if(screen.orientation?.unlock)screen.orientation.unlock();}catch{}}

document.addEventListener("click",e=>{
  const save=e.target.closest("[data-save]");if(save){e.stopPropagation();toggleSave(Number(save.dataset.save),save.dataset.type);return;}
  const open=e.target.closest("[data-open]");if(open){openDetail(Number(open.dataset.open),open.dataset.type);return;}
  const genre=e.target.closest("[data-genre]");if(genre){genreSearch(Number(genre.dataset.genre));return;}
  const heroDot=e.target.closest("[data-hero-index]");if(heroDot){state.featuredIndex=Number(heroDot.dataset.heroIndex);renderHero(state.featured[state.featuredIndex]);return;}
  const provider=e.target.closest("[data-provider]");if(provider){showProvider(Number(provider.dataset.provider),provider.dataset.providerName,$("#provider-home-kind").value,$("#provider-home-sort").value);return;}
  const homeGenre=e.target.closest("[data-home-genre]");if(homeGenre){genreSearch(Number(homeGenre.dataset.homeGenre));return;}
  const view=e.target.closest("[data-view]");if(view){const v=view.dataset.view;if(v==="watchlist")showWatchlist();else if(v==="history")showHistory();else if(v==="home"){history.replaceState({},"",location.pathname);$("#search-input").value="";closeSuggestions();state.currentView="home";setSections("home");updateNav("home");loadHome();window.scrollTo({top:0,behavior:"smooth"});}else discover(v);return;}
  if(e.target.closest("#hero-prev")){moveHero(-1);return;}if(e.target.closest("#hero-next")){moveHero(1);return;}
  if(e.target.closest("#retry-home")){loadHome();return;}
  if(e.target.closest("[data-close]")||e.target.id==="modal-backdrop"){closeModal();return;}
  if(e.target.closest('[data-modal="about"]')){$("#detail-content").innerHTML=`<div class="about-copy"><span class="eyebrow">THE CREDITS</span><h2>About MovieStream</h2><p>MovieStream is an independent movie discovery interface. Playback is provided by the configured AniMate Embed service.</p><p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p><p>Movie and TV data: <a href="https://www.themoviedb.org" target="_blank" rel="noopener">The Movie Database (TMDB)</a>.</p></div>`;$("#modal-backdrop").hidden=false;return;}
});
$("#search-form").addEventListener("submit",e=>{e.preventDefault();const q=$("#search-input").value.trim();clearTimeout(suggestionDebounce);clearTimeout(searchDebounce);closeSuggestions();$("#search-input").blur();if(q.length>1)search(q);});
$("#search-input").addEventListener("input",e=>{
 const q=e.target.value.trim();clearTimeout(suggestionDebounce);clearTimeout(searchDebounce);
 if(q.length<2){closeSuggestions();return;}
 suggestionDebounce=setTimeout(()=>loadSuggestions(q),350);
});
$("#search-input").addEventListener("keydown",e=>{
 const box=$("#search-suggestions"),items=box?box._items||[]:[];
 if(e.key==="Escape"){closeSuggestions();e.target.blur();return;}
 if(e.key==="ArrowDown"&&items.length){e.preventDefault();activeSuggestion=Math.min(items.length-1,activeSuggestion+1);box.querySelectorAll(".search-suggestion").forEach((b,i)=>b.setAttribute("aria-selected",String(i===activeSuggestion)));box.querySelectorAll(".search-suggestion")[activeSuggestion]?.scrollIntoView({block:"nearest"});return;}
 if(e.key==="ArrowUp"&&items.length){e.preventDefault();activeSuggestion=Math.max(0,activeSuggestion-1);box.querySelectorAll(".search-suggestion").forEach((b,i)=>b.setAttribute("aria-selected",String(i===activeSuggestion)));return;}
 if(e.key==="Enter"&&activeSuggestion>=0&&items[activeSuggestion]){e.preventDefault();chooseSuggestion(items[activeSuggestion]);}
});
$("#search-suggestions").addEventListener("mousedown",e=>{const b=e.target.closest("[data-suggestion]");if(b){e.preventDefault();chooseSuggestion(($("#search-suggestions")._items||[])[Number(b.dataset.suggestion)]);}});
document.addEventListener("click",e=>{if(!e.target.closest("#search-form"))closeSuggestions();});
$("#search-filter-controls").addEventListener("change",e=>{
 const map={"search-year-from":"yearFrom","search-year-to":"yearTo","search-genre":"genre","search-rating":"rating","search-language":"language","search-sort":"sort"};
 const key=map[e.target.id];if(!key)return;searchFilters[key]=e.target.value;updateSearchUrl(state.query,state.page);applyFilter();
});
$("#watchlist-open").addEventListener("click",showWatchlist);
$("#load-more").addEventListener("click",()=>state.currentView==="provider"?loadProviderPage(state.page+1):state.currentView==="search"?search(state.query,state.page+1):state.activeGenre?genreSearch(state.activeGenre,state.page+1):discover(state.currentView,state.page+1));
$("#filter-bar").addEventListener("click",e=>{const b=e.target.closest("[data-filter]");if(!b)return;state.filter=b.dataset.filter;document.querySelectorAll(".filter-chip").forEach(x=>x.classList.toggle("selected",x===b));if(state.currentView==="search")updateSearchUrl(state.query,state.page);applyFilter();});
$("#provider-kind").addEventListener("change",e=>showProvider(state.providerId,state.providerName,e.target.value,state.providerSort));
$("#provider-sort").addEventListener("change",e=>showProvider(state.providerId,state.providerName,state.providerKind,e.target.value));
document.addEventListener("keydown",e=>{if(e.key==="/"&&!["INPUT","TEXTAREA"].includes(document.activeElement.tagName)){e.preventDefault();$("#search-input").focus();}if(e.key==="Escape")closeModal();if((e.key==="Enter"||e.key===" ")&&e.target.matches(".poster-card[data-open]")){e.preventDefault();openDetail(Number(e.target.dataset.open),e.target.dataset.type);}});

// WhatsApp channel invitation — shown once unless the visitor dismisses it.
const whatsappInvite=$("#whatsapp-invite");
if(whatsappInvite){
  const dismissWhatsAppInvite=()=>{
    whatsappInvite.hidden=true;
    try{localStorage.setItem("ms-wa-invite-dismissed","1")}catch{}
  };
  whatsappInvite.querySelectorAll("[data-wa-close]").forEach(button=>button.addEventListener("click",dismissWhatsAppInvite));
  $("#whatsapp-invite-join")?.addEventListener("click",dismissWhatsAppInvite);
  let inviteDismissed=false;
  try{inviteDismissed=localStorage.getItem("ms-wa-invite-dismissed")==="1"}catch{}
  if(!inviteDismissed){
    window.setTimeout(()=>{
      if(state.currentView==="home"&&$("#modal-backdrop")?.hidden)whatsappInvite.hidden=false;
    },9000);
  }
}


/* Full MovieStream detail and episode experience. */
let msEpisodeState={itemId:0,season:1,episodes:[],page:1,query:"",selected:1};
let episodeLoadVersion=0;
async function loadEpisodes(id,season){
 const requestVersion=++episodeLoadVersion,grid=$("#episode-grid"),select=$("#season-select"),playButton=$("#play-selected-episode"),label=$("#selected-episode-label");
 if(grid)grid.innerHTML='<div class="episode-loading">Loading episodes…</div>';
 if(label)label.textContent="Loading season "+season+"…";
 if(playButton)playButton.disabled=true;
 try{
  const data=await api("/tv/"+id+"/season/"+season);
  if(requestVersion!==episodeLoadVersion||!$("#modal-backdrop")||$("#modal-backdrop").hidden)return;
  const episodes=(data.episodes||[]).filter(ep=>Number(ep.episode_number)>0);
  msEpisodeState={itemId:id,season:season,episodes:episodes,page:1,query:"",selected:Number(episodes[0]?.episode_number||0)};
  if(select){const epSelect=$("#episode-select");if(epSelect){epSelect.innerHTML=episodes.map(ep=>'<option value="'+Number(ep.episode_number)+'">Episode '+Number(ep.episode_number)+' · '+safeText(ep.name||"Untitled")+'</option>').join("");refreshGlassSelect(epSelect);}}
  if(label)label.textContent=episodes.length?"Season "+season+" · Episode "+msEpisodeState.selected:"No episodes available for this season";
  if(playButton)playButton.disabled=!episodes.length;
  renderEpisodeGrid();
 }catch{
  if(requestVersion!==episodeLoadVersion)return;
  if(grid)grid.innerHTML='<div class="episode-empty">Episodes could not be loaded. Try again.</div>';
  if(label)label.textContent="Episodes unavailable";
  if(playButton)playButton.disabled=true;
 }
}
function renderEpisodeGrid(){
 const grid=$("#episode-grid"),pager=$("#episode-pager"),count=$("#episode-count");if(!grid)return;
 const q=msEpisodeState.query.toLowerCase();
 const items=msEpisodeState.episodes.filter(ep=>!q||(String(ep.name||"")+" "+ep.episode_number+" "+String(ep.overview||"")).toLowerCase().includes(q));
 const pages=Math.max(1,Math.ceil(items.length/10));msEpisodeState.page=Math.min(msEpisodeState.page,pages);
 const visible=items.slice((msEpisodeState.page-1)*10,msEpisodeState.page*10);
 if(count)count.textContent=items.length+" episodes";
 grid.innerHTML=visible.length?visible.map(ep=>{
  const n=Number(ep.episode_number),still=img(ep.still_path,"w300"),active=n===msEpisodeState.selected;
  return '<button type="button" class="episode-card '+(active?'is-selected':'')+'" data-episode="'+n+'" aria-pressed="'+active+'"><span class="episode-still">'+(still?'<img loading="lazy" src="'+still+'" alt="">':'')+'<span class="episode-play">▶</span><span class="episode-number">EP '+n+'</span></span><span class="episode-copy"><strong>'+safeText(ep.name||("Episode "+n))+'</strong><span>'+(ep.runtime?Number(ep.runtime)+" min":"Episode")+(ep.air_date?" · "+safeText(ep.air_date.slice(0,4)):"")+'</span><small>'+safeText(ep.overview||"Episode details are not available.")+'</small></span></button>';
 }).join(""):'<div class="episode-empty">No episodes match this search.</div>';
 if(pager)pager.innerHTML=pages>1?'<button type="button" data-episode-page="'+Math.max(1,msEpisodeState.page-1)+'" '+(msEpisodeState.page===1?'disabled':'')+'>Previous</button><span>'+msEpisodeState.page+' / '+pages+'</span><button type="button" data-episode-page="'+Math.min(pages,msEpisodeState.page+1)+'" '+(msEpisodeState.page===pages?'disabled':'')+'>Next</button>':'';
}
function showDetail(item){
 const type=typeOf(item),id=Number(item.id),backdrop=img(item.backdrop_path,"original"),saved=getWatchlist().some(x=>x.id===id&&x.type===type),content=$("#detail-content");
 const cast=(item.credits?.cast||[]).slice(0,12),seasons=(item.seasons||[]).filter(s=>Number(s.season_number)>0);
 const castHtml=cast.map(person=>'<button class="cast-card" type="button" data-person="'+Number(person.id)+'"><span class="cast-photo">'+(img(person.profile_path,"w185")?'<img loading="lazy" src="'+img(person.profile_path,"w185")+'" alt="">':'')+'</span><strong>'+safeText(person.name||"Cast member")+'</strong><span>'+safeText(person.character||"")+'</span></button>').join("");
 const videos=item.videos?.results||[],trailer=videos.find(v=>v.site==="YouTube"&&v.key&&/^[A-Za-z0-9_-]{6,}$/.test(v.key)&&v.type==="Trailer");
 const seasonOptions=seasons.map(s=>'<option value="'+Number(s.season_number)+'">'+safeText(s.name||("Season "+s.season_number))+'</option>').join("");
 content.innerHTML='<div class="ms-detail-hero" style="'+(backdrop?'--detail-backdrop:url('+backdrop+')':'')+'"><div class="ms-detail-hero-shade"></div><div class="ms-detail-intro"><span class="eyebrow">'+(type==="tv"?"SERIES":"MOVIE")+' · MOVIESTREAM</span><h1>'+safeText(titleOf(item))+'</h1><div class="ms-detail-meta"><span class="rating">★ '+Number(item.vote_average||0).toFixed(1)+'</span><span>'+year(item.release_date||item.first_air_date)+'</span><span>'+(type==="tv"?Number(item.number_of_seasons||seasons.length)+' seasons':(item.runtime?Number(item.runtime)+' min':'Feature film'))+'</span><span>'+safeText((item.genres||[]).slice(0,3).map(g=>g.name).join(" · "))+'</span></div><p>'+safeText(item.overview||"Discover the story.")+'</p><div class="ms-detail-actions"><button class="primary-button" id="start-play">▶ '+(type==="tv"?"Watch episode":"Watch now")+'</button><button class="secondary-button" id="detail-save">'+(saved?"✓ In My List":"+ Add to My List")+'</button>'+(trailer?'<button class="secondary-button" id="play-trailer" data-trailer-key="'+trailer.key+'">Watch trailer</button>':'')+'</div></div></div><div class="ms-detail-content">'+(type==="tv"?'<section class="ms-episodes-section"><div class="ms-section-heading"><div><span class="eyebrow">THE COMPLETE GUIDE</span><h2>Episodes</h2></div><span id="episode-count" class="ms-episode-count">Loading…</span></div><div class="ms-episode-tools"><label class="ms-season-label">Season <select id="season-select" aria-label="Season">'+(seasonOptions||'<option value="1">Season 1</option>')+'</select></label><input id="episode-search" type="search" placeholder="Search episodes…" aria-label="Search episodes"></div><div id="episode-grid" class="episode-grid"></div><div id="episode-pager" class="episode-pager"></div><div class="ms-selected-episode"><span id="selected-episode-label">Loading episodes…</span><button type="button" class="primary-button" id="play-selected-episode" disabled>▶ Play episode</button></div></section>':'')+'<div id="player-container"></div><section id="player-recommendations" class="player-recommendations" hidden><div class="section-heading"><h3><i></i>Recommended for you</h3><span class="recommendation-note">More stories to explore</span></div><div class="poster-row" id="player-recommendation-row"></div></section>'+(cast.length?'<section class="detail-cast"><div class="detail-subheading"><h3>Cast</h3><span>Explore the people behind the story</span></div><div class="cast-row">'+castHtml+'</div><section id="person-profile" class="person-profile" hidden></section></section>':'')+'</div>';
 $("#modal-backdrop").hidden=false;syncHomeBottomAd();
 $("#detail-save").addEventListener("click",()=>{toggleSave(id,type);$("#detail-save").textContent=getWatchlist().some(x=>x.id===id&&x.type===type)?"✓ In My List":"+ Add to My List";});
 content.querySelectorAll("[data-person]").forEach(b=>b.addEventListener("click",()=>loadPersonProfile(Number(b.dataset.person))));
 const trailerButton=$("#play-trailer");if(trailerButton)trailerButton.addEventListener("click",e=>{const key=e.currentTarget.dataset.trailerKey;e.currentTarget.outerHTML='<div class="trailer-frame"><iframe src="https://www.youtube-nocookie.com/embed/'+key+'?autoplay=1&rel=0" title="Trailer" loading="lazy" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe></div>';});
 if(type==="tv"){
  const season=$("#season-select");season.addEventListener("change",e=>loadEpisodes(id,Number(e.target.value)));
  $("#episode-search").addEventListener("input",e=>{msEpisodeState.query=e.target.value;msEpisodeState.page=1;renderEpisodeGrid();});
  $("#episode-grid").addEventListener("click",e=>{const b=e.target.closest("[data-episode]");if(!b)return;msEpisodeState.selected=Number(b.dataset.episode);$("#selected-episode-label").textContent="Season "+msEpisodeState.season+" · Episode "+msEpisodeState.selected;$("#play-selected-episode").disabled=false;renderEpisodeGrid();});
  $("#episode-pager").addEventListener("click",e=>{const b=e.target.closest("[data-episode-page]");if(!b)return;msEpisodeState.page=Number(b.dataset.episodePage);renderEpisodeGrid();});
  const playSelected=()=>{if(msEpisodeState.itemId===id&&msEpisodeState.selected>0)play(item,msEpisodeState.season,msEpisodeState.selected);};
  $("#start-play").addEventListener("click",playSelected);$("#play-selected-episode").addEventListener("click",playSelected);
  loadEpisodes(id,Number(season.value||1));
 }else $("#start-play").addEventListener("click",()=>play(item));
}
function play(item,season=1,episode=1){
 playLegacy(item,season,episode);
 if(typeOf(item)!=="tv")return;
 const player=$("#player-container .watch-player");if(!player)return;
 const nav=document.createElement("div");nav.className="ms-episode-nav";
 nav.innerHTML='<span>Season '+season+' · Episode '+episode+'</span><button type="button" id="ms-prev-episode">Previous</button><button type="button" id="ms-next-episode">Next episode</button>';player.appendChild(nav);
 const move=async delta=>{
  try{
   const eps=(msEpisodeState.itemId===Number(item.id)&&msEpisodeState.season===season)?msEpisodeState.episodes:(await api("/tv/"+item.id+"/season/"+season)).episodes||[];
   const at=eps.findIndex(x=>Number(x.episode_number)===Number(episode)),next=eps[at+delta];
   if(!next){toast(delta>0?"End of this season.":"First episode of this season.");return;}
   msEpisodeState={...msEpisodeState,itemId:Number(item.id),season:season,episodes:eps,selected:Number(next.episode_number)};
   play(item,season,Number(next.episode_number));
   const label=$("#selected-episode-label");if(label)label.textContent="Season "+season+" · Episode "+next.episode_number;
  }catch{toast("Could not load episode navigation.");}
 };
 $("#ms-prev-episode").addEventListener("click",()=>move(-1));$("#ms-next-episode").addEventListener("click",()=>move(1));
}

initGlassSelects();
syncHomeBottomAd();
$("#search-filter-controls").hidden=true;
const hasInitialSearch=restoreSearchFromUrl();
if(hasInitialSearch){$("#search-filter-controls").hidden=false;syncSearchFilterControls();}else loadHome();

window.addEventListener("popstate",()=>{const q=new URL(location.href).searchParams.get("s")||new URL(location.href).searchParams.get("q")||"";if(q.length>1){$("#search-input").value=q;restoreSearchFromUrl();}else{history.replaceState({},"",location.pathname);$("#search-input").value="";closeSuggestions();document.body.classList.remove("ms-search-active");state.filter="all";document.querySelectorAll("[data-filter]").forEach(b=>b.classList.toggle("selected",b.dataset.filter==="all"));loadHome();}});
