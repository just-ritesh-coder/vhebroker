package com.veerhanumanexpress.tbms;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.MessageDigest;
import java.security.PublicKey;
import java.security.Signature;
import java.security.Security;
import java.util.Base64;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {
    private static final String APK_NAME = "vhe-update.apk";
    public static final String DEFAULT_METADATA_URL = "https://github.com/just-ritesh-coder/vhebroker-releases/releases/latest/download/android-latest.json";
    private static final String METADATA_SIGNATURE_FIELD = "signature";
    // Raw 32-byte Ed25519 public key. The private signing key is never stored in the APK/repository.
    private static final String METADATA_PUBLIC_KEY = "MV1+Oby1e6B4Cia8FOavKVxNlmi00rpVFvw9o6vxV04=";
    private static final String[] TRUSTED_HOSTS = {
        "github.com", "githubusercontent.com", "objects.githubusercontent.com", "release-assets.githubusercontent.com"
    };
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private volatile boolean cancelled;

    @PluginMethod
    public void getInstalledVersion(PluginCall call) {
        JSObject result = installedVersion();
        call.resolve(result);
    }

    @PluginMethod
    public void checkForUpdate(PluginCall call) {
        String metadataUrl = call.getString("metadataUrl", DEFAULT_METADATA_URL);
        executor.execute(() -> {
            try {
                JSONObject metadata = fetchMetadata(metadataUrl);
                validateMetadata(metadata);
                JSObject installed = installedVersion();
                long installedCode = installed.getLong("versionCode");
                long remoteCode = metadata.getLong("versionCode");
                JSObject result = new JSObject();
                result.put("available", remoteCode > installedCode);
                result.put("installedVersionName", installed.getString("versionName"));
                result.put("installedVersionCode", installedCode);
                result.put("versionName", metadata.getString("versionName"));
                result.put("versionCode", remoteCode);
                result.put("apkUrl", metadata.getString("apkUrl"));
                result.put("sha256", metadata.getString("sha256"));
                result.put("size", metadata.getLong("size"));
                result.put("releaseNotes", metadata.optString("releaseNotes", ""));
                result.put("mandatory", metadata.optBoolean("mandatory", false));
                call.resolve(result);
            } catch (Exception error) {
                call.reject(safeMessage(error));
            }
        });
    }

    @PluginMethod
    public void downloadApk(PluginCall call) {
        String apkUrl = call.getString("apkUrl");
        String expectedSha256 = call.getString("sha256");
        long expectedSize = call.getLong("size", -1L);
        long expectedVersionCode = call.getLong("versionCode", -1L);
        cancelled = false;
        executor.execute(() -> {
            File temporary = new File(getContext().getCacheDir(), APK_NAME + ".part");
            File output = new File(getContext().getCacheDir(), APK_NAME);
            try {
                download(apkUrl, expectedSize, temporary);
                verifyApk(temporary, expectedSha256, expectedSize, expectedVersionCode);
                if (output.exists() && !output.delete()) throw new IOException("Could not replace previous APK.");
                if (!temporary.renameTo(output)) throw new IOException("Could not finalize APK download.");
                JSObject result = new JSObject();
                result.put("path", output.getAbsolutePath());
                result.put("sha256", sha256(output));
                call.resolve(result);
            } catch (Exception error) {
                temporary.delete();
                output.delete();
                call.reject(safeMessage(error));
            }
        });
    }

    @PluginMethod
    public void cancelDownload(PluginCall call) {
        cancelled = true;
        call.resolve();
    }

    @PluginMethod
    public void verifyDownloadedApk(PluginCall call) {
        String path = call.getString("path");
        try {
            verifyApk(new File(path), call.getString("sha256"), call.getLong("size", -1L), call.getLong("versionCode", -1L));
            call.resolve(new JSObject().put("valid", true));
        } catch (Exception error) {
            call.reject(safeMessage(error));
        }
    }

    @PluginMethod
    public void canInstallPackages(PluginCall call) {
        boolean allowed = Build.VERSION.SDK_INT < 26 || getContext().getPackageManager().canRequestPackageInstalls();
        call.resolve(new JSObject().put("allowed", allowed));
    }

    @PluginMethod
    public void openInstallPermissionSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT < 26) { call.resolve(); return; }
        Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
            Uri.parse("package:" + getContext().getPackageName()));
        getActivity().startActivity(intent);
        call.resolve();
    }

    @PluginMethod
    public void installApk(PluginCall call) {
        try {
            File apk = new File(call.getString("path"));
            if (!apk.isFile() || !apk.getCanonicalFile().getParentFile().equals(getContext().getCacheDir().getCanonicalFile())) {
                throw new SecurityException("APK path is outside the updater cache.");
            }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", apk);
            Intent intent = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(intent);
            call.resolve();
        } catch (Exception error) {
            call.reject(safeMessage(error));
        }
    }

    private JSONObject fetchMetadata(String metadataUrl) throws Exception {
        HttpURLConnection connection = openTrustedConnection(metadataUrl);
        try (InputStream input = connection.getInputStream()) {
            if (connection.getResponseCode() != 200) throw new IOException("Update metadata request failed.");
            java.io.ByteArrayOutputStream buffer = new java.io.ByteArrayOutputStream();
            byte[] chunk = new byte[4096]; int read;
            while ((read = input.read(chunk)) != -1) { buffer.write(chunk, 0, read); if (buffer.size() > 64 * 1024) throw new IOException("Update metadata is too large."); }
            byte[] bytes = buffer.toByteArray();
            return new JSONObject(new String(bytes, StandardCharsets.UTF_8));
        } finally { connection.disconnect(); }
    }

    private HttpURLConnection openTrustedConnection(String rawUrl) throws Exception {
        URL url = new URL(rawUrl);
        for (int redirects = 0; redirects < 4; redirects++) {
            if (!"https".equalsIgnoreCase(url.getProtocol()) || !trustedHost(url.getHost())) throw new SecurityException("Untrusted update URL.");
            HttpURLConnection connection = (HttpURLConnection) url.openConnection();
            connection.setConnectTimeout(10000); connection.setReadTimeout(30000); connection.setInstanceFollowRedirects(false);
            connection.setRequestProperty("Accept", "application/json, application/vnd.android.package-archive");
            int status = connection.getResponseCode();
            if (status / 100 != 3) return connection;
            String location = connection.getHeaderField("Location"); connection.disconnect();
            if (location == null) throw new IOException("Invalid update redirect.");
            url = new URL(url, location);
        }
        throw new IOException("Too many update redirects.");
    }

    private void download(String rawUrl, long expectedSize, File target) throws Exception {
        HttpURLConnection connection = openTrustedConnection(rawUrl);
        long received = 0;
        try (InputStream input = new BufferedInputStream(connection.getInputStream()); FileOutputStream output = new FileOutputStream(target)) {
            if (connection.getResponseCode() != 200) throw new IOException("APK download failed.");
            byte[] buffer = new byte[8192]; int read;
            while ((read = input.read(buffer)) != -1) {
                if (cancelled) throw new IOException("APK download cancelled.");
                received += read; if (expectedSize > 0 && received > expectedSize) throw new IOException("APK exceeds expected size.");
                output.write(buffer, 0, read);
                notifyListeners("downloadProgress", new JSObject().put("received", received).put("total", expectedSize));
            }
            if (expectedSize > 0 && received != expectedSize) throw new IOException("APK size mismatch.");
        } finally { connection.disconnect(); }
    }

    private void validateMetadata(JSONObject metadata) throws Exception {
        String versionName = metadata.optString("versionName", "").trim();
        long versionCode = metadata.optLong("versionCode", -1L);
        String apkUrl = metadata.optString("apkUrl", "");
        String hash = metadata.optString("sha256", "").toLowerCase(Locale.US);
        long size = metadata.optLong("size", -1L);
        if (!versionName.matches("[0-9]+\\.[0-9]+\\.[0-9]+(?:[-+][A-Za-z0-9.-]+)?") || versionCode <= 0 || size <= 0 || !hash.matches("[0-9a-f]{64}")) throw new JSONException("Invalid update metadata.");
        URL url = new URL(apkUrl); if (!"https".equalsIgnoreCase(url.getProtocol()) || !trustedHost(url.getHost())) throw new SecurityException("Untrusted APK URL.");
        String signature = metadata.optString(METADATA_SIGNATURE_FIELD, "");
        if (signature.isEmpty() || !verifySignature(canonicalMetadata(metadata), signature)) throw new SecurityException("Invalid update metadata signature.");
    }

    private String canonicalMetadata(JSONObject metadata) {
        return metadata.optString("versionName") + "\n" + metadata.optLong("versionCode") + "\n" + metadata.optString("apkUrl") + "\n" + metadata.optString("sha256").toLowerCase(Locale.US) + "\n" + metadata.optLong("size") + "\n" + metadata.optString("releaseNotes", "") + "\n" + metadata.optBoolean("mandatory", false);
    }

    private boolean verifySignature(String payload, String encoded) throws Exception {
        byte[] raw = Base64.getDecoder().decode(METADATA_PUBLIC_KEY);
        byte[] x509 = new byte[12 + raw.length];
        byte[] prefix = new byte[] {0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00};
        System.arraycopy(prefix, 0, x509, 0, prefix.length); System.arraycopy(raw, 0, x509, prefix.length, raw.length);
        java.security.spec.X509EncodedKeySpec keySpec = new java.security.spec.X509EncodedKeySpec(x509);
        byte[] signature = Base64.getDecoder().decode(encoded);
        try {
            PublicKey key = KeyFactory.getInstance("Ed25519").generatePublic(keySpec);
            Signature verifier = Signature.getInstance("Ed25519"); verifier.initVerify(key); verifier.update(payload.getBytes(StandardCharsets.UTF_8));
            return verifier.verify(signature);
        } catch (java.security.GeneralSecurityException nativeUnavailable) {
            if (Security.getProvider("BC") == null) Security.addProvider(new org.bouncycastle.jce.provider.BouncyCastleProvider());
            PublicKey key = KeyFactory.getInstance("Ed25519", "BC").generatePublic(keySpec);
            Signature verifier = Signature.getInstance("Ed25519", "BC"); verifier.initVerify(key); verifier.update(payload.getBytes(StandardCharsets.UTF_8));
            return verifier.verify(signature);
        }
    }

    private void verifyApk(File apk, String expectedHash, long expectedSize, long expectedVersionCode) throws Exception {
        if (!apk.isFile()) throw new IOException("APK file is missing.");
        if (expectedSize > 0 && apk.length() != expectedSize) throw new IOException("APK size mismatch.");
        if (!sha256(apk).equalsIgnoreCase(expectedHash)) throw new SecurityException("APK checksum mismatch.");
        PackageManager manager = getContext().getPackageManager();
        PackageInfo info = manager.getPackageArchiveInfo(apk.getAbsolutePath(), Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES);
        if (info == null || !getContext().getPackageName().equals(info.packageName)) throw new SecurityException("APK application ID mismatch.");
        long code = Build.VERSION.SDK_INT >= 28 ? info.getLongVersionCode() : info.versionCode;
        if (code <= installedVersion().getLong("versionCode") || (expectedVersionCode > 0 && code != expectedVersionCode)) throw new SecurityException("APK version is not an upgrade.");
        if (!sameSigningCertificate(info)) throw new SecurityException("APK signing certificate mismatch.");
    }

    private boolean sameSigningCertificate(PackageInfo candidate) throws Exception {
        PackageInfo installed = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES);
        android.content.pm.Signature[] candidateCerts = Build.VERSION.SDK_INT >= 28
            ? candidate.signingInfo.getApkContentsSigners() : candidate.signatures;
        android.content.pm.Signature[] installedCerts = Build.VERSION.SDK_INT >= 28
            ? installed.signingInfo.getApkContentsSigners() : installed.signatures;
        if (candidateCerts == null || installedCerts == null || candidateCerts.length == 0 || installedCerts.length == 0) return false;
        return MessageDigest.isEqual(candidateCerts[0].toByteArray(), installedCerts[0].toByteArray());
    }

    private JSObject installedVersion() {
        try {
            PackageInfo info = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            return new JSObject().put("versionName", info.versionName).put("versionCode", Build.VERSION.SDK_INT >= 28 ? info.getLongVersionCode() : info.versionCode);
        } catch (Exception error) { throw new IllegalStateException("Could not read installed app version."); }
    }

    private String sha256(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256"); byte[] buffer = new byte[8192]; int read;
        try (FileInputStream input = new FileInputStream(file)) { while ((read = input.read(buffer)) != -1) digest.update(buffer, 0, read); }
        StringBuilder result = new StringBuilder(); for (byte value : digest.digest()) result.append(String.format(Locale.US, "%02x", value)); return result.toString();
    }

    private boolean trustedHost(String host) { for (String trusted : TRUSTED_HOSTS) if (host.equals(trusted) || host.endsWith("." + trusted)) return true; return false; }
    private String safeMessage(Exception error) { return error.getMessage() == null ? "Update operation failed." : error.getMessage(); }
}
