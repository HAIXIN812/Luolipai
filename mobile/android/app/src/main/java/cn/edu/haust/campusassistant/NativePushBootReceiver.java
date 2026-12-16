package cn.edu.haust.campusassistant;

import android.app.AlarmManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * 监听系统开机、应用覆盖更新、跨日/改时间/改时区、精确闹钟权限变化，自动恢复普通提醒与课程实况排程。
 */
public class NativePushBootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        String action = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action)
                || Intent.ACTION_LOCKED_BOOT_COMPLETED.equals(action)
                || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
                || Intent.ACTION_DATE_CHANGED.equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(action)
                || AlarmManager.ACTION_SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED.equals(action)) {
            NativePushReceiver.rescheduleFromStorage(context);
            LiveCourseController.refreshNow(context);
            LiveCourseController.scheduleBedtime(context);
            DailyNoticeDigestController.scheduleNext(context);
            CampusWidgetStore.refreshAllWidgets(context);
        }
    }
}
