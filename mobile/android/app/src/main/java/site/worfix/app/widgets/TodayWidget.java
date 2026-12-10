package site.worfix.app.widgets;

import android.content.Context;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONObject;

import site.worfix.app.R;

/** Today: the daily gift, ground that was taken (with the hours left to win it back), the streak and the level. */
public class TodayWidget extends WorfixWidget {
    @Override
    protected RemoteViews render(Context c, JSONObject d, Bundle options) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_today);
        JSONObject gift = d.optJSONObject("gift"), defend = d.optJSONObject("defend");
        boolean ready = gift != null && gift.optBoolean("ready", false);
        v.setTextViewText(R.id.t_gift, str(d, "gift.text", ""));
        v.setTextViewText(R.id.t_gift_hint, str(d, "gift.hint", ""));
        v.setTextColor(R.id.t_gift, c.getColor(ready ? R.color.worfix_green : R.color.w_ink));
        boolean taken = defend != null;
        v.setViewVisibility(R.id.t_defend_box, taken ? View.VISIBLE : View.GONE);
        if (taken) {
            v.setTextViewText(R.id.t_defend, str(d, "defend.text", ""));
            v.setTextViewText(R.id.t_defend_hint, str(d, "defend.hint", ""));
        }
        v.setTextViewText(R.id.t_streak, str(d, "streak.text", ""));
        v.setTextViewText(R.id.t_level, str(d, "level.title", ""));
        // The tall widget shows everything; a short one keeps only the most urgent line.
        boolean tall = heightDp(options, 110) >= 110;
        v.setViewVisibility(R.id.t_streak_row, tall && !taken ? View.VISIBLE : View.GONE);
        // Taken ground → missions to win it back; gift ready → the map (chests); otherwise the home screen.
        String go = taken ? "/app/missions" : ready ? "/app/map" : "/app";
        v.setOnClickPendingIntent(R.id.w_root, open(c, go, 210));
        return v;
    }
}
