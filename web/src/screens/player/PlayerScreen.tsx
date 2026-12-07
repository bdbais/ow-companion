// Port of ui/player/PlayerScreen.kt: a player's own career, looked up by BattleTag rather
// than by signing in. Reached from the Meta tab's "You" half (#/meta/you).
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { FilterTaps } from "../../common/filterTaps";
import { fixed, grouped, tr } from "../../common/text";
import { t } from "../../i18n";
import { Icon } from "../../icons";
import { localName } from "../../store";
import { type Block, type Hit, MODES, type Mode, type Ranks, hours } from "./playerRepository";
import * as vm from "./playerViewModel";
import "./player.css";

const MODE_LABELS: Record<Mode, string> = {
  Everything: "player_mode_all",
  QuickPlay: "player_mode_quickplay",
  Competitive: "player_mode_competitive",
};

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export default function PlayerScreen() {
  useEffect(() => vm.ensureStarted(), []);
  const selected = vm.selected.value;

  return (
    <div class="player stack">
      <HeroSheet />
      {vm.favourites.value.length > 0 && <FavouritesRow />}

      {selected === null ? (
        <>
          <SearchBox />
          {vm.error.value !== null && <p class="player-error small">{t("player_failed") + "  " + vm.error.value}</p>}
          {vm.results.value.length > 0 && (
            <ul class="player-results">
              {vm.results.value.map((hit) => (
                <SearchResult key={hit.id} hit={hit} />
              ))}
            </ul>
          )}
          {/* Only once a search has run: on the first keystroke it would read as "you do not exist". */}
          {vm.searched.value && vm.results.value.length === 0 && vm.error.value === null && (
            <p class="small subtle">{t("player_no_results")}</p>
          )}
        </>
      ) : (
        <Profile />
      )}

      <p class="small subtle player-credit">{t("player_credit")}</p>
    </div>
  );
}

function Profile() {
  const summary = vm.summary.value;
  const ranks = vm.ranks.value;
  return (
    <>
      <ProfileHeader />
      <ModeFilter />
      {/* Not under quick play: a competitive placement has nothing to do with that queue. */}
      {ranks && ranks.roles.length > 0 && vm.mode.value !== "QuickPlay" && <Placements ranks={ranks} />}
      {vm.loading.value ? (
        <div class="player-wait" role="status"><span class="meta-spinner" aria-hidden="true" /></div>
      ) : vm.isGone.value ? (
        <p>{t("player_gone")}</p>
      ) : vm.isPrivate.value ? (
        <p>{t("player_private")}</p>
      ) : vm.error.value !== null ? (
        <div>
          <p>{t("player_failed")}</p>
          <p class="small subtle">{vm.error.value}</p>
        </div>
      ) : (
        <>
          {summary?.general && <Overall block={summary.general} />}
          {summary && Object.keys(summary.roles).length > 0 && (
            <section>
              <SectionTitle title={t("player_by_role")} />
              {/* Fixed order, so the three rows do not swap places between players. */}
              {["tank", "damage", "support"].map((role) =>
                summary.roles[role] ? <StatLine key={role} name={capital(role)} block={summary.roles[role]} portrait={null} /> : null,
              )}
            </section>
          )}
          {summary && Object.keys(summary.heroes).length > 0 && (
            <section>
              <SectionTitle title={t("player_by_hero")} />
              <RoleFilter />
              <ul class="player-heroes">
                {vm.heroes.value.map((hero) => (
                  <li key={hero.key}>
                    <button class="player-hero-btn" onClick={() => vm.showHero(hero)}>
                      <StatLine name={localName(hero.name)} games={hero.games} winrate={hero.winrate} kda={hero.kda} seconds={hero.seconds} portrait={hero.portrait} />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </>
  );
}

/** The accounts already looked up, as a row of chips; the search cannot tell them apart. */
function FavouritesRow() {
  const selected = vm.selected.value;
  return (
    <div class="player-favs">
      <div class="small subtle">{t("player_saved")}</div>
      <div class="row player-fav-row">
        {vm.favourites.value.map((hit) => (
          <span key={hit.id} class={"player-fav" + (selected?.id === hit.id ? " on" : "")}>
            <button class="player-fav-main" aria-pressed={selected?.id === hit.id} onClick={() => vm.select(hit)}>
              {hit.avatar ? <img class="portrait" src={hit.avatar} alt="" width={22} height={22} referrerpolicy="no-referrer" /> : null}
              <span>{hit.name}</span>
            </button>
            <button class="player-fav-x" aria-label={`${t("player_remove")}: ${hit.name}`} title={t("player_remove")} onClick={() => vm.removeFavourite(hit)}>
              <Icon name="close" />
            </button>
          </span>
        ))}
      </div>
    </div>
  );
}

function SearchBox() {
  const id = "player-tag";
  return (
    <form
      class="player-search"
      onSubmit={(e) => {
        e.preventDefault();
        void vm.search();
      }}
    >
      <p class="small subtle">{t("player_intro")}</p>
      <label for={id} class="player-label">{t("player_battletag")}</label>
      <div class="player-field">
        <input
          id={id}
          type="text"
          enterKeyHint="search"
          autocomplete="off"
          spellcheck={false}
          value={vm.query.value}
          onInput={(e) => vm.setQuery((e.currentTarget as HTMLInputElement).value)}
        />
        {/* Coming back from a profile leaves the old BattleTag in the field. */}
        {vm.query.value !== "" && (
          <button type="button" class="player-clear" aria-label={t("player_clear")} title={t("player_clear")} onClick={vm.clearQuery}>
            <Icon name="close" />
          </button>
        )}
      </div>
      <div class="row">
        <button class="btn" type="submit" disabled={vm.searching.value}>{t("player_search")}</button>
        {vm.searching.value && <span class="meta-spinner small-spin" role="status" aria-label="…" />}
      </div>
    </form>
  );
}

function SearchResult(props: { hit: Hit }) {
  const { hit } = props;
  let line: string;
  if (hit.games !== null && hit.winrate !== null) line = tr("player_hit_line", hit.games, hit.winrate) + (hit.title ? `  ·  ${hit.title}` : "");
  else if (!hit.isPublic) line = t("player_hidden");
  else line = hit.title ?? t("player_public");
  return (
    <li>
      <button class="player-result" onClick={() => vm.select(hit)}>
        {hit.avatar ? <img class="portrait" src={hit.avatar} alt="" width={40} height={40} loading="lazy" referrerpolicy="no-referrer" /> : <span class="portrait player-noface" />}
        <span class="player-result-text">
          <span class="player-result-name">{hit.name}</span>
          <span class="small subtle player-ellipsis">{line}</span>
        </span>
      </button>
    </li>
  );
}

function ProfileHeader() {
  const hit = vm.selected.value;
  if (!hit) return null;
  const fav = vm.isFavourite.value;
  return (
    <div class="player-head">
      {/* Always offered, so a starred account opened from the chips can still get back to search. */}
      <button class="player-icon-btn" onClick={vm.back} aria-label={t("player_back")} title={t("player_back")}>
        <span aria-hidden="true" class="player-back-glyph">←</span>
      </button>
      {hit.avatar ? <img class="portrait" src={hit.avatar} alt="" width={52} height={52} referrerpolicy="no-referrer" /> : <span class="portrait player-noface big" />}
      <div class="player-head-text">
        <h2 class="player-name">{hit.name}</h2>
        {hit.title && <div class="small subtle">{hit.title}</div>}
      </div>
      <button
        class={"player-icon-btn star" + (fav ? " on" : "")}
        aria-pressed={fav}
        onClick={vm.toggleFavourite}
        aria-label={t(fav ? "player_unstar" : "player_star")}
        title={t(fav ? "player_unstar" : "player_star")}
      >
        <span aria-hidden="true">{fav ? "★" : "☆"}</span>
      </button>
    </div>
  );
}

function Overall(props: { block: Block }) {
  const b = props.block;
  return (
    <div class="player-overall">
      <Stat label={t("player_games")} value={String(b.games)} />
      <Stat label={t("player_winrate")} value={`${fixed(b.winrate, 1)}%`} />
      <Stat label={t("player_kda")} value={fixed(b.kda, 2)} />
      <Stat label={t("player_time")} value={hours(b.seconds)} />
    </div>
  );
}

function Stat(props: { label: string; value: string }) {
  return (
    <div class="player-stat">
      <div class="stat">{props.value}</div>
      <div class="small subtle">{props.label}</div>
    </div>
  );
}

function SectionTitle(props: { title: string }) {
  return <h3 class="player-section">{props.title}</h3>;
}

function RoleFilter() {
  const taps = useMemo(() => new FilterTaps<vm.PlayerRole>(), []);
  const current = vm.roles.value;
  return (
    <div class="row player-roles">
      {vm.PLAYER_ROLES.map((role) => (
        <button key={role.key} class="chip" aria-pressed={current.has(role.key)} onClick={() => vm.setRoles(taps.onTap(role.key, current, vm.ALL_ROLES))}>
          {t(role.label)}
        </button>
      ))}
    </div>
  );
}

function StatLine(props: { name: string; block?: Block; games?: number; winrate?: number; kda?: number; seconds?: number; portrait: string | null }) {
  const games = props.block?.games ?? props.games ?? 0;
  const winrate = props.block?.winrate ?? props.winrate ?? 0;
  const kda = props.block?.kda ?? props.kda ?? 0;
  const seconds = props.block?.seconds ?? props.seconds ?? 0;
  return (
    <div class="player-line">
      {props.portrait && <img class="portrait" src={props.portrait} alt="" width={34} height={34} loading="lazy" />}
      <span class="player-line-name">{props.name}</span>
      <span class="player-line-figures">{tr("player_line", games, winrate, kda, hours(seconds))}</span>
    </div>
  );
}

/** Which queue the numbers describe: the whole of the split Blizzard publish. */
function ModeFilter() {
  return (
    <div class="row player-modes">
      {MODES.map((m) => (
        <button key={m} class="chip" aria-pressed={vm.mode.value === m} onClick={() => vm.setMode(m)}>
          {t(MODE_LABELS[m])}
        </button>
      ))}
    </div>
  );
}

/** The division as the game names it; anything unrecognised keeps what came back. */
function divisionName(division: string): string {
  const known = ["bronze", "silver", "gold", "platinum", "diamond", "master", "grandmaster", "champion"];
  const lower = division.toLowerCase();
  return known.includes(lower) ? t(`division_${lower}`) : capital(division);
}

/** This season's placement in each role, drawn the way the game draws it. */
function Placements(props: { ranks: Ranks }) {
  const { ranks } = props;
  // Tap an emblem and it says what it is, then gets out of the way.
  const [revealed, setRevealed] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    clearTimeout(timer.current);
    if (revealed !== null) timer.current = window.setTimeout(() => setRevealed(null), 3000);
    return () => clearTimeout(timer.current);
  }, [revealed]);

  return (
    <section class="player-placements">
      <SectionTitle title={ranks.season !== null ? tr("player_season", ranks.season) : t("player_placements")} />
      <div class="row player-ranks">
        {ranks.roles.map((rank) => {
          const shown = revealed === rank.role;
          return (
            <button key={rank.role} class="player-rank" onClick={() => setRevealed(rank.role)} aria-label={`${capital(rank.role)}: ${divisionName(rank.division)} ${rank.tier}`}>
              <span class="player-emblem">
                {rank.icon && <img src={rank.icon} alt="" width={46} height={46} referrerpolicy="no-referrer" />}
                {rank.tierIcon && <img class="player-tier" src={rank.tierIcon} alt="" width={22} height={22} referrerpolicy="no-referrer" />}
              </span>
              <span class={"small" + (shown ? " player-revealed" : " subtle")} aria-live="polite">
                {shown ? `${divisionName(rank.division)} ${rank.tier}` : capital(rank.role)}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** Whole numbers stay whole; a rate keeps the decimal it needs. */
function statValue(value: number): string {
  return value === Math.trunc(value) ? grouped(value) : fixed(value, 2);
}

/** Everything the profile holds about one hero, in a dialog over the list. */
function HeroSheet() {
  const hero = vm.openHero.value;
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!hero) return;
    const before = document.activeElement as HTMLElement | null;
    close.current?.focus();
    const on = (e: KeyboardEvent) => e.key === "Escape" && vm.closeHero();
    addEventListener("keydown", on);
    return () => {
      removeEventListener("keydown", on);
      before?.focus?.();
    };
  }, [hero?.key]);
  if (!hero) return null;
  return (
    <div class="player-sheet-back" onClick={(e) => e.target === e.currentTarget && vm.closeHero()}>
      <div class="player-sheet" role="dialog" aria-modal="true" aria-labelledby="player-sheet-title">
        <h2 id="player-sheet-title" class="player-sheet-title">{localName(hero.name)}</h2>
        <div class="player-sheet-body">
          {vm.heroStatsLoading.value ? (
            <div class="player-wait"><span class="meta-spinner" aria-hidden="true" /></div>
          ) : vm.heroStats.value.length === 0 ? (
            <p class="small">{t("player_hero_no_stats")}</p>
          ) : (
            vm.heroStats.value.map((group, gi) => (
              <div key={gi}>
                <h3 class="player-group">{group.label}</h3>
                <dl class="player-figures">
                  {group.stats.map((stat, si) => (
                    <div key={si} class="player-figure">
                      <dt>{stat.label}</dt>
                      <dd>{statValue(stat.value)}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))
          )}
        </div>
        <div class="player-sheet-actions">
          <button ref={close} class="btn ghost" onClick={vm.closeHero}>{t("player_close")}</button>
        </div>
      </div>
    </div>
  );
}
