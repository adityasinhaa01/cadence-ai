import { describe, expect, it } from 'vitest';
import { compareSemver, isNewerVersion, parseSemver } from '../semver';

describe('Semantic version comparison', () => {
  it('parses valid semver with or without leading v', () => {
    expect(parseSemver('v0.1.6')).toEqual({ major: 0, minor: 1, patch: 6, prerelease: null });
    expect(parseSemver('0.1.10-beta.1')).toEqual({
      major: 0,
      minor: 1,
      patch: 10,
      prerelease: 'beta.1',
    });
    expect(parseSemver('invalid')).toBeNull();
  });

  it('compares multi-digit patch and pre-release versions properly', () => {
    expect(compareSemver('0.1.9', '0.1.10')).toBe(-1);
    expect(isNewerVersion('0.1.5', '0.1.6')).toBe(true);
    expect(isNewerVersion('0.1.6', '0.1.6')).toBe(false);
    expect(isNewerVersion('0.1.6', '0.1.5')).toBe(false);
    expect(compareSemver('0.1.6-rc.1', '0.1.6')).toBe(-1);
    expect(compareSemver('bad', '0.1.6')).toBeNull();
  });
});
