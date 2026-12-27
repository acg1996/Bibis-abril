import { language, LANGUAGES, saveLanguage, t } from '../lib/i18n'

export const LanguagePicker = () => (
  <div role="group" aria-label={t('Idioma')} className="flex flex-wrap justify-center gap-2">
    {LANGUAGES.map(({ id, label }) => (
      <button key={id} type="button" lang={id} aria-pressed={language === id} className={`chip ${language === id ? 'selected' : ''}`}
        onClick={() => { if (id !== language) saveLanguage(id) }}>{label}</button>
    ))}
  </div>
)
