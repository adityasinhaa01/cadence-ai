import { describe, expect, it } from 'vitest';
import {
  buildVersionInfoFromRelease,
  computeAndroidVersionCode,
  resolveReleaseAssets,
} from '../updater.js';

describe('Centralized Update Service', () => {
  it('computes monotonic Android versionCodes from semver', () => {
    expect(computeAndroidVersionCode('0.1.5')).toBe(105);
    expect(computeAndroidVersionCode('0.1.6')).toBe(106);
    expect(computeAndroidVersionCode('v1.2.3')).toBe(10203);
  });

  it('resolves HTTPS platform assets and extracts sha256 digests', () => {
    const fakeDigest = `sha256:${'a'.repeat(64)}`;
    const assets = resolveReleaseAssets([
      {
        name: 'Cadence-0.1.6-Android.apk',
        size: 12_345_678,
        browser_download_url: 'https://github.com/adityasinhaa01/cadence-ai/releases/download/v0.1.6/Cadence-0.1.6-Android.apk',
        digest: fakeDigest,
      },
      {
        name: 'Cadence-0.1.6-Setup.exe',
        size: 80_000_000,
        browser_download_url: 'https://github.com/adityasinhaa01/cadence-ai/releases/download/v0.1.6/Cadence-0.1.6-Setup.exe',
      },
      {
        name: 'insecure.apk',
        size: 1000,
        browser_download_url: 'http://evil.example.com/bad.apk',
      },
    ]);
    expect(assets.android?.name).toBe('Cadence-0.1.6-Android.apk');
    expect(assets.android?.sha256).toBe('a'.repeat(64));
    expect(assets.windows?.name).toBe('Cadence-0.1.6-Setup.exe');
    expect(assets.macos).toBeNull();
  });

  it('ignores draft and prerelease GitHub releases', () => {
    process.env.APP_LATEST_VERSION = '0.1.6';
    const info = buildVersionInfoFromRelease({
      tag_name: 'v9.9.9',
      draft: true,
      prerelease: false,
      assets: [
        {
          name: 'Cadence-9.9.9-Android.apk',
          size: 5000,
          browser_download_url: 'https://example.com/draft.apk',
        },
      ],
    });
    expect(info.latestVersion).toBe('0.1.6');
    expect(info.assets?.android).toBeUndefined();
  });
});
