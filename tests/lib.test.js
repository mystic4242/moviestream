import test from "node:test";
import assert from "node:assert/strict";
import { movieEmbedUrl, tvEmbedUrl, posterUrl, safeText } from "../lib.js";

test("movie embed URL uses documented AniMate path",()=> {
  assert.equal(movieEmbedUrl(550),"https://embed.getanimate.tech/embed/movie/550");
  assert.equal(movieEmbedUrl(550,1320),"https://embed.getanimate.tech/embed/movie/550?t=1320");
});
test("TV embed URL includes series ID, season and episode",()=> {
  assert.equal(tvEmbedUrl(1399,1,1),"https://embed.getanimate.tech/embed/tv/1399/1/1");
  assert.equal(tvEmbedUrl(1399,2,4,90),"https://embed.getanimate.tech/embed/tv/1399/2/4?t=90");
});
test("playback URL rejects malformed IDs and episode numbers",()=> {
  assert.throws(()=>movieEmbedUrl("abc"),TypeError);
  assert.throws(()=>tvEmbedUrl(1399,0,1),TypeError);
  assert.throws(()=>tvEmbedUrl(1399,1,-1),TypeError);
  assert.throws(()=>movieEmbedUrl(550,-2),TypeError);
});
test("poster URL only accepts safe TMDB paths and sizes",()=> {
  assert.equal(posterUrl("/abc.jpg"),"https://image.tmdb.org/t/p/w500/abc.jpg");
  assert.equal(posterUrl("/abc.jpg","original"),"https://image.tmdb.org/t/p/original/abc.jpg");
  assert.equal(posterUrl("https://evil.test/a.jpg"),"");
  assert.equal(posterUrl("/abc.jpg","../../evil"),"https://image.tmdb.org/t/p/w500/abc.jpg");
});
test("dynamic text is HTML escaped",()=> {
  assert.equal(safeText(`<img src=x onerror='x'>`),"&lt;img src=x onerror=&#39;x&#39;&gt;");
});
