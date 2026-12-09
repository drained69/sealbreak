import { createServer } from "node:http";
import { config } from "../config.ts";
import { LocalBlobStore } from "../storage/local.ts";

/** Serves the local Walrus stand-in on the aggregator's `/v1/blobs/<id>` path, with CORS. */
const store = new LocalBlobStore(config.blobDir, config.blobServerPort);
createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  const m = req.url?.match(/^\/v1\/blobs\/([A-Za-z0-9_-]{43})$/);
  if (!m) return void res.writeHead(404).end("not found");
  try {
    const bytes = await store.get(m[1]!);
    res.writeHead(200, { "Content-Type": "application/octet-stream", "Cache-Control": "public, max-age=31536000, immutable" }).end(bytes);
  } catch {
    res.writeHead(404).end("blob not found");
  }
}).listen(config.blobServerPort, () => console.log(`🗄️  local blob server on http://localhost:${config.blobServerPort}/v1/blobs/<id>`));
