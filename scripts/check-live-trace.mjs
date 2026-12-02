import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Runs after `next build`. The live route's SignalR client loads its Node transports with a require that build tracing
 * cannot follow, so next.config.ts lists them; this fails the build when one of them is missing from the traced files the
 * deployed function gets. Without it the failure shows up only in production, as "Cannot find module 'ws'".
 */

const NEEDED = ["ws", "eventsource", "fetch-cookie", "tough-cookie", "@microsoft/signalr"];
const traceFile = join(process.cwd(), ".next", "server", "app", "api", "live", "route.js.nft.json");

if (!existsSync(traceFile)) {
  console.error(`check-live-trace: ${traceFile} does not exist, so what /api/live ships with cannot be checked.`);
  process.exit(1);
}
const { files } = JSON.parse(readFileSync(traceFile, "utf8"));
const missing = NEEDED.filter((name) => !files.some((file) => file.includes(`node_modules/${name}/package.json`)));
if (missing.length > 0) {
  console.error(`check-live-trace: /api/live is traced without ${missing.join(", ")}. Add them to outputFileTracingIncludes in next.config.ts.`);
  process.exit(1);
}
console.log(`check-live-trace: /api/live is traced with ${NEEDED.join(", ")}.`);
