import { fileURLToPath } from "node:url";
import { Assets } from "./assets.ts";
import { readConfig } from "./config.ts";
import { MapData } from "./data.ts";
import { createTileServer } from "./server.ts";

const config = readConfig(process.env);
const data = new MapData(config);
const assets = new Assets(fileURLToPath(new URL("../assets", import.meta.url)));
const { publicUrl, allowedOrigin, detailMaxZoom } = config;
const server = createTileServer({ publicUrl, allowedOrigin, detailMaxZoom, data, assets });
// Longer than the proxy in front keeps its connections, so it never writes into one we just closed.
server.keepAliveTimeout = 75_000;

await data.start();
server.listen(config.port, () => console.log(`Listening on ${config.port} as ${config.publicUrl}`));

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    server.close(() => void data.close().then(() => process.exit(0)));
    server.closeIdleConnections();
    setTimeout(() => process.exit(0), 5000).unref();
  });
}
