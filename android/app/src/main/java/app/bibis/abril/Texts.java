package app.bibis.abril;

import android.content.Context;
import android.content.res.Configuration;

import java.util.Locale;

/** Los textos de Android, en el idioma elegido en los ajustes de Bibis. */
final class Texts {
    private static final String LANGUAGE = "idioma";

    static void setLanguage(Context context, String language) {
        Alarms.store(context).edit().putString(LANGUAGE, language).apply();
        Alarms.createChannels(context); // también cambia el nombre de los canales ya creados
    }

    static String get(Context context, int text, Object... values) {
        String language = Alarms.store(context).getString(LANGUAGE, null);
        if (language == null) return context.getString(text, values);
        Configuration configuration = new Configuration(context.getResources().getConfiguration());
        configuration.setLocale(Locale.forLanguageTag(language));
        return context.createConfigurationContext(configuration).getString(text, values);
    }

    private Texts() {}
}
