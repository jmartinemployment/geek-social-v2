import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { describe, it } from 'node:test';
import { CONTENT_TYPES, publicKeyFromBase64, TokenError, verifyUploadToken } from '../token.js';
import { keys, NOW, publicKeyBase64, signToken } from './helpers.js';

const refuses = (token, now = NOW, message) =>
  assert.throws(() => verifyUploadToken(token, keys.publicKey, now), (error) => error instanceof TokenError && (!message || message.test(error.message)));

describe('the upload token', () => {
  it('allows the one file it names', () => {
    const { token, claims } = signToken();
    const allowed = verifyUploadToken(token, keys.publicKey, NOW + 60);
    assert.deepEqual(allowed, {
      workspaceId: claims.workspace_id,
      mediaId: claims.media_id,
      contentType: 'video/mp4',
      maxBytes: 1024,
      quotaBytes: 10_000,
      name: 'talk.mp4',
      expiresAt: NOW + 900,
    });
  });

  it('is refused once it has expired', () => {
    refuses(signToken().token, NOW + 905, /expired/);
  });

  it('is refused when a claim was changed after signing', () => {
    const { token } = signToken();
    const [header, payload, signature] = token.split('.');
    const claims = JSON.parse(Buffer.from(payload, 'base64url'));
    claims.workspace_id = '00000000-0000-4000-8000-000000000001';
    refuses(`${header}.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.${signature}`, NOW, /signature/);
  });

  it('is refused when another key signed it', () => {
    const other = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    refuses(signToken({}, { privateKey: other.privateKey }).token, NOW, /signature/);
  });

  it('is refused unsigned or with any algorithm but ES256', () => {
    const { token } = signToken();
    const [, payload] = token.split('.');
    const none = Buffer.from(JSON.stringify({ alg: 'none' })).toString('base64url');
    refuses(`${none}.${payload}.`, NOW, /ES256/);
    refuses(signToken({}, { header: { alg: 'HS256' } }).token, NOW, /ES256/);
  });

  it('is refused for another audience or issuer', () => {
    refuses(signToken({ aud: 'geek-repository' }).token, NOW, /media server/);
    refuses(signToken({ iss: 'someone' }).token, NOW, /GeekAPI/);
  });

  it('is refused when it lives longer than fifteen minutes or is not valid yet', () => {
    refuses(signToken({ exp: NOW + 3600 }).token, NOW, /longer/);
    refuses(signToken({ nbf: NOW + 600 }).token, NOW, /not valid yet/);
    refuses(signToken({ iat: NOW + 600, exp: NOW + 900 }).token, NOW, /future/);
  });

  it('is refused when it does not say exactly which file, of what kind, how big', () => {
    refuses(signToken({ workspace_id: '../etc' }).token, NOW, /workspace/);
    refuses(signToken({ media_id: undefined }).token, NOW, /file/);
    refuses(signToken({ content_type: 'text/html' }).token, NOW, /kind of file/);
    refuses(signToken({ max_bytes: 0 }).token, NOW, /size/);
    refuses(signToken({ max_bytes: 10_000_000_001 }).token, NOW, /size/);
    refuses(signToken({ quota_bytes: undefined }).token, NOW, /quota/);
    refuses(signToken({ name: 'a/b.mp4' }).token, NOW, /name/);
  });

  it('takes every kind of file staging holds, and those ten only: the same list as GeekAPI\'s MediaUploadToken.ContentTypes', () => {
    assert.deepEqual([...CONTENT_TYPES].sort(), [
      'application/pdf',
      'image/avif',
      'image/gif',
      'image/jpeg',
      'image/png',
      'image/svg+xml',
      'image/webp',
      'video/mp4',
      'video/quicktime',
      'video/webm',
    ]);
    for (const contentType of CONTENT_TYPES) {
      assert.equal(verifyUploadToken(signToken({ content_type: contentType, name: 'ad.png' }).token, keys.publicKey, NOW).contentType, contentType);
    }
    refuses(signToken({ content_type: 'image/tiff' }).token, NOW, /kind of file/);
    refuses(signToken({ content_type: 'text/plain' }).token, NOW, /kind of file/);
  });

  it('is refused when it is not a token at all', () => {
    refuses('', NOW);
    refuses('one.two', NOW);
    refuses('a.b.c', NOW);
  });
});

describe('the public key', () => {
  it('reads a base64 P-256 public key', () => {
    assert.equal(publicKeyFromBase64(publicKeyBase64).asymmetricKeyDetails.namedCurve, 'prime256v1');
  });

  it('stops the start for anything else', () => {
    const p384 = generateKeyPairSync('ec', { namedCurve: 'secp384r1' }).publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
    assert.throws(() => publicKeyFromBase64(p384), /P-256/);
    assert.throws(() => publicKeyFromBase64('not a key'), /SubjectPublicKeyInfo/);
  });
});
