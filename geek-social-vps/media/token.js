// The tokens GeekAPI signs for this server, checked here exactly as GeekAPI signs them (GeekAPI/Services/Repurposing/Media/):
// ES256 over P-256, issuer geek-api, for one file of one workspace.
// - The upload token: audience geek-social-media, at most 15 minutes, for writing a new file.
// - The fetch token: audience geek-social-media-fetch, at most an hour, for reading one file at /m/{token} (Meta fetches a Reel there).
// The audiences differ so neither can be used as the other. Only GeekAPI holds the private key; this server holds the public half
// (GEEK_API_MEDIA_PUBLIC_KEY).

import { createPublicKey, verify } from 'node:crypto';

export const ISSUER = 'geek-api';
export const AUDIENCE = 'geek-social-media';
export const LIFETIME_SECONDS = 15 * 60;
export const FETCH_AUDIENCE = 'geek-social-media-fetch';
export const FETCH_LIFETIME_SECONDS = 60 * 60;
export const SKEW_SECONDS = 5;

/** The largest file one upload may be: 10 GB, Caddy's limit on a request body in front of this server. */
export const MAX_UPLOAD_BYTES = 10_000_000_000;
export const MAX_NAME_CHARACTERS = 255;

/**
 * The kinds of file staging takes: videos, images (an ad is a PNG or JPEG) and PDFs. GeekAPI signs no other; its
 * MediaUploadToken.ContentTypes is this same list, and a test on each side holds it to these nine.
 */
export const CONTENT_TYPES = new Set([
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/avif',
  'image/gif',
  'image/svg+xml',
  'application/pdf',
]);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const BASE64URL = /^[A-Za-z0-9_-]+$/;

export function isUuid(value) {
  return typeof value === 'string' && UUID.test(value);
}

/**
 * A token the server refuses, with the reason; the upload answers 401 with it. `claims` is set when GeekAPI signed the token for this
 * audience and only its times refuse it: the claims then name the file the link was for.
 */
export class TokenError extends Error {}

/** GEEK_API_MEDIA_PUBLIC_KEY: base64 SubjectPublicKeyInfo of a P-256 key. Anything else stops the start. */
export function publicKeyFromBase64(text) {
  let key;
  try {
    key = createPublicKey({ key: Buffer.from(text, 'base64'), format: 'der', type: 'spki' });
  } catch (error) {
    throw new Error(`GEEK_API_MEDIA_PUBLIC_KEY is not a base64 SubjectPublicKeyInfo public key (${error.code ?? error.name}).`);
  }
  if (key.asymmetricKeyType !== 'ec' || key.asymmetricKeyDetails?.namedCurve !== 'prime256v1') {
    throw new Error('GEEK_API_MEDIA_PUBLIC_KEY is not a key on the P-256 curve; upload tokens are ES256.');
  }
  return key;
}

function decodeJson(part, what) {
  if (!BASE64URL.test(part)) throw new TokenError(`The token's ${what} is not base64url.`);
  let value;
  try {
    value = JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
  } catch {
    throw new TokenError(`The token's ${what} is not JSON.`);
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new TokenError(`The token's ${what} is not an object.`);
  return value;
}

function isName(value) {
  return typeof value === 'string'
    && value.length >= 1
    && value.length <= MAX_NAME_CHARACTERS
    && !/[\u0000-\u001f\u007f/\\]/.test(value);
}

/**
 * The claims of a token GeekAPI signed for `audience`, living at most `lifetime` seconds, or a TokenError naming why it is not one.
 * The signature is checked before anything in the payload is believed; then the issuer, the audience and the times (5 seconds of
 * clock skew either way). `noun` names the token in each reason.
 */
function verifiedClaims(token, publicKey, nowSeconds, { noun, audience: expected, lifetime }) {
  if (typeof token !== 'string' || token.length === 0) throw new TokenError(`No ${noun} was sent.`);
  const parts = token.split('.');
  if (parts.length !== 3) throw new TokenError(`The ${noun} is not a signed token.`);
  const [headerPart, payloadPart, signaturePart] = parts;

  const header = decodeJson(headerPart, 'header');
  if (header.alg !== 'ES256') throw new TokenError(`The ${noun} is not signed with ES256.`);
  if (!BASE64URL.test(signaturePart)) throw new TokenError("The token's signature is not base64url.");
  const signature = Buffer.from(signaturePart, 'base64url');
  if (signature.length !== 64) throw new TokenError("The token's signature is not an ES256 signature.");

  const signed = Buffer.from(`${headerPart}.${payloadPart}`, 'ascii');
  if (!verify('sha256', signed, { key: publicKey, dsaEncoding: 'ieee-p1363' }, signature)) {
    throw new TokenError(`The ${noun}'s signature does not check.`);
  }

  const claims = decodeJson(payloadPart, 'payload');
  if (claims.iss !== ISSUER) throw new TokenError(`The ${noun} was not issued by GeekAPI.`);
  const audience = Array.isArray(claims.aud) && claims.aud.length === 1 ? claims.aud[0] : claims.aud;
  if (audience !== expected) throw new TokenError(expected === AUDIENCE ? `The ${noun} is not for the media server.` : `The ${noun} is not for reading a file.`);

  // The signature and the audience have passed, so a refusal on the times names the file the link was for (TokenError.claims).
  const { exp, iat, nbf } = claims;
  const refused = (message) => Object.assign(new TokenError(message), { claims });
  if (!Number.isInteger(exp) || !Number.isInteger(iat)) throw refused(`The ${noun} has no lifetime.`);
  if (nowSeconds - SKEW_SECONDS >= exp) throw refused(`The ${noun} has expired.`);
  if (iat > nowSeconds + SKEW_SECONDS) throw refused(`The ${noun} was issued in the future.`);
  if (nbf !== undefined && (!Number.isInteger(nbf) || nbf > nowSeconds + SKEW_SECONDS)) throw refused(`The ${noun} is not valid yet.`);
  if (exp - iat > lifetime + SKEW_SECONDS) throw refused(`The ${noun} lives longer than ${noun === 'upload token' ? 'an' : 'a'} ${noun} may.`);
  return claims;
}

/** The file a fetch token allows reading, or a TokenError naming why it allows nothing. */
export function verifyFetchToken(token, publicKey, nowSeconds) {
  const claims = verifiedClaims(token, publicKey, nowSeconds, { noun: 'fetch token', audience: FETCH_AUDIENCE, lifetime: FETCH_LIFETIME_SECONDS });
  if (!isUuid(claims.workspace_id)) throw new TokenError('The fetch token names no workspace.');
  if (!isUuid(claims.media_id)) throw new TokenError('The fetch token names no file.');
  return { workspaceId: claims.workspace_id, mediaId: claims.media_id, expiresAt: claims.exp };
}

/** The file the token allows, or a TokenError naming why it allows nothing; every claim's shape is checked. */
export function verifyUploadToken(token, publicKey, nowSeconds) {
  const claims = verifiedClaims(token, publicKey, nowSeconds, { noun: 'upload token', audience: AUDIENCE, lifetime: LIFETIME_SECONDS });

  if (!isUuid(claims.workspace_id)) throw new TokenError('The upload token names no workspace.');
  if (!isUuid(claims.media_id)) throw new TokenError('The upload token names no file.');
  if (!CONTENT_TYPES.has(claims.content_type)) throw new TokenError('The upload token is for a kind of file this server does not take.');
  if (!Number.isSafeInteger(claims.max_bytes) || claims.max_bytes <= 0 || claims.max_bytes > MAX_UPLOAD_BYTES) {
    throw new TokenError('The upload token allows no size an upload may be.');
  }
  if (!Number.isSafeInteger(claims.quota_bytes) || claims.quota_bytes <= 0) throw new TokenError('The upload token carries no quota.');
  if (!isName(claims.name)) throw new TokenError("The upload token carries no file name.");

  return {
    workspaceId: claims.workspace_id,
    mediaId: claims.media_id,
    contentType: claims.content_type,
    maxBytes: claims.max_bytes,
    quotaBytes: claims.quota_bytes,
    name: claims.name,
    expiresAt: claims.exp,
  };
}
