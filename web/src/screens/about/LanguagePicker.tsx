// Port of ui/about/LanguagePicker.kt: picks the app's language independently of the
// browser's, with "follow the phone" meaning follow the browser.
import { useState } from "preact/hooks";
import { LANGUAGES, initLanguage, lang, setLanguage, t } from "../../i18n";
import { Icon } from "../../icons";
import { LANGUAGE_NAMES } from "./aboutData";

/** i18n.ts remembers an explicit choice here; no entry means the browser decides. */
const STORAGE = "owc.lang";

function explicitChoice(): string | null {
  try {
    return localStorage.getItem(STORAGE);
  } catch {
    return null;
  }
}

async function followBrowser(): Promise<void> {
  try {
    localStorage.removeItem(STORAGE);
  } catch {
    // Nothing stored to forget.
  }
  await initLanguage();
  // initLanguage stores what it picked; forget it again so the next visit re-reads the browser.
  try {
    localStorage.removeItem(STORAGE);
  } catch {
    // Fine.
  }
}

export function LanguagePicker() {
  const [expanded, setExpanded] = useState(false);
  // Re-read whenever the language changes or the list opens.
  void lang.value;
  const stored = explicitChoice();
  const current = stored ? LANGUAGE_NAMES.find((l) => stored.startsWith(l.tag)) ?? null : null;
  const offered = LANGUAGE_NAMES.filter((l) => LANGUAGES.includes(l.tag));

  return (
    <div class="about-lang">
      <button class="about-lang-head" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <span class="about-flag" aria-hidden="true">{current?.flag ?? "🌐"}</span>
        <span class="about-lang-text">
          <span class="about-lang-title">{t("language_title")}</span>
          <span class="small subtle">{current?.name ?? t("language_system")}</span>
        </span>
        <span class={"meta-chevron" + (expanded ? " open" : "")} aria-hidden="true">
          <Icon name="expand" />
        </span>
      </button>
      {expanded && (
        <div class="about-lang-list" role="group" aria-label={t("language_title")}>
          <LanguageChip flag="🌐" name={t("language_system")} selected={current === null} onClick={() => void followBrowser().then(() => setExpanded(false))} />
          {offered.map((l) => (
            <LanguageChip
              key={l.tag}
              flag={l.flag}
              name={l.name}
              lang={l.tag}
              selected={current?.tag === l.tag}
              onClick={() => void setLanguage(l.tag).then(() => setExpanded(false))}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function LanguageChip(props: { flag: string; name: string; lang?: string; selected: boolean; onClick: () => void }) {
  return (
    <button class="about-lang-chip" aria-pressed={props.selected} lang={props.lang} onClick={props.onClick}>
      <span aria-hidden="true">{props.flag}</span>
      <span>{props.name}</span>
    </button>
  );
}
