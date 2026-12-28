package com.cadence.app;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "CadenceUpdater")
public class CadenceUpdaterPlugin extends Plugin {
    private static final String UPDATE_DIR_NAME = "updates";
    private static final String UPDATE_APK_NAME = "cadence-update.apk";
    private static final String PREFS_NAME = "cadence_updater_prefs";
    private static final String KEY_EXPECTED_SHA256 = "expected_sha256";
    private static final String KEY_EXPECTED_VERSION_CODE = "expected_version_code";
    private static final String KEY_DOWNLOADED_AT = "downloaded_at";
    private static final String KEY_AWAITING_PERMISSION = "awaiting_install_permission";
    private static final long MAX_CACHED_APK_AGE_MS = 24L * 60L * 60L * 1000L; // 24 hours
    private static final int MAX_REDIRECTS = 5;
    private static final int CONNECT_TIMEOUT_MS = 15000;
    private static final int READ_TIMEOUT_MS = 30000;
    private static final String ALLOWED_GITHUB_PATH_PREFIX = "/adityasinhaa01/cadence-ai/releases/";

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean cancelRequested = new AtomicBoolean(false);
    private final AtomicBoolean downloading = new AtomicBoolean(false);

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        SharedPreferences prefs = getPrefs();
        if (prefs.getBoolean(KEY_AWAITING_PERMISSION, false) && canInstallPackages()) {
            prefs.edit().putBoolean(KEY_AWAITING_PERMISSION, false).apply();
            JSObject data = new JSObject();
            data.put("permissionGranted", true);
            notifyListeners("installPermissionResumed", data);
        }
    }

    @PluginMethod
    public void getInstalledInfo(PluginCall call) {
        try {
            Context ctx = getContext();
            PackageManager pm = ctx.getPackageManager();
            PackageInfo info = getPackageInfoCompat(pm, ctx.getPackageName(), false);
            long versionCode = getVersionCodeCompat(info);
            JSObject ret = new JSObject();
            ret.put("packageName", ctx.getPackageName());
            ret.put("versionName", info.versionName != null ? info.versionName : "0.0.0");
            ret.put("versionCode", versionCode);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to read installed app info: " + e.getMessage());
        }
    }

    @PluginMethod
    public void canRequestPackageInstalls(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("allowed", canInstallPackages());
        call.resolve(ret);
    }

    @PluginMethod
    public void openInstallPermissionSettings(PluginCall call) {
        try {
            getPrefs().edit().putBoolean(KEY_AWAITING_PERMISSION, true).apply();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Intent intent = new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getContext().getPackageName())
                );
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
            }
            JSObject ret = new JSObject();
            ret.put("opened", true);
            call.resolve(ret);
        } catch (Exception e) {
            getPrefs().edit().putBoolean(KEY_AWAITING_PERMISSION, false).apply();
            call.reject("Could not open install permission settings: " + e.getMessage());
        }
    }

    @PluginMethod
    public void cancelDownload(PluginCall call) {
        cancelRequested.set(true);
        JSObject ret = new JSObject();
        ret.put("cancelled", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void installCachedApk(PluginCall call) {
        File apkFile = getUpdateApkFile();
        SharedPreferences prefs = getPrefs();
        String expectedSha256 = prefs.getString(KEY_EXPECTED_SHA256, null);
        long minVersionCode = prefs.getLong(KEY_EXPECTED_VERSION_CODE, 0L);
        long downloadedAt = prefs.getLong(KEY_DOWNLOADED_AT, 0L);

        if (!apkFile.exists() || apkFile.length() == 0) {
            clearCachedUpdateState(apkFile);
            call.reject("No downloaded update APK found. Please download the update again.");
            return;
        }
        if (downloadedAt <= 0 || System.currentTimeMillis() - downloadedAt > MAX_CACHED_APK_AGE_MS) {
            clearCachedUpdateState(apkFile);
            call.reject("Cached update expired. Please download the update again.");
            return;
        }
        if (!isValidSha256Hex(expectedSha256)) {
            clearCachedUpdateState(apkFile);
            call.reject("Missing trusted integrity metadata for cached APK. Please download again.");
            return;
        }
        if (!canInstallPackages()) {
            JSObject ret = new JSObject();
            ret.put("status", "permission_required");
            call.resolve(ret);
            return;
        }

        try {
            long verifiedVersionCode = validateApkSecurity(
                apkFile,
                expectedSha256,
                getContext().getPackageName(),
                minVersionCode
            );
            prefs.edit().putBoolean(KEY_AWAITING_PERMISSION, false).apply();
            emitProgress("installing", 100, apkFile.length(), apkFile.length(), "Opening Android installer...");
            launchPackageInstaller(apkFile);
            JSObject ret = new JSObject();
            ret.put("status", "installing");
            ret.put("versionCode", verifiedVersionCode);
            call.resolve(ret);
        } catch (Exception e) {
            clearCachedUpdateState(apkFile);
            call.reject(e.getMessage() != null ? e.getMessage() : "Cached update failed security validation.");
        }
    }

    @PluginMethod
    public void downloadAndInstallApk(PluginCall call) {
        String urlStr = call.getString("url", "").trim();
        String expectedSha256 = call.getString("expectedSha256");
        String expectedPackage = call.getString("expectedPackageName", getContext().getPackageName());
        long minVersionCode = call.getInt("minVersionCode", 0);

        // Fail closed: require approved HTTPS distribution URL and valid SHA-256 checksum.
        try {
            assertApprovedDistributionUrl(urlStr);
        } catch (SecurityException se) {
            call.reject(se.getMessage());
            return;
        }

        if (!isValidSha256Hex(expectedSha256)) {
            call.reject("Update metadata is missing a valid SHA-256 checksum. Installation blocked for security.");
            return;
        }

        if (!getContext().getPackageName().equals(expectedPackage)) {
            call.reject("Package identity mismatch in update request.");
            return;
        }

        if (!downloading.compareAndSet(false, true)) {
            call.reject("An update download is already in progress.");
            return;
        }

        cancelRequested.set(false);
        executor.execute(() -> {
            File apkFile = getUpdateApkFile();
            HttpURLConnection conn = null;
            try {
                clearCachedUpdateState(apkFile);
                cleanUpdatesDir(apkFile.getParentFile());

                emitProgress("downloading", 0, 0, -1, "Connecting to release server...");
                conn = openHttpsConnectionWithRedirects(urlStr);
                int status = conn.getResponseCode();
                if (status < 200 || status >= 300) {
                    throw new IllegalStateException("Download failed with HTTP " + status);
                }

                long totalBytes = conn.getContentLengthLong();
                long downloaded = 0;
                int lastPercent = -1;

                try (InputStream in = new BufferedInputStream(conn.getInputStream());
                     FileOutputStream out = new FileOutputStream(apkFile)) {
                    byte[] buffer = new byte[16 * 1024];
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        if (cancelRequested.get()) {
                            clearCachedUpdateState(apkFile);
                            emitProgress("cancelled", 0, downloaded, totalBytes, "Download cancelled.");
                            JSObject ret = new JSObject();
                            ret.put("status", "cancelled");
                            call.resolve(ret);
                            return;
                        }
                        out.write(buffer, 0, read);
                        downloaded += read;
                        if (totalBytes > 0) {
                            int pct = (int) Math.min(100, (downloaded * 100L) / totalBytes);
                            if (pct != lastPercent) {
                                lastPercent = pct;
                                emitProgress("downloading", pct, downloaded, totalBytes, "Downloading update...");
                            }
                        } else if (downloaded % (256 * 1024) == 0) {
                            emitProgress("downloading", 0, downloaded, -1, "Downloading update...");
                        }
                    }
                    out.flush();
                }

                emitProgress("verifying", 100, downloaded, totalBytes, "Verifying checksum and signing certificate...");

                long archiveVersionCode = validateApkSecurity(
                    apkFile,
                    expectedSha256,
                    expectedPackage,
                    minVersionCode
                );

                // Persist verified metadata so installCachedApk() can revalidate before install.
                getPrefs().edit()
                    .putString(KEY_EXPECTED_SHA256, expectedSha256.trim().toLowerCase(Locale.ROOT))
                    .putLong(KEY_EXPECTED_VERSION_CODE, archiveVersionCode)
                    .putLong(KEY_DOWNLOADED_AT, System.currentTimeMillis())
                    .apply();

                if (!canInstallPackages()) {
                    emitProgress(
                        "permission_required",
                        100,
                        downloaded,
                        totalBytes,
                        "Allow Cadence to install unknown apps to continue."
                    );
                    JSObject ret = new JSObject();
                    ret.put("status", "permission_required");
                    ret.put("versionCode", archiveVersionCode);
                    call.resolve(ret);
                    return;
                }

                emitProgress("installing", 100, downloaded, totalBytes, "Opening Android installer...");
                launchPackageInstaller(apkFile);

                JSObject ret = new JSObject();
                ret.put("status", "installing");
                ret.put("versionCode", archiveVersionCode);
                call.resolve(ret);
            } catch (Exception e) {
                clearCachedUpdateState(apkFile);
                call.reject(e.getMessage() != null ? e.getMessage() : "Update failed.");
            } finally {
                if (conn != null) conn.disconnect();
                downloading.set(false);
            }
        });
    }

    /**
     * Full fail-closed APK verification:
     * 1. SHA-256 checksum matches trusted metadata.
     * 2. Valid APK archive with matching package name.
     * 3. Strictly higher versionCode than installed app (blocks downgrades/same-version).
     * 4. Signing certificate SHA-256 matches the installed app's signing certificate.
     */
    private long validateApkSecurity(
        File apkFile,
        String expectedSha256,
        String expectedPackage,
        long minVersionCode
    ) throws Exception {
        String actualSha = computeSha256(apkFile);
        if (!actualSha.equalsIgnoreCase(expectedSha256.trim())) {
            throw new SecurityException("Update checksum verification failed. File rejected.");
        }

        Context ctx = getContext();
        PackageManager pm = ctx.getPackageManager();
        PackageInfo installedInfo = getPackageInfoCompat(pm, ctx.getPackageName(), true);
        long installedVersionCode = getVersionCodeCompat(installedInfo);

        PackageInfo archiveInfo = getPackageArchiveInfoCompat(pm, apkFile.getAbsolutePath(), true);
        if (archiveInfo == null) {
            throw new IllegalStateException("Downloaded file is not a valid Android APK.");
        }
        if (!expectedPackage.equals(archiveInfo.packageName)) {
            throw new SecurityException(
                "Package mismatch: expected " + expectedPackage + " but got " + archiveInfo.packageName
            );
        }

        long archiveVersionCode = getVersionCodeCompat(archiveInfo);
        if (archiveVersionCode <= installedVersionCode) {
            throw new SecurityException(
                "Downgrade or identical version blocked (installed " + installedVersionCode
                    + ", update " + archiveVersionCode + ")."
            );
        }
        if (minVersionCode > 0 && archiveVersionCode < minVersionCode) {
            throw new SecurityException(
                "Update versionCode " + archiveVersionCode + " is older than required " + minVersionCode
            );
        }

        Set<String> installedCerts = extractCertSha256Set(installedInfo);
        Set<String> archiveCerts = extractCertSha256Set(archiveInfo);
        if (installedCerts.isEmpty() || archiveCerts.isEmpty()) {
            throw new SecurityException("Could not verify APK signing certificate. Installation blocked.");
        }
        boolean matched = false;
        for (String cert : archiveCerts) {
            if (installedCerts.contains(cert)) {
                matched = true;
                break;
            }
        }
        if (!matched) {
            throw new SecurityException("APK signing certificate does not match the installed Cadence app.");
        }

        return archiveVersionCode;
    }

    private Set<String> extractCertSha256Set(PackageInfo info) throws Exception {
        Set<String> result = new HashSet<>();
        Signature[] signatures = null;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            SigningInfo signingInfo = info.signingInfo;
            if (signingInfo != null) {
                signatures = signingInfo.hasMultipleSigners()
                    ? signingInfo.getApkContentsSigners()
                    : signingInfo.getSigningCertificateHistory();
            }
        } else {
            //noinspection deprecation
            signatures = info.signatures;
        }
        if (signatures == null) return result;
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        for (Signature sig : signatures) {
            if (sig == null) continue;
            byte[] digest = md.digest(sig.toByteArray());
            md.reset();
            result.add(toHex(digest));
        }
        return result;
    }

    private void assertApprovedDistributionUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.trim().isEmpty()) {
            throw new SecurityException("Empty update URL blocked.");
        }
        Uri uri = Uri.parse(rawUrl.trim());
        String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase(Locale.ROOT) : "";
        String host = uri.getHost() != null ? uri.getHost().toLowerCase(Locale.ROOT) : "";
        String path = uri.getPath() != null ? uri.getPath() : "";

        if (!"https".equals(scheme)) {
            throw new SecurityException("Only HTTPS update URLs are allowed.");
        }
        if ("github.com".equals(host)) {
            if (!path.startsWith(ALLOWED_GITHUB_PATH_PREFIX)) {
                throw new SecurityException("GitHub URL outside approved release path blocked.");
            }
            return;
        }
        if ("objects.githubusercontent.com".equals(host)
            || "release-assets.githubusercontent.com".equals(host)) {
            return;
        }
        throw new SecurityException("Unapproved update host blocked: " + host);
    }

    private boolean isValidSha256Hex(String value) {
        if (value == null) return false;
        String clean = value.trim();
        if (clean.length() != 64) return false;
        for (int i = 0; i < clean.length(); i++) {
            char c = clean.charAt(i);
            boolean ok = (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');
            if (!ok) return false;
        }
        return true;
    }

    private boolean canInstallPackages() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return true;
        return getContext().getPackageManager().canRequestPackageInstalls();
    }

    private SharedPreferences getPrefs() {
        return getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    private File getUpdateApkFile() {
        File dir = new File(getContext().getCacheDir(), UPDATE_DIR_NAME);
        if (!dir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            dir.mkdirs();
        }
        return new File(dir, UPDATE_APK_NAME);
    }

    private void clearCachedUpdateState(File apkFile) {
        safeDelete(apkFile);
        getPrefs().edit()
            .remove(KEY_EXPECTED_SHA256)
            .remove(KEY_EXPECTED_VERSION_CODE)
            .remove(KEY_DOWNLOADED_AT)
            .remove(KEY_AWAITING_PERMISSION)
            .apply();
    }

    private void cleanUpdatesDir(File dir) {
        if (dir == null || !dir.exists()) return;
        File[] files = dir.listFiles();
        if (files == null) return;
        for (File f : files) {
            if (f.isFile() && f.getName().endsWith(".apk")) {
                safeDelete(f);
            }
        }
    }

    private void safeDelete(File f) {
        if (f != null && f.exists()) {
            //noinspection ResultOfMethodCallIgnored
            f.delete();
        }
    }

    private HttpURLConnection openHttpsConnectionWithRedirects(String initialUrl) throws Exception {
        String current = initialUrl;
        for (int i = 0; i <= MAX_REDIRECTS; i++) {
            assertApprovedDistributionUrl(current);
            URL url = new URL(current);
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
            conn.setReadTimeout(READ_TIMEOUT_MS);
            conn.setRequestProperty("User-Agent", "Cadence-Android-Updater");
            int code = conn.getResponseCode();
            if (code == HttpURLConnection.HTTP_MOVED_PERM
                || code == HttpURLConnection.HTTP_MOVED_TEMP
                || code == HttpURLConnection.HTTP_SEE_OTHER
                || code == 307
                || code == 308) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                if (location == null || location.isEmpty()) {
                    throw new IllegalStateException("Redirect missing Location header.");
                }
                current = new URL(url, location).toString();
                continue;
            }
            return conn;
        }
        throw new IllegalStateException("Too many redirects while downloading update.");
    }

    private String computeSha256(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (FileInputStream fis = new FileInputStream(file)) {
            byte[] buf = new byte[16 * 1024];
            int n;
            while ((n = fis.read(buf)) != -1) {
                digest.update(buf, 0, n);
            }
        }
        return toHex(digest.digest());
    }

    private String toHex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) {
            sb.append(String.format(Locale.ROOT, "%02x", b));
        }
        return sb.toString();
    }

    private void launchPackageInstaller(File apkFile) {
        Context ctx = getContext();
        Uri contentUri = FileProvider.getUriForFile(
            ctx,
            ctx.getPackageName() + ".fileprovider",
            apkFile
        );
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(contentUri, "application/vnd.android.package-archive");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        ctx.startActivity(intent);
    }

    private void emitProgress(String phase, int progress, long downloaded, long total, String message) {
        JSObject data = new JSObject();
        data.put("phase", phase);
        data.put("progress", progress);
        data.put("bytesDownloaded", downloaded);
        data.put("totalBytes", total);
        data.put("message", message);
        notifyListeners("updateProgress", data);
    }

    private long getVersionCodeCompat(PackageInfo info) {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
            ? info.getLongVersionCode()
            : info.versionCode;
    }

    @SuppressWarnings("deprecation")
    private PackageInfo getPackageInfoCompat(
        PackageManager pm,
        String pkg,
        boolean includeSignatures
    ) throws PackageManager.NameNotFoundException {
        int flags = includeSignatures
            ? (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? PackageManager.GET_SIGNING_CERTIFICATES
                : PackageManager.GET_SIGNATURES)
            : 0;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return pm.getPackageInfo(pkg, PackageManager.PackageInfoFlags.of(flags));
        }
        return pm.getPackageInfo(pkg, flags);
    }

    @SuppressWarnings("deprecation")
    private PackageInfo getPackageArchiveInfoCompat(
        PackageManager pm,
        String path,
        boolean includeSignatures
    ) {
        int flags = includeSignatures
            ? (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? PackageManager.GET_SIGNING_CERTIFICATES
                : PackageManager.GET_SIGNATURES)
            : 0;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return pm.getPackageArchiveInfo(path, PackageManager.PackageInfoFlags.of(flags));
        }
        return pm.getPackageArchiveInfo(path, flags);
    }
}
