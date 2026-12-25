package com.veerhanumanexpress.tbms;

import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.concurrent.Executor;

@CapacitorPlugin(name = "BiometricAuth")
public class BiometricAuthPlugin extends Plugin {
    private static final int AUTHENTICATORS = BiometricManager.Authenticators.BIOMETRIC_WEAK;

    @PluginMethod
    public void availability(PluginCall call) {
        int status = BiometricManager.from(getContext()).canAuthenticate(AUTHENTICATORS);
        JSObject result = new JSObject();
        result.put("available", status == BiometricManager.BIOMETRIC_SUCCESS);
        result.put("status", statusName(status));
        call.resolve(result);
    }

    @PluginMethod
    public void authenticate(PluginCall call) {
        int status = BiometricManager.from(getContext()).canAuthenticate(AUTHENTICATORS);
        if (status != BiometricManager.BIOMETRIC_SUCCESS) {
            call.reject("Biometric authentication is unavailable.", statusName(status));
            return;
        }
        if (!(getActivity() instanceof androidx.fragment.app.FragmentActivity)) {
            call.reject("Biometric authentication is unavailable.", "ACTIVITY_UNAVAILABLE");
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                Executor executor = ContextCompat.getMainExecutor(getContext());
                BiometricPrompt prompt = new BiometricPrompt((androidx.fragment.app.FragmentActivity) getActivity(), executor,
                    new BiometricPrompt.AuthenticationCallback() {
                        @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) { call.resolve(); }
                        @Override public void onAuthenticationError(int errorCode, CharSequence errString) {
                            call.reject(errString == null ? "Biometric authentication failed." : errString.toString(), errorName(errorCode));
                        }
                        @Override public void onAuthenticationFailed() { /* Keep the prompt open for another attempt. */ }
                    });
                BiometricPrompt.PromptInfo promptInfo = new BiometricPrompt.PromptInfo.Builder()
                    .setTitle("Unlock VHE Broker")
                    .setSubtitle("Authenticate to restore your authorized session")
                    .setNegativeButtonText("Use password")
                    .build();
                prompt.authenticate(promptInfo);
            } catch (Exception error) {
                call.reject("Biometric authentication is unavailable.", "PROMPT_UNAVAILABLE");
            }
        });
    }

    private static String statusName(int status) {
        switch (status) {
            case BiometricManager.BIOMETRIC_SUCCESS: return "SUCCESS";
            case BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE: return "NO_HARDWARE";
            case BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE: return "HARDWARE_UNAVAILABLE";
            case BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED: return "NONE_ENROLLED";
            default: return "UNAVAILABLE";
        }
    }

    private static String errorName(int code) {
        if (code == BiometricPrompt.ERROR_NEGATIVE_BUTTON || code == BiometricPrompt.ERROR_USER_CANCELED || code == BiometricPrompt.ERROR_CANCELED) return "CANCELLED";
        if (code == BiometricPrompt.ERROR_LOCKOUT || code == BiometricPrompt.ERROR_LOCKOUT_PERMANENT) return "LOCKED_OUT";
        return "AUTHENTICATION_FAILED";
    }
}
