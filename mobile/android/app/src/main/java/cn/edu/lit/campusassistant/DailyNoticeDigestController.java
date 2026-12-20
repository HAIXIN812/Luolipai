package cn.edu.lit.campusassistant;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 每日定时校园通知午报（默认 12:00）：
 * 基于本机已同步的洛理教务通知缓存，筛出过去 24 小时内（昨日/今日）且未推送过的新通知，
 * 汇总为一条原生通知。
 */
public final class DailyNoticeDigestController {
    private static final String TAG = "DailyNoticeDigest";

    public static final String ACTION_DAILY_NOTICE_DIGEST = "cn.edu.lit.campusassistant.ACTION_DAILY_NOTICE_DIGEST";
    private static final int DIGEST_ALARM_REQ = 20260920;
    private static final int DIGEST_NOTIF_ID = 20260921;

    private static final String KEY_ENABLED = "notice_digest_enabled";
    private static final String KEY_TIME = "notice_digest_time";
    private static final String KEY_COLLEGES = "notice_digest_colleges_json";
    private static final String KEY_FALLBACK_NOTICES = "notice_digest_fallback_json";
    private static final String KEY_PUSHED_KEYS = "notice_digest_pushed_keys_json";

    private static final Pattern CN_DATE_RE = Pattern.compile("(20\\d\\d)\\s*年\\s*(\\d{1,2})\\s*月\\s*(\\d{1,2})\\s*日");
    private static final Pattern ISO_DATE_RE = Pattern.compile("(20\\d\\d)[-/.](\\d{1,2})[-/.](\\d{1,2})");

    private DailyNoticeDigestController() {}

    public static final class DigestItem {
        public final String key;
        public final String sourceName;
        public final String title;
        public final String date;

        public DigestItem(String key, String sourceName, String title, String date) {
            this.key = key;
            this.sourceName = sourceName;
            this.title = title;
            this.date = date;
        }
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(NativePushReceiver.PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static void saveConfig(Context ctx, boolean enabled, String timeHm, JSONArray colleges, JSONArray fallbackNotices) {
        String safeTime = (timeHm != null && timeHm.matches("\\d{2}:\\d{2}")) ? timeHm : "12:00";
        SharedPreferences.Editor editor = prefs(ctx).edit()
                .putBoolean(KEY_ENABLED, enabled)
                .putString(KEY_TIME, safeTime);
        if (colleges != null) editor.putString(KEY_COLLEGES, colleges.toString());
        if (fallbackNotices != null) editor.putString(KEY_FALLBACK_NOTICES, fallbackNotices.toString());
        editor.apply();
        scheduleNext(ctx);
    }

    public static void clearAll(Context ctx) {
        prefs(ctx).edit()
                .putBoolean(KEY_ENABLED, false)
                .remove(KEY_FALLBACK_NOTICES)
                .remove(KEY_PUSHED_KEYS)
                .apply();
        cancelAlarm(ctx);
    }

    public static void scheduleNext(Context ctx) {
        SharedPreferences p = prefs(ctx);
        if (!p.getBoolean(KEY_ENABLED, false)) {
            cancelAlarm(ctx);
            return;
        }
        String hm = p.getString(KEY_TIME, "12:00");
        int hour = 12;
        int minute = 0;
        try {
            String[] parts = hm.split(":");
            hour = Math.max(0, Math.min(23, Integer.parseInt(parts[0])));
            minute = Math.max(0, Math.min(59, Integer.parseInt(parts[1])));
        } catch (Exception ignored) {}

        Calendar cal = Calendar.getInstance();
        cal.set(Calendar.HOUR_OF_DAY, hour);
        cal.set(Calendar.MINUTE, minute);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        if (cal.getTimeInMillis() <= System.currentTimeMillis() + 10_000L) {
            cal.add(Calendar.DAY_OF_YEAR, 1);
        }

        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent intent = new Intent(ctx, LiveCourseActionReceiver.class).setAction(ACTION_DAILY_NOTICE_DIGEST);
        PendingIntent pi = PendingIntent.getBroadcast(
                ctx, DIGEST_ALARM_REQ, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        NativePushReceiver.scheduleSingleAlarm(ctx, am, cal.getTimeInMillis(), pi, NativePushReceiver.canUseExactAlarms(ctx), true);
    }

    private static void cancelAlarm(Context ctx) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent intent = new Intent(ctx, LiveCourseActionReceiver.class).setAction(ACTION_DAILY_NOTICE_DIGEST);
        PendingIntent pi = PendingIntent.getBroadcast(
                ctx, DIGEST_ALARM_REQ, intent, PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE
        );
        if (pi != null) {
            am.cancel(pi);
            pi.cancel();
        }
    }

    /** 在后台线程执行筛选过去 24h 新通知并发送原生通知；洛理派仅基于本机已同步的教务通知缓存 */
    public static int runDigestSync(Context ctx, boolean isManualTest) {
        try {
            Map<String, DigestItem> collected = new LinkedHashMap<>();

            mergeFallbackCache(ctx, collected);

            SimpleDateFormat fmt = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
            Calendar cal = Calendar.getInstance();
            String today = fmt.format(cal.getTime());
            cal.add(Calendar.DAY_OF_YEAR, -1);
            String yesterday = fmt.format(cal.getTime());

            Set<String> pushed = readPushedKeys(ctx);
            List<DigestItem> fresh24h = new ArrayList<>();
            List<DigestItem> any24h = new ArrayList<>();

            for (DigestItem item : collected.values()) {
                if (today.equals(item.date) || yesterday.equals(item.date)) {
                    any24h.add(item);
                    if (!pushed.contains(item.key)) {
                        fresh24h.add(item);
                    }
                }
            }

            List<DigestItem> target = !fresh24h.isEmpty()
                    ? fresh24h
                    : (isManualTest ? (!any24h.isEmpty() ? any24h : new ArrayList<>(collected.values())) : new ArrayList<>());

            if (target.isEmpty()) {
                if (isManualTest) {
                    NativePushReceiver.showNotification(
                            ctx,
                            DIGEST_NOTIF_ID,
                            NativePushReceiver.CHANNEL_DIGEST,
                            "校园通知午报测试",
                            "过去 24 小时暂无新发布通知；有新通知时将在每日定时汇总推送。",
                            "notices"
                    );
                }
                return 0;
            }

            int showCount = Math.min(target.size(), 5);
            StringBuilder body = new StringBuilder();
            for (int i = 0; i < showCount; i++) {
                DigestItem it = target.get(i);
                if (i > 0) body.append('\n');
                body.append("· [").append(it.sourceName).append("] ").append(it.title);
            }
            if (target.size() > showCount) {
                body.append("\n… 等共 ").append(target.size()).append(" 条新通知，点击查看全部");
            }

            String title = isManualTest && fresh24h.isEmpty()
                    ? "校园通知午报（预览最近 " + showCount + " 条）"
                    : "校园通知午报 · 过去24h新增 " + target.size() + " 条";

            NativePushReceiver.showNotification(
                    ctx,
                    DIGEST_NOTIF_ID,
                    NativePushReceiver.CHANNEL_DIGEST,
                    title,
                    body.toString(),
                    "notices"
            );

            if (!isManualTest) {
                for (DigestItem it : fresh24h) pushed.add(it.key);
                savePushedKeys(ctx, pushed);
            }
            return target.size();
        } catch (Exception e) {
            Log.w(TAG, "runDigestSync failed: " + e.getMessage());
            return 0;
        } finally {
            if (!isManualTest) scheduleNext(ctx);
        }
    }

    private static void mergeFallbackCache(Context ctx, Map<String, DigestItem> out) {
        try {
            JSONArray arr = new JSONArray(prefs(ctx).getString(KEY_FALLBACK_NOTICES, "[]"));
            for (int i = 0; i < arr.length(); i++) {
                JSONObject row = arr.optJSONObject(i);
                if (row == null) continue;
                String key = row.optString("key", "").trim();
                String sourceName = row.optString("sourceName", "校园通知").trim();
                String title = cleanText(row.optString("title", ""));
                String date = normalizeDate(row.optString("date", ""));
                if (key.isEmpty() || title.isEmpty() || out.containsKey(key)) continue;
                out.put(key, new DigestItem(key, sourceName, title, date));
            }
        } catch (Exception ignored) {}
    }

    private static String cleanText(String raw) {
        return raw == null ? "" : raw.replaceAll("\\s+", " ").trim();
    }

    private static String normalizeDate(String raw) {
        if (raw == null || raw.isEmpty()) return "";
        String extracted = extractDateFromText(raw);
        return extracted.isEmpty() ? raw.substring(0, Math.min(10, raw.length())) : extracted;
    }

    private static String extractDateFromText(String text) {
        if (text == null) return "";
        Matcher cn = CN_DATE_RE.matcher(text);
        if (cn.find()) {
            return String.format(Locale.US, "%s-%02d-%02d", cn.group(1), Integer.parseInt(cn.group(2)), Integer.parseInt(cn.group(3)));
        }
        Matcher iso = ISO_DATE_RE.matcher(text);
        if (iso.find()) {
            return String.format(Locale.US, "%s-%02d-%02d", iso.group(1), Integer.parseInt(iso.group(2)), Integer.parseInt(iso.group(3)));
        }
        return "";
    }

    private static Set<String> readPushedKeys(Context ctx) {
        Set<String> set = new HashSet<>();
        try {
            JSONArray arr = new JSONArray(prefs(ctx).getString(KEY_PUSHED_KEYS, "[]"));
            for (int i = 0; i < arr.length(); i++) {
                String k = arr.optString(i, "");
                if (!k.isEmpty()) set.add(k);
            }
        } catch (Exception ignored) {}
        return set;
    }

    private static void savePushedKeys(Context ctx, Set<String> keys) {
        List<String> list = new ArrayList<>(keys);
        if (list.size() > 200) list = list.subList(list.size() - 200, list.size());
        JSONArray arr = new JSONArray();
        for (String k : list) arr.put(k);
        prefs(ctx).edit().putString(KEY_PUSHED_KEYS, arr.toString()).apply();
    }
}
