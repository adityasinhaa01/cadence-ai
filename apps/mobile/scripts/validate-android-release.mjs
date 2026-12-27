import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mobileDir = path.resolve(__dirname, '..');

const appId = 'com.cadence.app';
const versionName = (process.env.CADENCE_VERSION_NAME || process.env.APP_VERSION || '').trim();
const versionCodeRaw = (process.env.CADENCE_VERSION_CODE || process.env.ANDROID_VERSION_CODE || '').trim();
const requireSigning = process.env.CADENCE_REQUIRE_RELEASE_SIGNING === '1';

const buildGradlePath = path.resolve(mobileDir, 'android/app/build.gradle');
const capConfigPath = path.resolve(mobileDir, 'capacitor.config.ts');

const gradleText = fs.readFileSync(buildGradlePath, 'utf8');
const capText = fs.readFileSync(capConfigPath, 'utf8');

if (!gradleText.includes(`applicationId "${appId}"`)) {
  console.error(`ERROR: Expected applicationId "${appId}" in ${buildGradlePath}`);
  process.exit(1);
}
if (!capText.includes(`appId: '${appId}'`)) {
  console.error(`ERROR: Expected appId '${appId}' in ${capConfigPath}`);
  process.exit(1);
}

if (versionName && !/^\d+\.\d+\.\d+(-[a-zA-Z0-9.-]+)?$/.test(versionName)) {
  console.error(`ERROR: Invalid semver CADENCE_VERSION_NAME="${versionName}"`);
  process.exit(1);
}

if (versionCodeRaw) {
  const code = Number(versionCodeRaw);
  const minCode = Number(process.env.CADENCE_MIN_VERSION_CODE || '1');
  if (!Number.isInteger(code) || code < minCode) {
    console.error(`ERROR: CADENCE_VERSION_CODE must be an integer >= ${minCode}, got "${versionCodeRaw}"`);
    process.exit(1);
  }
}

if (requireSigning) {
  const ksPath = (process.env.CADENCE_KEYSTORE_PATH || '').trim();
  const ksPass = (process.env.CADENCE_KEYSTORE_PASSWORD || '').trim();
  const keyAlias = (process.env.CADENCE_KEY_ALIAS || '').trim();
  const keyPass = (process.env.CADENCE_KEY_PASSWORD || '').trim();
  if (!ksPath || !fs.existsSync(ksPath) || !ksPass || !keyAlias || !keyPass) {
    console.error(
      'ERROR: Release signing requires CADENCE_KEYSTORE_PATH (existing file), CADENCE_KEYSTORE_PASSWORD, CADENCE_KEY_ALIAS, and CADENCE_KEY_PASSWORD.'
    );
    process.exit(1);
  }

  const googleServicesPath = path.resolve(
    mobileDir,
    'android/app/google-services.json'
  );
  if (!fs.existsSync(googleServicesPath)) {
    console.error(`ERROR: Missing Firebase Android config at ${googleServicesPath}`);
    process.exit(1);
  }
  const gs = JSON.parse(fs.readFileSync(googleServicesPath, 'utf8'));
  const pkgs = (gs.client || []).map((c) => c.client_info?.android_client_info?.package_name);
  if (!pkgs.includes(appId)) {
    console.error(`ERROR: google-services.json does not contain package ${appId}`);
    process.exit(1);
  }
}

console.log(
  `[Android Release Check OK] appId=${appId} versionName=${versionName || '(default)'} versionCode=${versionCodeRaw || '(default)'} signing=${requireSigning ? 'enforced' : 'optional'}`
);
