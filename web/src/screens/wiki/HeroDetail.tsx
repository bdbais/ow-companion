// Port of HeroDetail, Stat, MatchupRow and Guides from ui/wiki/WikiScreen.kt.

import { useMemo, useState } from "preact/hooks";
import { mediaUrl } from "../../data/dataset";
import type { HeroWiki, MatchupWiki, WeaponSpec } from "../../data/model";
import { lang, t } from "../../i18n";
import { Icon } from "../../icons";
import { comboSteps } from "../../sim/combo";
import { guidesFor, guideUrl, type HeroGuide } from "./guides";
import { HeroBreakpoints } from "./HeroBreakpoints";
import { localised } from "../../store";
import { capitalise, fixed, parseHeroColor, roleName } from "./heroes";
import { PatchTimeline } from "./PatchTimeline";

export const BUFF_GREEN = "var(--good)";
export const NERF_RED = "var(--bad)";

/** Hardest matchups first; anything the wiki did not grade sinks below the ones it did. */
const MATCHUP_ORDER = ["very-weak", "weak", "even", "strong", "very-strong"];

/**
 * The wiki grades a matchup in words, so the colour is decoration for a label that already
 * says what it means. Ungraded rows get no colour: "we do not know" is not "it is even".
 */
export function stanceColour(stance: string | null): string | null {
  switch (stance) {
    case "very-weak":
      return "var(--bad)";
    case "weak":
      return "color-mix(in srgb, var(--bad) 55%, var(--orange))";
    case "even":
      return "var(--steel)";
    case "strong":
      return "color-mix(in srgb, var(--good) 70%, var(--steel))";
    case "very-strong":
      return "var(--good)";
    default:
      return null;
  }
}

/** Hardest first, then by opponent name. */
export function orderMatchups(matchups: readonly MatchupWiki[]): MatchupWiki[] {
  const rank = (m: MatchupWiki) => {
    const i = MATCHUP_ORDER.indexOf(m.stance ?? "");
    return i >= 0 ? i : 99;
  };
  return [...matchups].sort((a, b) => rank(a) - rank(b) || (a.opponent < b.opponent ? -1 : a.opponent > b.opponent ? 1 : 0));
}

export function HeroDetail(props: {
  hero: HeroWiki;
  roster: HeroWiki[];
  weapons: WeaponSpec[];
  onOpen: (key: string) => void;
  onBack: () => void;
}) {
  const { hero, roster, weapons } = props;
  const color = parseHeroColor(hero.color, "var(--cyan)");
  // Reset when moving to another hero: the parent keys this component by hero.
  const [abilityFilter, setAbilityFilter] = useState<string | null>(null);

  const { buffs, nerfs } = useMemo(() => {
    let buffs = 0;
    let nerfs = 0;
    for (const p of hero.patches) {
      for (const s of p.stats) {
        if (s.direction === "buff") buffs++;
        else if (s.direction === "nerf") nerfs++;
      }
    }
    return { buffs, nerfs };
  }, [hero]);

  const guides = guidesFor(hero.name);
  const combo = useMemo(() => comboSteps(hero, weapons), [hero, weapons]);
  const changes = hero.patches.reduce((n, p) => n + p.changes.length, 0);
  const subtitle = [hero.subrole ? capitalise(hero.subrole) : null, roleName(hero.role)].filter(Boolean).join(" · ");

  return (
    <article class="hero-detail" style={{ "--hero": color }}>
      <header class="hero-head">
        {hero.portrait ? (
          <img class="portrait hero-head-portrait" src={mediaUrl(hero.portrait)} alt="" width={88} height={88} />
        ) : (
          <span class="portrait hero-head-portrait" />
        )}
        <div class="hero-head-text">
          <h1 class="hero-head-name">{localised(hero.name)}</h1>
          <p class="hero-head-role">{subtitle}</p>
          {hero.location && <p class="hero-head-location">{localised(hero.location)}</p>}
        </div>
        {/* A close button in the corner, not a back arrow over the artwork. */}
        <button type="button" class="icon-btn hero-close" onClick={props.onBack} aria-label={t("wiki_close")} title={t("wiki_close")}>
          <Icon name="close" />
        </button>
      </header>

      <div class="hero-stats">
        <Stat label={t("wiki_health")} value={hero.totalHitpoints?.toString() ?? "-"} />
        {hero.armor !== null && hero.armor > 0 && <Stat label={t("wiki_armor")} value={String(hero.armor)} />}
        {hero.shields !== null && hero.shields > 0 && <Stat label={t("wiki_shields")} value={String(hero.shields)} />}
        <Stat
          label={hero.heroNumber !== null ? t("wiki_hero_number", hero.heroNumber) : t("wiki_released")}
          value={hero.releaseDate ?? "-"}
        />
      </div>

      {/* How often a hero has been strengthened or weakened over their whole life, counted
          from the numeric changes the patch notes state. */}
      <div class="hero-stats">
        <Stat label={t("wiki_total_buffs")} value={String(buffs)} color={BUFF_GREEN} />
        <Stat label={t("wiki_total_nerfs")} value={String(nerfs)} color={NERF_RED} />
        <Stat label={t("wiki_total_patches")} value={String(hero.patches.length)} />
      </div>

      {hero.description && hero.description.trim() !== "" && <p class="hero-lore">{localised(hero.description)}</p>}

      {/* Before the abilities: someone new to a hero wants to be told how to play them before
          being told what the buttons do. */}
      {guides.length > 0 && <Guides guides={guides} />}

      <h2 class="wiki-h">{t("wiki_abilities")}</h2>
      <ul class="ability-list" role="list">
        {hero.abilities.map((ability, i) => (
          <li class="ability" key={`${ability.name}-${i}`}>
            {ability.icon ? (
              <img class="ability-icon" src={mediaUrl(ability.icon)} alt="" width={38} height={38} loading="lazy" />
            ) : (
              <span class="ability-icon" />
            )}
            <div>
              <h3 class="ability-name">{localised(ability.name)}</h3>
              <p class="ability-text">{localised(ability.description)}</p>
            </div>
          </li>
        ))}
      </ul>

      {hero.perks.length > 0 && (
        <>
          <h2 class="wiki-h">{t("wiki_perks")}</h2>
          <ul class="ability-list" role="list">
            {hero.perks.map((perk, i) => (
              <li class="perk" key={`${perk.name}-${i}`}>
                <span class={perk.tier === "major" ? "perk-tier major" : "perk-tier"}>
                  {t(perk.tier === "major" ? "wiki_perk_major" : "wiki_perk_minor")}
                </span>
                <div>
                  <h3 class="ability-name">{localised(perk.name)}</h3>
                  <p class="ability-text">{localised(perk.description)}</p>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      {combo.length > 1 && (
        <section class="wiki-section">
          <h2 class="wiki-h">{t("wiki_combo")}</h2>
          <p class="wiki-note">{t("wiki_combo_note")}</p>
          <ol class="combo">
            {combo.map((step) => (
              <li key={`combo-${step.name}`}>
                <span class="combo-name">{step.perSecond ? t("wiki_combo_per_second", step.name) : step.name}</span>
                <span class="combo-dmg">{Math.round(step.damage)}</span>
              </li>
            ))}
          </ol>
          <div class="combo-total">
            <span class="subtle">{comboTotalLabel(combo.reduce((s, c) => s + c.seconds, 0))}</span>
            <span class="combo-total-value">{Math.round(combo.reduce((s, c) => s + c.damage, 0))}</span>
          </div>
        </section>
      )}

      {/* The engine's own answer, finally where it is asked for. */}
      <HeroBreakpoints hero={hero} roster={roster} weapons={weapons} />

      {hero.matchups.length > 0 && <Matchups hero={hero} roster={roster} onOpen={props.onOpen} />}

      <p class="wiki-summary">
        {t(
          "wiki_history_summary",
          changes,
          hero.patches.length,
          hero.patches[hero.patches.length - 1]?.date ?? "-",
          hero.patches[0]?.date ?? "-",
        )}
      </p>

      <PatchTimeline hero={hero} abilityFilter={abilityFilter} onAbilityFilterChange={setAbilityFilter} />
    </article>
  );
}

/**
 * "Total, over about %1$.1f s": i18n's format() reads `%.1f` but not the numbered `%1$.1f`
 * this string uses, so the number is put in here, in the reader's locale as Java would.
 */
export function comboTotalLabel(seconds: number): string {
  const template = t("wiki_combo_total");
  const value = fixed(seconds, 1, lang.value);
  return template.replace(/%(?:1\$)?\.1f/, value);
}

function Stat(props:{ label: string; value: string; color?: string }) {
  return (
    <div class="hero-stat">
      <span class="hero-stat-value" style={props.color ? { color: props.color } : undefined}>
        {props.value}
      </span>
      <span class="hero-stat-label">{props.label}</span>
    </div>
  );
}

function Matchups(props: { hero: HeroWiki; roster: HeroWiki[]; onOpen: (key: string) => void }) {
  const ordered = useMemo(() => orderMatchups(props.hero.matchups), [props.hero]);
  const portraits = useMemo(() => new Map(props.roster.map((h) => [h.key, h.portrait])), [props.roster]);
  return (
    <section class="wiki-section">
      <h2 class="wiki-h">{t("wiki_matchups")}</h2>
      <p class="wiki-note">{t("wiki_matchups_note")}</p>
      <ul class="matchups" role="list">
        {ordered.map((m) => (
          <MatchupRow
            key={`${m.role}-${m.opponent}`}
            matchup={m}
            known={portraits.has(m.key)}
            portrait={portraits.get(m.key) ?? null}
            onOpen={() => portraits.has(m.key) && props.onOpen(m.key)}
          />
        ))}
      </ul>
    </section>
  );
}

function MatchupRow(props: { matchup: MatchupWiki; known: boolean; portrait: string | null; onOpen: () => void }) {
  const { matchup } = props;
  const [expanded, setExpanded] = useState(false);
  const hasProse = matchup.matchup.trim() !== "" || matchup.synergy.trim() !== "";
  const tint = stanceColour(matchup.stance);
  const badges = [matchup.rating, matchup.risk ? t("wiki_matchup_risk", matchup.risk) : null].filter(Boolean).join("  ·  ");
  const opponent = matchup.opponent;

  const art = props.portrait ? (
    <img class="portrait" src={mediaUrl(props.portrait)} alt="" width={34} height={34} loading="lazy" />
  ) : (
    <span class="portrait" />
  );

  return (
    <li class="matchup">
      <div class="matchup-row">
        {props.known ? (
          <button type="button" class="matchup-portrait" onClick={props.onOpen} aria-label={localised(opponent)}>
            {art}
          </button>
        ) : (
          <span class="matchup-portrait">{art}</span>
        )}
        <button
          type="button"
          class="matchup-main"
          disabled={!hasProse}
          aria-expanded={hasProse ? expanded : undefined}
          onClick={() => setExpanded(!expanded)}
        >
          <span class="matchup-text">
            <span class="matchup-name">{opponent}</span>
            {badges && (
              <span class="matchup-badges" style={tint ? { color: tint } : undefined}>
                {badges}
              </span>
            )}
          </span>
          {hasProse && (
            <span class={expanded ? "chev open" : "chev"} aria-hidden="true">
              <Icon name="expand" size={22} />
            </span>
          )}
        </button>
      </div>
      {expanded && (
        <div class="matchup-prose">
          {matchup.matchup.trim() !== "" && <p>{matchup.matchup}</p>}
          {matchup.synergy.trim() !== "" && (
            <>
              <p class="matchup-synergy-title">{t("wiki_matchup_synergy")}</p>
              <p>{matchup.synergy}</p>
            </>
          )}
        </div>
      )}
    </li>
  );
}

/**
 * Links to guides made by people who play the hero. The app writes none of this: how to
 * play at a given rank is judgement, left to people who have earned an opinion, and named.
 */
function Guides(props: { guides: HeroGuide[] }) {
  return (
    <section class="wiki-section">
      <h2 class="wiki-h">{t("wiki_guides")}</h2>
      <p class="wiki-note">{t("wiki_guides_note")}</p>
      <ul class="guides" role="list">
        {props.guides.map((g) => (
          <li key={g.id}>
            <a class="guide" href={guideUrl(g)} target="_blank" rel="noopener noreferrer">
              <span class="guide-level">{t(g.level === "Basics" ? "wiki_guide_basics" : "wiki_guide_deeper")}</span>
              <span class="guide-text">
                <span class="guide-title">{g.title}</span>
                <span class="guide-author">{g.author}</span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
