import { describe, expect, it } from 'vitest';
import {
  buildVersionInfoFromRelease,
  computeAndroidVersionCode,
  isApprovedUpdateUrl,
  parseSha256Sums,
  resolveReleaseAssets,
} from '../updater.js';

describe('updater service', () => {
  it('computes permanently monotonic Android version codes across test and stable channels', () => {
    const legacyV015 = 105;
    const legacyTest1 = 1060;
    const legacyTest2 = 1061;
    const test016_1 = computeAndroidVersionCode('0.1.6-test.1');
    const test016_2 = computeAndroidVersionCode('0.1.6-test.2');
    const stable016 = computeAndroidVersionCode('v0.1.6');
    const test017_1 = computeAndroidVersionCode('0.1.7-test.1');
    const stable017 = computeAndroidVersionCode('0.1.7');
    const stable123 = computeAndroidVersionCode('1.2.3');

    expect(test016_1).toBe(10601);
    expect(test016_2).toBe(10602);
    expect(stable016).toBe(10699);
    expect(test017_1).toBe(10701);
    expect(stable017).toBe(10799);
    expect(stable123).toBe(1020399);

    // Strictly monotonic upgrade chain — no uninstall ever required.
    expect(legacyV015).toBeLessThan(legacyTest1);
    expect(legacyTest1).toBeLessThan(legacyTest2);
    expect(legacyTest2).toBeLessThan(test016_1);
    expect(test016_1).toBeLessThan(test016_2);
    expect(test016_2).toBeLessThan(stable016);
    expect(stable016).toBeLessThan(test017_1);
    expect(test017_1).toBeLessThan(stable017);
    expect(stable017).toBeLessThan(stable123);
  });

  it('allows only approved HTTPS release distribution hosts', () => {
    expect(
      isApprovedUpdateUrl('https://github.com/adityasinhaa01/cadence-ai/releases/download/v0.1.6/Cadence.apk')
    ).toBe(true);
    expect(
      isApprovedUpdateUrl('https://objects.githubusercontent.com/github-production-release-asset/123/abc')
    ).toBe(true);
    expect(
      isApprovedUpdateUrl('https://release-assets.githubusercontent.com/github-production-release-asset/123/abc')
    ).toBe(true);

    expect(isApprovedUpdateUrl('http://github.com/adityasinhaa01/cadence-ai/releases/download/v0.1.6/a.apk')).toBe(false);
    expect(isApprovedUpdateUrl('https://github.com/attacker/repo/releases/download/v0.1.6/a.apk')).toBe(false);
    expect(isApprovedUpdateUrl('https://evil.example.com/Cadence.apk')).toBe(false);
    expect(isApprovedUpdateUrl('javascript:alert(1)')).toBe(false);
  });

  it('parses SHA256SUMS.txt and uses it when asset digest is absent', () => {
    const hash = 'a'.repeat(64);
    const sums = parseSha256Sums(`
# comment line
${hash}  Cadence-0.1.6-Android.apk
${'b'.repeat(64)} *./Cadence-0.1.6-Setup.exe
`);
    expect(sums['Cadence-0.1.6-Android.apk']).toBe(hash);
    expect(sums['Cadence-0.1.6-Setup.exe']).toBe('b'.repeat(64));

    const assets = resolveReleaseAssets(
      [
        {
          name: 'Cadence-0.1.6-Android.apk',
          size: 12345678,
          browser_download_url:
            'https://github.com/adityasinhaa01/cadence-ai/releases/download/v0.1.6/Cadence-0.1.6-Android.apk',
          digest: null,
        },
        {
          name: 'Cadence-0.1.6-Evil.exe',
          size: 99999,
          browser_download_url: 'https://evil.example.com/Cadence-0.1.6-Evil.exe',
        },
      ],
      sums
    );
    expect(assets.android?.sha256).toBe(hash);
    expect(assets.windows).toBeNull();
  });

  it('ignores draft and prerelease GitHub releases for stable channel', () => {
    const draft = buildVersionInfoFromRelease({
      tag_name: 'v9.9.9',
      draft: true,
      assets: [],
    });
    expect(draft.latestVersion).not.toBe('9.9.9');

    const pre = buildVersionInfoFromRelease({
      tag_name: 'v0.2.0-beta.1',
      prerelease: true,
      assets: [],
    });
    expect(pre.latestVersion).not.toBe('0.2.0-beta.1');
  });
});
