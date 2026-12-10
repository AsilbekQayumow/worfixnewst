package site.worfix.app.widgets;

import android.content.Context;
import android.os.Bundle;
import android.widget.RemoteViews;

import org.json.JSONObject;

import site.worfix.app.R;

/** Four quick buttons: walk, missions, map, play. Works from the cached labels, so it also shows when offline. */
public class QuickWidget extends WorfixWidget {
    @Override
    protected RemoteViews render(Context c, JSONObject d, Bundle options) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_quick);
        v.setTextViewText(R.id.q_walk_t, str(d, "labels.walk", "Walk"));
        v.setTextViewText(R.id.q_missions_t, str(d, "labels.missions", "Missions"));
        v.setTextViewText(R.id.q_map_t, str(d, "labels.map", "Map"));
        v.setTextViewText(R.id.q_play_t, str(d, "labels.play", "Play"));
        v.setOnClickPendingIntent(R.id.q_walk, open(c, "/app/map?walk=1", 220));
        v.setOnClickPendingIntent(R.id.q_missions, open(c, "/app/missions", 221));
        v.setOnClickPendingIntent(R.id.q_map, open(c, "/app/map", 222));
        v.setOnClickPendingIntent(R.id.q_play, open(c, "/app/play", 223));
        return v;
    }
}
