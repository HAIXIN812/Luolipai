package cn.edu.haust.campusassistant;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.os.Build;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "CampusWidget")
public class CampusWidgetPlugin extends Plugin {

    @PluginMethod
    public void syncSnapshot(PluginCall call) {
        Context ctx = getContext();
        JSObject snap = call.getObject("snapshot");
        if (snap != null) {
            CampusWidgetStore.saveSnapshot(ctx, snap.toString());
            CampusWidgetStore.refreshAllWidgets(ctx);
        }
        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void getAppearance(PluginCall call) {
        Context ctx = getContext();
        JSObject ret = new JSObject();
        ret.put("supported", true);
        ret.put("pinSupported", isPinSupported(ctx));
        ret.put("style", CampusWidgetStore.getStyle(ctx));
        ret.put("opacity", CampusWidgetStore.getOpacity(ctx));
        ret.put("showWeekend", CampusWidgetStore.getShowWeekend(ctx));
        call.resolve(ret);
    }

    @PluginMethod
    public void setAppearance(PluginCall call) {
        Context ctx = getContext();
        String style = call.getString("style", CampusWidgetStore.getStyle(ctx));
        Integer opacityObj = call.getInt("opacity", CampusWidgetStore.getOpacity(ctx));
        Boolean showWeekendObj = call.getBoolean("showWeekend", CampusWidgetStore.getShowWeekend(ctx));
        CampusWidgetStore.saveAppearance(
                ctx,
                style == null ? "glass" : style,
                opacityObj == null ? 86 : opacityObj,
                Boolean.TRUE.equals(showWeekendObj)
        );
        CampusWidgetStore.refreshAllWidgets(ctx);
        JSObject ret = new JSObject();
        ret.put("ok", true);
        ret.put("style", CampusWidgetStore.getStyle(ctx));
        ret.put("opacity", CampusWidgetStore.getOpacity(ctx));
        ret.put("showWeekend", CampusWidgetStore.getShowWeekend(ctx));
        call.resolve(ret);
    }

    @PluginMethod
    public void requestPinWidget(PluginCall call) {
        Context ctx = getContext();
        String kind = call.getString("kind", "today");
        Class<?> providerCls;
        if ("week".equals(kind)) {
            providerCls = WeekScheduleWidgetProvider.class;
        } else if ("status".equals(kind)) {
            providerCls = CampusStatusWidgetProvider.class;
        } else {
            providerCls = TodayScheduleWidgetProvider.class;
        }

        boolean requested = false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
                if (mgr != null && mgr.isRequestPinAppWidgetSupported()) {
                    ComponentName provider = new ComponentName(ctx, providerCls);
                    requested = mgr.requestPinAppWidget(provider, null, null);
                }
            } catch (Exception ignored) {
                requested = false;
            }
        }
        JSObject ret = new JSObject();
        ret.put("requested", requested);
        ret.put("pinSupported", isPinSupported(ctx));
        call.resolve(ret);
    }

    private static boolean isPinSupported(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return false;
        try {
            AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
            return mgr != null && mgr.isRequestPinAppWidgetSupported();
        } catch (Exception ignored) {
            return false;
        }
    }
}
