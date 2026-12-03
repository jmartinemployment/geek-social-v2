import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';
import { publicKeyFromBase64, verifyUploadToken } from '../token.js';

// Made once by GeekAPI's own MediaUploadTokenSigner (.NET, JsonWebTokenHandler) with a throwaway key, of which only the public half
// was kept. If GeekAPI ever signs differently (a DER signature, another claim name, a string where a number was), this fails.
const fixture = JSON.parse(await readFile(new URL('./fixtures/geekapi-token.json', import.meta.url), 'utf8'));

describe('a token GeekAPI signed', () => {
  it('checks here, claim for claim', () => {
    const allowed = verifyUploadToken(fixture.token, publicKeyFromBase64(fixture.publicKey), fixture.nowSeconds);
    assert.deepEqual(allowed, {
      workspaceId: '11111111-2222-4333-8444-555555555555',
      mediaId: '66666666-7777-4888-9999-aaaaaaaaaaaa',
      contentType: 'video/quicktime',
      maxBytes: 9_876_543_210,
      quotaBytes: 50_000_000_000,
      name: 'Talk – take 2.mov',
      expiresAt: fixture.nowSeconds + 900,
    });
  });

  it('is refused fifteen minutes after it was made', () => {
    assert.throws(() => verifyUploadToken(fixture.token, publicKeyFromBase64(fixture.publicKey), fixture.nowSeconds + 905), /expired/);
  });
});
