package dev.bloodnative.tour;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;
import org.json.JSONArray;

public final class PlasmaWidget extends AppWidgetProvider {
    static int update(Context context, String method, JSONArray args) {
        SharedPreferences.Editor edit = context.getSharedPreferences("plasma_widget", 0).edit();
        if (method.equals("clear") && args.length() == 0) {
            edit.clear();
        } else if (method.equals("set") && args.length() == 2 &&
                   args.opt(0) instanceof String && args.opt(1) instanceof String &&
                   args.optString(0).length() <= 64 && args.optString(1).length() <= 256) {
            edit.putString("title",args.optString(0)).putString("value",args.optString(1));
        } else {
            return 400;
        }
        edit.apply();
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager != null) {
            new PlasmaWidget().onUpdate(context,manager,manager.getAppWidgetIds(new ComponentName(context,PlasmaWidget.class)));
        }
        return 200;
    }

    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        SharedPreferences data = context.getSharedPreferences("plasma_widget",0);
        RemoteViews views = new RemoteViews(context.getPackageName(),R.layout.plasma_widget);
        views.setTextViewText(R.id.widget_title,data.getString("title",context.getApplicationInfo().loadLabel(context.getPackageManager()).toString()));
        views.setTextViewText(R.id.widget_value,data.getString("value","—"));
        Intent intent = new Intent(context,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP);
        views.setOnClickPendingIntent(R.id.widget_panel,PendingIntent.getActivity(context,0,intent,PendingIntent.FLAG_IMMUTABLE));
        if (ids.length > 0) manager.updateAppWidget(ids,views);
    }
}
