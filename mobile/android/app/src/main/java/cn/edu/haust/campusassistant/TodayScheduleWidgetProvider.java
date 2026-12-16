package cn.edu.haust.campusassistant;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;

public class TodayScheduleWidgetProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        if (appWidgetIds == null) return;
        for (int id : appWidgetIds) {
            updateWidget(context, appWidgetManager, id);
        }
    }

    public static void updateWidget(Context ctx, AppWidgetManager mgr, int appWidgetId) {
        try {
            mgr.updateAppWidget(
                    appWidgetId,
                    CampusWidgetStore.buildTodayRemoteViews(ctx, 31001 + (appWidgetId & 0xFF))
            );
        } catch (Exception ignored) {
        }
    }
}
