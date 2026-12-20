import type { Language } from './i18n'

type LanguageSwitcherProps = {
  language: Language
  label: string
  onChange: (language: Language) => void
}

export function LanguageSwitcher({ language, label, onChange }: LanguageSwitcherProps) {
  return (
    <div className="language-switcher" role="group" aria-label={label}>
      {(['ru', 'en'] as const).map((item) => (
        <button
          key={item}
          type="button"
          className={language === item ? 'is-active' : ''}
          aria-pressed={language === item}
          onClick={() => onChange(item)}
        >
          {item.toUpperCase()}
        </button>
      ))}
    </div>
  )
}
