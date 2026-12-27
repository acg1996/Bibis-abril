package app.bibis.abril;

import android.app.Activity;
import android.content.Context;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.text.format.DateFormat;
import android.view.Gravity;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextClock;
import android.widget.TextView;

import java.lang.ref.WeakReference;

/** Pantalla que se enciende al sonar, también con la tableta bloqueada. */
public class AlarmActivity extends Activity {
    private static WeakReference<AlarmActivity> open = new WeakReference<>(null);

    static String title(Context context, String feeding) {
        if (feeding.equals(Alarms.TEST)) return Texts.get(context, R.string.alarma_prueba);
        String baby = Alarms.baby(context);
        return baby.isEmpty() ? Texts.get(context, R.string.alarma_titulo) : Texts.get(context, R.string.alarma_titulo_bebe, baby);
    }

    /** Ya no suena: se cierra sola. */
    static void close() {
        AlarmActivity activity = open.get();
        if (activity != null) activity.runOnUiThread(activity::finish);
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        String feeding = String.valueOf(getIntent().getStringExtra(Alarms.FEEDING));
        if (Build.VERSION.SDK_INT < 27) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        open = new WeakReference<>(this);

        int accent = Color.rgb(0x9A, 0x48, 0x2E);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(accent);

        TextClock clock = new TextClock(this);
        clock.setFormat24Hour("HH:mm");
        clock.setFormat12Hour(DateFormat.is24HourFormat(this) ? "HH:mm" : "h:mm a");
        clock.setTextSize(72);
        clock.setTextColor(Color.WHITE);
        clock.setGravity(Gravity.CENTER);
        box.addView(clock);

        TextView title = new TextView(this);
        title.setText(title(this, feeding));
        title.setTextSize(32);
        title.setTextColor(Color.WHITE);
        title.setGravity(Gravity.CENTER);
        box.addView(title);

        float dp = getResources().getDisplayMetrics().density;
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(Color.WHITE);
        shape.setCornerRadius(20 * dp);
        Button stop = new Button(this);
        stop.setText(Texts.get(this, R.string.alarma_parar));
        stop.setAllCaps(false);
        stop.setTextSize(26);
        stop.setTextColor(accent);
        stop.setBackground(shape);
        stop.setPadding((int) (40 * dp), (int) (20 * dp), (int) (40 * dp), (int) (20 * dp));
        LinearLayout.LayoutParams place = new LinearLayout.LayoutParams(-2, -2);
        place.topMargin = (int) (48 * dp);
        box.addView(stop, place);
        stop.setOnClickListener(view -> {
            AlarmService.userStopped(this, feeding);
            finish();
        });
        setContentView(box);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        // Solo se para con el botón, para no hacerlo sin querer medio dormidos.
    }
}
