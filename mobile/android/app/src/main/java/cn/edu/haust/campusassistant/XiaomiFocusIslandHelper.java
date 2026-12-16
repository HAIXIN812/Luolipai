package cn.edu.haust.campusassistant;

import android.app.Notification;
import android.content.Context;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.os.Bundle;

import org.json.JSONObject;

import java.util.Locale;

/**
 * 小米澎湃 OS（HyperOS 2/3）焦点通知与超级岛双轨兼容工具：
 * - 仅在 Xiaomi / Redmi / POCO 设备上附加规范的 miui.focus.param (param_v2 + param_island) 与 miui.focus.pics；
 * - Android 16（API 36）同时保留系统原生 Promoted Ongoing + ProgressStyle；
 * - 未入小米企业白名单的 Android 15 及以下设备会自动安全忽略该字段并降级为常驻进度通知，不影响稳定性。
 */
public final class XiaomiFocusIslandHelper {
    private static final String KEY_FOCUS_PARAM = "miui.focus.param";
    private static final String KEY_FOCUS_PICS = "miui.focus.pics";
    private static final String PIC_APP_KEY = "miui.focus.pic_app";

    private XiaomiFocusIslandHelper() {}

    public static boolean isXiaomiDevice() {
        String manufacturer = Build.MANUFACTURER == null ? "" : Build.MANUFACTURER.toLowerCase(Locale.ROOT);
        String brand = Build.BRAND == null ? "" : Build.BRAND.toLowerCase(Locale.ROOT);
        return manufacturer.contains("xiaomi")
                || manufacturer.contains("redmi")
                || manufacturer.contains("poco")
                || brand.contains("xiaomi")
                || brand.contains("redmi")
                || brand.contains("poco");
    }

    /**
     * 向 Notification.Builder 附加小米焦点通知 / 超级岛 param_v2 扩展参数。
     *
     * @param business       业务标识（如 "kexiaomiao_course" / "kexiaomiao_charge"）
     * @param title          主标题（课程名 / 充电桩名）
     * @param content        副标题（倒计时 / 进度说明）
     * @param shortChip      岛上紧凑胶囊短文本（建议 <= 5 字符）
     * @param progress       0..100 进度百分比
     * @param accentColorHex 主题色（如 "#5560F5"）
     */
    public static void attachFocusParams(
            Context ctx,
            Notification.Builder builder,
            String business,
            String title,
            String content,
            String shortChip,
            int progress,
            String accentColorHex
    ) {
        // Android 16 (API 36) 及以上走纯净原生 Promoted Ongoing + ProgressStyle，不附加私有 miui.focus.param 以免触发小米白名单拦截
        if (Build.VERSION.SDK_INT >= 36 || !isXiaomiDevice() || ctx == null || builder == null) return;
        try {
            int safeProgress = Math.max(0, Math.min(100, progress));
            String safeTitle = safeStr(title, 18);
            String safeContent = safeStr(content, 32);
            String safeChip = safeStr(shortChip, 6);
            String colorHex = (accentColorHex == null || accentColorHex.trim().isEmpty()) ? "#5560F5" : accentColorHex;

            JSONObject baseInfo = new JSONObject();
            baseInfo.put("type", 2);
            baseInfo.put("title", safeTitle);
            baseInfo.put("content", safeContent);
            baseInfo.put("subContent", safeChip);
            baseInfo.put("colorTitle", "#1A1A1A");
            baseInfo.put("colorTitleDark", "#F5F7FA");

            JSONObject progressInfo = new JSONObject();
            progressInfo.put("progress", safeProgress);
            progressInfo.put("colorProgress", colorHex);

            JSONObject imageTextLeft = new JSONObject();
            imageTextLeft.put("type", 1);
            JSONObject picInfo = new JSONObject();
            picInfo.put("type", 1);
            picInfo.put("pic", PIC_APP_KEY);
            imageTextLeft.put("picInfo", picInfo);

            JSONObject textInfoLeft = new JSONObject();
            textInfoLeft.put("title", safeStr(safeTitle, 8));
            imageTextLeft.put("textInfo", textInfoLeft);

            JSONObject textInfoRight = new JSONObject();
            textInfoRight.put("title", safeChip);
            textInfoRight.put("showHighlightColor", true);

            JSONObject bigIslandArea = new JSONObject();
            bigIslandArea.put("imageTextInfoLeft", imageTextLeft);
            bigIslandArea.put("sameWidthDigitInfo", textInfoRight);

            JSONObject smallIslandArea = new JSONObject();
            smallIslandArea.put("combinePicInfo", new JSONObject()
                    .put("picInfo", new JSONObject().put("type", 1).put("pic", PIC_APP_KEY)));

            JSONObject paramIsland = new JSONObject();
            paramIsland.put("islandProperty", 1);
            paramIsland.put("highlightColor", colorHex);
            paramIsland.put("bigIslandArea", bigIslandArea);
            paramIsland.put("smallIslandArea", smallIslandArea);

            JSONObject paramV2 = new JSONObject();
            paramV2.put("business", business);
            paramV2.put("ticker", safeTitle + " · " + safeChip);
            paramV2.put("tickerPic", PIC_APP_KEY);
            paramV2.put("enableFloat", false);
            paramV2.put("islandFirstFloat", false);
            paramV2.put("updatable", true);
            paramV2.put("baseInfo", baseInfo);
            paramV2.put("progressInfo", progressInfo);
            paramV2.put("param_island", paramIsland);

            JSONObject root = new JSONObject();
            root.put("param_v2", paramV2);

            Bundle extras = builder.getExtras();
            extras.putString(KEY_FOCUS_PARAM, root.toString());

            Bundle pics = new Bundle();
            pics.putParcelable(PIC_APP_KEY, Icon.createWithResource(ctx, R.drawable.ic_stat_kexiaomiao));
            extras.putBundle(KEY_FOCUS_PICS, pics);
        } catch (Exception ignored) {
            // 任何字段序列化异常绝不影响标准 Android 通知下发
        }
    }

    private static String safeStr(String raw, int maxLen) {
        if (raw == null) return "";
        String s = raw.trim();
        if (s.length() <= maxLen) return s;
        return s.substring(0, maxLen);
    }
}
