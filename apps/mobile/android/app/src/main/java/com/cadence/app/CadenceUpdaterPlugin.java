package com.cadence.app;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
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
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "CadenceUpdater")
public class CadenceUpdaterPlugin extends Plugin {
    private static final String UPDATE_DIR_NAME = "updates";
    private static final String UPDATE_APK_NAME = "cadence-update.apk";
    private static final int MAX_REDIRECTS = 5;
    private static final int CONNECT_TIMEOUT_MS = 15000;
    private static final int READ_TIMEOUT_MS = 30000;

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean cancelRequested = new AtomicBoolean(false);
    private final AtomicBoolean downloading = new AtomicBoolean(false);

    @PluginMethod
    public void getInstalledInfo(PluginCall call) {
        try {
            Context ctx = getContext();
            PackageManager pm = ctx.getPackageManager();
            PackageInfo info = getPackageInfoCompat(pm, ctx.getPackageName());
            long versionCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? info.getLongVersionCode()
                : info.versionCode;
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
        boolean allowed = canInstallPackages();
        JSObject ret = new JSObject();
        ret.put("allowed", allowed);
        call.resolve(ret);
    }

    @PluginMethod
    public void openInstallPermissionSettings(PluginCall call) {
        try {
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
        if (!apkFile.exists() || apkFile.length() == 0) {
            call.reject("No downloaded update APK found. Please download the update again.");
            return;
        }
        if (!canInstallPackages()) {
            JSObject ret = new JSObject();
            ret.put("status", "permission_required");
            call.resolve(ret);
            return;
        }
        try {
            launchPackageInstaller(apkFile);
            JSObject ret = new JSObject();
            ret.put("status", "installing");
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to launch installer: " + e.getMessage());
        }
    }

    @PluginMethod
    public void downloadAndInstallApk(PluginCall call) {
        String urlStr = call.getString("url", "").trim();
        String expectedSha256 = call.getString("expectedSha256");
        String expectedPackage = call.getString("expectedPackageName", getContext().getPackageName());
        long minVersionCode = call.getInt("minVersionCode", 0);

        if (!urlStr.startsWith("https://")) {
            call.reject("Only HTTPS update URLs are allowed.");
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
                            safeDelete(apkFile);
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

                emitProgress("verifying", 100, downloaded, totalBytes, "Verifying update integrity...");

                if (expectedSha256 != null && !expectedSha256.trim().isEmpty()) {
                    String actualSha = computeSha256(apkFile);
                    if (!actualSha.equalsIgnoreCase(expectedSha256.trim())) {
                        safeDelete(apkFile);
                        throw new SecurityException("Update checksum verification failed. Please retry.");
                    }
                }

                PackageManager pm = getContext().getPackageManager();
                PackageInfo archiveInfo = getPackageArchiveInfoCompat(pm, apkFile.getAbsolutePath());
                if (archiveInfo == null) {
                    safeDelete(apkFile);
                    throw new IllegalStateException("Downloaded file is not a valid Android APK.");
                }
                if (!expectedPackage.equals(archiveInfo.packageName)) {
                    safeDelete(apkFile);
                    throw new SecurityException(
                        "Package mismatch: expected " + expectedPackage + " but got " + archiveInfo.packageName
                    );
                }
                long archiveVersionCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    ? archiveInfo.getLongVersionCode()
                    : archiveInfo.versionCode;
                if (minVersionCode > 0 && archiveVersionCode < minVersionCode) {
                    safeDelete(apkFile);
                    throw new SecurityException(
                        "Update versionCode " + archiveVersionCode + " is older than required " + minVersionCode
                    );
                }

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
                safeDelete(apkFile);
                call.reject(e.getMessage() != null ? e.getMessage() : "Update failed.");
            } finally {
                if (conn != null) conn.disconnect();
                downloading.set(false);
            }
        });
    }

    private boolean canInstallPackages() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return true;
        return getContext().getPackageManager().canRequestPackageInstalls();
    }

    private File getUpdateApkFile() {
        File dir = new File(getContext().getCacheDir(), UPDATE_DIR_NAME);
        if (!dir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            dir.mkdirs();
        }
        return new File(dir, UPDATE_APK_NAME);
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
            if (!current.startsWith("https://")) {
                throw new SecurityException("Insecure redirect blocked.");
            }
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
        byte[] hash = digest.digest();
        StringBuilder sb = new StringBuilder(hash.length * 2);
        for (byte b : hash) {
            sb.append(String.format("%02x", b));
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

    @SuppressWarnings("deprecation")
    private PackageInfo getPackageInfoCompat(PackageManager pm, String pkg) throws PackageManager.NameNotFoundException {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return pm.getPackageInfo(pkg, PackageManager.PackageInfoFlags.of(0));
        }
        return pm.getPackageInfo(pkg, 0);
    }

    @SuppressWarnings("deprecation")
    private PackageInfo getPackageArchiveInfoCompat(PackageManager pm, String path) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return pm.getPackageArchiveInfo(path, PackageManager.PackageInfoFlags.of(0));
        }
        return pm.getPackageArchiveInfo(path, 0);
    }
}
