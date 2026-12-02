// The upload token, checked here exactly as GeekAPI signs it (GeekAPI/Services/Repurposing/Media/MediaUploadToken.cs):
// ES256 over P-256, issuer geek-api, audience geek-social-media, at most 15 minutes, for one file of one tenant.
// Only GeekAPI holds the private key; this server holds the public half (GEEK_API_MEDIA_PUBLIC_KEY).

import { createPublicKey, verify } from 'node:crypto';

export const ISSUER = 'geek-api';
export const AUDIENCE = 'geek-social-media';
export const LIFETIME_SECONDS = 15 * 60;
export const SKEW_SECONDS = 5;

/** The largest file one upload may be: 10 GB, Caddy's limit on a request body in front of this server. */
export const MAX_UPLOAD_BYTES = 10_000_000_000;
export const MAX_NAME_CHARACTERS = 255;

/** The kinds of file a video source may be. GeekAPI signs no other. */
export const CONTENT_TYPES = new Set(['video/mp4', 'video/quicktime', 'video/webm']);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const BASE64URL = /^[A-Za-z0-9_-]+$/;

export function isUuid(value) {
  return typeof value === 'string' && UUID.test(value);
}

/** A token the server refuses, with the reason; the upload answers 401 with it. */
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
 * The file the token allows, or a TokenError naming why it allows nothing. The signature is checked before anything in the payload
 * is believed; then the issuer, the audience, the times (5 seconds of clock skew either way), and every claim's shape.
 */
export function verifyUploadToken(token, publicKey, nowSeconds) {
  if (typeof token !== 'string' || token.length === 0) throw new TokenError('No upload token was sent.');
  const parts = token.split('.');
  if (parts.length !== 3) throw new TokenError('The upload token is not a signed token.');
  const [headerPart, payloadPart, signaturePart] = parts;

  const header = decodeJson(headerPart, 'header');
  if (header.alg !== 'ES256') throw new TokenError('The upload token is not signed with ES256.');
  if (!BASE64URL.test(signaturePart)) throw new TokenError("The token's signature is not base64url.");
  const signature = Buffer.from(signaturePart, 'base64url');
  if (signature.length !== 64) throw new TokenError("The token's signature is not an ES256 signature.");

  const signed = Buffer.from(`${headerPart}.${payloadPart}`, 'ascii');
  if (!verify('sha256', signed, { key: publicKey, dsaEncoding: 'ieee-p1363' }, signature)) {
    throw new TokenError("The upload token's signature does not check.");
  }

  const claims = decodeJson(payloadPart, 'payload');
  if (claims.iss !== ISSUER) throw new TokenError('The upload token was not issued by GeekAPI.');
  const audience = Array.isArray(claims.aud) && claims.aud.length === 1 ? claims.aud[0] : claims.aud;
  if (audience !== AUDIENCE) throw new TokenError('The upload token is not for the media server.');

  const { exp, iat, nbf } = claims;
  if (!Number.isInteger(exp) || !Number.isInteger(iat)) throw new TokenError('The upload token has no lifetime.');
  if (nowSeconds - SKEW_SECONDS >= exp) throw new TokenError('The upload token has expired.');
  if (iat > nowSeconds + SKEW_SECONDS) throw new TokenError('The upload token was issued in the future.');
  if (nbf !== undefined && (!Number.isInteger(nbf) || nbf > nowSeconds + SKEW_SECONDS)) throw new TokenError('The upload token is not valid yet.');
  if (exp - iat > LIFETIME_SECONDS + SKEW_SECONDS) throw new TokenError('The upload token lives longer than an upload token may.');

  if (!isUuid(claims.tenant_id)) throw new TokenError('The upload token names no tenant.');
  if (!isUuid(claims.media_id)) throw new TokenError('The upload token names no file.');
  if (!CONTENT_TYPES.has(claims.content_type)) throw new TokenError('The upload token is for a kind of file this server does not take.');
  if (!Number.isSafeInteger(claims.max_bytes) || claims.max_bytes <= 0 || claims.max_bytes > MAX_UPLOAD_BYTES) {
    throw new TokenError('The upload token allows no size an upload may be.');
  }
  if (!Number.isSafeInteger(claims.quota_bytes) || claims.quota_bytes <= 0) throw new TokenError('The upload token carries no quota.');
  if (!isName(claims.name)) throw new TokenError("The upload token carries no file name.");

  return {
    tenantId: claims.tenant_id,
    mediaId: claims.media_id,
    contentType: claims.content_type,
    maxBytes: claims.max_bytes,
    quotaBytes: claims.quota_bytes,
    name: claims.name,
    expiresAt: exp,
  };
}
