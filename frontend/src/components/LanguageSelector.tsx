import { LANGUAGES, type Language } from '../types/music';

interface Props {
  value: Language;
  onChange: (lang: Language) => void;
  label?: string;
  hint?: string;
  disabled?: boolean;
  compact?: boolean;
}

function normalizeLanguage(value: string): Language {
  return (LANGUAGES as readonly string[]).includes(value) ? (value as Language) : 'Hindi';
}

export default function LanguageSelector({
  value,
  onChange,
  label = 'Your song language',
  hint,
  disabled = false,
  compact = false,
}: Props) {
  const selected = normalizeLanguage(value);
  const help =
    hint ||
    (disabled
      ? 'Language is locked while your mood playlist is playing. Tap Scan again to change.'
      : 'Only this language’s songs will show on Home and in search.');

  if (compact) {
    return (
      <div className={`w-full min-w-0 ${disabled ? 'opacity-60' : ''}`}>
        {label ? <p className="mobile-mood-step-label">{label}</p> : null}
        <select
          disabled={disabled}
          value={selected}
          onChange={(e) => onChange(normalizeLanguage(e.target.value))}
          className="w-full rounded-xl bg-white/8 border border-white/15 px-3 py-2.5 text-sm text-white outline-none focus:border-violet-400/50 disabled:cursor-not-allowed"
        >
          {LANGUAGES.map((lang) => (
            <option key={lang} value={lang} className="bg-neutral-900 text-white">
              {lang}
            </option>
          ))}
        </select>
      </div>
    );
  }

  return (
    <div className={`glass p-4 ${disabled ? 'opacity-60' : ''}`}>
      <label className="text-sm text-white/70 block mb-2">{label}</label>
      <p className="text-xs text-white/50 mb-3">{help}</p>
      <select
        disabled={disabled}
        value={selected}
        onChange={(e) => onChange(normalizeLanguage(e.target.value))}
        className="w-full rounded-xl bg-white/8 border border-white/15 px-4 py-3 text-sm font-medium text-white outline-none focus:border-violet-400/50 disabled:cursor-not-allowed"
      >
        {LANGUAGES.map((lang) => (
          <option key={lang} value={lang} className="bg-neutral-900 text-white">
            {lang}
          </option>
        ))}
      </select>
      <p className="text-xs text-violet-300/80 mt-3">
        Selected: <span className="font-semibold text-white">{selected}</span> only
      </p>
    </div>
  );
}
