package __PACKAGE__;

import android.content.Context;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Locale;

/**
 * Fetches the signed-app update manifest and downloads the APK over HTTPS.
 * No third-party code is used; the downloaded file must match the manifest's
 * byte size and SHA-256 digest before the installer is opened.
 */
final class AppUpdate {
    static final long MAX_APK_BYTES = 100L * 1024L * 1024L;
    private static final int MAX_MANIFEST_BYTES = 64 * 1024;

    final int versionCode;
    final String versionName;
    final int minVersionCode;
    final String sha256;
    final long size;
    final String notes;
    final String downloadUrl;

    private AppUpdate(int versionCode, String versionName, int minVersionCode, String sha256, long size, String notes, String downloadUrl) {
        this.versionCode = versionCode;
        this.versionName = versionName;
        this.minVersionCode = minVersionCode;
        this.sha256 = sha256;
        this.size = size;
        this.notes = notes;
        this.downloadUrl = downloadUrl;
    }

    boolean isRequired(int currentVersionCode) {
        return currentVersionCode < minVersionCode;
    }

    interface ProgressListener {
        void onProgress(int percent);
    }

    static final class UpdateException extends Exception {
        UpdateException(String message) {
            super(message);
        }
    }

    private static HttpURLConnection open(String url, String userAgent, String accept, int connectTimeoutMs, int readTimeoutMs) throws IOException {
        URL parsed = new URL(url);
        if (!"https".equalsIgnoreCase(parsed.getProtocol())) {
            throw new IOException("HTTPS is required.");
        }
        HttpURLConnection connection = (HttpURLConnection) parsed.openConnection();
        connection.setConnectTimeout(connectTimeoutMs);
        connection.setReadTimeout(readTimeoutMs);
        connection.setUseCaches(false);
        connection.setInstanceFollowRedirects(true);
        connection.setRequestProperty("Accept", accept);
        connection.setRequestProperty("Cache-Control", "no-cache");
        connection.setRequestProperty("Pragma", "no-cache");
        if (userAgent != null && userAgent.length() > 0) {
            connection.setRequestProperty("User-Agent", userAgent);
        }
        return connection;
    }

    private static int effectivePort(URL url) {
        return url.getPort() != -1 ? url.getPort() : url.getDefaultPort();
    }

    private static String readText(InputStream input, int maxBytes) throws IOException {
        try (InputStream in = input; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[4096];
            int total = 0;
            int read;
            while ((read = in.read(buffer)) != -1) {
                total += read;
                if (total > maxBytes) throw new IOException("Manifest is too large.");
                out.write(buffer, 0, read);
            }
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    private static String cleanNotes(String raw) {
        String value = raw == null ? "" : raw.replace("\r\n", "\n").replace('\r', '\n');
        value = value.replaceAll("[\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f\\u007f]", "").trim();
        if (value.length() > 600) value = value.substring(0, 600).trim() + "…";
        return value;
    }

    private static String hex(byte[] bytes) {
        StringBuilder out = new StringBuilder(bytes.length * 2);
        for (byte value : bytes) out.append(String.format(Locale.US, "%02x", value & 0xff));
        return out.toString();
    }

    private static long parseContentLength(String header) {
        if (header == null) return -1;
        try {
            return Long.parseLong(header.trim());
        } catch (NumberFormatException error) {
            return -1;
        }
    }

    /**
     * Returns the newer manifest, or null when the installed version is current.
     * Throws UpdateException when the feed cannot be reached or fails validation.
     */
    static AppUpdate check(String manifestUrl, String expectedPackage, int currentVersionCode, String userAgent) throws UpdateException {
        String cacheBusted = manifestUrl + (manifestUrl.indexOf('?') >= 0 ? "&" : "?") + "t=" + System.currentTimeMillis();
        HttpURLConnection connection = null;
        try {
            connection = open(cacheBusted, userAgent, "application/json", 3500, 4500);
            int status = connection.getResponseCode();
            if (status != HttpURLConnection.HTTP_OK) {
                throw new UpdateException("Update check failed (HTTP " + status + ").");
            }
            URL finalUrl = connection.getURL();
            if (!"https".equalsIgnoreCase(finalUrl.getProtocol())) {
                throw new UpdateException("Update check must use HTTPS.");
            }
            JSONObject root = new JSONObject(readText(connection.getInputStream(), MAX_MANIFEST_BYTES));
            if (root.optInt("schema", 1) != 1) {
                throw new UpdateException("Unsupported update manifest.");
            }
            if (!expectedPackage.equals(root.optString("package", "").trim())) {
                throw new UpdateException("Update package does not match this app.");
            }
            int versionCode = root.getInt("versionCode");
            String versionName = root.optString("versionName", "").trim();
            int minVersionCode = root.optInt("minVersionCode", 0);
            long size = root.getLong("size");
            String sha256 = root.optString("sha256", "").trim().toLowerCase(Locale.US);
            String fileName = root.optString("path", "").trim();
            String notes = cleanNotes(root.optString("notes", ""));
            if (versionCode < 1) {
                throw new UpdateException("Update manifest has an invalid version.");
            }
            if (versionName.length() == 0 || versionName.length() > 40) {
                throw new UpdateException("Update manifest has an invalid version name.");
            }
            if (minVersionCode < 0 || minVersionCode > versionCode) {
                throw new UpdateException("Update manifest has an invalid minimum version.");
            }
            if (size < 1 || size > MAX_APK_BYTES) {
                throw new UpdateException("Update size is not valid.");
            }
            if (!sha256.matches("[0-9a-f]{64}")) {
                throw new UpdateException("Update checksum is not valid.");
            }
            if (!fileName.matches("[A-Za-z0-9][A-Za-z0-9._-]{0,80}\\.apk")) {
                throw new UpdateException("Update filename is not valid.");
            }
            URL download = new URL(finalUrl, fileName);
            if (!"https".equalsIgnoreCase(download.getProtocol())
                    || download.getUserInfo() != null
                    || !download.getHost().equalsIgnoreCase(finalUrl.getHost())
                    || effectivePort(download) != effectivePort(finalUrl)) {
                throw new UpdateException("Update download address is not valid.");
            }
            if (versionCode <= currentVersionCode) return null;
            return new AppUpdate(versionCode, versionName, minVersionCode, sha256, size, notes, download.toExternalForm());
        } catch (UpdateException error) {
            throw error;
        } catch (Exception error) {
            throw new UpdateException("Could not check for updates.");
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    /**
     * Streams the APK into the app cache, verifies exact size and SHA-256, and returns the file.
     */
    static File download(Context context, AppUpdate update, String userAgent, ProgressListener listener) throws UpdateException {
        File dir = new File(context.getCacheDir(), "updates");
        if (!dir.isDirectory() && !dir.mkdirs()) {
            throw new UpdateException("Could not prepare the update download.");
        }
        String fileName = "update-" + update.versionCode + ".apk";
        File target = new File(dir, fileName);
        File part = new File(dir, fileName + ".part");
        clearFiles(dir);
        HttpURLConnection connection = null;
        boolean complete = false;
        try {
            connection = open(update.downloadUrl, userAgent,
                    "application/vnd.android.package-archive, application/octet-stream;q=0.9, */*;q=0.1",
                    10000, 15000);
            connection.setRequestProperty("Accept-Encoding", "identity");
            int status = connection.getResponseCode();
            if (status != HttpURLConnection.HTTP_OK) {
                throw new UpdateException("The update file is not available right now (HTTP " + status + ").");
            }
            if (!"https".equalsIgnoreCase(connection.getURL().getProtocol())) {
                throw new UpdateException("The update download must use HTTPS.");
            }
            long declared = parseContentLength(connection.getHeaderField("Content-Length"));
            if (declared >= 0 && declared != update.size) {
                throw new UpdateException("The update file size did not match. Please try again.");
            }
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            long total = 0;
            int lastPercent = -1;
            byte[] buffer = new byte[16 * 1024];
            try (InputStream in = connection.getInputStream(); FileOutputStream out = new FileOutputStream(part)) {
                int read;
                while ((read = in.read(buffer)) != -1) {
                    if (Thread.currentThread().isInterrupted()) {
                        throw new UpdateException("The update download was cancelled.");
                    }
                    if (read == 0) continue;
                    total += read;
                    if (total > update.size) {
                        throw new UpdateException("The update file was larger than expected.");
                    }
                    out.write(buffer, 0, read);
                    digest.update(buffer, 0, read);
                    int percent = (int) Math.min(99L, (total * 100L) / update.size);
                    if (percent != lastPercent && listener != null) {
                        lastPercent = percent;
                        listener.onProgress(percent);
                    }
                }
                out.getFD().sync();
            }
            if (total != update.size) {
                throw new UpdateException("The update download was incomplete. Please try again.");
            }
            String actual = hex(digest.digest());
            if (!actual.equals(update.sha256)) {
                throw new UpdateException("The update file did not pass verification. Please try again.");
            }
            if (target.exists() && !target.delete()) {
                throw new UpdateException("Could not replace the update file.");
            }
            if (!part.renameTo(target)) {
                throw new UpdateException("Could not save the update file.");
            }
            complete = true;
            if (listener != null) listener.onProgress(100);
            return target;
        } catch (UpdateException error) {
            throw error;
        } catch (Exception error) {
            throw new UpdateException("Could not download the update. Check your connection and try again.");
        } finally {
            if (connection != null) connection.disconnect();
            if (!complete) {
                try { if (part.exists()) part.delete(); } catch (Exception ignored) { }
                try { if (target.exists()) target.delete(); } catch (Exception ignored) { }
            }
        }
    }

    private static void clearFiles(File dir) {
        File[] files = dir.listFiles();
        if (files == null) return;
        for (File file : files) {
            if (file == null || !file.isFile()) continue;
            String name = file.getName();
            if (name.endsWith(".apk") || name.endsWith(".part")) {
                try { file.delete(); } catch (Exception ignored) { }
            }
        }
    }
}
