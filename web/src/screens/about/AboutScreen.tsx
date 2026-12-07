// Port of ui/about/AboutScreen.kt: credits, dataset status, and where to go next. The app is
// built out of other people's work, and saying so is both the licence terms and decent.
//
// Web differences: the in-app updater becomes a line with the newest Android release and its
// download link; the dataset needs no "check for updates" because the web always reads the
// newest published copy, so the source it came from is shown instead.
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { SegmentPanel } from "../../common/SegmentPanel";
import { tr } from "../../common/text";
import { lang, t } from "../../i18n";
import { Icon } from "../../icons";
import { raw, source } from "../../store";
import {
  AI_CREDIT,
  DONATE,
  ISSUES,
  PLATFORM_LABELS,
  PUBLISHED,
  type Platform,
  REPORTS,
  SECTION_STEP,
  SOCIAL_PLATFORMS,
  TRANSLATIONS_FILE,
  fixedCount,
  groupByPlatform,
  socialMatching,
} from "./aboutData";
import { LanguagePicker } from "./LanguagePicker";
import { type Release, downloads, latestRelease } from "./releaseChecker";
import "./about.css";
import build from "../../build-info.json";

const tokens = (value: number) => value.toLocaleString(lang.value, { maximumFractionDigits: 0 });

export default function AboutScreen(_: { rest: string[] }) {
  const [count, setCount] = useState(0);
  const [panel, setPanel] = useState(false);

  return (
    <div class="screen about">
      <h2 class="about-name">{t("about_title")}</h2>
      <p class="about-intro">{t("about_intro")}</p>

      <Downloads />
      <AndroidRelease />

      <LanguagePicker />

      <Section title={t("about_data_title")}>
        <Paragraph>{t("about_data_wiki")}</Paragraph>
        <Paragraph>{t("about_data_overfast")}</Paragraph>
        <Paragraph>{t("about_data_owdmgchart")}</Paragraph>
        <Paragraph>{tr("about_data_ai", AI_CREDIT)}</Paragraph>
      </Section>

      <Section title={t("about_donate_title")}>
        <Paragraph>{t("about_donate")}</Paragraph>
        <ExternalLink href={DONATE}>{t("about_donate_open")}</ExternalLink>
      </Section>

      <Section
        title={t("about_thanks_title")}
        onTitleClick={
          lang.value === "ko"
            ? () => {
                const next = count + 1;
                setCount(next);
                if (next % SECTION_STEP === 0) setPanel(true);
              }
            : undefined
        }
      >
        <Paragraph>{t("about_thanks")}</Paragraph>
      </Section>
      {panel && <SegmentPanel onDismiss={() => setPanel(false)} />}

      <Translators />
      {/* Only when something was measured, or the page would claim the work cost nothing. */}
      {build.tokens > 0 && (
        <Section title={t("about_cost_title")}>
          <p>{t("about_cost", tokens(build.tokens), build.versionName)}</p>
          <p class="subtle small">
            {t("about_cost_detail", tokens(build.tokensOutput), tokens(build.tokensCacheRead), build.measured)}
          </p>
        </Section>
      )}
      <ReportsSection />
      <SocialSection />
      <FeedbackSection />

      <Section title={t("about_art_title")}>
        <Paragraph>{t("about_art")}</Paragraph>
      </Section>
      <Section title={t("about_fonts_title")}>
        <Paragraph>{t("about_fonts")}</Paragraph>
      </Section>

      <DatasetSection />
    </div>
  );
}

function Section(props: { title: string; onTitleClick?: () => void; titleControl?: ComponentChildren; children: ComponentChildren }) {
  return (
    <section class="about-section">
      {/* Clickable without any affordance, as on Android, when a handler is given. */}
      <h2 class="about-section-title" onClick={props.onTitleClick}>
        {props.title}
      </h2>
      {props.children}
    </section>
  );
}

function Paragraph(props: { children: ComponentChildren }) {
  return <p class="about-p">{props.children}</p>;
}

function ExternalLink(props: { href: string; children: ComponentChildren }) {
  return (
    <a class="about-link" href={props.href} target="_blank" rel="noopener noreferrer">
      {props.children}
    </a>
  );
}

/** Downloads from GitHub; nothing at all when the number cannot be had. */
function Downloads() {
  const [total, setTotal] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    downloads().then((n) => live && setTotal(n));
    return () => {
      live = false;
    };
  }, []);
  if (!total || total <= 0) return null;
  return <p class="small subtle about-downloads">{tr("about_downloads", total.toLocaleString(lang.value))}</p>;
}

/** The newest Android build, with its download, in place of the app's own updater. */
function AndroidRelease() {
  const [release, setRelease] = useState<Release | null>(null);
  useEffect(() => {
    let live = true;
    latestRelease().then((r) => live && setRelease(r));
    return () => {
      live = false;
    };
  }, []);
  if (!release) return null;
  const mb = release.apk ? Math.max(1, Math.round(release.apk.size / (1024 * 1024))) : 0;
  return (
    <div class="about-release panel">
      <div class="about-release-line">
        <span class="about-release-title">
          {release.needsReinstall ? tr("update_available_reinstall", release.version) : tr("update_available", release.version)}
        </span>
      </div>
      <div class="row about-release-actions">
        {release.apk && (
          <a class="btn" href={release.apk.url} rel="noopener noreferrer">
            {tr("update_download", mb)}
          </a>
        )}
        <a class="btn ghost" href={release.url} target="_blank" rel="noopener noreferrer">
          {t("update_open")}
        </a>
      </div>
    </div>
  );
}

/** The languages the game is not published in, and an invitation to fix them. */
function Translators() {
  return (
    <Section title={t("about_translators_title")}>
      <Paragraph>{t("about_translators")}</Paragraph>
      <p class="small subtle">{t("about_translators_missing")}</p>
      <ExternalLink href={TRANSLATIONS_FILE}>{t("about_translators_open")}</ExternalLink>
    </Section>
  );
}

/** Where an opinion can go. On the web there is no listing, so it says so, as side-loaded. */
function FeedbackSection() {
  return (
    <Section title={t("about_feedback_title")}>
      <Paragraph>{t(PUBLISHED ? "about_feedback" : "about_feedback_sideloaded")}</Paragraph>
      <ExternalLink href={ISSUES}>{t("about_report")}</ExternalLink>
    </Section>
  );
}

/** Where to find other people: a short list of doors, then out of the way. */
function SocialSection() {
  const [query, setQuery] = useState("");
  const [platform, setPlatform] = useState<Platform | null>(null);
  const matches = socialMatching(query, platform);

  return (
    <Section title={t("social_title")}>
      <Paragraph>{t("social_note")}</Paragraph>
      <div class="about-search">
        <span class="about-search-icon" aria-hidden="true">
          <Icon name="search" />
        </span>
        <input
          type="search"
          value={query}
          placeholder={t("social_search")}
          aria-label={t("social_search")}
          onInput={(e) => setQuery((e.currentTarget as HTMLInputElement).value)}
        />
      </div>
      {/* Tapping the platform already selected clears it. */}
      <div class="about-platforms">
        {SOCIAL_PLATFORMS.map((p) => (
          <button key={p} class="chip" aria-pressed={platform === p} onClick={() => setPlatform(platform === p ? null : p)}>
            {t(PLATFORM_LABELS[p])}
          </button>
        ))}
      </div>
      {matches.length === 0 ? (
        <Paragraph>{t("social_no_matches")}</Paragraph>
      ) : (
        groupByPlatform(matches).map(([p, links]) => (
          <div key={p} class="about-group">
            <h3 class="about-group-title">{t(PLATFORM_LABELS[p])}</h3>
            <ul class="about-links">
              {links.map((link) => (
                <li key={link.url}>
                  <ExternalLink href={link.url}>{link.name}</ExternalLink>
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </Section>
  );
}

/** What players reported, and what came of it. */
function ReportsSection() {
  const [open, setOpen] = useState(false);
  return (
    <section class="about-section">
      <h2 class="about-section-title">
        <button class="about-title-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
          {t("about_reports_title")}
        </button>
      </h2>
      <p>{tr("about_reports", fixedCount(), REPORTS.length)}</p>
      <p class="small subtle">{t("about_reports_note")}</p>
      {!open ? (
        <button class="about-show" onClick={() => setOpen(true)}>
          {t("about_reports_show")}
        </button>
      ) : (
        <ul class="about-reports">
          {REPORTS.map((report) => {
            const [label, cls] =
              report.status === "Fixed"
                ? [tr("about_report_fixed", report.version ?? ""), "fixed"]
                : report.status === "AsDesigned"
                  ? [t("about_report_as_designed"), ""]
                  : [t("about_report_open"), ""];
            return (
              <li key={report.number} class="about-report">
                <span class={"about-report-status " + cls}>{label}</span>
                <span class="about-report-title">{t(report.title)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Which dataset is on screen, and where it came from. */
function DatasetSection() {
  const from = source.value;
  const data = raw.value as { weapons?: { heroes?: unknown[]; weapons?: unknown[] } } | null;
  const heroes = data?.weapons?.heroes?.length ?? 0;
  const weapons = data?.weapons?.weapons?.length ?? 0;
  let when: string | null = null;
  if (from?.publishedAt) {
    const date = new Date(from.publishedAt);
    when = Number.isNaN(date.getTime()) ? from.publishedAt : date.toLocaleString(lang.value, { dateStyle: "medium", timeStyle: "short" });
  }
  return (
    <Section title={t("about_dataset_title")}>
      {from ? (
        <>
          <p>{tr("about_dataset_version", from.version, heroes, weapons)}</p>
          <p class="small subtle about-source">
            <span class={"about-dot " + (from.online ? "online" : "bundled")} aria-hidden="true" />
            {from.online ? (when ?? "") : t("about_up_to_date")}
          </p>
        </>
      ) : (
        <p class="small subtle">…</p>
      )}
    </Section>
  );
}
