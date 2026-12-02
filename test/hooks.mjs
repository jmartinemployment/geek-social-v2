import { registerHooks } from "node:module";

/**
 * `server-only` throws when imported outside a React Server build, which is what keeps a server module out of the browser.
 * The tests run those modules in plain Node, where it would throw too, so here it resolves to an empty module.
 */
const empty = new URL("./empty-module.mjs", import.meta.url).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") return { url: empty, shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
