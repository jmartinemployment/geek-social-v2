// The media server's settings. A missing or malformed one stops the start with its name, never its value.

import { publicKeyFromBase64 } from './token.js';

/** Never let an upload leave less than this free on the disk: 15 GB. */
export const DEFAULT_MIN_FREE_BYTES = 15_000_000_000;

function address(name, text) {
  let url;
  try {
    url = new URL(text);
  } catch {
    throw new Error(`${name} is not an address.`);
  }
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (!(url.protocol === 'https:' || (url.protocol === 'http:' && loopback)) || url.search || url.hash || url.username) {
    throw new Error(`${name} is not an https address (http only to a loopback address), with no query, fragment or user.`);
  }
  return url.href;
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

  return {
    port,
    root: env.MEDIA_ROOT?.trim() || '/srv/geek-social-media',
    publicKey: publicKeyFromBase64(publicKey),
    apiKey,
    geekApiUrl: address('GEEK_API_URL', geekApiUrl),
    geekApiKey,
    minFreeBytes,
  };
}
