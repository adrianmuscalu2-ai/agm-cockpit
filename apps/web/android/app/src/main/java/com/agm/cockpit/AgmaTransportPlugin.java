package com.agm.cockpit;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name="AgmaTransport")
public final class AgmaTransportPlugin extends Plugin {
    @PluginMethod public void configure(PluginCall call) {
        String scope=call.getString("scope", "");
        if(scope.length()<3 || scope.length()>256) { call.reject("TRANSPORT_AUTH_SCOPE_REQUIRED"); return; }
        AgmaTransportContext.configure(scope, Boolean.TRUE.equals(call.getBoolean("enabled",false)));
        call.resolve(new JSObject().put("enabled",AgmaTransportContext.enabled()));
    }
    @PluginMethod public void takeContext(PluginCall call) {
        android.app.KeyguardManager keyguard=(android.app.KeyguardManager)getContext().getSystemService(android.content.Context.KEYGUARD_SERVICE);
        if(keyguard==null || keyguard.isDeviceLocked()) { call.reject("TRANSPORT_PHONE_LOCKED"); return; }
        call.resolve(AgmaTransportContext.take(call.getString("scope","")));
    }
    @PluginMethod public void acknowledge(PluginCall call) {
        AgmaTransportContext.acknowledge(call.getString("scope",""),call.getLong("capturedAt",0L));
        call.resolve();
    }
}
