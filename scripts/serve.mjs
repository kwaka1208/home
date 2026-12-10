#!/usr/bin/env node
/**
 * scripts/serve.mjs — 手元で開くための小さな Web サーバー（npm start）
 *
 *   npm start            → http://localhost:8080/ で public/ を開く
 *   PORT=3000 npm start  → ポートを変える
 *   npm start -- dist    → ビルドした dist/ を開く
 *
 * ES モジュールは file:// では読み込めないため、ブラウザで確かめるときはこれを使います。
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", process.argv[2] || "public");
const port = Number(process.env.PORT) || 8080;
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".md": "text/plain; charset=utf-8",
};

http.createServer((req, res) => {
  const url = new URL(req.url || "/", "http://localhost");
  let file = path.join(root, decodeURIComponent(url.pathname));
  if (!file.startsWith(root)) {
    res.writeHead(403).end();
    return;
  }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
  fs.readFile(file, (err, body) => {
    if (err) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }).end("Not found");
      return;
    }
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream", "cache-control": "no-store" });
    res.end(body);
  });
}).listen(port, "127.0.0.1", () => {
  console.log(`team-dashboard: http://localhost:${port}/ （${path.relative(process.cwd(), root) || "."} を表示中。止めるには Ctrl + C）`);
});
