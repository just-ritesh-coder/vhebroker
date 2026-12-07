package com.veerhanumanexpress.tbms;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "WhatsAppEnquiry")
public class WhatsAppEnquiryPlugin extends Plugin {
    @PluginMethod
    public void open(PluginCall call) {
        String url = call.getString("url");
        if (url == null) {
            call.reject("Invalid WhatsApp enquiry link.");
            return;
        }

        Uri link = Uri.parse(url);
        String path = link.getEncodedPath();
        String query = link.getEncodedQuery();
        if (!"https".equals(link.getScheme()) || !"wa.me".equals(link.getEncodedAuthority()) ||
            path == null || !path.matches("/91[6-9][0-9]{9}") ||
            query == null || !query.startsWith("text=") || query.indexOf('&') >= 0 ||
            link.getFragment() != null || link.getQueryParameter("text").trim().isEmpty()) {
            call.reject("Invalid WhatsApp enquiry link.");
            return;
        }

        // Carry the already-encoded remark through unchanged in either handoff.
        String chat = "://send?phone=" + path.substring(1) + "&" + query;
        Uri appLink = Uri.parse("whatsapp" + chat);
        getActivity().runOnUiThread(() -> {
            if (tryOpen(link, "com.whatsapp") ||
                tryOpen(appLink, "com.whatsapp") ||
                tryOpen(link, "com.whatsapp.w4b") ||
                tryOpen(appLink, "com.whatsapp.w4b") ||
                tryOpen(Uri.parse("whatsapp-business" + chat), "com.whatsapp.w4b") ||
                tryOpen(link, null)) {
                call.resolve();
            } else {
                call.reject("No app or browser can open this WhatsApp enquiry.");
            }
        });
    }

    private boolean tryOpen(Uri link, String packageName) {
        Intent intent = new Intent(Intent.ACTION_VIEW, link);
        intent.addCategory(Intent.CATEGORY_BROWSABLE);
        if (packageName != null) intent.setPackage(packageName);
        try {
            getActivity().startActivity(intent);
            return true;
        } catch (ActivityNotFoundException | SecurityException unavailable) {
            return false;
        }
    }
}
