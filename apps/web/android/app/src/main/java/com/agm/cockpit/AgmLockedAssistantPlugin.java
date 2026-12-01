package com.agm.cockpit;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AgmLockedAssistant")
public final class AgmLockedAssistantPlugin extends Plugin {
    @PluginMethod public void close(PluginCall call) {
        getActivity().runOnUiThread(() -> { getActivity().finish(); call.resolve(); });
    }
    @PluginMethod public void unlock(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (!(getActivity() instanceof AgmaLockedAssistantActivity)) { call.reject("LOCKED_ACTIVITY_REQUIRED"); return; }
            ((AgmaLockedAssistantActivity) getActivity()).unlockAndContinue();
            call.resolve();
        });
    }
}
