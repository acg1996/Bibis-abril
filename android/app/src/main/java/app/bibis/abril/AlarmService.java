package app.bibis.abril;

import android.annotation.TargetApi;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.util.Log;

/** Hace sonar la alarma hasta que se pare, como el despertador. */
public class AlarmService extends Service {
    static final int ID = 1;
    private static final String STOP = "app.bibis.abril.PARAR";
    private static final long CHECK_MS = 20_000;

    /** Toma que está sonando, o null. */
    static volatile String ringing;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private MediaPlayer player;
    private Vibrator vibrator;

    static void start(Context context, String feeding) {
        Intent intent = new Intent(context, AlarmService.class).putExtra(Alarms.FEEDING, feeding);
        try {
            context.startForegroundService(intent);
        } catch (RuntimeException denied) {
            // Android no deja sonar en segundo plano: al menos se enseña la pantalla.
            Log.e("Bibis", "No se pudo iniciar la alarma", denied);
            Alarms.createChannels(context);
            context.getSystemService(NotificationManager.class).notify(ID, notification(context, feeding));
        }
    }

    static void stop(Context context) {
        context.stopService(new Intent(context, AlarmService.class));
        context.getSystemService(NotificationManager.class).cancel(ID);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String feeding = intent == null ? null : intent.getStringExtra(Alarms.FEEDING);
        if (feeding == null) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (STOP.equals(intent.getAction())) {
            userStopped(this, feeding);
            return START_NOT_STICKY;
        }
        Alarms.createChannels(this);
        // Android juntaría la alarma con un aviso viejo y escondería el botón de parar.
        getSystemService(NotificationManager.class).cancel(Alarms.NOTICE_ID);
        if (Build.VERSION.SDK_INT >= 29) startForeground(ID, notification(this, feeding), type(this));
        else startForeground(ID, notification(this, feeding));
        if (ringing != null) return START_REDELIVER_INTENT;
        ringing = feeding;
        Log.i("Bibis", "Suena");
        play();
        vibrator = getSystemService(Vibrator.class);
        if (vibrator != null) {
            vibrator.vibrate(VibrationEffect.createWaveform(new long[]{0, 500, 500}, 0),
                    new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build());
        }
        handler.postDelayed(this::stopSelf, Alarms.LATE_MS);
        if (!feeding.equals(Alarms.TEST)) handler.postDelayed(this::check, 1000);
        return START_REDELIVER_INTENT;
    }

    /**
     * Desde Android 15 un servicio de reproducción no puede empezar si la tableta se acaba de encender.
     * El tipo de los despertadores sí, pero exige el permiso de alarmas exactas.
     */
    @TargetApi(29)
    private static int type(Context context) {
        return Build.VERSION.SDK_INT >= 34 && context.getSystemService(AlarmManager.class).canScheduleExactAlarms()
                ? ServiceInfo.FOREGROUND_SERVICE_TYPE_SYSTEM_EXEMPTED : ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK;
    }

    /** Si se para en otro dispositivo o ya han apuntado la toma, aquí también se calla. */
    private void check() {
        new Thread(() -> Server.sync(getApplicationContext())).start();
        handler.postDelayed(this::check, CHECK_MS);
    }

    private void play() {
        Uri chosen = RingtoneManager.getActualDefaultRingtoneUri(this, RingtoneManager.TYPE_ALARM);
        Uri own = Uri.parse("android.resource://" + getPackageName() + "/" + R.raw.alarma);
        // El sonido de alarma elegido en la tableta y, si no se puede, el de Bibis.
        for (Uri sound : chosen == null ? new Uri[]{own} : new Uri[]{chosen, own}) {
            MediaPlayer next = new MediaPlayer();
            try {
                next.setAudioAttributes(new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build());
                next.setWakeMode(this, PowerManager.PARTIAL_WAKE_LOCK);
                next.setDataSource(this, sound);
                next.setLooping(true);
                next.prepare();
                next.start();
                player = next;
                return;
            } catch (Exception error) {
                Log.w("Bibis", "No se pudo usar el sonido " + sound, error);
                next.release();
            }
        }
    }

    /** La ha parado quien está delante de la tableta. */
    static void userStopped(Context context, String feeding) {
        Alarms.stopped(context, feeding);
        if (feeding.equals(Alarms.TEST)) return;
        Server.stopped(context, feeding);
        MainActivity.tellPage("bibis-parada");
    }

    private static Notification notification(Context context, String feeding) {
        PendingIntent screen = PendingIntent.getActivity(context, 4,
                new Intent(context, AlarmActivity.class).putExtra(Alarms.FEEDING, feeding).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        PendingIntent stop = PendingIntent.getService(context, 5,
                new Intent(context, AlarmService.class).setAction(STOP).putExtra(Alarms.FEEDING, feeding),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(context, Alarms.CHANNEL_ALARM)
                .setSmallIcon(R.drawable.aviso)
                .setContentTitle(AlarmActivity.title(context, feeding))
                .setContentText(Texts.get(context, R.string.alarma_abrir))
                .setCategory(Notification.CATEGORY_ALARM)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setOngoing(true)
                .setContentIntent(screen)
                .setFullScreenIntent(screen, true)
                .addAction(new Notification.Action.Builder(null, Texts.get(context, R.string.alarma_parar), stop).build())
                .build();
    }

    @Override
    public void onDestroy() {
        ringing = null;
        handler.removeCallbacksAndMessages(null);
        if (player != null) player.release();
        if (vibrator != null) vibrator.cancel();
        AlarmActivity.close();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
