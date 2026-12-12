const BASE = "https://api.themoviedb.org/3";
const ALLOWED = [
  /^\/trending\/all\/week$/,
  /^\/discover\/(movie|tv)$/,
  /^\/genre\/(movie|tv)\/list$/,
  /^\/movie\/(popular|top_rated|now_playing|upcoming)$/,
  /^\/tv\/(popular|top_rated|on_the_air|airing_today)$/,
  /^\/watch\/providers\/(movie|tv)$/,
  /^\/(movie|tv)\/\d+$/,
  /^\/(movie|tv)\/\d+\/recommendations$/,
  /^\/tv\/\d+\/season\/\d+$/,
  /^\/search\/(multi|movie|tv)$/
];
const corsHeaders = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null,{headers:corsHeaders});
    if (request.method !== "GET") return json({error:"Method not allowed"},405);
    if (!url.pathname.startsWith("/api/tmdb/")) {
      if (!env.ASSETS) return json({error:"Static asset binding is unavailable"},404);
      const langMatch=url.pathname.match(/^\/(en|es)(?=\/|$)(.*)$/);
      const localizedPath=langMatch?(langMatch[2]||"/"):url.pathname;
      if(langMatch && url.hostname==="anime.movie-stream.site"){
        const assetPath=localizedPath==="/"||localizedPath==="/index.html"?"/anime/index.html":localizedPath;
        const response=await env.ASSETS.fetch(new Request(new URL(assetPath,request.url),request));
        const headers=new Headers(response.headers);headers.set("Cache-Control","no-store");headers.set("X-MovieStream-Language",langMatch[1]);
        return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
      }
      if(langMatch){
        const response=await env.ASSETS.fetch(new Request(new URL(localizedPath,request.url),request));
        const headers=new Headers(response.headers);headers.set("Cache-Control","no-store");headers.set("X-MovieStream-Language",langMatch[1]);
        return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
      }
      if (url.hostname === "anime.movie-stream.site") {
        const assetPath = url.pathname === "/" || url.pathname === "/index.html" ? "/anime/index.html" : url.pathname === "/sitemap.xml" ? "/anime/sitemap.xml" : url.pathname === "/robots.txt" ? "/anime/robots.txt" : url.pathname === "/favicon.svg" ? "/anime/favicon.svg" : url.pathname;
        const assetResponse = await env.ASSETS.fetch(new Request(new URL(assetPath, request.url), request));
        const headers = new Headers(assetResponse.headers);
        headers.set("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
        headers.set("CDN-Cache-Control", "no-store");
        headers.set("X-MovieStream-Site", "anime");
        return new Response(assetResponse.body, { status: assetResponse.status, statusText: assetResponse.statusText, headers });
      }
      return env.ASSETS.fetch(request);
    }
    if (!env.TMDB_READ_ACCESS_TOKEN) return json({error:"Catalogue service is not configured"},503);
    const path = url.pathname.slice("/api/tmdb".length);
    if (!ALLOWED.some(pattern=>pattern.test(path))) return json({error:"Endpoint not allowed"},404);
    const params = new URLSearchParams();
    for (const key of ["language","region","page","query","include_adult","append_to_response","with_genres","with_original_language","sort_by","primary_release_year","first_air_date_year","vote_count.gte","watch_region","with_watch_providers","with_watch_monetization_types"]) {
      const value=url.searchParams.get(key);
      if(value!==null) params.set(key,value);
    }
    if (params.has("page")) {
      const page=Number(params.get("page"));
      if(!Number.isInteger(page)||page<1||page>500) return json({error:"Invalid page"},400);
    }
    if (params.has("query") && params.get("query").length>120) return json({error:"Search query too long"},400);
    const upstream = await fetch(`${BASE}${path}${params.size?`?${params}`:""}`,{
      headers:{Authorization:`Bearer ${env.TMDB_READ_ACCESS_TOKEN}`,Accept:"application/json"}
    });
    const body=await upstream.text();
    return new Response(body,{status:upstream.status,headers:{
      ...corsHeaders,"Content-Type":upstream.headers.get("Content-Type")||"application/json",
      "Cache-Control":upstream.ok?"public, max-age=120, s-maxage=300":"no-store",
      "X-Content-Type-Options":"nosniff"
    }});
  }
};
function json(data,status=200){return new Response(JSON.stringify(data),{status,headers:{...corsHeaders,"Content-Type":"application/json","Cache-Control":"no-store"}});}
