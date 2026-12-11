package com.primesyntax.veyl;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.net.Uri;
import android.os.Build;
import android.os.CancellationSignal;
import android.os.PersistableBundle;
import android.provider.Settings;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.view.WindowManager;

import androidx.annotation.RequiresApi;
import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.concurrent.Executor;
import java.util.concurrent.atomic.AtomicBoolean;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Fonctions natives de Veyl sur Android :
 *  · déverrouillage biométrique adossé au Keystore (la clé du coffre n'est libérée qu'après l'empreinte / le code du téléphone) ;
 *  · stockage scellé par le Keystore pour le code PIN ;
 *  · presse-papiers marqué « sensible », blocage des captures d'écran ;
 *  · mises à jour : téléchargement de l'APK depuis GitHub puis installateur système.
 */
@CapacitorPlugin(name = "VeylNative")
public class VeylNativePlugin extends Plugin {

    private static final String KS = "AndroidKeyStore";
    private static final String BIO_ALIAS = "veyl_bio_v1";
    private static final String SEAL_ALIAS = "veyl_seal_v1";

    private interface CipherOk {
        void run(Cipher c) throws Exception;
    }

    /* ───────── Informations / mises à jour ───────── */

    @PluginMethod
    public void getInfo(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            PackageInfo info = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            ret.put("versionName", info.versionName);
        } catch (Exception e) {
            ret.put("versionName", "0.0.0");
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void canInstall(PluginCall call) {
        JSObject ret = new JSObject();
        boolean allowed = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) allowed = getContext().getPackageManager().canRequestPackageInstalls();
        ret.put("allowed", allowed);
        call.resolve(ret);
    }

    @PluginMethod
    public void openInstallSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        }
        call.resolve();
    }

    @PluginMethod
    public void openUrl(PluginCall call) {
        String url = call.getString("url");
        if (url == null || !url.startsWith("https://")) {
            call.reject("URL invalide");
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addCategory(Intent.CATEGORY_BROWSABLE);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("Aucun navigateur disponible");
        }
    }

    @PluginMethod
    public void downloadAndInstall(final PluginCall call) {
        final String url = call.getString("url");
        if (url == null || !url.startsWith("https://")) {
            call.reject("URL invalide");
            return;
        }
        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                File dir = new File(getContext().getCacheDir(), "updates");
                if (!dir.exists() && !dir.mkdirs()) throw new Exception("Dossier de cache inaccessible");
                File[] old = dir.listFiles();
                if (old != null) for (File f : old) f.delete();
                File apk = new File(dir, "Veyl-update.apk");

                URL current = new URL(url);
                int redirects = 0;
                while (true) {
                    conn = (HttpURLConnection) current.openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(20000);
                    conn.setReadTimeout(60000);
                    conn.setRequestProperty("User-Agent", "Veyl-Android");
                    conn.setRequestProperty("Accept", "application/octet-stream");
                    int code = conn.getResponseCode();
                    if (code >= 300 && code < 400 && redirects < 8) {
                        String loc = conn.getHeaderField("Location");
                        conn.disconnect();
                        current = new URL(current, loc);
                        if (!"https".equals(current.getProtocol())) throw new Exception("Redirection non sécurisée");
                        redirects++;
                        continue;
                    }
                    if (code != 200) throw new Exception("HTTP " + code);
                    break;
                }

                long total = conn.getContentLength();
                long done = 0;
                int lastPercent = -1;
                try (InputStream in = conn.getInputStream(); OutputStream out = new FileOutputStream(apk)) {
                    byte[] buf = new byte[64 * 1024];
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        out.write(buf, 0, n);
                        done += n;
                        if (total > 0) {
                            int p = (int) (done * 100 / total);
                            if (p != lastPercent) {
                                lastPercent = p;
                                JSObject ev = new JSObject();
                                ev.put("percent", p);
                                notifyListeners("progress", ev);
                            }
                        }
                    }
                }

                Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", apk);
                Intent intent = new Intent(Intent.ACTION_VIEW);
                intent.setDataAndType(uri, "application/vnd.android.package-archive");
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
                call.resolve();
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Erreur inconnue", e);
            } finally {
                if (conn != null) conn.disconnect();
            }
        }).start();
    }

    /* ───────── Écran / presse-papiers ───────── */

    @PluginMethod
    public void setSecure(final PluginCall call) {
        final boolean on = Boolean.TRUE.equals(call.getBoolean("on", true));
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
            call.resolve();
        });
    }

    @PluginMethod
    public void copy(final PluginCall call) {
        final String text = call.getString("text", "");
        final boolean sensitive = Boolean.TRUE.equals(call.getBoolean("sensitive", false));
        getActivity().runOnUiThread(() -> {
            try {
                ClipboardManager cm = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
                ClipData clip = ClipData.newPlainText("Veyl", text);
                if (sensitive) {
                    PersistableBundle extras = new PersistableBundle();
                    extras.putBoolean("android.content.extra.IS_SENSITIVE", true);
                    clip.getDescription().setExtras(extras);
                }
                cm.setPrimaryClip(clip);
                call.resolve();
            } catch (Exception e) {
                call.reject("Copie impossible");
            }
        });
    }

    @PluginMethod
    public void clearClipboard(final PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                ClipboardManager cm = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
                if (Build.VERSION.SDK_INT >= 28) cm.clearPrimaryClip();
                else cm.setPrimaryClip(ClipData.newPlainText("", ""));
            } catch (Exception ignored) {
                // rien
            }
            call.resolve();
        });
    }

    /* ───────── Stockage scellé (Keystore, sans authentification) ───────── */

    private SecretKey sealKey() throws Exception {
        KeyStore ks = KeyStore.getInstance(KS);
        ks.load(null);
        if (ks.containsAlias(SEAL_ALIAS)) return (SecretKey) ks.getKey(SEAL_ALIAS, null);
        KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KS);
        kg.init(new KeyGenParameterSpec.Builder(SEAL_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build());
        return kg.generateKey();
    }

    @PluginMethod
    public void seal(PluginCall call) {
        try {
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.ENCRYPT_MODE, sealKey());
            byte[] ct = c.doFinal(call.getString("data", "").getBytes(StandardCharsets.UTF_8));
            JSObject r = new JSObject();
            r.put("data", b64(c.getIV()) + "." + b64(ct));
            call.resolve(r);
        } catch (Exception e) {
            call.reject("seal");
        }
    }

    @PluginMethod
    public void unseal(PluginCall call) {
        try {
            String[] parts = call.getString("data", "").split("\\.");
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, sealKey(), new GCMParameterSpec(128, unb64(parts[0])));
            JSObject r = new JSObject();
            r.put("data", new String(c.doFinal(unb64(parts[1])), StandardCharsets.UTF_8));
            call.resolve(r);
        } catch (Exception e) {
            call.reject("unseal");
        }
    }

    /* ───────── Biométrie adossée au Keystore ───────── */

    @PluginMethod
    public void bioInfo(PluginCall call) {
        boolean available = false, biometric = false;
        try {
            if (Build.VERSION.SDK_INT >= 30) {
                BiometricManager bm = getContext().getSystemService(BiometricManager.class);
                available = bm != null && bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG | BiometricManager.Authenticators.DEVICE_CREDENTIAL) == BiometricManager.BIOMETRIC_SUCCESS;
                biometric = bm != null && bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG) == BiometricManager.BIOMETRIC_SUCCESS;
            } else if (Build.VERSION.SDK_INT == 29) {
                available = legacyCanAuth();
                biometric = available;
            }
        } catch (Exception ignored) {
            available = false;
        }
        JSObject r = new JSObject();
        r.put("available", available);
        r.put("biometric", biometric);
        call.resolve(r);
    }

    @RequiresApi(29)
    @SuppressWarnings("deprecation")
    private boolean legacyCanAuth() {
        BiometricManager bm = getContext().getSystemService(BiometricManager.class);
        return bm != null && bm.canAuthenticate() == BiometricManager.BIOMETRIC_SUCCESS;
    }

    private void deleteBioKey() {
        try {
            KeyStore ks = KeyStore.getInstance(KS);
            ks.load(null);
            if (ks.containsAlias(BIO_ALIAS)) ks.deleteEntry(BIO_ALIAS);
        } catch (Exception ignored) {
            // rien
        }
    }

    @RequiresApi(29)
    private SecretKey createBioKey() throws Exception {
        deleteBioKey();
        KeyGenParameterSpec.Builder b = new KeyGenParameterSpec.Builder(BIO_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .setUserAuthenticationRequired(true)
                .setInvalidatedByBiometricEnrollment(true);
        if (Build.VERSION.SDK_INT >= 30) {
            b.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG | KeyProperties.AUTH_DEVICE_CREDENTIAL);
        }
        KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KS);
        kg.init(b.build());
        return kg.generateKey();
    }

    private SecretKey loadBioKey() throws Exception {
        KeyStore ks = KeyStore.getInstance(KS);
        ks.load(null);
        if (!ks.containsAlias(BIO_ALIAS)) return null;
        return (SecretKey) ks.getKey(BIO_ALIAS, null);
    }

    @PluginMethod
    public void bioReset(PluginCall call) {
        deleteBioKey();
        call.resolve();
    }

    @PluginMethod
    public void bioEncrypt(final PluginCall call) {
        if (Build.VERSION.SDK_INT < 29) {
            call.reject("unsupported");
            return;
        }
        final byte[] data = unb64(call.getString("data", ""));
        final String title = call.getString("title", "Veyl");
        final String subtitle = call.getString("subtitle", "");
        getActivity().runOnUiThread(() -> {
            try {
                Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
                c.init(Cipher.ENCRYPT_MODE, createBioKey());
                prompt(call, c, title, subtitle, done -> {
                    byte[] ct = done.doFinal(data);
                    JSObject r = new JSObject();
                    r.put("iv", b64(done.getIV()));
                    r.put("ct", b64(ct));
                    call.resolve(r);
                });
            } catch (Exception e) {
                call.reject("Activation impossible", "error");
            }
        });
    }

    @PluginMethod
    public void bioDecrypt(final PluginCall call) {
        if (Build.VERSION.SDK_INT < 29) {
            call.reject("unsupported");
            return;
        }
        final byte[] iv = unb64(call.getString("iv", ""));
        final byte[] ct = unb64(call.getString("ct", ""));
        final String title = call.getString("title", "Veyl");
        final String subtitle = call.getString("subtitle", "");
        getActivity().runOnUiThread(() -> {
            try {
                SecretKey key = loadBioKey();
                if (key == null) {
                    call.reject("invalidated", "invalidated");
                    return;
                }
                Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
                c.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, iv));
                prompt(call, c, title, subtitle, done -> {
                    JSObject r = new JSObject();
                    r.put("data", b64(done.doFinal(ct)));
                    call.resolve(r);
                });
            } catch (KeyPermanentlyInvalidatedException e) {
                deleteBioKey();
                call.reject("invalidated", "invalidated");
            } catch (Exception e) {
                call.reject("Déverrouillage impossible", "error");
            }
        });
    }

    @RequiresApi(29)
    private void prompt(final PluginCall call, Cipher cipher, String title, String subtitle, final CipherOk onOk) {
        final AtomicBoolean done = new AtomicBoolean(false);
        Executor ex = getContext().getMainExecutor();
        BiometricPrompt.Builder b = new BiometricPrompt.Builder(getContext()).setTitle(title);
        if (subtitle.length() > 0) b.setSubtitle(subtitle);
        b.setConfirmationRequired(false);
        if (Build.VERSION.SDK_INT >= 30) {
            b.setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG | BiometricManager.Authenticators.DEVICE_CREDENTIAL);
        } else {
            b.setNegativeButton("Annuler", ex, (dialog, which) -> {
                if (done.compareAndSet(false, true)) call.reject("cancel", "cancel");
            });
        }
        b.build().authenticate(new BiometricPrompt.CryptoObject(cipher), new CancellationSignal(), ex, new BiometricPrompt.AuthenticationCallback() {
            @Override
            public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                if (!done.compareAndSet(false, true)) return;
                try {
                    BiometricPrompt.CryptoObject co = result.getCryptoObject();
                    onOk.run(co != null && co.getCipher() != null ? co.getCipher() : cipher);
                } catch (Exception e) {
                    call.reject("Déverrouillage impossible", "error");
                }
            }

            @Override
            public void onAuthenticationError(int code, CharSequence msg) {
                if (done.compareAndSet(false, true)) call.reject(String.valueOf(msg), "cancel");
            }
        });
    }

    private static String b64(byte[] b) {
        return Base64.encodeToString(b, Base64.NO_WRAP);
    }

    private static byte[] unb64(String s) {
        return Base64.decode(s, Base64.DEFAULT);
    }
}
