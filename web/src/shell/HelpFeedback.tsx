// Help for the page you are on, and a way to say something about it, on every page.
//
// Help is the page's own text (help_<section> or help_<section>_<subpage>, from the same
// strings.xml as everything else), shown in a side panel so the page stays visible beside it.
// Feedback does not collect anything itself: it opens a GitHub issue already filled in with
// what is needed to act on it, or copies the same text for anyone without an account.
import { useEffect, useRef, useState } from "preact/hooks";
import { lang, t } from "../i18n";
import { source } from "../store";
import build from "../build-info.json";

const ISSUES = "https://github.com/bdbais/ow-companion/issues/new";

/** The most specific help that exists for this route: help_wiki_custom before help_wiki. */
export function helpKey(section: string, rest: string[]): string {
  const specific = rest[0] ? `help_${section}_${rest[0]}` : "";
  return specific && t(specific) !== specific ? specific : `help_${section}`;
}

/** "Intro\n\n• step\n• step" -> paragraphs and lists. */
function HelpBody({ text }: { text: string }) {
  return (
    <>
      {text.split(/\n{2,}/).map((block, i) => {
        const lines = block.split("\n");
        if (lines.every((l) => l.startsWith("•"))) {
          return (
            <ul key={i}>
              {lines.map((l, j) => (
                <li key={j}>{l.replace(/^•\s*/, "")}</li>
              ))}
            </ul>
          );
        }
        return <p key={i}>{block}</p>;
      })}
    </>
  );
}

type Kind = "numbers" | "bug" | "idea";
const KINDS: Kind[] = ["numbers", "bug", "idea"];

function report(kind: Kind, message: string, pageTitle: string): { title: string; body: string } {
  const from = source.value;
  const context = [
    `- Page: ${pageTitle} (${location.hash || "#/"})`,
    `- Data: version ${from?.version ?? "?"}${from?.publishedAt ? `, published ${from.publishedAt}` : ""}${from?.online ? "" : " (bundled)"}`,
    `- Web build: ${build.commit || "dev"}`,
    `- Language: ${lang.value}`,
    `- Browser: ${navigator.userAgent}`,
    `- Screen: ${innerWidth}×${innerHeight}`,
  ].join("\n");
  const label = { numbers: "Wrong number", bug: "Bug", idea: "Idea" }[kind];
  const first = message.trim().split("\n")[0].slice(0, 70);
  return {
    title: `[web] ${label}: ${first || pageTitle}`,
    body: `${message.trim()}\n\n---\n${context}\n`,
  };
}

/** A side panel that traps nothing but Escape, and gives focus back where it came from. */
function Drawer(props: { title: string; onClose: () => void; children: preact.ComponentChildren }) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && props.onClose();
    addEventListener("keydown", key);
    return () => {
      removeEventListener("keydown", key);
      before?.focus?.();
    };
  }, []);
  return (
    <div class="drawer-scrim" onClick={props.onClose}>
      <div
        class="drawer"
        role="dialog"
        aria-modal="true"
        aria-label={props.title}
        tabIndex={-1}
        ref={panel}
        onClick={(e) => e.stopPropagation()}
      >
        <header class="drawer-head">
          <h2>{props.title}</h2>
          <button type="button" class="drawer-close" aria-label={t("feedback_close")} onClick={props.onClose}>
            ×
          </button>
        </header>
        <div class="drawer-body">{props.children}</div>
      </div>
    </div>
  );
}

export function HelpFeedback(props: { section: string; rest: string[]; pageTitle: string }) {
  const [open, setOpen] = useState<"help" | "feedback" | null>(null);
  const [kind, setKind] = useState<Kind>("bug");
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);

  // A different page closes whatever was open: its help would be the wrong one.
  useEffect(() => setOpen(null), [props.section, props.rest[0]]);

  const key = helpKey(props.section, props.rest);
  const filled = report(kind, message, props.pageTitle);

  return (
    <>
      <div class="topbar-actions">
        <button type="button" class="topbar-btn" aria-label={t("help_open")} title={t("help_open")} onClick={() => setOpen("help")}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M11 18h2v-2h-2v2zm1-16C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm0-14c-2.21 0-4 1.79-4 4h2c0-1.1.9-2 2-2s2 .9 2 2c0 2-3 1.75-3 5h2c0-2.25 3-2.5 3-5 0-2.21-1.79-4-4-4z" />
          </svg>
        </button>
        <button
          type="button"
          class="topbar-btn"
          aria-label={t("feedback_open")}
          title={t("feedback_open")}
          onClick={() => {
            setCopied(false);
            setOpen("feedback");
          }}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M20 2H4c-1.1 0-1.99.9-1.99 2L2 22l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-7 12h-2v-2h2v2zm0-4h-2V6h2v4z" />
          </svg>
        </button>
      </div>

      {open === "help" && (
        <Drawer title={t("help_title", props.pageTitle)} onClose={() => setOpen(null)}>
          <div class="help-text">
            <HelpBody text={t(key)} />
            {/* help_<page>_more: a second part, e.g. the board's shared rooms. */}
            {t(`${key}_more`) !== `${key}_more` && <HelpBody text={t(`${key}_more`)} />}
          </div>
          <button type="button" class="btn ghost" onClick={() => setOpen("feedback")}>
            {t("help_more")}
          </button>
        </Drawer>
      )}

      {open === "feedback" && (
        <Drawer title={t("feedback_title")} onClose={() => setOpen(null)}>
          <div class="row feedback-kinds" role="radiogroup" aria-label={t("feedback_title")}>
            {KINDS.map((k) => (
              <button key={k} type="button" class="chip" role="radio" aria-checked={kind === k} aria-pressed={kind === k} onClick={() => setKind(k)}>
                {t(`feedback_kind_${k}`)}
              </button>
            ))}
          </div>
          <textarea
            class="feedback-text"
            rows={7}
            value={message}
            placeholder={t("feedback_message_hint")}
            aria-label={t("feedback_message_hint")}
            onInput={(e) => setMessage((e.currentTarget as HTMLTextAreaElement).value)}
          />
          <p class="small subtle">{t("feedback_context")}</p>
          <div class="row">
            <a
              class="btn"
              href={`${ISSUES}?title=${encodeURIComponent(filled.title)}&body=${encodeURIComponent(filled.body)}`}
              target="_blank"
              rel="noopener"
              aria-disabled={!message.trim()}
              onClick={(e) => !message.trim() && e.preventDefault()}
            >
              {t("feedback_send")}
            </a>
            <button
              type="button"
              class="btn ghost"
              disabled={!message.trim()}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(`${filled.title}\n\n${filled.body}`);
                  setCopied(true);
                } catch {
                  setCopied(false);
                }
              }}
            >
              {copied ? t("feedback_copied") : t("feedback_copy")}
            </button>
          </div>
          <p class="small subtle">{t("feedback_send_note")}</p>
        </Drawer>
      )}
    </>
  );
}
