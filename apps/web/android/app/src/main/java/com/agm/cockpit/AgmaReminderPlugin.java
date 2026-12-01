package com.agm.cockpit;
import android.Manifest;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;

@CapacitorPlugin(name="AgmaReminder",permissions=@Permission(alias="notifications",strings={Manifest.permission.POST_NOTIFICATIONS}))
public class AgmaReminderPlugin extends Plugin {
    @PluginMethod public void status(PluginCall call) { JSObject r=new JSObject();r.put("notifications",AgmaReminderStore.notifications(getContext()));r.put("exact",AgmaReminderStore.exact(getContext()));call.resolve(r); }
    @PluginMethod public void requestNotifications(PluginCall call) {
        if(Build.VERSION.SDK_INT<33){status(call);return;}
        PermissionProtocol.markRequested(getContext(),Manifest.permission.POST_NOTIFICATIONS);
        requestPermissionForAlias("notifications",call,"notificationResult");
    }
    @PermissionCallback private void notificationResult(PluginCall call) {
        PermissionProtocol.markRequestResult(getContext(),Manifest.permission.POST_NOTIFICATIONS,AgmaReminderStore.notifications(getContext()));status(call);
    }
    @PluginMethod public void openExactSettings(PluginCall call) {
        if(Build.VERSION.SDK_INT>=31&&!AgmaReminderStore.exact(getContext()))getActivity().startActivity(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,Uri.parse("package:"+getContext().getPackageName())));
        status(call);
    }
    @PluginMethod public void syncOwner(PluginCall call) { try{AgmaReminderStore.syncOwner(getContext(),call.getString("owner",""));call.resolve();}catch(Exception e){call.reject(e.getMessage());} }
    @PluginMethod public void clear(PluginCall call) { try{AgmaReminderStore.clear(getContext());call.resolve();}catch(Exception e){call.reject(e.getMessage());} }
    @PluginMethod public void list(PluginCall call) { try{JSObject r=new JSObject();r.put("reminders",AgmaReminderStore.list(getContext(),call.getString("owner","")));call.resolve(r);}catch(Exception e){call.reject(e.getMessage());} }
    @PluginMethod public void cancel(PluginCall call) { try{AgmaReminderStore.cancel(getContext(),call.getString("owner",""),call.getString("id",""));call.resolve();}catch(Exception e){call.reject(e.getMessage());} }
    @PluginMethod public void schedule(PluginCall call) {
        try {
            if(!Boolean.TRUE.equals(call.getBoolean("confirmed",false)))throw new IllegalArgumentException("REMINDER_CONFIRMATION_REQUIRED");
            JSObject r=JSObject.fromJSONObject(AgmaReminderStore.schedule(getContext(),call.getString("owner",""),call.getString("id",""),call.getString("title",""),
                call.getLong("startAtEpochMs",0L),call.getInt("revision",0),call.getInt("offsetMinutes",0),call.getString("notificationEvidence",""),call.getString("scheduleEvidence","")));
            call.resolve(r);
        } catch(Exception e){call.reject(e.getMessage());}
    }
}
