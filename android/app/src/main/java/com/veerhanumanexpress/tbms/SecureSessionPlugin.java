package com.veerhanumanexpress.tbms;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

@CapacitorPlugin(name = "SecureSession")
public class SecureSessionPlugin extends Plugin {
    private static final String KEYSTORE = "AndroidKeyStore";
    private static final String ALIAS = "tbms.session.v1";
    private static final String RECORD = "encryptedToken";
    private static final String CIPHER = "AES/GCM/NoPadding";

    private SharedPreferences preferences() {
        return getContext().getSharedPreferences("tbms_secure_session", Context.MODE_PRIVATE);
    }

    private KeyStore keyStore() throws Exception {
        KeyStore store = KeyStore.getInstance(KEYSTORE);
        store.load(null);
        return store;
    }

    @PluginMethod
    public void read(PluginCall call) {
        try {
            String record = preferences().getString(RECORD, null);
            if (record != null) {
                try {
                    String[] parts = record.split(":", -1);
                    SecretKey key = (SecretKey) keyStore().getKey(ALIAS, null);
                    if (key == null || parts.length != 2) throw new GeneralSecurityException();
                    Cipher cipher = Cipher.getInstance(CIPHER);
                    cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, Base64.decode(parts[0], Base64.NO_WRAP)));
                    byte[] plaintext = cipher.doFinal(Base64.decode(parts[1], Base64.NO_WRAP));
                    call.resolve(new JSObject().put("token", new String(plaintext, StandardCharsets.UTF_8)));
                    return;
                } catch (GeneralSecurityException | IllegalArgumentException invalidRecord) {
                    // A restored or damaged record cannot authenticate without its original key.
                    deleteSession();
                }
            }
            call.resolve(new JSObject());
        } catch (Exception unavailable) {
            call.reject("Secure session storage is unavailable.");
        }
    }

    @PluginMethod
    public void write(PluginCall call) {
        String token = call.getString("token");
        if (token == null || token.isEmpty()) {
            call.reject("Missing session token.");
            return;
        }
        try {
            SecretKey key = (SecretKey) keyStore().getKey(ALIAS, null);
            if (key == null) {
                KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE);
                generator.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                    .setKeySize(256)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .build());
                key = generator.generateKey();
            }
            Cipher cipher = Cipher.getInstance(CIPHER);
            cipher.init(Cipher.ENCRYPT_MODE, key);
            String record = Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP) + ":" +
                Base64.encodeToString(cipher.doFinal(token.getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP);
            if (!preferences().edit().putString(RECORD, record).commit()) {
                deleteSession();
                call.reject("Could not save the secure session.");
                return;
            }
            call.resolve();
        } catch (Exception unavailable) {
            call.reject("Could not save the secure session.");
        }
    }

    @PluginMethod
    public void clear(PluginCall call) {
        try {
            deleteSession();
            call.resolve();
        } catch (Exception unavailable) {
            call.reject("Could not clear the secure session.");
        }
    }

    private void deleteSession() throws Exception {
        try {
            keyStore().deleteEntry(ALIAS);
        } finally {
            if (!preferences().edit().remove(RECORD).commit()) {
                throw new IllegalStateException();
            }
        }
    }
}
