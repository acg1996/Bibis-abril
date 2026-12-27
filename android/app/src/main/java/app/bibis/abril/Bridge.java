package app.bibis.abril;

import android.app.AlarmManager;
import android.app.NotificationManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.media.AudioManager;
import android.os.Build;
import android.os.PowerManager;
import android.util.Base64;
import android.webkit.JavascriptInterface;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;

/** Lo que la web puede pedir a la app: window.BibisAndroid (ver frontend/src/lib/android.ts). */
final class Bridge {
    private final MainActivity activity;
    private final Context context;
    private FileOutputStream output;
    private String fileName, fileType;

    Bridge(MainActivity activity) {
        this.activity = activity;
        context = activity.getApplicationContext();
    }

    @JavascriptInterface
    public void schedule(String feeding, double time, boolean ring) {
        Alarms.allowAgain(context, feeding, (long) time);
        Alarms.set(context, feeding, (long) time, ring, "");
    }

    @JavascriptInterface
    public void stop(String feeding) {
        Alarms.stopped(context, feeding);
    }

    @JavascriptInterface
    public String stoppedAlarm() {
        return Alarms.store(context).getString("parada", "");
    }

    @JavascriptInterface
    public String linkedTo() {
        return Alarms.store(context).getString("usuario", "");
    }

    @JavascriptInterface
    public void link(String url, String apiKey, String deviceKey, String user) {
        Alarms.store(context).edit().putString("url", url).putString("api", apiKey)
                .putString("clave", deviceKey).putString("usuario", user).apply();
        Alarms.program(context);
    }

    @JavascriptInterface
    public void forget() {
        Server.unlink(context);
        Alarms.forget(context);
    }

    @JavascriptInterface
    public String status() throws JSONException {
        NotificationManager notifications = context.getSystemService(NotificationManager.class);
        SharedPreferences saved = Alarms.store(context);
        return new JSONObject()
                .put("notifications", notifications.areNotificationsEnabled())
                .put("exact", Build.VERSION.SDK_INT < 31 || context.getSystemService(AlarmManager.class).canScheduleExactAlarms())
                .put("fullScreen", Build.VERSION.SDK_INT < 34 || notifications.canUseFullScreenIntent())
                .put("battery", context.getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(context.getPackageName()))
                .put("volume", context.getSystemService(AudioManager.class).getStreamVolume(AudioManager.STREAM_ALARM) > 0)
                .put("linked", saved.contains("clave"))
                .toString();
    }

    @JavascriptInterface
    public void fix(String what) {
        activity.runOnUiThread(() -> activity.fix(what));
    }

    @JavascriptInterface
    public void test() {
        Alarms.test(context);
    }

    /** Pregunta ya al servidor: con varios bebés, solo él sabe cuál es la próxima toma. */
    @JavascriptInterface
    public void sync() {
        new Thread(() -> Server.sync(context)).start();
    }

    @JavascriptInterface
    public void setLanguage(String language) {
        Texts.setLanguage(context, language);
    }

    @JavascriptInterface
    public String prices() throws JSONException {
        return activity.purchases.prices();
    }

    @JavascriptInterface
    public void buy(String plan, String user) {
        activity.runOnUiThread(() -> activity.purchases.buy(plan, user));
    }

    @JavascriptInterface
    public String purchases() {
        return activity.purchases.unconfirmed();
    }

    @JavascriptInterface
    public void purchaseConfirmed(String token) {
        activity.purchases.confirmed(token);
    }

    @JavascriptInterface
    public void manageSubscription() {
        activity.runOnUiThread(activity.purchases::manage);
    }

    @JavascriptInterface
    public void look(String color, boolean dark) {
        activity.runOnUiThread(() -> activity.look(color, dark));
    }

    // Los archivos llegan a trozos, para no cargar una copia entera con fotos en la memoria.

    @JavascriptInterface
    public void beginFile(String name, String type) throws IOException {
        if (output != null) output.close();
        fileName = name;
        fileType = type;
        output = new FileOutputStream(file());
    }

    @JavascriptInterface
    public void addToFile(String base64) throws IOException {
        output.write(Base64.decode(base64, Base64.DEFAULT));
    }

    @JavascriptInterface
    public void endFile() throws IOException {
        output.close();
        output = null;
        activity.runOnUiThread(() -> activity.askWhereToSave(fileName, fileType));
    }

    private File file() {
        return pendingFile(context);
    }

    static File pendingFile(Context context) {
        return new File(context.getCacheDir(), "por-guardar");
    }
}
