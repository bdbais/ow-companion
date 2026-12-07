import { useEffect, useState } from "preact/hooks";
import { lazy, Suspense } from "preact/compat";
import { t } from "./i18n";
import { Icon } from "./icons";
import { loadError, raw } from "./store";
import { HelpFeedback } from "./shell/HelpFeedback";

// Same sections, same order, same labels as the Android navigation bar.
const SECTIONS = [
  { id: "chart", label: "tab_chart" },
  { id: "rankings", label: "tab_rankings" },
  { id: "wiki", label: "tab_wiki" },
  { id: "stadium", label: "tab_stadium" },
  { id: "board", label: "tab_board" },
  { id: "comics", label: "tab_comics" },
  { id: "meta", label: "tab_meta" },
  { id: "about", label: "tab_about" },
] as const;

type SectionId = (typeof SECTIONS)[number]["id"];

type ScreenComponent = (props: { rest: string[] }) => preact.JSX.Element;

const SCREENS: Record<SectionId, ScreenComponent> = {
  chart: lazy(() => import("./screens/chart/ChartScreen")),
  rankings: lazy(() => import("./screens/rankings/RankingsScreen")),
  wiki: lazy(() => import("./screens/wiki/WikiScreen")),
  stadium: lazy(() => import("./screens/stadium/StadiumScreen")),
  board: lazy(() => import("./screens/board/BoardScreen")),
  comics: lazy(() => import("./screens/comics/ComicsScreen")),
  meta: lazy(() => import("./screens/meta/MetaScreen")),
  about: lazy(() => import("./screens/about/AboutScreen")),
};

const LAST = "owc.section";

/** `#/wiki/ana` -> section "wiki", rest ["ana"]. Opens where the reader left off. */
function readHash(): { section: SectionId; rest: string[] } {
  const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  let section = parts[0] as SectionId | undefined;
  if (!section || !SECTIONS.some((s) => s.id === section)) {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(LAST);
    } catch {
      // No storage: start on the chart.
    }
    section = SECTIONS.some((s) => s.id === saved) ? (saved as SectionId) : "chart";
    return { section, rest: [] };
  }
  return { section, rest: parts.slice(1) };
}

/** The waiting state: an emblem-like ring that turns, never a bare ellipsis. */
function Loading() {
  return (
    <div class="loading" role="status" aria-label="…">
      <svg class="spinner" viewBox="0 0 48 48" aria-hidden="true">
        <circle cx="24" cy="24" r="19" />
        <path d="M24 12 L30 26 H18 Z" />
      </svg>
    </div>
  );
}

export function navigate(section: string, ...rest: string[]): void {
  location.hash = "#/" + [section, ...rest].map(encodeURIComponent).join("/");
}

export function App() {
  const [route, setRoute] = useState(readHash);

  useEffect(() => {
    const on = () => setRoute(readHash());
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(LAST, route.section);
    } catch {
      // Not remembered.
    }
    document.title = `${t(SECTIONS.find((s) => s.id === route.section)!.label)} · OW Companion`;
  }, [route.section]);

  const Screen = SCREENS[route.section];

  return (
    <div class="shell">
      <nav class="rail" aria-label="OW Companion">
        <a class="brand" href="/" title="OW Companion">
          <svg viewBox="0 0 48 48" aria-hidden="true">
            <circle cx="24" cy="24" r="20" fill="none" stroke="var(--orange)" stroke-width="5" />
            <path d="M24 10 L31 26 H17 Z" fill="var(--orange)" />
          </svg>
        </a>
        {SECTIONS.map((s) => (
          <a
            key={s.id}
            class="tab"
            href={`#/${s.id}`}
            aria-current={route.section === s.id ? "page" : undefined}
          >
            <span class="tab-icon">
              <Icon name={s.id} />
            </span>
            <span class="tab-label">{t(s.label)}</span>
          </a>
        ))}
      </nav>
      <main>
        <header class="topbar">
          {/* Keyed by section so the title re-enters on every change, like the game's menus. */}
          <h1 key={route.section} class="topbar-title">
            {t(SECTIONS.find((s) => s.id === route.section)!.label)}
          </h1>
          <HelpFeedback
            section={route.section}
            rest={route.rest}
            pageTitle={t(SECTIONS.find((s) => s.id === route.section)!.label)}
          />
        </header>
        {loadError.value ? (
          <div class="loading">{loadError.value}</div>
        ) : !raw.value && route.section !== "about" ? (
          <Loading />
        ) : (
          <Suspense fallback={<Loading />}>
            <div key={route.section} class="screen-enter">
              <Screen rest={route.rest} />
            </div>
          </Suspense>
        )}
      </main>
    </div>
  );
}
