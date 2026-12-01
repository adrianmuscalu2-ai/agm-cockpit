package com.agm.cockpit;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.provider.CalendarContract;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import java.util.HashSet;
import java.util.Set;

/** Reports actual Android handlers, not inferred capabilities from app names. */
final class AndroidApplicationRoutes {
    static JSObject discover(Activity activity) {
        JSObject routes = new JSObject();
        routes.put("NAVIGATION", handlers(activity,new Intent(Intent.ACTION_VIEW,Uri.parse("geo:0,0?q=Berlin"))));
        routes.put("DIAL", handlers(activity,new Intent(Intent.ACTION_DIAL,Uri.parse("tel:000"))));
        routes.put("EMAIL_DRAFT", handlers(activity,new Intent(Intent.ACTION_SENDTO,Uri.parse("mailto:"))));
        routes.put("SHARE", handlers(activity,new Intent(Intent.ACTION_SEND).setType("text/plain")));
        routes.put("CALENDAR", handlers(activity,new Intent(Intent.ACTION_INSERT).setData(CalendarContract.Events.CONTENT_URI)));
        JSObject result=new JSObject();result.put("routes",routes);result.put("observedAtEpochMs",System.currentTimeMillis());return result;
    }
    private static JSArray handlers(Activity activity,Intent intent) {
        PackageManager manager=activity.getPackageManager();JSArray rows=new JSArray();Set<String> seen=new HashSet<>();
        for(ResolveInfo info:manager.queryIntentActivities(intent,PackageManager.MATCH_DEFAULT_ONLY)) {
            if(info.activityInfo==null||!info.activityInfo.exported||!info.activityInfo.enabled||!info.activityInfo.applicationInfo.enabled)continue;
            String name=info.activityInfo.packageName;
            if(name.equals(activity.getPackageName())||!seen.add(name))continue;
            JSObject row=new JSObject();row.put("packageName",name);row.put("appName",String.valueOf(info.activityInfo.applicationInfo.loadLabel(manager)));rows.put(row);
        }
        return rows;
    }
}
