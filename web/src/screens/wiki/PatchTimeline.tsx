// Port of the composables in PatchTimeline.kt: the damage-over-time chart, the ability filter
// and the patch cards.
//
// A hero like Roadhog has nearly two hundred notes. The Android list is lazy; here the cards
// arrive a page at a time as the reader scrolls towards them, so opening a hero never builds
// the whole history at once.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import type { HeroWiki, PatchEntry } from "../../data/model";
import { lang, plural, t } from "../../i18n";
import { fixed } from "./heroes";
import { languageOf, officialNotesUrl } from "./officialNotes";
import {
  countDirection,
  damageSeries,
  filterPatches,
  historyAbilities,
  seriesChanges,
  seriesFirst,
  seriesLast,
  trimValue,
  yearOf,
  type StatSeries,
} from "./timeline";

const BUFF_GREEN = "var(--good)";
const NERF_RED = "var(--bad)";
const PAGE = 25;

export function PatchTimeline(props: {
  hero: HeroWiki;
  abilityFilter: string | null;
  onAbilityFilterChange: (ability: string | null) => void;
}) {
  const { hero, abilityFilter } = props;
  const series = useMemo(() => damageSeries(hero), [hero]);
  const abilities = useMemo(() => historyAbilities(hero), [hero]);
  const patches = useMemo(() => filterPatches(hero, abilityFilter), [hero, abilityFilter]);

  return (
    <>
      <h2 class="wiki-h">{t("wiki_damage_over_time")}</h2>
      {series.length === 0 ? <p class="wiki-note">{t("wiki_no_series")}</p> : <DamageChart series={series.slice(0, 3)} />}

      <h2 class="wiki-h">{t("wiki_balance_history")}</h2>
      <AbilityFilterRow abilities={abilities} selected={abilityFilter} onSelect={props.onAbilityFilterChange} />
      <PatchList key={abilityFilter ?? "\u0000all"} patches={patches} />
      {patches.length === 0 && <p class="wiki-note">{t("wiki_no_changes_for_ability")}</p>}
    </>
  );
}

function AbilityFilterRow(props: { abilities: string[]; selected: string | null; onSelect: (a: string | null) => void }) {
  const { selected } = props;
  return (
    <div class="ability-filter" role="group" aria-label={t("wiki_balance_history")}>
      {/* "All" is literal in the Android app too; the ability names beside it are the wiki's English. */}
      <button type="button" class="ability-chip" aria-pressed={selected === null} onClick={() => props.onSelect(null)}>
        All
      </button>
      {props.abilities.map((ability) => (
        <button
          key={ability}
          type="button"
          class="ability-chip"
          aria-pressed={selected === ability}
          onClick={() => props.onSelect(selected === ability ? null : ability)}
        >
          {ability}
        </button>
      ))}
    </div>
  );
}

function PatchList(props: { patches: PatchEntry[] }) {
  const [shown, setShown] = useState(PAGE);
  const sentinel = useRef<HTMLLIElement>(null);
  const total = props.patches.length;

  useEffect(() => {
    const el = sentinel.current;
    if (!el || shown >= total) return;
    if (typeof IntersectionObserver !== "function") {
      setShown(total);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setShown((n) => Math.min(n + PAGE, total));
      },
      { rootMargin: "800px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [shown, total]);

  return (
    <ul class="patches" role="list">
      {/* Keyed by position: a hero can have two entries on the same date, one per game mode. */}
      {props.patches.slice(0, shown).map((patch, index) => (
        <PatchCard key={`${patch.date}-${patch.mode}-${index}`} patch={patch} />
      ))}
      {shown < total && <li ref={sentinel} class="patch-sentinel" aria-hidden="true" />}
    </ul>
  );
}

function PatchCard({ patch }: { patch: PatchEntry }) {
  const [expanded, setExpanded] = useState(false);
  const buffs = countDirection(patch, "buff");
  const nerfs = countDirection(patch, "nerf");
  // Blizzard's own wording for this patch, in the reader's language where they publish one.
  const official = officialNotesUrl(patch.date, languageOf(lang.value));
  const shown = expanded ? patch.changes : patch.changes.slice(0, 2);
  const more = patch.changes.length - 2;

  return (
    <li class="patch">
      {/* The whole card toggles, as on Android; the button below is the keyboard's way in. */}
      <div class="patch-head" onClick={(e) => !(e.target as HTMLElement).closest("a") && setExpanded(!expanded)}>
        <span class="patch-date">{patch.date}</span>
        {patch.mode !== "owpvp" && <Badge text={patch.mode.replace(/^ow/, "")} color="var(--steel)" />}
        {official && (
          <a class="patch-official" href={official} target="_blank" rel="noopener noreferrer">
            {t("patch_official")}
          </a>
        )}
        <span class="patch-badges">
          {buffs > 0 && <Badge text={`${buffs} buff`} color={BUFF_GREEN} />}
          {nerfs > 0 && <Badge text={`${nerfs} nerf`} color={NERF_RED} />}
        </span>
      </div>
      <button type="button" class="patch-body" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {shown.map((change, i) => (
          <span class="patch-change" key={i}>
            <span class="patch-ability">{change.ability}</span>
            <span class="patch-text">{change.text}</span>
          </span>
        ))}
        {!expanded && more > 0 && <span class="patch-more">{plural("patch_more_changes", more, more)}</span>}
        {expanded &&
          patch.comments.map((comment, i) => (
            <span class="patch-comment" key={`c${i}`}>
              {comment}
            </span>
          ))}
      </button>
    </li>
  );
}

function Badge(props: { text: string; color: string }) {
  return (
    <span class="badge" style={{ "--badge": props.color }}>
      {props.text}
    </span>
  );
}

const CHART_HEIGHT = 150;
const LEFT = 34;
const BOTTOM_GAP = 16;
const TOP_PAD = 6;

/**
 * The stat-over-time chart. SVG drawn at the element's real pixel width, so lines and labels
 * stay crisp on any screen density and the text is never stretched.
 */
function DamageChart({ series }: { series: StatSeries[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const locale = lang.value;

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    setWidth(el.clientWidth);
    if (typeof ResizeObserver !== "function") return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const all = series.flatMap((s) => s.points);
  const minDay = Math.min(...all.map((p) => p.date));
  const maxDay = Math.max(...all.map((p) => p.date));
  const maxValue = Math.max(1, ...all.map((p) => p.value));
  const daySpan = Math.max(1, maxDay - minDay);

  const h = CHART_HEIGHT - TOP_PAD;
  const bottom = h - BOTTOM_GAP;
  const plotWidth = Math.max(0, width - LEFT);
  const x = (day: number) => LEFT + ((day - minDay) / daySpan) * plotWidth;
  const y = (value: number) => bottom - (value / maxValue) * bottom;

  const opacity = (i: number) => 1 - i * 0.3;

  return (
    <div class="dmg-chart">
      <div ref={box} class="dmg-chart-plot">
        {width > 0 && (
          <svg width={width} height={h} viewBox={`0 0 ${width} ${h}`} role="img" aria-label={t("wiki_damage_over_time")}>
            {/* Horizontal guides at 0, half and full scale. */}
            {[0, maxValue / 2, maxValue].map((v, i) => (
              <g key={i}>
                <line x1={LEFT} x2={width} y1={y(v)} y2={y(v)} class="dmg-grid" />
                <text x={0} y={y(v)} dominant-baseline="middle" class="dmg-label">
                  {fixed(v, 0, locale)}
                </text>
              </g>
            ))}
            {series.map((entry, i) => {
              // A balance change takes effect on its patch day and holds until the next one,
              // so the line steps rather than slopes - and holds the latest value to the end.
              let d = "";
              entry.points.forEach((p, j) => {
                d += j === 0 ? `M${x(p.date)},${y(p.value)}` : `L${x(p.date)},${y(entry.points[j - 1].value)}L${x(p.date)},${y(p.value)}`;
              });
              d += `L${width},${y(entry.points[entry.points.length - 1].value)}`;
              return (
                <g key={entry.stat} style={{ opacity: opacity(i) }}>
                  <path d={d} fill="none" stroke="var(--hero)" stroke-width={2.5 - i * 0.6} stroke-linejoin="round" />
                  {entry.points.map((p, j) => (
                    <circle key={j} cx={x(p.date)} cy={y(p.value)} r={2.5} fill="var(--hero)" />
                  ))}
                </g>
              );
            })}
            <text x={LEFT} y={bottom + 2} dominant-baseline="hanging" class="dmg-label">
              {yearOf(minDay)}
            </text>
            <text x={width} y={bottom + 2} dominant-baseline="hanging" text-anchor="end" class="dmg-label">
              {yearOf(maxDay)}
            </text>
          </svg>
        )}
      </div>
      <ul class="dmg-legend" role="list">
        {series.map((entry, i) => (
          <li key={entry.stat}>
            <span class="dmg-swatch" style={{ opacity: opacity(i) }} />
            {/* The stat name stays as the patch notes wrote it: free-form English, not a vocabulary. */}
            {`${entry.stat}: ${trimValue(seriesFirst(entry), locale)} → ${trimValue(seriesLast(entry), locale)}  (${plural(
              "timeline_change_count",
              seriesChanges(entry),
              seriesChanges(entry),
            )})`}
          </li>
        ))}
      </ul>
    </div>
  );
}
