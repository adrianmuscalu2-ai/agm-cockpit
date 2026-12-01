package com.agm.cockpit;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.speech.RecognitionService;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.ByteArrayOutputStream;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

@CapacitorPlugin(
    name = "AgmCapability",
    permissions = @Permission(alias = "contacts", strings = { Manifest.permission.READ_CONTACTS })
)
public class AgmCapabilityPlugin extends Plugin {
    @PluginMethod
    public void getCapabilities(PluginCall call) {
        PackageManager packageManager = getContext().getPackageManager();
        JSObject out = new JSObject();
        out.put("sdkInt", Build.VERSION.SDK_INT);
        out.put("online", isOnline());
        out.put("speechRecognition", SpeechRecognizer.isRecognitionAvailable(getContext()));
        out.put(
            "onDeviceSpeechRecognition",
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
                && SpeechRecognizer.isOnDeviceRecognitionAvailable(getContext())
        );
        out.put("textToSpeech", hasService(new Intent(TextToSpeech.Engine.INTENT_ACTION_TTS_SERVICE)));
        out.put("camera", packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY));
        out.put("shareText", hasActivity(textIntent(Intent.ACTION_SEND)));
        out.put("processText", Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && hasActivity(textIntent(Intent.ACTION_PROCESS_TEXT)));
        out.put("translateText", Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && hasActivity(textIntent(Intent.ACTION_TRANSLATE)));
        out.put("assist", hasActivity(new Intent(Intent.ACTION_ASSIST)));
        out.put("voiceSettings", hasActivity(new Intent(Settings.ACTION_VOICE_INPUT_SETTINGS)));
        call.resolve(out);
    }

    @PluginMethod
    public void discoverActionTargets(PluginCall call) { call.resolve(AndroidApplicationRoutes.discover(getActivity())); }

    @PluginMethod
    public void discoverApplications(PluginCall call) {
        PackageManager packageManager = getContext().getPackageManager();
        Intent launcher = new Intent(Intent.ACTION_MAIN);
        launcher.addCategory(Intent.CATEGORY_LAUNCHER);
        List<ResolveInfo> resolved = packageManager.queryIntentActivities(launcher, PackageManager.MATCH_ALL);
        JSArray applications = new JSArray();
        Set<String> seen = new HashSet<>();
        for (ResolveInfo item : resolved) {
            if (item.activityInfo == null || item.activityInfo.applicationInfo == null) continue;
            ApplicationInfo application = item.activityInfo.applicationInfo;
            String packageName = application.packageName == null ? "" : application.packageName.trim();
            if (packageName.isEmpty() || !seen.add(packageName)) continue;
            CharSequence label = application.loadLabel(packageManager);
            JSObject entry = applicationEntry(packageManager, application, call.getBoolean("includeIcons", true));
            applications.put(entry);
        }
        JSObject result = new JSObject();
        result.put("applications", applications);
        call.resolve(result);
    }

    @PluginMethod
    public void inspectApplication(PluginCall call) {
        String packageName = call.getString("packageName", "").trim();
        if (!packageName.matches("^[A-Za-z][A-Za-z0-9_]*(\\.[A-Za-z][A-Za-z0-9_]*)+$")) {
            call.reject("INVALID_PACKAGE_IDENTIFIER");
            return;
        }
        PackageManager packageManager = getContext().getPackageManager();
        try {
            ApplicationInfo application = packageManager.getApplicationInfo(packageName, 0);
            Intent launchIntent = packageManager.getLaunchIntentForPackage(packageName);
            if (launchIntent == null) {
                call.reject("APPLICATION_NOT_LAUNCHABLE");
                return;
            }
            call.resolve(applicationEntry(packageManager, application));
        } catch (PackageManager.NameNotFoundException error) {
            call.reject("APPLICATION_NOT_INSTALLED_OR_NOT_VISIBLE");
        }
    }

    private JSObject applicationEntry(PackageManager packageManager, ApplicationInfo application) { return applicationEntry(packageManager, application, true); }

    private JSObject applicationEntry(PackageManager packageManager, ApplicationInfo application, boolean includeIcon) {
        String packageName = application.packageName == null ? "" : application.packageName.trim();
        CharSequence label = application.loadLabel(packageManager);
        JSObject entry = new JSObject();
        entry.put("packageName", packageName);
        entry.put("appName", label == null ? packageName : label.toString());
        if (includeIcon) entry.put("iconUri", iconDataUri(application.loadIcon(packageManager)));
        entry.put("systemApp", (application.flags & ApplicationInfo.FLAG_SYSTEM) != 0);
        entry.put("availability", "AVAILABLE");
        return entry;
    }

    private String iconDataUri(Drawable drawable) {
        final int size = 72;
        Bitmap bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);
        drawable.setBounds(0, 0, size, size);
        drawable.draw(canvas);
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        bitmap.compress(Bitmap.CompressFormat.PNG, 90, output);
        bitmap.recycle();
        return "data:image/png;base64," + Base64.encodeToString(output.toByteArray(), Base64.NO_WRAP);
    }

    @PluginMethod
    public void launchAssistant(PluginCall call) {
        call.resolve(DeviceHandoffIntents.launchAssistant(getActivity(), call.getString("contextText", "")));
    }

    @PluginMethod
    public void performDeviceHandoff(PluginCall call) {
        call.resolve(DeviceHandoffIntents.perform(
            getActivity(),
            call.getString("action", ""),
            call.getString("value", ""),
            call.getString("contextText", ""),
            call.getInt("hour"),
            call.getInt("minute"),
            call.getLong("startEpochMs"),
            call.getString("mimeType", ""),
            call.getString("contentUri", ""),
            call.getString("subject", ""),
            call.getString("navigationApp", ""),
            call.getString("targetPackage", "")
        ));
    }

    @PluginMethod
    public void checkContactsPermission(PluginCall call) {
        String state = getPermissionState("contacts").toString();
        PermissionProtocol.markObserved(getContext(), Manifest.permission.READ_CONTACTS, "granted".equals(state));
        JSObject result = new JSObject();
        result.put("state", state);
        call.resolve(result);
    }

    @PluginMethod
    public void requestContactsPermission(PluginCall call) {
        PermissionProtocol.markRequested(getContext(), Manifest.permission.READ_CONTACTS);
        requestPermissionForAlias("contacts", call, "contactsPermissionCallback");
    }

    @PermissionCallback
    private void contactsPermissionCallback(PluginCall call) {
        String state = getPermissionState("contacts").toString();
        PermissionProtocol.markRequestResult(getContext(), Manifest.permission.READ_CONTACTS, "granted".equals(state));
        JSObject result = new JSObject();
        result.put("state", state);
        call.resolve(result);
    }

    @PluginMethod
    public void resolveContact(PluginCall call) {
        if (getPermissionState("contacts") != PermissionState.GRANTED) {
            JSObject result = new JSObject();
            result.put("status", "PERMISSION_DENIED");
            result.put("reason", "CONTACTS_PERMISSION_REQUIRED");
            call.resolve(result);
            return;
        }
        call.resolve(DeviceContactResolver.resolve(getActivity(), call.getString("name", "")));
    }

    @PluginMethod
    public void getAndroidActionProtocolStatus(PluginCall call) {
        call.resolve(DeviceHandoffIntents.protocolStatus(getActivity()));
    }

    @PluginMethod
    public void shareWithAi(PluginCall call) {
        String text = call.getString("text", "").trim();
        String chooserTitle = call.getString("chooserTitle", "Share question").trim();
        if (text.isEmpty()) { call.reject("Text is missing", "ASSISTANT_TEXT_REQUIRED"); return; }
        if (chooserTitle.isEmpty()) chooserTitle = "Share question";
        Intent share = new Intent(Intent.ACTION_SEND);
        share.setType("text/plain");
        share.putExtra(Intent.EXTRA_TEXT, text);
        if (!hasActivity(share)) {
            JSObject out = new JSObject(); out.put("status", "UNAVAILABLE"); call.resolve(out); return;
        }
        Intent chooser = Intent.createChooser(share, chooserTitle);
        try { getActivity().startActivity(chooser); JSObject out = new JSObject(); out.put("status", "OPENED"); call.resolve(out); }
        catch (Exception error) { call.reject("AI share handoff failed", "ASSISTANT_SHARE_FAILED", error); }
    }

    @PluginMethod
    public void openAssistantSettings(PluginCall call) {
        call.resolve(DeviceHandoffIntents.openAssistantSettings(getActivity()));
    }

    @PluginMethod
    public void open(PluginCall call) {
        String capabilityId = call.getString("capabilityId", "");
        String value = call.getString("value", "").trim();
        Intent intent;
        if ("OPEN_DIALER".equals(capabilityId)) intent = new Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + Uri.encode(value)));
        else if ("OPEN_MAPS".equals(capabilityId)) intent = new Intent(Intent.ACTION_VIEW, Uri.parse("geo:0,0?q=" + Uri.encode(value)));
        else { call.reject("Capability is not allowlisted", "CAPABILITY_DENIED"); return; }
        if (value.isEmpty()) { call.reject("Capability value is missing", "CAPABILITY_INPUT_REQUIRED"); return; }
        if (intent.resolveActivity(getContext().getPackageManager()) == null) { JSObject out = new JSObject(); out.put("status", "UNAVAILABLE"); call.resolve(out); return; }
        try { getActivity().startActivity(intent); JSObject out = new JSObject(); out.put("status", "OPENED"); call.resolve(out); }
        catch (Exception error) { call.reject("System handoff failed", "CAPABILITY_HANDOFF_FAILED", error); }
    }

    private Intent textIntent(String action) {
        Intent intent = new Intent(action);
        intent.setType("text/plain");
        return intent;
    }

    private boolean hasActivity(Intent intent) {
        return intent.resolveActivity(getContext().getPackageManager()) != null;
    }

    private boolean hasService(Intent intent) {
        return !getContext().getPackageManager().queryIntentServices(intent, PackageManager.MATCH_DEFAULT_ONLY).isEmpty();
    }

    private boolean isOnline() {
        ConnectivityManager manager = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
        if (manager == null) return false;
        Network activeNetwork = manager.getActiveNetwork();
        if (activeNetwork == null) return false;
        NetworkCapabilities capabilities = manager.getNetworkCapabilities(activeNetwork);
        return capabilities != null
            && capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
            && capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
    }
}
