package com.agm.cockpit;

import android.app.KeyguardManager;
import android.content.Intent;
import android.os.Bundle;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.CapConfig;

/** Restricted asset entry point. Never loads the private cockpit above keyguard. */
public final class AgmaLockedAssistantActivity extends BridgeActivity {
    private boolean audioAllowed;
    private boolean unlocking;
    private final android.os.Handler timeout = new android.os.Handler(android.os.Looper.getMainLooper());
    @Override public void onCreate(Bundle state) {
        config = new CapConfig.Builder(this).setStartPath("/locked-assistant.html").create();
        registerPlugin(AgmAudioPlugin.class);
        registerPlugin(AgmCapabilityPlugin.class);
        registerPlugin(AgmLockedAssistantPlugin.class);
        super.onCreate(state);
        timeout.postDelayed(this::finish, 65_000L);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        if (android.os.Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        }
    }

    void unlockAndContinue() {
        KeyguardManager keyguard = (KeyguardManager) getSystemService(KEYGUARD_SERVICE);
        if (keyguard == null) return; // Fail closed if lock state is unavailable.
        if (!keyguard.isDeviceLocked()) { openPrivateAssistant(); return; }
        unlocking = true;
        keyguard.requestDismissKeyguard(this, new KeyguardManager.KeyguardDismissCallback() {
            @Override public void onDismissSucceeded() {
                if (!isFinishing() && !keyguard.isDeviceLocked()) openPrivateAssistant();
            }
            @Override public void onDismissCancelled() { unlocking = false; finish(); }
            @Override public void onDismissError() { unlocking = false; finish(); }
        });
    }

    private void openPrivateAssistant() {
        Intent intent = new Intent(this, MainActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        intent.putExtra(AgmaVoiceInteractionSessionService.EXTRA_ASSISTANT_SESSION, true);
        intent.putExtra(AgmaVoiceInteractionSessionService.EXTRA_INVOCATION_SOURCE, "UNLOCKED_ASSISTANT");
        startActivity(intent);
        finish();
    }

    boolean isAudioAllowed() { return audioAllowed && !isFinishing(); }

    @Override public void onResume() { super.onResume(); audioAllowed = true; }

    @Override public void onDestroy() { timeout.removeCallbacksAndMessages(null); super.onDestroy(); }

    @Override public void onPause() {
        audioAllowed = false;
        // Native teardown is independent of WebView timer/visibility throttling.
        if (getBridge() != null && getBridge().getPlugin("AgmAudio") != null) {
            ((AgmAudioPlugin) getBridge().getPlugin("AgmAudio").getInstance()).stopLockedSessionAudio();
        }
        super.onPause();
        if (!unlocking) finish();
    }
}
