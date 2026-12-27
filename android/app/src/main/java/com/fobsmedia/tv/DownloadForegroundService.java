package com.fobsmedia.tv;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;

public class DownloadForegroundService extends Service {
    public static final String ACTION_START = "com.fobsmedia.tv.ACTION_START_DOWNLOAD";
    public static final String ACTION_STOP = "com.fobsmedia.tv.ACTION_STOP_DOWNLOAD";
    public static final String EXTRA_TITLE = "EXTRA_TITLE";
    public static final String CHANNEL_ID = "fobs_download_channel";
    public static final int NOTIFICATION_ID = 9988;

    private PowerManager.WakeLock serviceWakeLock = null;
    private WifiManager.WifiLock serviceWifiLock = null;

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannel();
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "FOBS TV Downloads",
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Background download service for FOBS TV");
            channel.setShowBadge(false);
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.createNotificationChannel(channel);
            }
        }
    }

    private static NotificationManager getNotificationManager(Context ctx) {
        return (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
    }

    public static void updateNotificationProgress(Context ctx, String title, int percent) {
        try {
            NotificationManager nm = getNotificationManager(ctx);
            if (nm == null) return;

            Intent launchIntent = new Intent(ctx, MainActivity.class);
            launchIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent pi = PendingIntent.getActivity(
                ctx,
                0,
                launchIntent,
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0
            );

            NotificationCompat.Builder builder = new NotificationCompat.Builder(ctx, CHANNEL_ID)
                .setContentTitle(title != null ? title : "FOBS TV Downloader")
                .setContentText(percent >= 100 ? "Download complete! 🎬" : "Downloading: " + percent + "%")
                .setSmallIcon(percent >= 100 ? android.R.drawable.stat_sys_download_done : android.R.drawable.stat_sys_download)
                .setContentIntent(pi)
                .setOngoing(percent < 100)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setCategory(NotificationCompat.CATEGORY_SERVICE);

            if (percent < 100) {
                builder.setProgress(100, Math.max(0, Math.min(100, percent)), false);
            } else {
                builder.setProgress(0, 0, false);
            }

            nm.notify(NOTIFICATION_ID, builder.build());
        } catch (Exception ignored) {}
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            stopForegroundServiceInternal();
            return START_NOT_STICKY;
        }

        String title = intent != null ? intent.getStringExtra(EXTRA_TITLE) : "FOBS TV Download";
        if (title == null || title.trim().isEmpty()) {
            title = "FOBS TV Video";
        }

        // Hold dedicated CPU WakeLock throughout download duration
        try {
            if (serviceWakeLock == null) {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    serviceWakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "FobsTV:ForegroundServiceWakeLock");
                    serviceWakeLock.setReferenceCounted(false);
                }
            }
            if (serviceWakeLock != null && !serviceWakeLock.isHeld()) {
                serviceWakeLock.acquire(180 * 60 * 1000L); // 3 hours limit
            }
        } catch (Exception ignored) {}

        // Hold high-performance Wi-Fi lock so Android never throttles download speed in background/screen-off
        try {
            if (serviceWifiLock == null) {
                WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
                if (wm != null) {
                    int mode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                        ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY
                        : WifiManager.WIFI_MODE_FULL_HIGH_PERF;
                    serviceWifiLock = wm.createWifiLock(mode, "FobsTV:DownloadWifiLock");
                    serviceWifiLock.setReferenceCounted(false);
                }
            }
            if (serviceWifiLock != null && !serviceWifiLock.isHeld()) {
                serviceWifiLock.acquire();
            }
        } catch (Exception ignored) {}

        Intent launchIntent = new Intent(this, MainActivity.class);
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(
            this,
            0,
            launchIntent,
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0
        );

        Notification notification = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("FOBS TV Downloader")
            .setContentText("Downloading in background: " + title)
            .setSmallIcon(android.R.drawable.stat_sys_download)
            .setContentIntent(pi)
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .build();

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
        } catch (Exception e) {
            startForeground(NOTIFICATION_ID, notification);
        }

        return START_STICKY;
    }

    private void stopForegroundServiceInternal() {
        try {
            if (serviceWifiLock != null && serviceWifiLock.isHeld()) {
                serviceWifiLock.release();
            }
            serviceWifiLock = null;
        } catch (Exception ignored) {}

        try {
            if (serviceWakeLock != null && serviceWakeLock.isHeld()) {
                serviceWakeLock.release();
            }
            serviceWakeLock = null;
        } catch (Exception ignored) {}

        try {
            stopForeground(true);
        } catch (Exception ignored) {}

        stopSelf();
    }

    @Override
    public void onDestroy() {
        stopForegroundServiceInternal();
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}

