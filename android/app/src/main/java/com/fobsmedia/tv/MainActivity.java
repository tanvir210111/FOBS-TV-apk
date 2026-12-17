package com.fobsmedia.tv;

import android.app.UiModeManager;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Bitmap;
import android.graphics.drawable.ColorDrawable;
import android.os.Build;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import androidx.core.app.NotificationCompat;
import androidx.core.view.WindowCompat;
import android.provider.Settings;
import android.webkit.WebView;
import android.widget.FrameLayout;
import androidx.activity.OnBackPressedCallback;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioManager;
import android.media.audiofx.LoudnessEnhancer;
import android.net.Uri;
import android.os.Environment;
import android.os.PowerManager;
import android.webkit.CookieManager;
import android.widget.Toast;
import androidx.core.content.FileProvider;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import com.getcapacitor.BridgeWebViewClient;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends BridgeActivity {
    private OnBackPressedCallback backPressedCallback;
    private View customView;
    private WebChromeClient.CustomViewCallback customViewCallback;
    private FrameLayout fullscreenContainer;
    private FullscreenWebChromeClient customChromeClient;

    private PowerManager.WakeLock downloadWakeLock = null;
    private boolean isDownloadActive = false;
    private static final String DL_CHANNEL_ID = "fobs_download_channel";
    private static final int DL_NOTIFICATION_ID = 9988;

    private LocalStreamServer localStreamServer;
    private NativeDownloadManager nativeDownloadManager;
    private LoudnessEnhancer loudnessEnhancer = null;

    private boolean isTvEnvironment() {
        if (BuildConfig.IS_TV_EDITION) return true;
        try {
            UiModeManager uiModeManager = (UiModeManager) getSystemService(Context.UI_MODE_SERVICE);
            if (uiModeManager != null && uiModeManager.getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION) {
                return true;
            }
            PackageManager pm = getPackageManager();
            if (pm != null && (pm.hasSystemFeature(PackageManager.FEATURE_LEANBACK) || !pm.hasSystemFeature(PackageManager.FEATURE_TOUCHSCREEN))) {
                return true;
            }
        } catch (Exception ignored) {}
        return false;
    }

    private void emitJs(String js) {
        try {
            WebView webView = getBridge() != null ? getBridge().getWebView() : null;
            if (webView != null) {
                webView.post(() -> {
                    try { webView.evaluateJavascript(js, null); } catch (Exception ignored) {}
                });
            }
        } catch (Exception ignored) {}
    }

    private void showDownloadNotification(String title) {
        try {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationChannel channel = new NotificationChannel(
                    DL_CHANNEL_ID,
                    "FOBS TV Downloads",
                    NotificationManager.IMPORTANCE_LOW
                );
                channel.setDescription("Background download in progress");
                channel.setShowBadge(false);
                nm.createNotificationChannel(channel);
            }

            Intent openIntent = new Intent(this, MainActivity.class);
            openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent pi = PendingIntent.getActivity(
                this, 0, openIntent,
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0
            );

            NotificationCompat.Builder builder = new NotificationCompat.Builder(this, DL_CHANNEL_ID)
                .setSmallIcon(android.R.drawable.stat_sys_download)
                .setContentTitle("FOBS TV • Downloading Offline")
                .setContentText(title != null && !title.trim().isEmpty() ? title.trim() : "Offline video download in progress...")
                .setOngoing(true)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setContentIntent(pi);

            nm.notify(DL_NOTIFICATION_ID, builder.build());
        } catch (Exception ignored) {}
    }

    private void cancelDownloadNotification() {
        try {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.cancel(DL_NOTIFICATION_ID);
            }
        } catch (Exception ignored) {}
    }

    @Override
    public void onPause() {
        super.onPause();
        // Always restore window screen brightness back to system default whenever app is paused or minimized
        resetBrightnessToSystemDefault();

        // Immediately pause HTML5 video player so sound stops when phone screen is turned off or app minimized
        try {
            WebView webView = getBridge() != null ? getBridge().getWebView() : null;
            if (webView != null) {
                webView.evaluateJavascript(
                    "(function() { var v = document.getElementById('mainVideoPlayer'); if (v && !v.paused) v.pause(); })();",
                    null
                );
            }
        } catch (Exception ignored) {}

        // If an offline download is active, resume WebView so streaming reader and timers NEVER pause!
        if (isDownloadActive) {
            WebView webView = getBridge() != null ? getBridge().getWebView() : null;
            if (webView != null) {
                webView.onResume();
                webView.resumeTimers();
            }
        }
    }

    @Override
    public void onStop() {
        super.onStop();
        resetBrightnessToSystemDefault();

        // Immediately pause HTML5 video player so sound stops when phone screen is locked with power button
        try {
            WebView webView = getBridge() != null ? getBridge().getWebView() : null;
            if (webView != null) {
                webView.evaluateJavascript(
                    "(function() { var v = document.getElementById('mainVideoPlayer'); if (v && !v.paused) v.pause(); })();",
                    null
                );
            }
        } catch (Exception ignored) {}

        // Keep WebView and timers running while screen is turned off by power button
        if (isDownloadActive) {
            WebView webView = getBridge() != null ? getBridge().getWebView() : null;
            if (webView != null) {
                webView.onResume();
                webView.resumeTimers();
            }
        }
    }

    public void resetBrightnessToSystemDefault() {
        runOnUiThread(() -> {
            try {
                Window window = getWindow();
                if (window != null) {
                    WindowManager.LayoutParams lp = window.getAttributes();
                    lp.screenBrightness = WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE;
                    window.setAttributes(lp);
                }
            } catch (Exception ignored) {}
        });
    }

    public void setWindowHardwareBrightness(float brightness) {
        runOnUiThread(() -> {
            try {
                Window window = getWindow();
                if (window != null) {
                    WindowManager.LayoutParams lp = window.getAttributes();
                    if (brightness < 0) {
                        lp.screenBrightness = WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE;
                    } else {
                        float safeBrightness = Math.max(0.01f, Math.min(1.0f, brightness));
                        lp.screenBrightness = safeBrightness;
                    }
                    window.setAttributes(lp);
                }
            } catch (Exception ignored) {}
        });
    }

    private class FullscreenWebChromeClient extends BridgeWebChromeClient {
        public FullscreenWebChromeClient(Bridge bridge) {
            super(bridge);
        }

        @Override
        public Bitmap getDefaultVideoPoster() {
            // Return transparent 1x1 bitmap to eliminate Android's default black oval play button
            return Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888);
        }

        @Override
        public void onShowCustomView(View view, CustomViewCallback callback) {
            WebView webView = getBridge() != null ? getBridge().getWebView() : null;
            if (webView != null) {
                webView.evaluateJavascript(
                    "(function() { return (typeof window.isMainPlayerActive === 'function' && window.isMainPlayerActive()); })();",
                    result -> {
                        boolean isPlayerActive = "true".equalsIgnoreCase(String.valueOf(result).replace("\"", "").trim());
                        if (isPlayerActive) {
                            if (callback != null) {
                                try {
                                    callback.onCustomViewHidden();
                                } catch (Exception ignored) {}
                            }
                            runOnUiThread(() -> {
                                setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                                hideSystemUI();
                            });
                        }
                    }
                );
            }
        }

        @Override
        public void onHideCustomView() {
            runOnUiThread(() -> {
                if (isTvEnvironment()) {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                    hideSystemUI();
                } else {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
                    showSystemUI();
                }
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView != null) {
                    webView.evaluateJavascript(
                        "(function() { if (typeof window.exitFullscreenMode === 'function') window.exitFullscreenMode({ skipRotate: true }); })();",
                        null
                    );
                }
            });
        }
    }

    private class CustomBridgeWebViewClient extends BridgeWebViewClient {
        public CustomBridgeWebViewClient(Bridge bridge) {
            super(bridge);
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            return super.shouldInterceptRequest(view, request);
        }
    }

    public class WebAppInterface {
        @JavascriptInterface
        public void setLandscape() {
            runOnUiThread(() -> {
                setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                hideSystemUI();
            });
        }

        @JavascriptInterface
        public boolean isTvDevice() {
            return isTvEnvironment();
        }

        @JavascriptInterface
        public boolean isTvEdition() {
            return BuildConfig.IS_TV_EDITION;
        }

        @JavascriptInterface
        public void setPortrait() {
            runOnUiThread(() -> {
                if (isTvEnvironment()) {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                    hideSystemUI();
                } else {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
                    showSystemUI();
                }
                resetBrightnessToSystemDefault();
            });
        }

        @JavascriptInterface
        public void setAuto() {
            runOnUiThread(() -> {
                if (isTvEnvironment()) {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                    hideSystemUI();
                } else {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
                    showSystemUI();
                }
                resetBrightnessToSystemDefault();
            });
        }

        @JavascriptInterface
        public void enterFullscreen() {
            runOnUiThread(() -> {
                setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                hideSystemUI();
            });
        }

        @JavascriptInterface
        public void exitFullscreen() {
            runOnUiThread(() -> {
                if (customChromeClient != null && customView != null) {
                    customChromeClient.onHideCustomView();
                } else if (isTvEnvironment()) {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                    hideSystemUI();
                } else {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
                    showSystemUI();
                }
                resetBrightnessToSystemDefault();
            });
        }

        @JavascriptInterface
        public boolean isCustomViewActive() {
            return customView != null;
        }

        @JavascriptInterface
        public void setSystemBarColors(String statusBarColor, String navBarColor) {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    try {
                        Window window = getWindow();
                        if (window != null) {
                            if (statusBarColor != null && !statusBarColor.trim().isEmpty()) {
                                window.setStatusBarColor(Color.parseColor(statusBarColor.trim()));
                            }
                            if (navBarColor != null && !navBarColor.trim().isEmpty()) {
                                window.setNavigationBarColor(Color.parseColor(navBarColor.trim()));
                            }
                        }
                    } catch (Exception ignored) {}
                }
            });
        }

        @JavascriptInterface
        public void setWindowBrightness(double brightness) {
            setWindowHardwareBrightness((float) brightness);
        }

        @JavascriptInterface
        public void setWindowBrightness(float brightness) {
            setWindowHardwareBrightness(brightness);
        }

        @JavascriptInterface
        public void setWindowBrightness(String brightness) {
            try {
                setWindowHardwareBrightness(Float.parseFloat(brightness));
            } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public void resetWindowBrightness() {
            resetBrightnessToSystemDefault();
        }

        @JavascriptInterface
        public void setDeviceVolume(float volumeRatio) {
            runOnUiThread(() -> {
                try {
                    AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
                    if (am != null) {
                        int max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
                        float safeRatio = Math.max(0.0f, Math.min(1.0f, volumeRatio));
                        int target = Math.round(safeRatio * max);
                        am.setStreamVolume(AudioManager.STREAM_MUSIC, target, 0);
                    }
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public float getDeviceVolume() {
            try {
                AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
                if (am != null) {
                    int max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
                    int current = am.getStreamVolume(AudioManager.STREAM_MUSIC);
                    return max > 0 ? ((float) current / (float) max) : 0.5f;
                }
            } catch (Exception ignored) {}
            return 0.5f;
        }

        @JavascriptInterface
        public int getNavigationBarHeight() {
            // Return 0 because Android WebView sits naturally above the system navigation bar
            return 0;
        }

        @JavascriptInterface
        public int getAppVersionCode() {
            try {
                return getPackageManager().getPackageInfo(getPackageName(), 0).versionCode;
            } catch (Exception e) {
                return 16;
            }
        }

        @JavascriptInterface
        public String getAppVersionName() {
            try {
                return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            } catch (Exception e) {
                return "3.1.8";
            }
        }

        @JavascriptInterface
        public void setKeepScreenOn(boolean keepOn) {
            runOnUiThread(() -> {
                try {
                    if (keepOn) {
                        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    } else {
                        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    }
                    WebView wv = getBridge() != null ? getBridge().getWebView() : null;
                    if (wv != null) wv.setKeepScreenOn(keepOn);
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public void setAudioBoost(int boostPercent) {
            runOnUiThread(() -> {
                try {
                    AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
                    if (am != null) {
                        int maxVol = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
                        int safePercent = Math.max(0, Math.min(100, boostPercent));
                        int vol = Math.max(0, Math.min(maxVol, Math.round((safePercent / 100.0f) * maxVol)));
                        am.setStreamVolume(AudioManager.STREAM_MUSIC, vol, 0);
                        if (loudnessEnhancer != null) {
                            try { loudnessEnhancer.setEnabled(false); } catch (Exception ignored) {}
                        }
                    }
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public void saveUserSession(String userJson) {
            try {
                if (userJson != null) {
                    SharedPreferences prefs = getSharedPreferences("fobs_app_prefs", Context.MODE_PRIVATE);
                    prefs.edit().putString("fobs_user", userJson).apply();
                }
            } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public String getUserSession() {
            try {
                SharedPreferences prefs = getSharedPreferences("fobs_app_prefs", Context.MODE_PRIVATE);
                return prefs.getString("fobs_user", "");
            } catch (Exception ignored) {}
            return "";
        }

        @JavascriptInterface
        public void openExternalUrl(String url) {
            runOnUiThread(() -> {
                try {
                    if (url != null && !url.trim().isEmpty()) {
                        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url.trim()));
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(intent);
                    }
                } catch (Exception e) {
                    e.printStackTrace();
                }
            });
        }

        @JavascriptInterface
        public void downloadFile(String downloadUrl, String filename) {
            runOnUiThread(() -> {
                try {
                    if (downloadUrl == null || downloadUrl.trim().isEmpty()) return;
                    String safeName = (filename != null && !filename.trim().isEmpty()) ? filename.trim() : "video.mp4";
                    if (!safeName.toLowerCase().endsWith(".mp4")) {
                        safeName += ".mp4";
                    }

                    android.app.DownloadManager dm = (android.app.DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
                    if (dm != null) {
                        Uri downloadUri = Uri.parse(downloadUrl.trim());
                        android.app.DownloadManager.Request request = new android.app.DownloadManager.Request(downloadUri);
                        request.setTitle(safeName);
                        request.setDescription("FOBS TV Video Download");
                        request.setNotificationVisibility(android.app.DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                        request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, safeName);
                        request.setAllowedOverMetered(true);
                        request.setAllowedOverRoaming(true);
                        dm.enqueue(request);

                        Toast.makeText(MainActivity.this, "Downloading " + safeName + " ... Check notification bar 📥", Toast.LENGTH_LONG).show();
                    } else {
                        openExternalUrl(downloadUrl);
                    }
                } catch (Exception e) {
                    e.printStackTrace();
                    openExternalUrl(downloadUrl);
                }
            });
        }

        @JavascriptInterface
        public void shareText(String title, String text) {
            runOnUiThread(() -> {
                try {
                    Intent sendIntent = new Intent();
                    sendIntent.setAction(Intent.ACTION_SEND);
                    if (title != null && !title.trim().isEmpty()) {
                        sendIntent.putExtra(Intent.EXTRA_TITLE, title.trim());
                        sendIntent.putExtra(Intent.EXTRA_SUBJECT, title.trim());
                    }
                    sendIntent.putExtra(Intent.EXTRA_TEXT, text != null ? text.trim() : "");
                    sendIntent.setType("text/plain");
                    Intent shareIntent = Intent.createChooser(sendIntent, "Share with");
                    shareIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(shareIntent);
                } catch (Exception e) {
                    e.printStackTrace();
                }
            });
        }

        @JavascriptInterface
        public void openBrowser(String targetUrl) {
            runOnUiThread(() -> {
                try {
                    String url = (targetUrl != null && !targetUrl.trim().isEmpty()) ? targetUrl : "https://fobs-apk-download.vercel.app/";
                    Intent browserIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                    browserIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(browserIntent);
                } catch (Exception e) {
                    e.printStackTrace();
                }
            });
        }

        @JavascriptInterface
        public void openUpdatePage(String url) {
            openBrowser(url);
        }

        @JavascriptInterface
        public void acquireWakeLock() {
            acquireWakeLock("FOBS TV Video");
        }

        @JavascriptInterface
        public void acquireWakeLock(String title) {
            runOnUiThread(() -> {
                try {
                    isDownloadActive = true;
                    // Start official Android Foreground Service for guaranteed background/screen-off network execution
                    Intent serviceIntent = new Intent(MainActivity.this, DownloadForegroundService.class);
                    serviceIntent.setAction(DownloadForegroundService.ACTION_START);
                    serviceIntent.putExtra(DownloadForegroundService.EXTRA_TITLE, title);
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        startForegroundService(serviceIntent);
                    } else {
                        startService(serviceIntent);
                    }

                    if (downloadWakeLock == null) {
                        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                        if (pm != null) {
                            downloadWakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "FobsTV:DownloadWakeLock");
                            downloadWakeLock.setReferenceCounted(false);
                            downloadWakeLock.acquire(180 * 60 * 1000L); // 3 hours safety limit
                        }
                    } else if (!downloadWakeLock.isHeld()) {
                        downloadWakeLock.acquire(180 * 60 * 1000L);
                    }
                } catch (Exception e) {
                    e.printStackTrace();
                }
            });
        }

        @JavascriptInterface
        public void releaseWakeLock() {
            runOnUiThread(() -> {
                try {
                    isDownloadActive = false;
                    // Stop Foreground Service
                    Intent serviceIntent = new Intent(MainActivity.this, DownloadForegroundService.class);
                    serviceIntent.setAction(DownloadForegroundService.ACTION_STOP);
                    startService(serviceIntent);

                    if (downloadWakeLock != null && downloadWakeLock.isHeld()) {
                        downloadWakeLock.release();
                    }
                    downloadWakeLock = null;
                } catch (Exception e) {
                    e.printStackTrace();
                }
            });
        }

        // --- MovieBox Style Local Storage & Embedded HTTP Stream Server APIs ---

        @JavascriptInterface
        public boolean isNativeStorageSupported() {
            return true;
        }

        @JavascriptInterface
        public void startNativeDownload(String id, String url, String title, String poster, String quality,
                                        int season, int episode, boolean isSeries, String bnSubUrl,
                                        String enSubUrl, String metaJson) {
            runOnUiThread(() -> {
                try {
                    acquireWakeLock(title);
                    if (nativeDownloadManager != null) {
                        nativeDownloadManager.startDownload(id, url, title, poster, quality, season, episode, isSeries, bnSubUrl, enSubUrl, metaJson);
                    }
                } catch (Exception e) {
                    e.printStackTrace();
                }
            });
        }

        @JavascriptInterface
        public void pauseNativeDownload(String id) {
            runOnUiThread(() -> {
                try {
                    if (nativeDownloadManager != null) {
                        nativeDownloadManager.pauseDownload(id);
                    }
                    if (nativeDownloadManager == null || !nativeDownloadManager.hasActiveDownloads()) {
                        releaseWakeLock();
                    }
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public void resumeNativeDownload(String id) {
            runOnUiThread(() -> {
                try {
                    acquireWakeLock("FOBS TV Video");
                    if (nativeDownloadManager != null) {
                        nativeDownloadManager.resumeDownload(id);
                    }
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public void deleteNativeDownload(String id) {
            runOnUiThread(() -> {
                try {
                    if (nativeDownloadManager != null) {
                        nativeDownloadManager.deleteDownload(id);
                    }
                    if (nativeDownloadManager == null || !nativeDownloadManager.hasActiveDownloads()) {
                        releaseWakeLock();
                    }
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public boolean isLocalFileReady(String id) {
            return nativeDownloadManager != null && nativeDownloadManager.isFileReady(id);
        }

        @JavascriptInterface
        public String getLocalStreamUrl(String id) {
            int port = (localStreamServer != null && localStreamServer.isRunning()) ? localStreamServer.getPort() : LocalStreamServer.DEFAULT_PORT;
            String cleanId = (id != null) ? id.replaceAll("[^a-zA-Z0-9_-]", "_") : "";
            return "http://127.0.0.1:" + port + "/downloads/" + cleanId + ".mp4";
        }

        @JavascriptInterface
        public String getLocalSubtitle(String id, String lang) {
            if (nativeDownloadManager != null) {
                return nativeDownloadManager.getSubtitleContent(id, lang);
            }
            return "";
        }

        @JavascriptInterface
        public String fetchDirectUrl(String urlStr) {
            if (urlStr == null || urlStr.trim().isEmpty()) return "";
            try {
                java.net.URL u = new java.net.URL(urlStr);
                java.net.HttpURLConnection conn = (java.net.HttpURLConnection) u.openConnection();
                conn.setConnectTimeout(1800);
                conn.setReadTimeout(2200);
                conn.setRequestProperty("User-Agent", "TemporaryUserAgent");
                conn.setRequestProperty("Accept", "*/*");
                conn.connect();
                int code = conn.getResponseCode();
                if (code >= 200 && code < 300) {
                    java.io.InputStream is = conn.getInputStream();
                    byte[] header = new byte[2];
                    java.io.PushbackInputStream pis = new java.io.PushbackInputStream(is, 2);
                    int r = pis.read(header);
                    if (r > 0) pis.unread(header, 0, r);
                    java.io.InputStream streamToRead = pis;
                    if (r >= 2 && (header[0] == (byte) 0x1f && header[1] == (byte) 0x8b)) {
                        streamToRead = new java.util.zip.GZIPInputStream(pis);
                    }
                    java.io.ByteArrayOutputStream baos = new java.io.ByteArrayOutputStream();
                    byte[] buf = new byte[4096];
                    int len;
                    while ((len = streamToRead.read(buf)) != -1) {
                        baos.write(buf, 0, len);
                    }
                    return baos.toString("UTF-8");
                }
            } catch (Exception e) {
                android.util.Log.w("MainActivity", "fetchDirectUrl error: " + e.getMessage());
            }
            return "";
        }

        @JavascriptInterface
        public boolean saveLocalSubtitle(String id, String lang, String vttText) {
            if (nativeDownloadManager != null) {
                return nativeDownloadManager.saveSubtitle(id, lang, vttText);
            }
            return false;
        }

        @JavascriptInterface
        public long getLocalFileSize(String id) {
            if (nativeDownloadManager != null) {
                return nativeDownloadManager.getFileSize(id);
            }
            return 0;
        }

        @JavascriptInterface
        public String getLocalDownloadsJson() {
            if (nativeDownloadManager != null) {
                return nativeDownloadManager.listDownloadsJson();
            }
            return "[]";
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        try {
            WebView webView = getBridge() != null ? getBridge().getWebView() : null;
            if (webView != null) {
                webView.onResume();
                webView.resumeTimers();
            }
        } catch (Exception ignored) {}
    }

    public void hideSystemUI() {
        Window window = getWindow();
        if (window == null) return;

        // Force window layout across display cutout / notch to eliminate black left/right pillarboxes
        WindowCompat.setDecorFitsSystemWindows(window, false);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = new WindowManager.LayoutParams();
            lp.copyFrom(window.getAttributes());
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
            } else {
                lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            }
            window.setAttributes(lp);
        }

        window.addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
        window.clearFlags(WindowManager.LayoutParams.FLAG_FORCE_NOT_FULLSCREEN);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsController controller = window.getInsetsController();
            if (controller != null) {
                controller.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            View decorView = window.getDecorView();
            decorView.setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_FULLSCREEN
            );
        }
    }

    public void showSystemUI() {
        Window window = getWindow();
        if (window == null) return;

        window.clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);

        WindowCompat.setDecorFitsSystemWindows(window, true);

        WindowManager.LayoutParams lp = window.getAttributes();
        lp.screenBrightness = WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
            } else {
                lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            }
        }
        window.setAttributes(lp);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsController controller = window.getInsetsController();
            if (controller != null) {
                controller.show(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
            }
        } else {
            View decorView = window.getDecorView();
            decorView.setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_VISIBLE
            );
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            int orientation = getRequestedOrientation();
            if (orientation == ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE ||
                orientation == ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE ||
                customView != null) {
                hideSystemUI();
            }
        }
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        try {
            WebView webView = getBridge() != null ? getBridge().getWebView() : null;
            if (webView != null) {
                if (newConfig.orientation == Configuration.ORIENTATION_LANDSCAPE) {
                    hideSystemUI();
                    webView.evaluateJavascript(
                        "(function() { if (typeof window.onOrientationChanged === 'function') window.onOrientationChanged('landscape'); })();",
                        null
                    );
                } else if (newConfig.orientation == Configuration.ORIENTATION_PORTRAIT) {
                    if (customView == null) {
                        showSystemUI();
                    }
                    webView.evaluateJavascript(
                        "(function() { if (typeof window.onOrientationChanged === 'function') window.onOrientationChanged('portrait'); })();",
                        null
                    );
                }
            }
        } catch (Exception ignored) {}
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Optimize HTTP connection pooling for ultra-fast video chunk streaming
        try {
            System.setProperty("http.keepAlive", "true");
            System.setProperty("http.maxConnections", "20");
        } catch (Exception ignored) {}

        // Initialize MovieBox-style Local Stream Server and Native Downloader
        try {
            localStreamServer = new LocalStreamServer(this);
            localStreamServer.start();
        } catch (Exception e) {
            e.printStackTrace();
        }

        try {
            nativeDownloadManager = new NativeDownloadManager(this);
        } catch (Exception e) {
            e.printStackTrace();
        }

        super.onCreate(savedInstanceState);
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        if (isTvEnvironment()) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            hideSystemUI();
        } else {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
        }
        
        // Match status and navigation bar color with intro video background seamlessly (#020C1C)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            try {
                getWindow().setStatusBarColor(Color.parseColor("#020C1C"));
                getWindow().setNavigationBarColor(Color.parseColor("#020C1C"));
            } catch (Exception ignored) {}
        }

        // Lock window and webview background to #020C1C to eliminate all white flashes on cold start
        try {
            getWindow().setBackgroundDrawable(new ColorDrawable(Color.parseColor("#020C1C")));
            WebView webView = getBridge() != null ? getBridge().getWebView() : null;
            if (webView != null) {
                webView.setBackgroundColor(Color.parseColor("#020C1C"));
                webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
                WebSettings settings = webView.getSettings();
                settings.setMediaPlaybackRequiresUserGesture(false);
            }
        } catch (Exception ignored) {}
        
        // Force hardware acceleration at window level
        getWindow().setFlags(
            WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
            WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED
        );

        // Allow window to draw across camera cutout / notch in landscape without black bars
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
            } else {
                lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            }
            getWindow().setAttributes(lp);
        }

        // Handle Android swipe back gesture & system back button
        backPressedCallback = new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                resetBrightnessToSystemDefault();

                if (customView != null && customChromeClient != null) {
                    customChromeClient.onHideCustomView();
                    return;
                }

                WebView targetWebView = null;
                try {
                    if (getBridge() != null) {
                        targetWebView = getBridge().getWebView();
                    }
                } catch (Exception ignored) {}

                if (targetWebView != null) {
                    final WebView webView = targetWebView;
                    webView.evaluateJavascript(
                        "(function() { return (typeof window.handleAndroidBack === 'function') ? window.handleAndroidBack() : false; })();",
                        value -> {
                            if ("true".equals(value) || "\"true\"".equals(value)) {
                                // Handled inside web app
                            } else if (webView.canGoBack()) {
                                webView.goBack();
                            } else {
                                finish();
                            }
                        }
                    );
                } else {
                    finish();
                }
            }
        };

        getOnBackPressedDispatcher().addCallback(this, backPressedCallback);

        // In portrait mode, keep bottom inset strictly at 0 so the bottom navigation bar never shifts/floats upwards.
        // In landscape mode, consume cutout insets to let fullscreen player touch both left and right screen borders.
        getWindow().getDecorView().setOnApplyWindowInsetsListener((v, insets) -> {
            v.post(() -> {
                try {
                    WebView wv = getBridge() != null ? getBridge().getWebView() : null;
                    if (wv != null) {
                        wv.evaluateJavascript(
                            "(function() { if (typeof window.applyNavigationBarInset === 'function') window.applyNavigationBarInset(0); })();",
                            null
                        );
                    }
                } catch (Exception ignored) {}
            });
            int orientation = getResources().getConfiguration().orientation;
            if (orientation == Configuration.ORIENTATION_LANDSCAPE) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    return WindowInsets.CONSUMED;
                } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    return insets.consumeDisplayCutout();
                } else {
                    return insets.consumeSystemWindowInsets();
                }
            }
            return insets;
        });

        configureWebViewIfNeeded();
    }

    private boolean isWebViewConfigured = false;

    private void configureWebViewIfNeeded() {
        if (isWebViewConfigured) return;
        try {
            if (getBridge() == null) return;
            WebView webView = getBridge().getWebView();
            if (webView == null) return;

            webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);

            // Maintain direct hardware compositor without offscreen buffering
            WebSettings settings = webView.getSettings();
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setJavaScriptCanOpenWindowsAutomatically(true);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
            settings.setDomStorageEnabled(true);
            settings.setDatabaseEnabled(true);
            settings.setAllowFileAccess(true);
            settings.setAllowContentAccess(true);
            if (isTvEnvironment()) {
                settings.setTextZoom(100);
                settings.setUseWideViewPort(false);
                settings.setLoadWithOverviewMode(false);
                settings.setSupportZoom(false);
                settings.setBuiltInZoomControls(false);
                webView.setFocusable(true);
                webView.setFocusableInTouchMode(true);
                webView.requestFocus();
            }

            try {
                CookieManager cookieManager = CookieManager.getInstance();
                cookieManager.setAcceptCookie(true);
                cookieManager.setAcceptThirdPartyCookies(webView, true);
            } catch (Exception ignored) {}

            String defaultUa = settings.getUserAgentString();
            if (defaultUa != null) {
                String cleanUa = defaultUa.replace("; wv", "").replace("Version/4.0 ", "");
                if (isTvEnvironment() && !cleanUa.contains("Android TV")) {
                    cleanUa = cleanUa + " Android TV Leanback SmartTV FOBS-TV-App/" + BuildConfig.VERSION_NAME;
                }
                settings.setUserAgentString(cleanUa);
            }

            webView.addJavascriptInterface(new WebAppInterface(), "AndroidApp");
            webView.addJavascriptInterface(new WebAppInterface(), "AndroidBridge");

            if (customChromeClient == null) {
                customChromeClient = new FullscreenWebChromeClient(getBridge());
            }
            webView.setWebChromeClient(customChromeClient);

            if (nativeDownloadManager != null) {
                nativeDownloadManager.bindWebView(webView);
            }

            webView.setDownloadListener((downloadUrl, userAgent, contentDisposition, mimetype, contentLength) -> {
                try {
                    Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(downloadUrl));
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(intent);
                } catch (Exception err) {
                    err.printStackTrace();
                }
            });

            isWebViewConfigured = true;
        } catch (Exception e) {
            e.printStackTrace();
        }
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (event != null && event.getAction() == KeyEvent.ACTION_DOWN) {
            int code = event.getKeyCode();
            switch (code) {
                case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
                    emitJs("if(typeof window.handleTvRemoteKey==='function') window.handleTvRemoteKey('play_pause');");
                    return true;
                case KeyEvent.KEYCODE_MEDIA_PLAY:
                    emitJs("if(typeof window.handleTvRemoteKey==='function') window.handleTvRemoteKey('play');");
                    return true;
                case KeyEvent.KEYCODE_MEDIA_PAUSE:
                    emitJs("if(typeof window.handleTvRemoteKey==='function') window.handleTvRemoteKey('pause');");
                    return true;
                case KeyEvent.KEYCODE_MEDIA_STOP:
                    emitJs("if(typeof window.handleTvRemoteKey==='function') window.handleTvRemoteKey('stop');");
                    return true;
                case KeyEvent.KEYCODE_MEDIA_NEXT:
                case KeyEvent.KEYCODE_CHANNEL_UP:
                    emitJs("if(typeof window.handleTvRemoteKey==='function') window.handleTvRemoteKey('next');");
                    return true;
                case KeyEvent.KEYCODE_MEDIA_PREVIOUS:
                case KeyEvent.KEYCODE_CHANNEL_DOWN:
                    emitJs("if(typeof window.handleTvRemoteKey==='function') window.handleTvRemoteKey('prev');");
                    return true;
                case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD:
                    emitJs("if(typeof window.handleTvRemoteKey==='function') window.handleTvRemoteKey('ff');");
                    return true;
                case KeyEvent.KEYCODE_MEDIA_REWIND:
                    emitJs("if(typeof window.handleTvRemoteKey==='function') window.handleTvRemoteKey('rw');");
                    return true;
                case KeyEvent.KEYCODE_CAPTIONS:
                    emitJs("if(typeof window.handleTvRemoteKey==='function') window.handleTvRemoteKey('subtitles');");
                    return true;
                case KeyEvent.KEYCODE_MENU:
                case KeyEvent.KEYCODE_INFO:
                    emitJs("if(typeof window.handleTvRemoteKey==='function') window.handleTvRemoteKey('menu');");
                    return true;
                case KeyEvent.KEYCODE_VOLUME_UP:
                case KeyEvent.KEYCODE_VOLUME_DOWN:
                case KeyEvent.KEYCODE_VOLUME_MUTE:
                    boolean volHandled = super.dispatchKeyEvent(event);
                    try {
                        AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
                        if (am != null) {
                            int max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
                            int cur = am.getStreamVolume(AudioManager.STREAM_MUSIC);
                            float ratio = max > 0 ? (float) cur / (float) max : 0.5f;
                            boolean muted = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && am.isStreamMute(AudioManager.STREAM_MUSIC);
                            emitJs("if(typeof window.onNativeVolumeChanged==='function') window.onNativeVolumeChanged(" + ratio + "," + (muted || cur == 0) + ");");
                        }
                    } catch (Exception ignored) {}
                    return volHandled;
                default:
                    break;
            }
        }
        return super.dispatchKeyEvent(event);
    }

    @Override
    public void onStart() {
        super.onStart();
        configureWebViewIfNeeded();
    }

    @Override
    public void onDestroy() {
        if (localStreamServer != null) {
            localStreamServer.stop();
            localStreamServer = null;
        }
        try {
            if (loudnessEnhancer != null) {
                loudnessEnhancer.release();
                loudnessEnhancer = null;
            }
        } catch (Exception ignored) {}
        super.onDestroy();
    }
}
