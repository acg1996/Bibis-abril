package app.bibis.abril;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Android despierta a Bibis: a la hora de la toma, para consultar o tras reiniciar. */
public class AlarmReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        String action = String.valueOf(intent.getAction());
        if (action.equals(Alarms.RING)) {
            Alarms.onDue(context, String.valueOf(intent.getStringExtra(Alarms.FEEDING)));
            return;
        }
        // Antes de consultar, por si no hay red: así nunca se pierde lo ya programado.
        Alarms.program(context);
        if (Alarms.imminent(context)) return; // al sonar ya consulta por su cuenta
        PendingResult result = goAsync();
        new Thread(() -> {
            try {
                Server.sync(context);
            } finally {
                result.finish();
            }
        }).start();
    }
}
