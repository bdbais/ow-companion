// Port of ui/wiki/WikiScreen.kt (the roster and the screen's two layouts) and WikiViewModel.kt.
//
// The selected hero lives in the route (#/wiki/<key>) rather than in a view model, so the
// browser's back button does what Android's BackHandler did, and other screens can link here.

import { signal } from "@preact/signals";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { navigate } from "../../App";
import { RangePanel } from "../../common/RangePanel";
import { Presets } from "../../common/rangeModel";
import { RangeSounds } from "../../common/rangeSounds";
import { mediaUrl } from "../../data/dataset";
import type { HeroWiki } from "../../data/model";
import { t } from "../../i18n";
import { Icon } from "../../icons";
import { weaponSet, wikiData } from "../../store";
import { FilterTaps } from "./filterTaps";
import { HeroDetail } from "./HeroDetail";
import {
  findHero,
  HERO_ROLES,
  HERO_SORTS,
  HeroRole,
  HeroSort,
  isNarrowed,
  localised,
  parseHeroColor,
  roleName,
  roleOf,
  shortlist,
  visibleHeroes,
} from "./heroes";
import "./wiki.css";
import { lazy, Suspense } from "preact/compat";

const CustomScreen = lazy(() => import("../custom/CustomScreen"));
const CUSTOM_KEY = "custom";

// The view model's state. Module-level, so it outlives the screen the way a ViewModel
// outlives a composition: leaving the tab and coming back keeps the search and the filters.
const query = signal("");
const roles = signal<ReadonlySet<HeroRole>>(new Set(HERO_ROLES));
const sort = signal<HeroSort>("Name");
const roleTaps = new FilterTaps<HeroRole>();
const ALL_ROLES: ReadonlySet<HeroRole> = new Set(HERO_ROLES);

/** Below this the grid and the detail take turns; at or above it they share the screen. */
const WIDE_LAYOUT = "(min-width: 900px)";

function useMedia(query: string): boolean {
  const [matches, setMatches] = useState(() => typeof matchMedia === "function" && matchMedia(query).matches);
  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const list = matchMedia(query);
    const on = () => setMatches(list.matches);
    on();
    list.addEventListener("change", on);
    return () => list.removeEventListener("change", on);
  }, [query]);
  return matches;
}

/** Where the narrow roster was scrolled to before a hero was opened over it. */
let rosterScroll = 0;

export default function WikiScreen({ rest }: { rest: string[] }) {
  const wiki = wikiData.value;
  const wide = useMedia(WIDE_LAYOUT);

  const heroes = wiki?.heroes ?? [];
  const selected = useMemo(() => findHero(heroes, rest[0]), [heroes, rest[0]]);
  const weapons = weaponSet.value?.weapons ?? [];

  // Put the address right when a hero was linked by name rather than by key.
  useEffect(() => {
    if (selected && rest[0] !== selected.key) history.replaceState(null, "", `#/wiki/${encodeURIComponent(selected.key)}`);
  }, [selected, rest[0]]);

  if (!wiki) return <div class="loading" role="status">…</div>;

  // The Lab, a hero whose numbers are yours to set: its own page, as in the app.
  if (rest[0] === CUSTOM_KEY) {
    return (
      <Suspense fallback={<div class="loading" role="status">…</div>}>
        <CustomScreen onBack={() => navigate("wiki")} />
      </Suspense>
    );
  }

  const open = (key: string) => {
    if (!wide) rosterScroll = scrollY;
    navigate("wiki", key);
  };
  const close = () => navigate("wiki");

  if (wide) {
    // Wide enough to hold both: the grid keeps its place while a hero is open, so moving
    // between heroes does not mean going back and hunting for the next one.
    return (
      <div class="wiki wiki-wide">
        <section class="wiki-pane wiki-list-pane" aria-label={t("tab_wiki")}>
          <HeroGrid heroes={heroes} selectedKey={selected?.key ?? null} onOpen={open} />
        </section>
        <section class="wiki-pane wiki-detail-pane" aria-live="polite">
          {selected ? (
            <HeroDetail key={selected.key} hero={selected} roster={heroes} weapons={weapons} onOpen={open} onBack={close} />
          ) : (
            <p class="wiki-pick subtle">{t("wiki_pick_a_hero")}</p>
          )}
        </section>
      </div>
    );
  }

  return (
    <div class="wiki">
      {selected ? (
        <NarrowDetail hero={selected} roster={heroes} weapons={weapons} onOpen={open} onBack={close} />
      ) : (
        <NarrowRoster heroes={heroes} onOpen={open} />
      )}
    </div>
  );
}

function NarrowDetail(props: Parameters<typeof HeroDetail>[0]) {
  useEffect(() => {
    scrollTo({ top: 0 });
  }, [props.hero.key]);
  return <HeroDetail key={props.hero.key} {...props} />;
}

function NarrowRoster(props: { heroes: HeroWiki[]; onOpen: (key: string) => void }) {
  useEffect(() => {
    // Back from a hero lands where the reader was, not at the top of fifty portraits.
    scrollTo({ top: rosterScroll });
  }, []);
  return <HeroGrid heroes={props.heroes} selectedKey={null} onOpen={props.onOpen} />;
}

/**
 * Keeps the order the cards were tapped in, while the list is narrowed.
 *
 * Deliberately unforgiving: a wrong tap does not shuffle the sequence along, it starts it
 * over, so pressing everything in turn gets you a noise and nothing else.
 */
function useTapOrder() {
  const sounds = useMemo(() => new RangeSounds(), []);
  const pressed = useRef<string[]>([]);
  const [opened, setOpened] = useState(false);

  const tap = (name: string) => {
    // Every tap answers, right or wrong.
    sounds.note();
    sounds.miss();
    const list = shortlist();
    const next = pressed.current.length;
    if (next < list.length && list[next] === name) {
      pressed.current = [...pressed.current, name];
      if (pressed.current.length === list.length) setOpened(true);
    } else {
      // A wrong one can still be the first of a fresh attempt.
      pressed.current = list[0] === name ? [name] : [];
    }
  };
  const close = () => {
    setOpened(false);
    pressed.current = [];
  };
  return { opened, tap, close };
}

function HeroGrid(props: { heroes: HeroWiki[]; selectedKey: string | null; onOpen: (key: string) => void }) {
  const narrowed = isNarrowed(query.value);
  const order = useTapOrder();
  const visible = visibleHeroes(props.heroes, { query: query.value, roles: roles.value, sort: sort.value }, localised);

  // A new narrowing starts a new sequence, as remember(active) did.
  useEffect(() => order.close(), [narrowed]);

  return (
    <div class="wiki-roster">
      {order.opened && <RangePanel preset={Presets.Slow} onDismiss={order.close} />}
      <div class="wiki-filters">
        <label class="wiki-search">
          <Icon name="search" size={20} />
          <input
            type="search"
            value={query.value}
            onInput={(e) => (query.value = (e.currentTarget as HTMLInputElement).value)}
            placeholder={t("wiki_search")}
            aria-label={t("wiki_search")}
            enterKeyHint="search"
          />
        </label>
        {/* Filtering by role and ordering the grid are different questions, and a single run
            of chips makes them look like one. */}
        <ChipRow title={t("chart_section_role")}>
          {HERO_ROLES.map((role) => (
            <button
              key={role}
              type="button"
              class="chip"
              aria-pressed={roles.value.has(role)}
              onClick={() => (roles.value = roleTaps.onTap(role, roles.value, ALL_ROLES))}
            >
              {t(HeroRole[role].label)}
            </button>
          ))}
        </ChipRow>
        <ChipRow title={t("chart_section_sort")}>
          {HERO_SORTS.map((s) => (
            <button key={s} type="button" class="chip" aria-pressed={sort.value === s} onClick={() => (sort.value = s)}>
              {t(HeroSort[s])}
            </button>
          ))}
        </ChipRow>
      </div>

      <ul class="wiki-grid" role="list">
        {visible.map((hero) => (
          <li key={hero.key}>
            <HeroCard
              hero={hero}
              current={hero.key === props.selectedKey}
              // While the list is narrowed to three, a tap is not a hero to open.
              onClick={() => (narrowed ? order.tap(hero.name) : props.onOpen(hero.key))}
            />
          </li>
        ))}
        {/* The Lab, as a hero of its own: it belongs with the roster. */}
        {!narrowed && (
          <li key={CUSTOM_KEY}>
            <button type="button" class="hero-card hero-card-custom" onClick={() => navigate("wiki", CUSTOM_KEY)}>
              <span class="hero-card-art">
                <img src={mediaUrl("portrait_custom.svg")} alt="" width={128} height={128} />
              </span>
              <span class="hero-card-foot">
                <span class="hero-card-text">
                  <span class="hero-card-name">{t("custom_hero_name")}</span>
                  <span class="hero-card-role">{t("custom_hero_role")}</span>
                </span>
              </span>
            </button>
          </li>
        )}
      </ul>
    </div>
  );
}

function ChipRow(props: { title: string; children: preact.ComponentChildren }) {
  return (
    <div class="wiki-chiprow" role="group" aria-label={props.title}>
      <span class="wiki-chiprow-title">{props.title}</span>
      <div class="wiki-chips">{props.children}</div>
    </div>
  );
}

function HeroCard(props: { hero: HeroWiki; current: boolean; onClick: () => void }) {
  const { hero } = props;
  const color = parseHeroColor(hero.color, "var(--cyan)");
  const name = localised(hero.name);
  return (
    <button
      type="button"
      class="hero-card"
      style={{ "--hero": color }}
      aria-current={props.current ? "true" : undefined}
      onClick={props.onClick}
    >
      <span class="hero-card-art">
        {hero.portrait && (
          <img src={mediaUrl(hero.portrait)} alt="" loading="lazy" decoding="async" width={128} height={128} />
        )}
      </span>
      <span class="hero-card-foot">
        <RoleIcon role={hero.role} />
        <span class="hero-card-text">
          <span class="hero-card-name">{name}</span>
          <span class="hero-card-role">{roleName(hero.role)}</span>
        </span>
      </span>
    </button>
  );
}

/** Drawn here rather than taken from Blizzard: a shield, a crosshair, a cross. */
const ROLE_PATHS: Record<HeroRole, string> = {
  Tank: "M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5l-8-3z",
  Damage: "M11 2h2v5h-2zM11 17h2v5h-2zM2 11h5v2H2zM17 11h5v2h-5zM12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6z",
  Support: "M9 3h6v6h6v6h-6v6H9v-6H3V9h6z",
};

function RoleIcon({ role }: { role: string }) {
  const r = roleOf(role);
  if (!r) return null;
  return (
    <svg class="role-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={ROLE_PATHS[r]} />
    </svg>
  );
}
