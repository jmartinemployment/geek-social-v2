import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readConfig } from '../config.js';
import { publicKeyBase64 } from './helpers.js';

const complete = {
  GEEK_API_MEDIA_PUBLIC_KEY: publicKeyBase64,
  GEEK_SOCIAL_MEDIA_API_KEY: 'geekapi-to-media',
  GEEK_API_URL: 'https://api.site.test',
  GEEK_API_KEY: 'media-to-geekapi',
};

describe('the settings', () => {
  it('read with their defaults', () => {
    const config = readConfig(complete);
    assert.equal(config.port, 8090);
    assert.equal(config.root, '/srv/geek-social-media');
    assert.equal(config.minFreeBytes, 15_000_000_000);
    assert.equal(config.geekApiUrl, 'https://api.site.test/');
  });

  it('stop the start naming every one that is missing, never a value', () => {
    assert.throws(() => readConfig({ GEEK_API_URL: 'https://api.site.test' }), (error) => {
      assert.match(error.message, /GEEK_API_MEDIA_PUBLIC_KEY, GEEK_SOCIAL_MEDIA_API_KEY, GEEK_API_KEY are not set/);
      return true;
    });
  });

  it('stop the start when one key would serve both directions', () => {
    assert.throws(() => readConfig({ ...complete, GEEK_API_KEY: complete.GEEK_SOCIAL_MEDIA_API_KEY }), /same key/);
  });

  it('stop the start for an address that is not https', () => {
    assert.throws(() => readConfig({ ...complete, GEEK_API_URL: 'http://api.site.test' }), /https/);
    assert.equal(readConfig({ ...complete, GEEK_API_URL: 'http://127.0.0.1:5000' }).geekApiUrl, 'http://127.0.0.1:5000/');
  });
});
