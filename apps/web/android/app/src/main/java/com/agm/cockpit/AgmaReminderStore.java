package com.agm.cockpit;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import org.json.*;
import java.util.*;

/** Device-local, explicitly approved reminders. No credentials or calendar descriptions. */
final class AgmaReminderStore {
    static final String CHANNEL = "agma_calendar_reminders_v1";
    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("agma_reminders_v1", Context.MODE_PRIVATE); }
    static boolean notifications(Context c) {
        if (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return false;
        NotificationManager n = c.getSystemService(NotificationManager.class);
        if (!n.areNotificationsEnabled()) return false;
        NotificationChannel channel = Build.VERSION.SDK_INT >= 26 ? n.getNotificationChannel(CHANNEL) : null;
        return channel == null || channel.getImportance() != NotificationManager.IMPORTANCE_NONE;
    }
    static boolean exact(Context c) { return Build.VERSION.SDK_INT < 31 || c.getSystemService(AlarmManager.class).canScheduleExactAlarms(); }
    static void channel(Context c) {
        if(Build.VERSION.SDK_INT<26)return;
        NotificationChannel channel = new NotificationChannel(CHANNEL, "Mementouri AGMa", NotificationManager.IMPORTANCE_HIGH);
        channel.setDescription("Evenimentele activate explicit pe acest telefon");
        channel.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
        c.getSystemService(NotificationManager.class).createNotificationChannel(channel);
    }
    private static String key(String owner, String id) { return "event:" + owner + ":" + id; }
    private static void owner(Context c, String owner) {
        if (owner == null || !owner.matches("[a-f0-9]{64}")) throw new IllegalArgumentException("REMINDER_OWNER_REQUIRED");
        if (!owner.equals(prefs(c).getString("owner", ""))) throw new IllegalStateException("REMINDER_OWNER_CHANGED");
    }
    static synchronized void syncOwner(Context c, String owner) {
        if (owner == null || !owner.matches("[a-f0-9]{64}")) throw new IllegalArgumentException("REMINDER_OWNER_REQUIRED");
        if (!owner.equals(prefs(c).getString("owner", ""))) {
            clear(c);
            if (!prefs(c).edit().putString("owner", owner).commit()) throw new IllegalStateException("REMINDER_STORAGE_FAILED");
        }
    }
    static synchronized void clear(Context c) {
        for (String k : new ArrayList<>(prefs(c).getAll().keySet())) if (k.startsWith("event:")) cancelKey(c, k);
        if (!prefs(c).edit().clear().commit()) throw new IllegalStateException("REMINDER_STORAGE_FAILED");
    }
    private static PendingIntent pending(Context c, String key) {
        Intent intent = new Intent(c, AgmaReminderReceiver.class).setAction("com.agm.cockpit.REMINDER_FIRE")
            .setData(Uri.parse("agma-reminder://local/" + Uri.encode(key))).putExtra("key", key);
        return PendingIntent.getBroadcast(c, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
    private static void cancelKey(Context c, String key) {
        c.getSystemService(AlarmManager.class).cancel(pending(c, key));
        c.getSystemService(NotificationManager.class).cancel(key, 1);
        if (!prefs(c).edit().remove(key).commit()) throw new IllegalStateException("REMINDER_STORAGE_FAILED");
    }
    static synchronized void cancel(Context c, String owner, String id) { owner(c, owner); cancelKey(c, key(owner, id)); }
    static synchronized JSONArray list(Context c, String owner) throws JSONException {
        owner(c, owner); JSONArray result = new JSONArray();
        for (Map.Entry<String, ?> item : prefs(c).getAll().entrySet()) if (item.getKey().startsWith("event:" + owner + ":")) {
            JSONObject record=new JSONObject((String)item.getValue());
            if("SCHEDULED".equals(record.optString("state")) && (!notifications(c)||!exact(c))){
                c.getSystemService(AlarmManager.class).cancel(pending(c,item.getKey()));record.put("state","BLOCKED_PERMISSION");prefs(c).edit().putString(item.getKey(),record.toString()).commit();
            }
            result.put(record);
        }
        return result;
    }
    static synchronized JSONObject schedule(Context c, String owner, String id, String title, long start, int revision, int offset, String notificationEvidence, String scheduleEvidence) throws JSONException {
        owner(c, owner);
        if (!id.matches("[a-fA-F0-9-]{36}") || title.trim().isEmpty() || title.length() > 180 || revision < 1
            || !Arrays.asList(0,5,10,30).contains(offset) || !notificationEvidence.matches("[a-fA-F0-9-]{36}") || !scheduleEvidence.matches("[a-fA-F0-9-]{36}")) throw new IllegalArgumentException("REMINDER_INVALID");
        long fire = start - offset * 60000L;
        if (fire <= System.currentTimeMillis() || start > System.currentTimeMillis() + 366L*86400000) throw new IllegalArgumentException("REMINDER_TIME_INVALID");
        channel(c);
        if (!notifications(c)) throw new IllegalStateException("REMINDER_NOTIFICATIONS_DENIED");
        if (!exact(c)) throw new IllegalStateException("REMINDER_EXACT_ALARM_DENIED");
        String k = key(owner,id);
        if (!prefs(c).contains(k) && list(c,owner).length() >= 100) throw new IllegalStateException("REMINDER_LIMIT_REACHED");
        JSONObject record = new JSONObject().put("id",id).put("title",title.trim()).put("startAtEpochMs",start).put("fireAtEpochMs",fire)
            .put("revision",revision).put("offsetMinutes",offset).put("state","SCHEDULED")
            .put("notificationEvidence",notificationEvidence).put("scheduleEvidence",scheduleEvidence);
        cancelKey(c,k);
        if (!prefs(c).edit().putString(k,record.toString()).commit()) throw new IllegalStateException("REMINDER_STORAGE_FAILED");
        try { c.getSystemService(AlarmManager.class).setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,fire,pending(c,k)); }
        catch (RuntimeException e) { cancelKey(c,k); throw e; }
        return record;
    }
    static synchronized void restore(Context c) {
        for (Map.Entry<String, ?> entry : prefs(c).getAll().entrySet()) if (entry.getKey().startsWith("event:")) {
            try {
                JSONObject r = new JSONObject((String)entry.getValue());
                if (!"SCHEDULED".equals(r.optString("state"))) continue;
                long fire = r.getLong("fireAtEpochMs");
                if (fire <= System.currentTimeMillis()) r.put("state","EXPIRED");
                else if (!notifications(c) || !exact(c)) r.put("state","BLOCKED_PERMISSION");
                else c.getSystemService(AlarmManager.class).setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,fire,pending(c,entry.getKey()));
                prefs(c).edit().putString(entry.getKey(),r.toString()).commit();
            } catch (Exception ignored) { cancelKey(c,entry.getKey()); }
        }
    }
    static synchronized void fire(Context c, String k) {
        String active = prefs(c).getString("owner","");
        if (k == null || active.isEmpty() || !k.startsWith("event:"+active+":")) return;
        try {
            JSONObject r = new JSONObject(prefs(c).getString(k,"{}"));
            if (!"SCHEDULED".equals(r.optString("state"))) return;
            long now=System.currentTimeMillis(), fire=r.getLong("fireAtEpochMs");
            if (now < fire) return;
            if (now-fire > 15*60000L) { r.put("state","EXPIRED"); }
            else if (!notifications(c) || !exact(c)) { r.put("state","BLOCKED_PERMISSION"); }
            else {
                channel(c);
                Intent open=new Intent(c,MainActivity.class).setAction(Intent.ACTION_VIEW).putExtra("agmaOpenCalendar",true).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP);
                PendingIntent content=PendingIntent.getActivity(c,0,open,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
                Notification publicView=new androidx.core.app.NotificationCompat.Builder(c,CHANNEL).setSmallIcon(android.R.drawable.ic_popup_reminder).setContentTitle("AGMa").setContentText("Ai un memento. Deblochează pentru detalii.").build();
                Notification notification=new androidx.core.app.NotificationCompat.Builder(c,CHANNEL).setSmallIcon(android.R.drawable.ic_popup_reminder)
                    .setContentTitle("AGMa · Memento").setContentText(r.getString("title")).setContentIntent(content).setAutoCancel(true)
                    .setVisibility(Notification.VISIBILITY_PRIVATE).setPublicVersion(publicView).setCategory(Notification.CATEGORY_REMINDER).build();
                c.getSystemService(NotificationManager.class).notify(k,1,notification);
                r.put("state","DELIVERED").put("deliveredAtEpochMs",now);
            }
            prefs(c).edit().putString(k,r.toString()).commit();
        } catch (Exception ignored) { cancelKey(c,k); }
    }
}
