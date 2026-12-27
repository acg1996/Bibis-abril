package app.bibis.abril;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

/** La próxima toma: qué hay programado en Android y cuándo se vuelve a consultar. */
final class Alarms {
    static final String RING = "app.bibis.abril.SONAR";
    static final String SYNC = "app.bibis.abril.CONSULTAR";
    static final String FEEDING = "toma";
    /** Toma inventada para el botón de probar. */
    static final String TEST = "prueba";

    static final String CHANNEL_ALARM = "alarma";
    static final String CHANNEL_NOTICE = "avisos";
    private static final int NOTICE_ID = 2;

    /** Si la tableta estaba apagada, una alarma de hace más de esto ya no suena. */
    static final long LATE_MS = 10 * 60_000;
    private static final long SYNC_MS = 15 * 60_000;

    static SharedPreferences store(Context context) {
        return context.getSharedPreferences("bibis", Context.MODE_PRIVATE);
    }

    /** Apunta la próxima toma y programa lo que toque. La misma llamada repetida no cambia nada. `baby`, solo si hay varios. */
    static synchronized void set(Context context, String feeding, long due, boolean ring, String baby) {
        SharedPreferences saved = store(context);
        // Parada aquí: aunque el servidor aún no lo sepa, no vuelve a sonar.
        boolean rings = ring && !feeding.equals(saved.getString("parada", ""));
        saved.edit().putString("toma", feeding).putLong("hora", due).putBoolean("suena", rings).putString("bebe", baby).apply();
        program(context);
        String ringing = AlarmService.ringing;
        if (ringing != null && !ringing.equals(TEST) && !(rings && ringing.equals(feeding))) AlarmService.stop(context);
    }

    /** Vuelve a programar lo guardado: también tras reiniciar, porque Android lo olvida. */
    static synchronized void program(Context context) {
        SharedPreferences saved = store(context);
        AlarmManager manager = context.getSystemService(AlarmManager.class);
        String feeding = saved.getString("toma", "");
        long due = saved.getLong("hora", 0);
        long now = System.currentTimeMillis();
        PendingIntent ring = ringIntent(context, feeding);
        boolean done = feeding.equals(saved.getString("hecha", ""));
        if (feeding.isEmpty() || done || due < now - LATE_MS) {
            manager.cancel(ring);
        } else if (saved.getBoolean("suena", false)) {
            exact(context, manager, Math.max(due, now + 500), ring, true);
        } else {
            exact(context, manager, Math.max(due, now + 500), ring, false);
        }
        if (saved.contains("clave")) {
            long next = now + SYNC_MS;
            // Una última consulta justo antes, por si han dado la toma o quitado la alarma.
            if (due - 60_000 > now + 60_000) next = Math.min(next, due - 60_000);
            exact(context, manager, next, syncIntent(context), false);
        } else {
            manager.cancel(syncIntent(context));
        }
    }

    /** Está a punto de sonar: una consulta sin red haría esperar a la alarma. */
    static boolean imminent(Context context) {
        long left = store(context).getLong("hora", 0) - System.currentTimeMillis();
        return left > -5_000 && left < 40_000;
    }

    static void test(Context context) {
        exact(context, context.getSystemService(AlarmManager.class), System.currentTimeMillis() + 10_000, ringIntent(context, TEST), true);
    }

    private static void exact(Context context, AlarmManager manager, long time, PendingIntent intent, boolean clock) {
        try {
            if (clock) {
                // Como el despertador: Android la respeta siempre y enseña el icono del reloj.
                manager.setAlarmClock(new AlarmManager.AlarmClockInfo(time, openApp(context)), intent);
            } else {
                manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, time, intent);
            }
        } catch (SecurityException denied) {
            manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, time, intent);
        }
    }

    private static PendingIntent ringIntent(Context context, String feeding) {
        Intent intent = new Intent(context, AlarmReceiver.class).setAction(RING).putExtra(FEEDING, feeding)
                .addFlags(Intent.FLAG_RECEIVER_FOREGROUND); // sin esperar a los avisos de otras apps
        // La prueba lleva otro número para no pisar la alarma de verdad.
        return PendingIntent.getBroadcast(context, feeding.equals(TEST) ? 9 : 1, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent syncIntent(Context context) {
        return PendingIntent.getBroadcast(context, 2, new Intent(context, AlarmReceiver.class).setAction(SYNC),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static PendingIntent openApp(Context context) {
        return PendingIntent.getActivity(context, 3, new Intent(context, MainActivity.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Ha llegado la hora. */
    static void onDue(Context context, String feeding) {
        if (feeding.equals(TEST)) {
            AlarmService.start(context, TEST);
            return;
        }
        SharedPreferences saved = store(context);
        if (!feeding.equals(saved.getString("toma", "")) || feeding.equals(saved.getString("hecha", ""))) return;
        saved.edit().putString("hecha", feeding).apply();
        if (saved.getBoolean("suena", false)) AlarmService.start(context, feeding);
        else notice(context);
    }

    /** La hora de la toma ha cambiado: puede volver a avisar. */
    static void allowAgain(Context context, String feeding, long due) {
        SharedPreferences saved = store(context);
        if (feeding.equals(saved.getString("hecha", "")) && due > System.currentTimeMillis()) saved.edit().remove("hecha").apply();
    }

    static void stopped(Context context, String feeding) {
        if (!feeding.equals(TEST)) store(context).edit().putString("parada", feeding).putBoolean("suena", false).apply();
        AlarmService.stop(context);
    }

    static void forget(Context context) {
        SharedPreferences saved = store(context);
        String language = saved.getString("idioma", null);
        saved.edit().clear().putString("idioma", language).commit();
        program(context);
        context.getSystemService(AlarmManager.class).cancel(ringIntent(context, ""));
        AlarmService.stop(context);
    }

    /** De quién es la próxima toma, o vacío si solo hay un bebé. */
    static String baby(Context context) {
        return store(context).getString("bebe", "");
    }

    static void createChannels(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        NotificationChannel alarm = new NotificationChannel(CHANNEL_ALARM, Texts.get(context, R.string.canal_alarma), NotificationManager.IMPORTANCE_HIGH);
        alarm.setSound(null, null); // el sonido lo pone AlarmService, con el volumen de las alarmas
        alarm.enableVibration(false);
        alarm.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        manager.createNotificationChannel(alarm);
        manager.createNotificationChannel(new NotificationChannel(CHANNEL_NOTICE, Texts.get(context, R.string.canal_avisos), NotificationManager.IMPORTANCE_HIGH));
    }

    private static void notice(Context context) {
        createChannels(context);
        String baby = baby(context);
        context.getSystemService(NotificationManager.class).notify(NOTICE_ID, new Notification.Builder(context, CHANNEL_NOTICE)
                .setSmallIcon(R.drawable.aviso)
                .setContentTitle(Texts.get(context, R.string.aviso_titulo))
                .setContentText(baby.isEmpty() ? Texts.get(context, R.string.aviso_texto) : Texts.get(context, R.string.aviso_texto_bebe, baby))
                .setContentIntent(openApp(context))
                .setAutoCancel(true)
                .build());
    }

    private Alarms() {}
}
