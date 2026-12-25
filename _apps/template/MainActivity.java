package __PACKAGE__;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ComponentName;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.View;
import android.widget.Button;
import android.widget.ProgressBar;
import android.widget.TextView;

import androidx.browser.customtabs.CustomTabsCallback;
import androidx.browser.customtabs.CustomTabsClient;
import androidx.browser.customtabs.CustomTabsServiceConnection;
import androidx.browser.customtabs.CustomTabsSession;
import androidx.browser.customtabs.VoxSessionExtras;

import java.io.File;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * VOX Studio launcher. Checks the signed update feed, then opens the role-gated
 * Studio in Chrome as a Trusted Web Activity. The app stores no credentials or
 * account data; access is enforced by VOX Studio sign-in and the Worker's
 * owner/admin role checks. Updates are verified against the manifest SHA-256
 * and installed through Android's own package installer.
 */
public final class MainActivity extends Activity {
    private static final String LAUNCH_URL = "__LAUNCH_URL__";
    private static final String UPDATE_MANIFEST_URL = "__UPDATE_MANIFEST_URL__";
    private static final String[] CHROME_PACKAGES = new String[] {
        "com.android.chrome", "com.chrome.beta", "com.chrome.dev", "com.chrome.canary"
    };
    private static final int CONNECT_TIMEOUT_MS = 10000;
    /* Kept so the Custom Tabs binding is not garbage collected before Chrome launches. */
    private static CustomTabsServiceConnection sKeepAlive;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private TextView statusView;
    private Button retryButton;
    private ProgressBar spinner;
    private ProgressBar progressBar;
    private Runnable retryAction;
    private ExecutorService executor;
    private int currentVersionCode = 1;
    private String currentVersionName = "1.0";
    private String userAgent = "VOX-Studio-App";
    private AppUpdate activeUpdate;
    private boolean awaitingInstallPermission = false;
    private AppUpdate pendingUpdate;
    private File pendingApk;
    private int operationId = 0;
    private boolean launched = false;
    private boolean destroyed = false;
    private final Runnable timeoutTask = new Runnable() {
        @Override public void run() {
            if (launched || destroyed || isFinishing()) return;
            launched = true;
            showError("Chrome did not respond. Open VOX Studio in your browser instead.");
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_launcher);
        statusView = (TextView) findViewById(R.id.launcher_status);
        retryButton = (Button) findViewById(R.id.launcher_retry);
        spinner = (ProgressBar) findViewById(R.id.launcher_spinner);
        progressBar = (ProgressBar) findViewById(R.id.launcher_progress);
        retryButton.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                Runnable action = retryAction;
                if (action != null) action.run();
            }
        });
        PackageManager pm = getPackageManager();
        try {
            PackageInfo info = pm.getPackageInfo(getPackageName(), 0);
            currentVersionCode = info.versionCode;
            if (info.versionName != null && info.versionName.length() > 0) {
                currentVersionName = info.versionName;
            }
        } catch (PackageManager.NameNotFoundException ignored) { }
        userAgent = "VOX-Studio-App/" + currentVersionName + " (Android " + Build.VERSION.SDK_INT + ")";
        executor = Executors.newSingleThreadExecutor();
        checkForUpdate();
    }

    private void checkForUpdate() {
        if (destroyed || isFinishing()) return;
        final int operation = ++operationId;
        spinner.setVisibility(View.VISIBLE);
        progressBar.setVisibility(View.GONE);
        hideRetry();
        statusView.setText(R.string.update_checking);
        executor.execute(new Runnable() {
            @Override public void run() {
                AppUpdate found = null;
                try {
                    found = AppUpdate.check(UPDATE_MANIFEST_URL, getPackageName(), currentVersionCode, userAgent);
                } catch (AppUpdate.UpdateException error) {
                    found = null;
                } catch (Throwable error) {
                    found = null;
                }
                final AppUpdate info = found;
                if (destroyed || operation != operationId) return;
                handler.post(new Runnable() {
                    @Override public void run() {
                        if (destroyed || operation != operationId) return;
                        if (info != null) showUpdate(info);
                        else beginLaunch();
                    }
                });
            }
        });
    }

    private void beginLaunch() {
        if (launched || destroyed || isFinishing()) return;
        spinner.setVisibility(View.VISIBLE);
        progressBar.setVisibility(View.GONE);
        hideRetry();
        statusView.setText(R.string.launcher_status);
        launchTwa();
    }

    private void showUpdate(final AppUpdate info) {
        if (destroyed || isFinishing()) return;
        activeUpdate = info;
        spinner.setVisibility(View.GONE);
        progressBar.setVisibility(View.GONE);
        hideRetry();
        statusView.setText(R.string.update_available_status);
        showUpdateDialog(info);
    }

    private String updateMessage(AppUpdate info) {
        StringBuilder message = new StringBuilder();
        message.append(getString(R.string.update_message_version, info.versionName, currentVersionName));
        if (info.size > 0) {
            message.append("\n\n").append(getString(R.string.update_message_size, formatBytes(info.size)));
        }
        if (info.notes.length() > 0) {
            message.append("\n\n").append(info.notes);
        }
        return message.toString();
    }

    private void showUpdateDialog(final AppUpdate info) {
        if (destroyed || isFinishing()) return;
        final boolean required = info.isRequired(currentVersionCode);
        AlertDialog.Builder builder = new AlertDialog.Builder(this)
                .setTitle(required ? R.string.update_required_title : R.string.update_available_title)
                .setMessage(updateMessage(info))
                .setCancelable(!required)
                .setPositiveButton(R.string.update_now, new DialogInterface.OnClickListener() {
                    @Override public void onClick(DialogInterface dialog, int which) {
                        runWithInstallPermission(info, null);
                    }
                });
        if (required) {
            builder.setNegativeButton(R.string.update_exit, new DialogInterface.OnClickListener() {
                @Override public void onClick(DialogInterface dialog, int which) {
                    finish();
                }
            });
        } else {
            builder.setNegativeButton(R.string.update_later, new DialogInterface.OnClickListener() {
                @Override public void onClick(DialogInterface dialog, int which) {
                    beginLaunch();
                }
            });
            builder.setOnCancelListener(new DialogInterface.OnCancelListener() {
                @Override public void onCancel(DialogInterface dialog) {
                    beginLaunch();
                }
            });
        }
        builder.show();
    }

    private void runWithInstallPermission(final AppUpdate info, final File apk) {
        if (destroyed || isFinishing()) return;
        activeUpdate = info;
        if (getPackageManager().canRequestPackageInstalls()) {
            if (apk != null && apk.isFile()) launchInstaller(info, apk);
            else startUpdateDownload(info);
            return;
        }
        pendingUpdate = info;
        pendingApk = apk;
        awaitingInstallPermission = true;
        spinner.setVisibility(View.GONE);
        progressBar.setVisibility(View.GONE);
        hideRetry();
        statusView.setText(R.string.update_permission_status);
        try {
            Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()));
            startActivity(intent);
        } catch (Throwable error) {
            awaitingInstallPermission = false;
            pendingUpdate = null;
            pendingApk = null;
            spinner.setVisibility(View.GONE);
            progressBar.setVisibility(View.GONE);
            statusView.setText(R.string.update_permission_unavailable);
            setRetryButton(getString(R.string.update_allow_installs), new Runnable() {
                @Override public void run() {
                    runWithInstallPermission(info, apk != null && apk.isFile() ? apk : null);
                }
            });
        }
    }

    private void showPermissionNeeded(final AppUpdate info, final File apk) {
        if (destroyed || isFinishing()) return;
        spinner.setVisibility(View.GONE);
        progressBar.setVisibility(View.GONE);
        statusView.setText(R.string.update_permission_denied);
        setRetryButton(getString(R.string.update_allow_installs), new Runnable() {
            @Override public void run() {
                runWithInstallPermission(info, apk != null && apk.isFile() ? apk : null);
            }
        });
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (!awaitingInstallPermission) return;
        awaitingInstallPermission = false;
        final AppUpdate info = pendingUpdate;
        final File apk = pendingApk;
        pendingUpdate = null;
        pendingApk = null;
        if (info == null || destroyed) return;
        if (getPackageManager().canRequestPackageInstalls()) {
            if (apk != null && apk.isFile()) launchInstaller(info, apk);
            else startUpdateDownload(info);
        } else {
            showPermissionNeeded(info, apk);
        }
    }

    private void startUpdateDownload(final AppUpdate info) {
        if (destroyed || isFinishing()) return;
        activeUpdate = info;
        final int operation = ++operationId;
        spinner.setVisibility(View.GONE);
        progressBar.setVisibility(View.VISIBLE);
        progressBar.setProgress(0);
        hideRetry();
        statusView.setText(getString(R.string.update_downloading, 0));
        executor.execute(new Runnable() {
            @Override public void run() {
                File downloaded = null;
                String errorMessage = null;
                try {
                    downloaded = AppUpdate.download(getApplicationContext(), info, userAgent, new AppUpdate.ProgressListener() {
                        @Override public void onProgress(final int percent) {
                            if (destroyed || operation != operationId) return;
                            handler.post(new Runnable() {
                                @Override public void run() {
                                    if (destroyed || operation != operationId) return;
                                    progressBar.setProgress(percent);
                                    statusView.setText(getString(R.string.update_downloading, percent));
                                }
                            });
                        }
                    });
                } catch (AppUpdate.UpdateException error) {
                    errorMessage = error.getMessage();
                } catch (Throwable error) {
                    errorMessage = getString(R.string.update_download_failed);
                }
                final File apk = downloaded;
                final String message = errorMessage;
                if (destroyed || operation != operationId) return;
                handler.post(new Runnable() {
                    @Override public void run() {
                        if (destroyed || operation != operationId) return;
                        if (apk != null) onUpdateDownloaded(info, apk);
                        else showDownloadFailure(info, message);
                    }
                });
            }
        });
    }

    private void showDownloadFailure(final AppUpdate info, String message) {
        if (destroyed || isFinishing()) return;
        spinner.setVisibility(View.GONE);
        progressBar.setVisibility(View.GONE);
        String text = message;
        if (text == null || text.trim().length() == 0) text = getString(R.string.update_download_failed);
        statusView.setText(text);
        setRetryButton(getString(R.string.update_try_again), new Runnable() {
            @Override public void run() {
                runWithInstallPermission(info, null);
            }
        });
    }

    private void onUpdateDownloaded(final AppUpdate info, final File apk) {
        if (destroyed || isFinishing()) return;
        activeUpdate = info;
        progressBar.setProgress(100);
        statusView.setText(R.string.update_downloaded);
        runWithInstallPermission(info, apk);
    }

    private void launchInstaller(final AppUpdate info, final File apk) {
        if (destroyed || isFinishing()) return;
        activeUpdate = info;
        launched = true;
        spinner.setVisibility(View.GONE);
        progressBar.setVisibility(View.GONE);
        statusView.setText(R.string.update_installer_status);
        Runnable installAgain = new Runnable() {
            @Override public void run() {
                if (!destroyed && !isFinishing()) launchInstaller(info, apk);
            }
        };
        setRetryButton(getString(R.string.update_install_again), installAgain);
        Uri uri = UpdateFileProvider.uriFor(this, apk);
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(uri, "application/vnd.android.package-archive");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        intent.setClipData(ClipData.newRawUri("update", uri));
        try {
            startActivity(intent);
        } catch (ActivityNotFoundException error) {
            statusView.setText(R.string.update_installer_unavailable);
        } catch (Throwable error) {
            statusView.setText(R.string.update_installer_unavailable);
        }
    }

    private void setRetryButton(String label, Runnable action) {
        retryAction = action;
        if (retryButton == null) return;
        retryButton.setText(label);
        retryButton.setEnabled(true);
        retryButton.setVisibility(View.VISIBLE);
    }

    private void hideRetry() {
        retryAction = null;
        if (retryButton != null) retryButton.setVisibility(View.GONE);
    }

    private static String formatBytes(long bytes) {
        if (bytes >= 1024L * 1024L) return String.format(Locale.US, "%.1f MB", bytes / (1024.0 * 1024.0));
        if (bytes >= 1024L) return String.format(Locale.US, "%.0f KB", bytes / 1024.0);
        return bytes + " B";
    }

    private String findBrowserPackage() {
        PackageManager pm = getPackageManager();
        for (String pkg : CHROME_PACKAGES) {
            try {
                pm.getPackageInfo(pkg, 0);
                return pkg;
            } catch (PackageManager.NameNotFoundException ignored) { }
        }
        try {
            return CustomTabsClient.getPackageName(this, null);
        } catch (Throwable ignored) {
            return null;
        }
    }

    private void launchTwa() {
        if (launched || destroyed || isFinishing()) return;
        final String browserPackage = findBrowserPackage();
        if (browserPackage == null) {
            openFallback(null);
            return;
        }
        final Context app = getApplicationContext();
        final CustomTabsServiceConnection connection = new CustomTabsServiceConnection() {
            @Override
            public void onCustomTabsServiceConnected(ComponentName name, CustomTabsClient client) {
                if (launched || destroyed || isFinishing()) return;
                try {
                    client.warmup(0L);
                    CustomTabsSession session = client.newSession(new CustomTabsCallback());
                    if (session == null) {
                        launched = true;
                        handler.removeCallbacks(timeoutTask);
                        showError("Could not start a secure Chrome session. Open VOX Studio in your browser.");
                        return;
                    }
                    Intent intent = buildTwaIntent(session, browserPackage);
                    launched = true;
                    handler.removeCallbacks(timeoutTask);
                    startActivity(intent);
                    finish();
                } catch (Throwable error) {
                    launched = true;
                    handler.removeCallbacks(timeoutTask);
                    showError("Could not open VOX Studio in Chrome. Open it in your browser with the button below.");
                }
            }

            @Override
            public void onServiceDisconnected(ComponentName name) {
                if (!launched && !destroyed && !isFinishing()) {
                    launched = true;
                    handler.removeCallbacks(timeoutTask);
                    showError("Chrome disconnected. Open VOX Studio in your browser with the button below.");
                }
            }
        };
        sKeepAlive = connection;
        handler.postDelayed(timeoutTask, CONNECT_TIMEOUT_MS);
        boolean bound;
        try {
            bound = CustomTabsClient.bindCustomTabsService(app, browserPackage, connection);
        } catch (Throwable error) {
            bound = false;
        }
        if (!bound) {
            launched = true;
            handler.removeCallbacks(timeoutTask);
            openFallback(browserPackage);
        }
    }

    private Intent buildTwaIntent(CustomTabsSession session, String browserPackage) {
        Uri uri = Uri.parse(LAUNCH_URL);
        Intent intent = new Intent(Intent.ACTION_VIEW, uri);
        intent.setPackage(browserPackage);
        Bundle sessionExtras = new Bundle();
        VoxSessionExtras.addSession(sessionExtras, session);
        sessionExtras.putBoolean("android.support.customtabs.extra.EXTRA_ENABLE_INSTANT_APPS", true);
        intent.putExtras(sessionExtras);
        intent.putExtra("android.support.customtabs.extra.LAUNCH_AS_TRUSTED_WEB_ACTIVITY", true);
        Bundle displayMode = new Bundle();
        displayMode.putInt("androidx.browser.trusted.displaymode.KEY_ID", 0);
        intent.putExtra("androidx.browser.trusted.extra.DISPLAY_MODE", displayMode);
        intent.putExtra("androidx.browser.trusted.extra.SCREEN_ORIENTATION", 0);
        return intent;
    }

    private void showError(String message) {
        if (destroyed || isFinishing()) return;
        spinner.setVisibility(View.GONE);
        progressBar.setVisibility(View.GONE);
        if (statusView != null) statusView.setText(message);
        setRetryButton(getString(R.string.launcher_retry), new Runnable() {
            @Override public void run() {
                openFallback(null);
            }
        });
    }

    private void openFallback(String browserPackage) {
        if (destroyed || isFinishing()) return;
        launched = true;
        handler.removeCallbacks(timeoutTask);
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(LAUNCH_URL));
            intent.addCategory(Intent.CATEGORY_BROWSABLE);
            if (browserPackage != null) intent.setPackage(browserPackage);
            startActivity(intent);
            finish();
        } catch (Throwable error) {
            showError("No web browser is available. Install Chrome, then reopen this app.");
        }
    }

    @Override
    protected void onDestroy() {
        destroyed = true;
        operationId++;
        handler.removeCallbacks(timeoutTask);
        handler.removeCallbacksAndMessages(null);
        if (executor != null) executor.shutdownNow();
        super.onDestroy();
    }
}
