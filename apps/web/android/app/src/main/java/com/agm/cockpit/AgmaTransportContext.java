package com.agm.cockpit;

import android.app.assist.AssistStructure;
import android.text.InputType;
import android.view.View;
import com.getcapacitor.JSObject;
import java.util.LinkedHashSet;

/** One-shot Android assist text. No screenshots, storage, network or UI actions. */
public final class AgmaTransportContext {
    private static String owner = "";
    private static JSObject pending;
    private static long capturedAt;
    private static final long TTL = 5 * 60 * 1000;
    private AgmaTransportContext() {}

    public static synchronized void configure(String scope, boolean enabled) {
        String next = enabled ? scope : "";
        if (!owner.equals(next)) pending = null;
        owner = next;
    }
    public static synchronized boolean enabled() { return !owner.isEmpty(); }
    public static synchronized void begin() { pending = null; }
    public static synchronized void capture(AssistStructure structure) {
        if (owner.isEmpty() || structure == null || structure.getActivityComponent() == null) return;
        String pkg = structure.getActivityComponent().getPackageName();
        if (!pkg.equals("com.clicktrans") && !pkg.equals("de.myhammer.myhammerpartner")) return;
        LinkedHashSet<String> lines = new LinkedHashSet<>();
        int[] budget = {0, 0};
        for (int i=0;i<structure.getWindowNodeCount();i++) collect(structure.getWindowNodeAt(i).getRootViewNode(), lines, budget, 0);
        pending = new JSObject();
        capturedAt = System.currentTimeMillis();
        pending.put("packageName", pkg);
        pending.put("capturedAt", capturedAt);
        pending.put("text", String.join("\n", lines));
        pending.put("truncated", budget[0]>=2000 || budget[1]>=30000);
        pending.put("status", lines.isEmpty() ? "NO_TEXT_PROVIDED" : "CAPTURED");
        pending.put("source", "ANDROID_ASSIST_STRUCTURE");
    }
    private static void collect(AssistStructure.ViewNode node, LinkedHashSet<String> lines, int[] budget, int depth) {
        if (node == null || depth>60 || budget[0]++>=2000 || budget[1]>=30000 || node.getVisibility()!=View.VISIBLE) return;
        int type=node.getInputType(), variation=type & InputType.TYPE_MASK_VARIATION, kind=type & InputType.TYPE_MASK_CLASS;
        if ((kind==InputType.TYPE_CLASS_TEXT && (variation==InputType.TYPE_TEXT_VARIATION_PASSWORD || variation==InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD || variation==InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD)) || (kind==InputType.TYPE_CLASS_NUMBER && variation==InputType.TYPE_NUMBER_VARIATION_PASSWORD)) return;
        add(node.getText(),lines,budget);
        add(node.getContentDescription(),lines,budget);
        for(int i=0;i<node.getChildCount();i++) collect(node.getChildAt(i),lines,budget,depth+1);
    }
    private static void add(CharSequence text, LinkedHashSet<String> lines, int[] budget) {
        if(text==null || budget[1]>=30000)return;
        String value=text.toString().trim();
        if(value.isEmpty() || value.startsWith("data:image/"))return;
        value=value.substring(0,Math.min(value.length(),30000-budget[1]));
        if(lines.add(value))budget[1]+=value.length();
    }
    public static synchronized JSObject take(String scope) {
        JSObject result=new JSObject();
        if(!owner.equals(scope) || owner.isEmpty()) { result.put("status","NOT_ENABLED_FOR_ACCOUNT"); return result; }
        if(pending==null || System.currentTimeMillis()-capturedAt>TTL) { pending=null; result.put("status","NO_PENDING_CONTEXT"); return result; }
        return pending;
    }
    public static synchronized void acknowledge(String scope, long timestamp) {
        if(owner.equals(scope) && capturedAt==timestamp)pending=null;
    }
}
