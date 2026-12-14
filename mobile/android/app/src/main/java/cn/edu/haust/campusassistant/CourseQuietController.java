package cn.edu.haust.campusassistant;

import android.app.NotificationManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.media.AudioManager;
import android.os.Build;
import android.util.Log;

import static android.app.NotificationManager.INTERRUPTION_FILTER_ALL;
import static android.app.NotificationManager.INTERRUPTION_FILTER_PRIORITY;
import static android.app.NotificationManager.INTERRUPTION_FILTER_UNKNOWN;
import static android.media.AudioManager.STREAM_MUSIC;

final class CourseQuietController {
    private static final String TAG = "CourseQuiet";
    private static final String KEY_AUTO_DND = "live_auto_dnd";
    private static final String KEY_AUTO_MUTE_MEDIA = "live_auto_mute_media";
    private static final String KEY_SOUND_MODE = "live_sound_mode";
    private static final String KEY_LEAD_MINUTES = "live_quiet_lead_minutes";
    private static final String KEY_RESTORE_MINUTES = "live_quiet_restore_minutes";
    private static final String KEY_MEDIA_OWNED = "live_quiet_media_owned";
    private static final String KEY_PREVIOUS_VOLUME = "live_quiet_prev_volume";
    private static final String KEY_PREVIOUS_RINGER = "live_quiet_prev_ringer";
    private static final String KEY_APPLIED_RINGER = "live_quiet_applied_ringer";
    private static final String KEY_DND_OWNED = "live_dnd_owned";
    private static final String KEY_PREVIOUS_FILTER = "live_dnd_prev_filter";
    private static final String KEY_MANUAL_DND = "live_quiet_manual_dnd";

    private CourseQuietController() {}

    static void saveConfig(SharedPreferences.Editor edit, boolean autoDnd, boolean autoMuteMedia,
                           String soundMode, int leadMinutes, int restoreMinutes) {
        edit.putBoolean(KEY_AUTO_DND, autoDnd)
                .putBoolean(KEY_AUTO_MUTE_MEDIA, autoMuteMedia)
                .putString(KEY_SOUND_MODE, soundMode)
                .putInt(KEY_LEAD_MINUTES, quietMinutes(leadMinutes))
                .putInt(KEY_RESTORE_MINUTES, quietMinutes(restoreMinutes));
    }

    private static int quietMinutes(int minutes) {
        return minutes == 5 || minutes == 10 ? minutes : 0;
    }

    static boolean isEnabled(SharedPreferences prefs) {
        return prefs.getBoolean(KEY_AUTO_DND, false) || prefs.getBoolean(KEY_AUTO_MUTE_MEDIA, false);
    }

    static long leadMs(SharedPreferences prefs) {
        return prefs.getInt(KEY_LEAD_MINUTES, 0) * 60_000L;
    }

    static long restoreDelayMs(SharedPreferences prefs) {
        return prefs.getInt(KEY_RESTORE_MINUTES, 0) * 60_000L;
    }

    static void update(Context ctx, SharedPreferences prefs, boolean inQuietWindow) {
        boolean autoDnd = inQuietWindow && prefs.getBoolean(KEY_AUTO_DND, false);
        boolean autoMute = inQuietWindow && prefs.getBoolean(KEY_AUTO_MUTE_MEDIA, false);
        boolean dndOwned = prefs.getBoolean(KEY_DND_OWNED, false);
        boolean mediaOwned = prefs.getBoolean(KEY_MEDIA_OWNED, false);
        boolean manualDnd = prefs.getBoolean(KEY_MANUAL_DND, false);
        if (!autoDnd && manualDnd) prefs.edit().remove(KEY_MANUAL_DND).apply();
        if (!autoDnd && !autoMute && !dndOwned && !mediaOwned) return;

        NotificationManager notifications = ctx.getSystemService(NotificationManager.class);
        AudioManager audio = ctx.getSystemService(AudioManager.class);
        boolean dndAccess = notifications != null && notifications.isNotificationPolicyAccessGranted();
        int previousFilter = autoDnd && dndAccess && !dndOwned && !manualDnd
                ? notifications.getCurrentInterruptionFilter() : INTERRUPTION_FILTER_UNKNOWN;

        if (!autoMute && mediaOwned && audio != null) restoreMedia(prefs, audio);
        if (!autoDnd && dndOwned) {
            restoreDnd(prefs, notifications, dndAccess, Build.VERSION.SDK_INT >= 35);
        }
        if (autoMute && !mediaOwned && audio != null) {
            muteMedia(prefs, audio);
        }
        if (previousFilter != INTERRUPTION_FILTER_UNKNOWN) {
            enterDnd(prefs, notifications, previousFilter);
        }
    }

    private static void muteMedia(SharedPreferences prefs, AudioManager audio) {
        if (audio.isVolumeFixed()) return;
        int previousVolume = audio.getStreamVolume(STREAM_MUSIC);
        int previousRinger = audio.getRingerMode();
        int ringer = "vibrate".equals(prefs.getString(KEY_SOUND_MODE, "silent"))
                ? AudioManager.RINGER_MODE_VIBRATE : AudioManager.RINGER_MODE_SILENT;
        if (!prefs.edit().putBoolean(KEY_MEDIA_OWNED, true)
                .putInt(KEY_PREVIOUS_VOLUME, previousVolume)
                .putInt(KEY_PREVIOUS_RINGER, previousRinger)
                .putInt(KEY_APPLIED_RINGER, ringer).commit()) return;
        try {
            audio.setStreamVolume(STREAM_MUSIC, 0, 0);
        } catch (RuntimeException e) {
            prefs.edit().remove(KEY_MEDIA_OWNED).apply();
            Log.w(TAG, "Unable to mute media", e);
            return;
        }
        try {
            // Android rejects ringer changes that affect DND when policy access is unavailable.
            audio.setRingerMode(ringer);
        } catch (RuntimeException e) {
            prefs.edit().remove(KEY_APPLIED_RINGER).apply();
            Log.d(TAG, "System disallowed the requested ringer mode", e);
        }
    }

    private static void restoreMedia(SharedPreferences prefs, AudioManager audio) {
        try {
            if (audio.getStreamVolume(STREAM_MUSIC) == 0) {
                audio.setStreamVolume(STREAM_MUSIC, prefs.getInt(KEY_PREVIOUS_VOLUME, 0), 0);
            }
        } catch (RuntimeException e) {
            Log.w(TAG, "Unable to restore media volume", e);
        }
        try {
            if (audio.getRingerMode() == prefs.getInt(KEY_APPLIED_RINGER, -1)) {
                audio.setRingerMode(prefs.getInt(KEY_PREVIOUS_RINGER, AudioManager.RINGER_MODE_NORMAL));
            }
        } catch (RuntimeException e) {
            Log.d(TAG, "System disallowed restoring the ringer mode", e);
        }
        prefs.edit().remove(KEY_MEDIA_OWNED).remove(KEY_APPLIED_RINGER).apply();
    }

    private static void enterDnd(SharedPreferences prefs, NotificationManager notifications, int previousFilter) {
        if (!prefs.edit().putBoolean(KEY_DND_OWNED, true)
                .putInt(KEY_PREVIOUS_FILTER, previousFilter).commit()) return;
        try {
            notifications.setInterruptionFilter(INTERRUPTION_FILTER_PRIORITY);
        } catch (RuntimeException e) {
            prefs.edit().remove(KEY_DND_OWNED).apply();
            Log.w(TAG, "Unable to enable course DND", e);
        }
    }

    private static void restoreDnd(SharedPreferences prefs, NotificationManager notifications,
                                   boolean dndAccess, boolean appScopedDnd) {
        try {
            if (dndAccess) {
                if (appScopedDnd) {
                    // Release this app's rule. User and system rules keep their own filters.
                    notifications.setInterruptionFilter(INTERRUPTION_FILTER_ALL);
                } else if (notifications.getCurrentInterruptionFilter() == INTERRUPTION_FILTER_PRIORITY) {
                    notifications.setInterruptionFilter(prefs.getInt(KEY_PREVIOUS_FILTER, INTERRUPTION_FILTER_ALL));
                }
            }
        } catch (RuntimeException e) {
            Log.w(TAG, "Unable to release course DND", e);
        }
        prefs.edit().remove(KEY_DND_OWNED).apply();
    }

    static void onManualDndChange(SharedPreferences prefs) {
        prefs.edit().remove(KEY_DND_OWNED).putBoolean(KEY_MANUAL_DND, true).apply();
    }
}
