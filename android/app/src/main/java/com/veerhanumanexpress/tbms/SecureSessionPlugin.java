package com.veerhanumanexpress.tbms;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.util.concurrent.Executor;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

@CapacitorPlugin(name = "SecureSession")
public class SecureSessionPlugin extends Plugin {
    private static final String KEYSTORE = "AndroidKeyStore";
    private static final String ALIAS = "tbms.session.v1";
    private static final String BIOMETRIC_ALIAS = "tbms.session.biometric.v1";
    private static final String RECORD = "encryptedToken";
    private static final String BIOMETRIC_RECORD = "biometricEncryptedToken";
    private static final String BIOMETRIC_ENABLED = "biometricEnabled";
    private static final String CIPHER = "AES/GCM/NoPadding";
    private static final int AUTHENTICATORS = BiometricManager.Authenticators.BIOMETRIC_STRONG;

    private SharedPreferences preferences() { return getContext().getSharedPreferences("tbms_secure_session", Context.MODE_PRIVATE); }
    private KeyStore keyStore() throws Exception { KeyStore store = KeyStore.getInstance(KEYSTORE); store.load(null); return store; }
    private SecretKey getKey(String alias) throws Exception { return (SecretKey) keyStore().getKey(alias, null); }

    private SecretKey createRegularKey() throws Exception {
        SecretKey key = getKey(ALIAS);
        if (key != null) return key;
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE);
        generator.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setKeySize(256).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return generator.generateKey();
    }

    private SecretKey createBiometricKey() throws Exception {
        SecretKey key = getKey(BIOMETRIC_ALIAS);
        if (key != null) return key;
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE);
        KeyGenParameterSpec.Builder builder = new KeyGenParameterSpec.Builder(BIOMETRIC_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setKeySize(256).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setUserAuthenticationRequired(true).setInvalidatedByBiometricEnrollment(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) builder.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG);
        else builder.setUserAuthenticationValidityDurationSeconds(-1);
        generator.init(builder.build());
        return generator.generateKey();
    }

    private String encrypt(SecretKey key, String token) throws Exception {
        Cipher cipher = Cipher.getInstance(CIPHER);
        cipher.init(Cipher.ENCRYPT_MODE, key);
        return Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP) + ":" + Base64.encodeToString(cipher.doFinal(token.getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP);
    }

    private void deleteEntry(String alias) { try { keyStore().deleteEntry(alias); } catch (Exception ignored) { } }
    private void clearBiometricMaterial() { deleteEntry(BIOMETRIC_ALIAS); preferences().edit().remove(BIOMETRIC_RECORD).remove(BIOMETRIC_ENABLED).commit(); }
    private void clearAllMaterial() { deleteEntry(ALIAS); clearBiometricMaterial(); preferences().edit().remove(RECORD).commit(); }

    private String readRegularToken() throws Exception {
        String record = preferences().getString(RECORD, null);
        if (record == null) return null;
        String[] parts = record.split(":", -1);
        SecretKey key = getKey(ALIAS);
        if (key == null || parts.length != 2) throw new GeneralSecurityException("Invalid session record");
        Cipher cipher = Cipher.getInstance(CIPHER);
        cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, Base64.decode(parts[0], Base64.NO_WRAP)));
        return new String(cipher.doFinal(Base64.decode(parts[1], Base64.NO_WRAP)), StandardCharsets.UTF_8);
    }

    @PluginMethod
    public void read(PluginCall call) {
        if (preferences().getBoolean(BIOMETRIC_ENABLED, false)) { readBiometric(call); return; }
        try {
            String token = readRegularToken();
            if (token == null) call.resolve(new JSObject()); else call.resolve(new JSObject().put("token", token));
        } catch (Exception invalidRecord) { clearAllMaterial(); call.resolve(new JSObject()); }
    }

    private void readBiometric(PluginCall call) {
        String record = preferences().getString(BIOMETRIC_RECORD, null);
        if (record == null) { clearBiometricMaterial(); call.resolve(new JSObject()); return; }
        String[] parts = record.split(":", -1);
        if (parts.length != 2) { clearBiometricMaterial(); call.resolve(new JSObject()); return; }
        getActivity().runOnUiThread(() -> {
            try {
                SecretKey key = getKey(BIOMETRIC_ALIAS);
                if (key == null) throw new GeneralSecurityException("Biometric key is unavailable");
                Cipher cipher = Cipher.getInstance(CIPHER);
                cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, Base64.decode(parts[0], Base64.NO_WRAP)));
                authenticateCipher(call, cipher, false, null, parts[1]);
            } catch (Exception invalidatedKey) {
                clearBiometricMaterial();
                call.reject("Biometric key is unavailable. Sign in with your credentials.", "KEY_INVALIDATED");
            }
        });
    }

    @PluginMethod
    public void write(PluginCall call) {
        String token = call.getString("token");
        if (token == null || token.isEmpty()) { call.reject("Missing session token."); return; }
        try {
            clearBiometricMaterial();
            String record = encrypt(createRegularKey(), token);
            if (!preferences().edit().putString(RECORD, record).commit()) { clearAllMaterial(); call.reject("Could not save the secure session."); return; }
            call.resolve();
        } catch (Exception unavailable) { clearAllMaterial(); call.reject("Could not save the secure session."); }
    }

    @PluginMethod
    public void enableBiometric(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                String token = readRegularToken();
                if (token == null) { call.reject("Sign in with your credentials before enabling biometric login."); return; }
                Cipher cipher = Cipher.getInstance(CIPHER);
                cipher.init(Cipher.ENCRYPT_MODE, createBiometricKey());
                authenticateCipher(call, cipher, true, token, null);
            } catch (Exception error) { clearBiometricMaterial(); call.reject("Could not prepare biometric-protected storage.", "BIOMETRIC_SETUP_FAILED"); }
        });
    }

    @PluginMethod
    public void disableBiometric(PluginCall call) {
        String token = call.getString("token");
        if (token == null || token.isEmpty()) { clearAllMaterial(); call.resolve(); return; }
        try {
            String record = encrypt(createRegularKey(), token);
            if (!preferences().edit().putString(RECORD, record).commit()) throw new GeneralSecurityException("Could not preserve session");
            clearBiometricMaterial();
            call.resolve();
        } catch (Exception error) {
            clearAllMaterial();
            call.reject("Could not disable biometric login safely.", "DISABLE_FAILED");
        }
    }

    private void authenticateCipher(PluginCall call, Cipher cipher, boolean encryptToken, String token, String encryptedPart) {
        FragmentActivity activity = (FragmentActivity) getActivity();
        Executor executor = ContextCompat.getMainExecutor(getContext());
        BiometricPrompt prompt = new BiometricPrompt(activity, executor, new BiometricPrompt.AuthenticationCallback() {
            @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                try {
                    Cipher authenticatedCipher = result.getCryptoObject().getCipher();
                    if (encryptToken) {
                        String record = Base64.encodeToString(authenticatedCipher.getIV(), Base64.NO_WRAP) + ":" + Base64.encodeToString(authenticatedCipher.doFinal(token.getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP);
                        if (!preferences().edit().putString(BIOMETRIC_RECORD, record).putBoolean(BIOMETRIC_ENABLED, true).commit()) throw new GeneralSecurityException("Could not persist protected session");
                        deleteEntry(ALIAS);
                        preferences().edit().remove(RECORD).commit();
                    } else {
                        String value = new String(authenticatedCipher.doFinal(Base64.decode(encryptedPart, Base64.NO_WRAP)), StandardCharsets.UTF_8);
                        call.resolve(new JSObject().put("token", value));
                        return;
                    }
                    call.resolve(new JSObject().put("token", token));
                } catch (Exception error) { clearBiometricMaterial(); call.reject("Biometric-protected session could not be unlocked.", "DECRYPT_FAILED"); }
            }
            @Override public void onAuthenticationError(int errorCode, CharSequence errString) {
                if (errorCode == BiometricPrompt.ERROR_LOCKOUT || errorCode == BiometricPrompt.ERROR_LOCKOUT_PERMANENT) call.reject("Biometric authentication is locked. Sign in with your credentials.", "LOCKED_OUT");
                else call.reject(errString == null ? "Biometric authentication was cancelled." : errString.toString(), "CANCELLED");
            }
        });
        BiometricPrompt.PromptInfo promptInfo = new BiometricPrompt.PromptInfo.Builder()
            .setTitle(encryptToken ? "Enable biometric login" : "Login with biometrics")
            .setSubtitle(encryptToken ? "Protect this session on this device" : "Unlock your secure session")
            .setNegativeButtonText("Use password").setAllowedAuthenticators(AUTHENTICATORS).build();
        prompt.authenticate(promptInfo, new BiometricPrompt.CryptoObject(cipher));
    }

    @PluginMethod
    public void biometricEnabled(PluginCall call) { call.resolve(new JSObject().put("enabled", preferences().getBoolean(BIOMETRIC_ENABLED, false))); }

    @PluginMethod
    public void setBiometricEnabled(PluginCall call) { if (!call.getBoolean("enabled", false)) clearAllMaterial(); call.resolve(); }

    @PluginMethod
    public void clear(PluginCall call) { clearAllMaterial(); call.resolve(); }
}
