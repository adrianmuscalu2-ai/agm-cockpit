package com.agm.cockpit;
import android.content.*;
public class AgmaReminderReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        if ("com.agm.cockpit.REMINDER_FIRE".equals(intent.getAction())) AgmaReminderStore.fire(context,intent.getStringExtra("key"));
        else if (Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction()) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(intent.getAction())
            || Intent.ACTION_TIME_CHANGED.equals(intent.getAction()) || Intent.ACTION_TIMEZONE_CHANGED.equals(intent.getAction())) AgmaReminderStore.restore(context);
    }
}
