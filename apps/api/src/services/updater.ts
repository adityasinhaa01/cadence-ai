import type { ReleaseAssetMetaDTO, VersionInfoDTO } from '@cadence/shared';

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

let cachedRelease: { data: VersionInfoDTO; fetchedAt: number } | null = null;

function extractSha256(digest?: string | null): string | null {
  if (!digest) return null;
  const m = digest.trim().match(/^sha256:([0-9a-fA-F]{64})$/);
  return m ? m[1].toLowerCase() : null;
}

function toAssetMeta(asset?: GitHubAsset): ReleaseAssetMetaDTO | null {
  if (!asset?.name || !asset?.browser_download_url || !asset.size || asset.size <= 0) {
    return null;
  }
  if (!asset.browser_download_url.startsWith('https://')) {
    return null;
  }
  return {
    name: asset.name,
    size: asset.size,
    url: asset.browser_download_url,
    sha256: extractSha256(asset.digest),
  };
}

export function resolveReleaseAssets(assets: GitHubAsset[] = []): NonNullable<VersionInfoDTO['assets']> {
  const find = (re: RegExp) => assets.find((a) => typeof a.name === 'string' && re.test(a.name));
  return {
    android: toAssetMeta(find(/\.apk$/i)),
    windows: toAssetMeta(find(/\.exe$/i)),
    macos: toAssetMeta(find(/\.dmg$/i)),
    linuxAppImage: toAssetMeta(find(/\.AppImage$/i)),
    linuxDeb: toAssetMeta(find(/\.deb$/i)),
  };
}

export function computeAndroidVersionCode(version: string): number {
  const clean = version.trim().replace(/^v/i, '').split('-')[0];
  const [maj, min, pat] = clean.split('.').map((n) => Number(n) || 0);
  const code = maj * 10000 + min * 100 + pat;
  return code > 0 ? code : 1;
}

export function buildVersionInfoFromRelease(release: GitHubReleaseResponse | null): VersionInfoDTO {
  const envLatest = (process.env.APP_LATEST_VERSION || '0.1.6').trim().replace(/^v/i, '');
  const minSupportedVersion = (process.env.APP_MIN_SUPPORTED_VERSION || '').trim() || null;
  const forceUpdate = process.env.APP_FORCE_UPDATE === 'true' && Boolean(minSupportedVersion);
  const fallbackReleasesUrl = (process.env.APP_RELEASES_URL || '').trim() || DEFAULT_RELEASES_URL;

  const usableRelease =
    release && !release.draft && !release.prerelease && release.tag_name ? release : null;

  const latestVersion = usableRelease?.tag_name
    ? usableRelease.tag_name.trim().replace(/^v/i, '')
    : envLatest;
  const releasesUrl = usableRelease?.html_url || fallbackReleasesUrl;
  const assets = usableRelease ? resolveReleaseAssets(usableRelease.assets) : {};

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

export async function getLatestVersionInfo(opts?: { bypassCache?: boolean }): Promise<VersionInfoDTO> {
  const now = Date.now();
  if (!opts?.bypassCache && cachedRelease && now - cachedRelease.fetchedAt < CACHE_TTL_MS) {
    return cachedRelease.data;
  }

  let release: GitHubReleaseResponse | null = null;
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
    }
  } catch {
    // Serve previous cached metadata if available; never crash version endpoint.
    if (cachedRelease) return cachedRelease.data;
  }

  const info = buildVersionInfoFromRelease(release);
  cachedRelease = { data: info, fetchedAt: now };
  return info;
}

export function clearVersionCacheForTests(): void {
  cachedRelease = null;
}
