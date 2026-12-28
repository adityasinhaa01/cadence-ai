import {
  computeAndroidVersionCode as sharedComputeAndroidVersionCode,
  type ReleaseAssetMetaDTO,
  type VersionInfoDTO,
} from '@cadence/shared';

interface GitHubAsset {
  name?: string;
  size?: number;
  browser_download_url?: string;
  digest?: string | null;
}

interface GitHubReleaseResponse {
  tag_name?: string;
  body?: string;
  html_url?: string;
  draft?: boolean;
  prerelease?: boolean;
  published_at?: string | null;
  assets?: GitHubAsset[];
}

const DEFAULT_RELEASES_URL = 'https://github.com/adityasinhaa01/cadence-ai/releases/latest';
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const ALLOWED_GITHUB_PATH_PREFIX = '/adityasinhaa01/cadence-ai/releases/';

let cachedRelease: { data: VersionInfoDTO; fetchedAt: number } | null = null;
let cachedTestRelease: { data: VersionInfoDTO; fetchedAt: number } | null = null;

export function isApprovedUpdateUrl(rawUrl?: string | null): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (host === 'github.com') {
      return parsed.pathname.startsWith(ALLOWED_GITHUB_PATH_PREFIX);
    }
    return (
      host === 'objects.githubusercontent.com' ||
      host === 'release-assets.githubusercontent.com'
    );
  } catch {
    return false;
  }
}

export function extractSha256(digest?: string | null): string | null {
  if (!digest) return null;
  const m = digest.trim().match(/^sha256:([0-9a-fA-F]{64})$/);
  return m ? m[1].toLowerCase() : null;
}

export function parseSha256Sums(content: string): Record<string, string> {
  const map: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const m = line.match(/^([0-9a-fA-F]{64})\s+\*?(.+)$/);
    if (!m) continue;
    const fileName = m[2].trim().split(/[\\/]/).pop();
    if (fileName) {
      map[fileName] = m[1].toLowerCase();
    }
  }
  return map;
}

function toAssetMeta(
  asset: GitHubAsset | undefined,
  checksumMap: Record<string, string>
): ReleaseAssetMetaDTO | null {
  if (!asset?.name || !asset?.browser_download_url || !asset.size || asset.size <= 0) {
    return null;
  }
  if (!isApprovedUpdateUrl(asset.browser_download_url)) {
    return null;
  }
  const sha256 = extractSha256(asset.digest) || checksumMap[asset.name] || null;
  return {
    name: asset.name,
    size: asset.size,
    url: asset.browser_download_url,
    sha256,
  };
}

export function resolveReleaseAssets(
  assets: GitHubAsset[] = [],
  checksumMap: Record<string, string> = {}
): NonNullable<VersionInfoDTO['assets']> {
  const find = (re: RegExp) => assets.find((a) => typeof a.name === 'string' && re.test(a.name));
  return {
    android: toAssetMeta(find(/\.apk$/i), checksumMap),
    windows: toAssetMeta(find(/\.exe$/i), checksumMap),
    macos: toAssetMeta(find(/\.dmg$/i), checksumMap),
    linuxAppImage: toAssetMeta(find(/\.AppImage$/i), checksumMap),
    linuxDeb: toAssetMeta(find(/\.deb$/i), checksumMap),
  };
}

export function computeAndroidVersionCode(version: string): number {
  return sharedComputeAndroidVersionCode(version);
}

export function buildVersionInfoFromRelease(
  release: GitHubReleaseResponse | null,
  options?: { allowPrerelease?: boolean; checksumMap?: Record<string, string> }
): VersionInfoDTO {
  const envLatest = (process.env.APP_LATEST_VERSION || '0.1.6').trim().replace(/^v/i, '');
  const minSupportedVersion = (process.env.APP_MIN_SUPPORTED_VERSION || '').trim() || null;
  const forceUpdate = process.env.APP_FORCE_UPDATE === 'true' && Boolean(minSupportedVersion);
  const fallbackReleasesUrl = (process.env.APP_RELEASES_URL || '').trim() || DEFAULT_RELEASES_URL;

  const usableRelease =
    release &&
    !release.draft &&
    (options?.allowPrerelease || !release.prerelease) &&
    release.tag_name
      ? release
      : null;

  const latestVersion = usableRelease?.tag_name
    ? usableRelease.tag_name.trim().replace(/^v/i, '')
    : envLatest;
  const releasesUrl = usableRelease?.html_url || fallbackReleasesUrl;
  const assets = usableRelease
    ? resolveReleaseAssets(usableRelease.assets, options?.checksumMap || {})
    : {};

  return {
    latestVersion,
    minSupportedVersion,
    forceUpdate,
    releasesUrl,
    releaseNotes: usableRelease?.body || '',
    publishedAt: usableRelease?.published_at || null,
    androidVersionCode: computeAndroidVersionCode(latestVersion),
    downloadUrls: {
      android: assets.android?.url || releasesUrl,
      windows: assets.windows?.url || releasesUrl,
      macos: assets.macos?.url || releasesUrl,
      linux: assets.linuxAppImage?.url || assets.linuxDeb?.url || releasesUrl,
    },
    assets,
  };
}

async function fetchChecksumMap(assets: GitHubAsset[] = []): Promise<Record<string, string>> {
  const sumsAsset = assets.find((a) => a.name === 'SHA256SUMS.txt');
  if (!sumsAsset?.browser_download_url || !isApprovedUpdateUrl(sumsAsset.browser_download_url)) {
    return {};
  }
  try {
    const resp = await fetch(sumsAsset.browser_download_url, {
      headers: { 'User-Agent': 'cadence-api-updater' },
      signal: AbortSignal.timeout(5_000),
    });
    if (!resp.ok) return {};
    const text = await resp.text();
    return parseSha256Sums(text);
  } catch {
    return {};
  }
}

export async function getLatestVersionInfo(opts?: {
  bypassCache?: boolean;
  channel?: 'stable' | 'test';
  testToken?: string | null;
}): Promise<VersionInfoDTO> {
  const channel = opts?.channel === 'test' ? 'test' : 'stable';
  const now = Date.now();

  if (channel === 'test') {
    const testManifestUrl = (process.env.APP_TEST_CHANNEL_URL || '').trim();
    const requiredToken = (process.env.UPDATE_TEST_CHANNEL_TOKEN || '').trim();
    // Gate isolated test channel behind token when configured; never advertise test builds to production.
    if (
      !testManifestUrl ||
      !isApprovedUpdateUrl(testManifestUrl) ||
      (requiredToken && opts?.testToken !== requiredToken)
    ) {
      return getLatestVersionInfo({ bypassCache: opts?.bypassCache, channel: 'stable' });
    }
    if (!opts?.bypassCache && cachedTestRelease && now - cachedTestRelease.fetchedAt < CACHE_TTL_MS) {
      return cachedTestRelease.data;
    }
    try {
      const resp = await fetch(testManifestUrl, {
        headers: { Accept: 'application/json', 'User-Agent': 'cadence-api-updater-test' },
        signal: AbortSignal.timeout(6_000),
      });
      if (resp.ok) {
        const data = (await resp.json()) as VersionInfoDTO;
        cachedTestRelease = { data, fetchedAt: now };
        return data;
      }
    } catch {
      if (cachedTestRelease) return cachedTestRelease.data;
    }
    return getLatestVersionInfo({ bypassCache: opts?.bypassCache, channel: 'stable' });
  }

  if (!opts?.bypassCache && cachedRelease && now - cachedRelease.fetchedAt < CACHE_TTL_MS) {
    return cachedRelease.data;
  }

  let release: GitHubReleaseResponse | null = null;
  let checksumMap: Record<string, string> = {};
  try {
    const resp = await fetch(
      'https://api.github.com/repos/adityasinhaa01/cadence-ai/releases/latest',
      {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'cadence-api-updater',
        },
        signal: AbortSignal.timeout(6_000),
      }
    );
    if (resp.ok) {
      release = (await resp.json()) as GitHubReleaseResponse;
      if (release && !release.draft && !release.prerelease) {
        checksumMap = await fetchChecksumMap(release.assets);
      }
    }
  } catch {
    if (cachedRelease) return cachedRelease.data;
  }

  const info = buildVersionInfoFromRelease(release, { checksumMap });
  cachedRelease = { data: info, fetchedAt: now };
  return info;
}
