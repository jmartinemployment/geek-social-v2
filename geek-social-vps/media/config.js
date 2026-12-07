// The media server's settings. A missing or malformed one stops the start with its name, never its value.

import { publicKeyFromBase64 } from './token.js';

/** Never let an upload leave less than this free on the disk: 15 GB. */
export const DEFAULT_MIN_FREE_BYTES = 15_000_000_000;

/** An address. `internal` allows plain http, for a container on the VPS's own Docker network that nothing outside can reach. */
function address(name, text, { internal = false } = {}) {
  let url;
  try {
    url = new URL(text);
  } catch {
    throw new Error(`${name} is not an address.`);
  }
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (internal) {
    if (url.protocol !== 'http:' || url.search || url.hash || url.username) throw new Error(`${name} is not an http address on the Docker network.`);
    return url.href;
  }
  if (!(url.protocol === 'https:' || (url.protocol === 'http:' && loopback)) || url.search || url.hash || url.username) {
    throw new Error(`${name} is not an https address (http only to a loopback address), with no query, fragment or user.`);
  }
  return url.href;
}

/** The one site whose pages may send files here and fetch them back from a browser (Chrome): an origin, nothing more. */
function siteOrigin(text) {
  const href = address('SITE_ORIGIN', text);
  const url = new URL(href);
  if (url.pathname !== '/') throw new Error('SITE_ORIGIN is an origin only, with no path.');
  return url.origin;
}

export function readConfig(env) {
  const missing = [];
  const required = (name) => {
    const value = env[name]?.trim();
    if (!value) missing.push(name);
    return value;
  };

  const publicKey = required('GEEK_API_MEDIA_PUBLIC_KEY');
  const apiKey = required('GEEK_SOCIAL_MEDIA_API_KEY');
  const geekApiUrl = required('GEEK_API_URL');
  const geekApiKey = required('GEEK_API_KEY');
  if (missing.length > 0) throw new Error(`The media server cannot start: ${missing.join(', ')} ${missing.length === 1 ? 'is' : 'are'} not set.`);
  if (apiKey === geekApiKey) throw new Error('GEEK_SOCIAL_MEDIA_API_KEY and GEEK_API_KEY are the same key; each direction needs its own.');

  const port = Number(env.PORT ?? '8090');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT is not a port number.');
  const minFreeBytes = Number(env.MIN_FREE_BYTES ?? DEFAULT_MIN_FREE_BYTES);
  if (!Number.isSafeInteger(minFreeBytes) || minFreeBytes < 0) throw new Error('MIN_FREE_BYTES is not a number of bytes.');

  const workModeDir = env.WORKMODE_DIR?.trim() || '/var/run/vps-workmode';
  const wordsContainer = env.WORDS_CONTAINER?.trim() || 'geek-social-words';

  return {
    workModeDir,
    wordsContainer,
    dockerProxyUrl: address('DOCKER_PROXY_URL', env.DOCKER_PROXY_URL?.trim() || 'http://docker-socket-proxy:2375', { internal: true }),
    wordsUrl: address('WORDS_URL', env.WORDS_URL?.trim() || 'http://geek-social-words:8091', { internal: true }),
    port,
    root: env.MEDIA_ROOT?.trim() || '/srv/geek-social-media',
    publicKey: publicKeyFromBase64(publicKey),
    apiKey,
    geekApiUrl: address('GEEK_API_URL', geekApiUrl),
    geekApiKey,
    minFreeBytes,
    // Unset: no browser may send or fetch here, only the Geek-Social-v2 window and GeekAPI (as before 7 Dec 2026).
    siteOrigin: env.SITE_ORIGIN?.trim() ? siteOrigin(env.SITE_ORIGIN.trim()) : null,
  };
}
