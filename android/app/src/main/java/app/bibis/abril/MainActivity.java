package app.bibis.abril;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.graphics.Color;
import android.graphics.Insets;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.ref.WeakReference;

/** Bibis: la web publicada, a pantalla completa y con acceso a las alarmas de Android. */
public class MainActivity extends Activity {
    private static final int PICK = 1, SAVE = 2;
    private static WeakReference<MainActivity> open = new WeakReference<>(null);

    Purchases purchases;
    private FrameLayout root;
    private WebView web;
    private ValueCallback<Uri[]> picking;

    /** Lanza un evento en la página, si está abierta. */
    static void tellPage(String event) {
        MainActivity activity = open.get();
        if (activity == null) return;
        activity.runOnUiThread(() -> {
            if (activity.web != null) activity.web.evaluateJavascript("window.dispatchEvent(new Event('" + event + "'))", null);
        });
    }

    @Override
    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        open = new WeakReference<>(this);
        Alarms.createChannels(this);
        Alarms.program(this);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);

        purchases = new Purchases(this);
        root = new FrameLayout(this);
        web = new WebView(this);
        web.setBackgroundColor(Color.TRANSPARENT);
        root.addView(web);
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 35) {
            // Desde Android 15 la app ocupa toda la pantalla: se deja sitio a las barras y al teclado.
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                Insets space = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(space.left, space.top, space.right, space.bottom);
                return WindowInsets.CONSUMED;
            });
        }

        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        web.addJavascriptInterface(new Bridge(this), "BibisAndroid");
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());
        if (outdated()) {
            showMessage(Texts.get(this, R.string.navegador_antiguo),
                    "market://details?id=com.google.android.webview", Texts.get(this, R.string.navegador_actualizar));
        } else {
            web.loadUrl(BuildConfig.URL);
        }

        if (Build.VERSION.SDK_INT >= 33 && !getSystemService(NotificationManager.class).areNotificationsEnabled()) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 0);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        purchases.refresh();
    }

    @Override
    protected void onDestroy() {
        purchases.close();
        if (open.get() == this) open.clear();
        if (web != null) web.destroy();
        web = null;
        super.onDestroy();
    }

    /** Las versiones viejas no entienden la web y la dejarían en blanco. */
    private static boolean outdated() {
        PackageInfo view = WebView.getCurrentWebViewPackage();
        if (BuildConfig.DEBUG || view == null || view.versionName == null) return false;
        try {
            return Integer.parseInt(view.versionName.split("\\.")[0]) < 111;
        } catch (NumberFormatException other) {
            return false;
        }
    }

    private void showMessage(String text, String link, String label) {
        web.loadDataWithBaseURL(null, "<meta name=viewport content='width=device-width'><body style='font:20px sans-serif;text-align:center;padding:30vh 24px 0'><p>"
                + text + "</p><p><a href='" + link + "'>" + label + "</a></p>", "text/html", "utf-8", null);
    }

    private class Client extends WebViewClient {
        /** Dentro solo se abre Bibis: así ninguna otra página puede usar las alarmas. */
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            // Los textos legales, en el navegador: aquí no habría forma de volver.
            String url = request.getUrl().toString();
            if (url.startsWith(BuildConfig.URL) && !url.startsWith(BuildConfig.URL + "legal/")) return false;
            launch(new Intent(Intent.ACTION_VIEW, request.getUrl()));
            return true;
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (!request.isForMainFrame()) return;
            showMessage(Texts.get(MainActivity.this, R.string.sin_conexion), BuildConfig.URL, Texts.get(MainActivity.this, R.string.reintentar));
        }

        /** Android puede cerrar la página para liberar memoria: se vuelve a abrir. */
        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            root.removeView(view);
            view.destroy();
            web = null;
            recreate();
            return true;
        }
    }

    private class Chrome extends WebChromeClient {
        /** Elegir la foto de un hito o la copia que se restaura. */
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (picking != null) picking.onReceiveValue(null);
            picking = callback;
            Intent intent = params.createIntent();
            // Muchos gestores no reconocen .json: se enseñan todos los archivos.
            if (!String.valueOf(intent.getType()).startsWith("image/")) intent.setType("*/*");
            if (!launch(intent, PICK)) {
                picking = null;
                return false;
            }
            return true;
        }
    }

    void askWhereToSave(String name, String type) {
        saving = name;
        launch(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(type).putExtra(Intent.EXTRA_TITLE, name), SAVE);
    }

    private String saving = "";

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (request == PICK && picking != null) {
            picking.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
            picking = null;
        }
        if (request == SAVE) {
            File file = Bridge.pendingFile(this);
            Uri target = result == RESULT_OK && data != null ? data.getData() : null;
            if (target == null) {
                file.delete();
                toast(R.string.no_guardado);
                return;
            }
            new Thread(() -> {
                int message = R.string.guardado;
                try (InputStream input = new FileInputStream(file); OutputStream output = getContentResolver().openOutputStream(target)) {
                    byte[] part = new byte[65536];
                    for (int read; (read = input.read(part)) > 0; ) output.write(part, 0, read);
                } catch (Exception error) {
                    message = R.string.guardado_error;
                }
                file.delete();
                toast(message, saving);
            }).start();
        }
    }

    void toast(int text, Object... values) {
        runOnUiThread(() -> Toast.makeText(this, Texts.get(this, text, values), Toast.LENGTH_LONG).show());
    }

    private boolean launch(Intent intent, int request) {
        try {
            startActivityForResult(intent, request);
            return true;
        } catch (ActivityNotFoundException missing) {
            toast(R.string.sin_app);
            return false;
        }
    }

    void launch(Intent intent) {
        launch(intent, 0);
    }

    /** Abre el ajuste de Android que falta para que la alarma no falle. */
    void fix(String what) {
        Uri app = Uri.parse("package:" + getPackageName());
        switch (what) {
            case "notifications":
                launch(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()));
                break;
            case "exact":
                if (Build.VERSION.SDK_INT >= 31) launch(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, app));
                break;
            case "fullScreen":
                if (Build.VERSION.SDK_INT >= 34) launch(new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, app));
                break;
            case "battery":
                launch(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
                break;
            case "volume":
                AudioManager audio = getSystemService(AudioManager.class);
                audio.setStreamVolume(AudioManager.STREAM_ALARM, audio.getStreamMaxVolume(AudioManager.STREAM_ALARM) * 3 / 4, AudioManager.FLAG_SHOW_UI);
                break;
            default:
        }
    }

    /** Las barras de Android, del mismo color que Bibis. */
    @SuppressWarnings("deprecation")
    void look(String color, boolean dark) {
        try {
            int background = Color.parseColor(color);
            root.setBackgroundColor(background);
            getWindow().setStatusBarColor(background);
            getWindow().setNavigationBarColor(background);
        } catch (IllegalArgumentException unknown) {
            return;
        }
        View decor = getWindow().getDecorView();
        int light = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        decor.setSystemUiVisibility(dark ? decor.getSystemUiVisibility() & ~light : decor.getSystemUiVisibility() | light);
    }

    /** Atrás cierra la hoja abierta; si no hay ninguna, sale sin cerrar Bibis. */
    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        web.evaluateJavascript("(() => { const top = [...document.querySelectorAll('dialog[open]')].at(-1);"
                + " top?.dispatchEvent(new Event('cancel', { cancelable: true })); return Boolean(top) })()",
                closed -> { if (!"true".equals(closed)) moveTaskToBack(true); });
    }
}
