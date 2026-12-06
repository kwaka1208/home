// 埋め込み・写真の URL 変換（public/js/embed.js）のテスト
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseYouTubeTime, toYouTubeEmbed, toImageUrl, embedSandbox } from "../public/js/embed.js";

test("parseYouTubeTime", () => {
  assert.equal(parseYouTubeTime("90"), 90);
  assert.equal(parseYouTubeTime("90s"), 90);
  assert.equal(parseYouTubeTime("1m30s"), 90);
  assert.equal(parseYouTubeTime("1h2m3s"), 3723);
  assert.equal(parseYouTubeTime(""), 0);
  assert.equal(parseYouTubeTime("abc"), 0);
});

test("toYouTubeEmbed：いろいろな形式の URL", () => {
  const id = "dQw4w9WgXcQ";
  const nocookie = `https://www.youtube-nocookie.com/embed/${id}`;
  assert.equal(toYouTubeEmbed(`https://www.youtube.com/watch?v=${id}`).src, `${nocookie}?rel=0`);
  assert.equal(toYouTubeEmbed(`https://youtu.be/${id}?t=1m30s`).src, `${nocookie}?start=90&rel=0`);
  assert.equal(toYouTubeEmbed(`https://m.youtube.com/watch?v=${id}`).src, `${nocookie}?rel=0`);
  assert.deepEqual(toYouTubeEmbed(`https://www.youtube.com/shorts/${id}`), { src: `${nocookie}?rel=0`, vertical: true });
  assert.equal(
    toYouTubeEmbed("https://www.youtube.com/playlist?list=PL123abc").src,
    "https://www.youtube-nocookie.com/embed/videoseries?list=PL123abc&rel=0",
  );
});

test("toYouTubeEmbed：YouTube 以外や不正な値は null", () => {
  assert.equal(toYouTubeEmbed("https://example.com/watch?v=dQw4w9WgXcQ"), null);
  assert.equal(toYouTubeEmbed("javascript:alert(1)"), null);
  assert.equal(toYouTubeEmbed("https://www.youtube.com/watch?v=short"), null);
  assert.equal(toYouTubeEmbed("not a url"), null);
});

test("toImageUrl", () => {
  assert.equal(toImageUrl("https://drive.google.com/file/d/abc_DEF-1/view?usp=sharing"), "https://lh3.googleusercontent.com/d/abc_DEF-1");
  assert.equal(toImageUrl("https://www.dropbox.com/s/x/photo.jpg?dl=0"), "https://www.dropbox.com/s/x/photo.jpg?raw=1");
  assert.equal(toImageUrl("https://example.com/a.png"), "https://example.com/a.png");
  assert.equal(toImageUrl("javascript:alert(1)"), null);
  assert.equal(toImageUrl("data:image/png;base64,AAAA"), null);
});

test("embedSandbox：同じオリジンのページには allow-same-origin を付けない", () => {
  const origin = "https://someone.github.io";
  assert.doesNotMatch(embedSandbox("https://someone.github.io/other-repo/", origin), /allow-same-origin/);
  assert.match(embedSandbox("https://example.com/", origin), /allow-same-origin/);
  assert.doesNotMatch(embedSandbox("not a url", origin), /allow-same-origin/);
  assert.match(embedSandbox("https://example.com/", origin), /allow-scripts/);
});
