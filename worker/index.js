const BASE = "https://api.themoviedb.org/3";
const ALLOWED = [
  /^\/trending\/all\/week$/,
  /^\/movie\/(popular|top_rated|now_playing|upcoming)$/,
  /^\/tv\/(popular|top_rated|on_the_air|airing_today)$/,
  /^\/(movie|tv)\/\d+$/,
  /^\/tv\/\d+\/season\/\d+$/,
  /^\/search\/(multi|movie|tv)$/,
  /^\/watch\/providers\/movie$/,
  /^\/discover\/movie$/
];
const corsHeaders = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null,{headers:corsHeaders});
    if (request.method !== "GET") return json({error:"Method not allowed"},405);
    if (!url.pathname.startsWith("/api/tmdb/")) {
      return env.ASSETS ? env.ASSETS.fetch(request) : json({error:"Static asset binding is unavailable"},404);
    }
    if (!env.TMDB_READ_ACCESS_TOKEN) return json({error:"Catalogue service is not configured"},503);
    const path = url.pathname.slice("/api/tmdb".length);
    if (!ALLOWED.some(pattern=>pattern.test(path))) return json({error:"Endpoint not allowed"},404);
    const params = new URLSearchParams();
    for (const key of ["language","page","query","include_adult","append_to_response","watch_region","region","with_watch_providers","with_watch_monetization_types","sort_by"]) {
      const value=url.searchParams.get(key);
      if(value!==null) params.set(key,value);
    }
    if (params.has("page")) {
      const page=Number(params.get("page"));
      if(!Number.isInteger(page)||page<1||page>500) return json({error:"Invalid page"},400);
    }
    if (params.has("query") && params.get("query").length>120) return json({error:"Search query too long"},400);
    if (params.has("with_watch_providers") && !/^\d+(,\d+)*$/.test(params.get("with_watch_providers"))) return json({error:"Invalid provider filter"},400);
    if (params.has("watch_region") && !/^[A-Z]{2}$/.test(params.get("watch_region"))) return json({error:"Invalid watch region"},400);
    try {
      const upstream = await fetch(`${BASE}${path}${params.size?`?${params}`:""}`,{
        headers:{Authorization:`Bearer ${env.TMDB_READ_ACCESS_TOKEN}`,Accept:"application/json"}
      });
      const body=await upstream.text();
      return new Response(body,{status:upstream.status,headers:{
        ...corsHeaders,"Content-Type":upstream.headers.get("Content-Type")||"application/json",
        "Cache-Control":upstream.ok?"public, max-age=120, s-maxage=300":"no-store",
        "X-Content-Type-Options":"nosniff"
      }});
    } catch {
      return json({error:"TMDB could not be reached from the catalogue Worker. Check the Worker network status and try again."},502);
    }
  }
};
function json(data,status=200){return new Response(JSON.stringify(data),{status,headers:{...corsHeaders,"Content-Type":"application/json","Cache-Control":"no-store"}});}
