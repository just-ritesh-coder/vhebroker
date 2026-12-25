package com.veerhanumanexpress.tbms;

import android.os.Bundle;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.WindowCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        WindowCompat.enableEdgeToEdge(getWindow());
        registerPlugin(SecureSessionPlugin.class);
        registerPlugin(BiometricAuthPlugin.class);
        registerPlugin(WhatsAppEnquiryPlugin.class);
        registerPlugin(AppUpdaterPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
