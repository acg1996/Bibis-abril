package app.bibis.abril;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Log;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** Consulta la próxima alarma con la clave de este dispositivo, que no da acceso a nada más. */
final class Server {
    /** Se llama fuera del hilo principal. */
    static void sync(Context context) {
        SharedPreferences saved = Alarms.store(context);
        String key = saved.getString("clave", null);
        if (key == null) return;
        try {
            // La red puede tardar unos segundos en despertar.
            JSONObject answer;
            try {
                answer = call(saved, "next_device_alarm", new JSONObject().put("p_key", key));
            } catch (IOException first) {
                Thread.sleep(3000);
                answer = call(saved, "next_device_alarm", new JSONObject().put("p_key", key));
            }
            // Entre tanto pueden haber cerrado la sesión.
            if (!key.equals(saved.getString("clave", null))) return;
            if (!answer.optBoolean("known")) {
                saved.edit().remove("clave").remove("usuario").apply();
            } else if (answer.isNull("feeding")) {
                Alarms.set(context, "", 0, false, "");
            } else {
                String feeding = answer.getString("feeding");
                long due = answer.getLong("due");
                Alarms.allowAgain(context, feeding, due);
                Alarms.set(context, feeding, due, answer.getBoolean("ring"), answer.isNull("baby") ? "" : answer.getString("baby"));
            }
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
        } catch (Exception error) {
            Log.w("Bibis", "No se pudo consultar la próxima alarma", error);
        }
    }

    static void stopped(Context context, String feeding) {
        send(context, "stop_device_alarm", feeding);
    }

    static void unlink(Context context) {
        send(context, "unlink_alarm_device", null);
    }

    private static void send(Context context, String function, String feeding) {
        SharedPreferences saved = Alarms.store(context);
        String key = saved.getString("clave", null);
        if (key == null) return;
        String url = saved.getString("url", "");
        String api = saved.getString("api", "");
        new Thread(() -> {
            try {
                JSONObject body = new JSONObject().put("p_key", key);
                if (feeding != null) body.put("p_feeding", feeding);
                call(url, api, function, body);
            } catch (Exception error) {
                Log.w("Bibis", "No se pudo avisar al servidor", error);
            }
        }).start();
    }

    private static JSONObject call(SharedPreferences saved, String function, JSONObject body) throws IOException {
        return call(saved.getString("url", ""), saved.getString("api", ""), function, body);
    }

    private static JSONObject call(String url, String api, String function, JSONObject body) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(url + "/rest/v1/rpc/" + function).openConnection();
        try {
            connection.setConnectTimeout(8000);
            connection.setReadTimeout(8000);
            connection.setRequestProperty("apikey", api);
            connection.setRequestProperty("Content-Type", "application/json");
            connection.setDoOutput(true);
            connection.getOutputStream().write(body.toString().getBytes(StandardCharsets.UTF_8));
            if (connection.getResponseCode() >= 300) throw new IOException("Respuesta " + connection.getResponseCode());
            ByteArrayOutputStream text = new ByteArrayOutputStream();
            try (InputStream input = connection.getInputStream()) {
                byte[] part = new byte[1024];
                for (int read; (read = input.read(part)) > 0; ) text.write(part, 0, read);
            }
            String json = text.toString("UTF-8").trim();
            return json.startsWith("{") ? new JSONObject(json) : new JSONObject();
        } catch (org.json.JSONException error) {
            throw new IOException(error);
        } finally {
            connection.disconnect();
        }
    }

    private Server() {}
}
