package cn.edu.haust.campusassistant;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * 处理课程实况通知上的快捷操作（取消本次提醒、一键开关勿扰）以及边界/自愈闹钟回调。
 */
public class LiveCourseActionReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        String action = intent.getAction();
        if (LiveCourseController.ACTION_MUTE_CURRENT.equals(action)) {
            NativePushReceiver.withShortWakeLock(context, "live_mute", 5_000L, () -> {
                String muteKey = intent.getStringExtra(LiveCourseController.EXTRA_MUTE_KEY);
                LiveCourseController.muteSession(context, muteKey);
            });
        } else if (LiveCourseController.ACTION_TOGGLE_DND.equals(action)) {
            NativePushReceiver.withShortWakeLock(context, "live_dnd", 5_000L, () -> {
                LiveCourseController.toggleManualDnd(context);
                LiveCourseController.refreshNow(context);
            });
        } else if (LiveCourseController.ACTION_LIVE_BOUNDARY.equals(action)) {
            NativePushReceiver.withShortWakeLock(context, "live_boundary", 5_000L, () -> {
                NativePushReceiver.rescheduleFromStorage(context);
                LiveCourseController.refreshNow(context);
            });
        } else if (LiveCourseController.ACTION_BEDTIME.equals(action)) {
            NativePushReceiver.withShortWakeLock(context, "bedtime", 5_000L, () ->
                    LiveCourseController.onBedtimeAlarm(context,
                            intent.getLongExtra(LiveCourseController.EXTRA_BEDTIME_TRIGGER, 0L))
            );
        } else if (DailyNoticeDigestController.ACTION_DAILY_NOTICE_DIGEST.equals(action)) {
            final PendingResult pending = goAsync();
            final Context appCtx = context.getApplicationContext();
            new Thread(() -> {
                try {
                    NativePushReceiver.withShortWakeLock(appCtx, "notice_digest", 15_000L, () ->
                            DailyNoticeDigestController.runDigestSync(appCtx, false)
                    );
                } finally {
                    pending.finish();
                }
            }).start();
        }
    }
}
