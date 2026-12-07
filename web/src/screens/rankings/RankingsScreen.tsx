// Port of ui/leaderboard/LeaderboardScreen.kt: the rankings.
//
// Weapons are each swept across the full range and every sensible aim point to find where
// they peak, so the ranking reflects what a weapon can do at its best. The other tabs rank
// ultimates, healing, whole openings, shots to kill, and a one-on-one duel.

import { useMemo, useState } from "preact/hooks";
import { plural, t } from "../../i18n";
import { localised, weaponSet } from "../../store";
import type { DamagePeak } from "../../sim/damageOptimizer";
import { shotsToKill, targetTotal } from "../../sim/breakpoints";
import { HERO_ROLES, ROLE_LABEL, type HeroRole } from "../chart/chartModel";
import { FilterTaps } from "../../common/filterTaps";
import { fixed, heroColor, roundToInt } from "../chart/names";
import { DuelView } from "./DuelView";
import {
  BUFF_TOGGLES,
  ERAS,
  MODE_LABEL,
  RANKING_MODES,
  trimNumber,
  visible,
  visibleCombos,
  type LeaderboardEntry,
} from "./rankingsModel";
import {
  buffs,
  combos,
  computeMillis,
  entries,
  era,
  filters,
  healing,
  loading,
  mode,
  roles,
  setBuffs,
  setEra,
  setMode,
  setRoles,
  ultimates,
} from "./rankingsStore";
import { clampIndex, readIndex, saveIndex, targetsOf } from "./targets";
import "./rankings.css";

const roleTaps = new FilterTaps<HeroRole>();
const SHOTS_TARGET_KEY = "owc.shots.target";

function Check() {
  return (
    <svg viewBox="0 0 24 24" width={16} height={16} aria-hidden="true" fill="currentColor">
      <path d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
    </svg>
  );
}

function Controls() {
  const current = mode.value;
  return (
    <div class="rank-controls">
      {/* Different questions with different metrics, so separate rankings. */}
      <div class="rank-chips" role="tablist" aria-label={t("tab_rankings")}>
        {RANKING_MODES.map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            class="chip"
            aria-selected={current === m}
            aria-pressed={current === m}
            onClick={() => setMode(m)}
          >
            {t(MODE_LABEL[m])}
          </button>
        ))}
      </div>

      {/* The duel picks its own two heroes, so the roster filters say nothing about it. */}
      {current !== "Duel" && (
        <>
          <div class="rank-label">{t("rank_era")}</div>
          <div class="rank-chips">
            {ERAS.map((e) => (
              <button key={e.id} type="button" class="chip" aria-pressed={era.value === e.id} onClick={() => setEra(e.id)}>
                {t(e.label)}
              </button>
            ))}
          </div>

          <div class="rank-label">{t("chart_section_role")}</div>
          <div class="rank-chips">
            {HERO_ROLES.map((role) => (
              <button
                key={role}
                type="button"
                class="chip"
                aria-pressed={roles.value.has(role)}
                onClick={() => setRoles(roleTaps.onTap(role, roles.value, new Set(HERO_ROLES)))}
              >
                {t(ROLE_LABEL[role])}
              </button>
            ))}
          </div>

          {/* Buffs only mean something for weapons, and the screen says so. */}
          {current !== "Weapons" ? (
            <p class="rank-note small">{t("rank_buffs_weapons_only")}</p>
          ) : (
            <>
              <div class="rank-label">{t("leaderboard_buffs")}</div>
              <div class="rank-chips">
                {BUFF_TOGGLES.map((toggle) => {
                  const on = buffs.value[toggle.key];
                  return (
                    <button
                      key={toggle.key}
                      type="button"
                      class="chip"
                      aria-pressed={on}
                      onClick={() => setBuffs({ ...buffs.value, [toggle.key]: !on })}
                    >
                      {on && <Check />}
                      {t(toggle.label)}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

/** Shared row shape, so the rankings read as the same kind of thing. */
function RankRow({
  rank,
  hero,
  subtitle,
  detail,
  value,
  unit,
  color,
  extra,
}: {
  rank: number;
  hero: string;
  subtitle: string;
  detail: string;
  value: string;
  unit: string;
  color: string;
  extra?: string | null;
}) {
  return (
    <li class="rank-card">
      <span class="rank-badge" style={{ background: color }}>
        <span class="rank-number">{rank}</span>
      </span>
      <div class="rank-text">
        <div class="rank-hero">{hero}</div>
        <div class="rank-sub">{subtitle}</div>
        {detail.trim() !== "" && <div class="rank-detail">{detail}</div>}
      </div>
      <div class="rank-value">
        <span class="stat" style={{ color }}>
          {value}
        </span>
        <span class="rank-unit">{unit}</span>
        {extra && <span class="rank-extra">{extra}</span>}
      </div>
    </li>
  );
}

/** The line under a ranked weapon: how far, where aimed, and how long the kill took. */
function conditionsOf(peak: DamagePeak): string {
  const parts = [t("leaderboard_at_distance", fixed(peak.distance, 1)), t(peak.onHead ? "leaderboard_head" : "leaderboard_body")];
  if (peak.critAccuracy > 0.01) parts.push(t("leaderboard_crits", fixed(peak.critAccuracy * 100, 0)));
  // At the top of this ranking the first shot already kills, and "0.0 s" reads like a bug.
  if (Number.isFinite(peak.timeToKill)) {
    parts.push(peak.timeToKill < 0.05 ? t("leaderboard_kill_instant") : t("leaderboard_kill_in", fixed(peak.timeToKill, 1)));
  }
  return parts.join("  ·  ");
}

function WeaponList() {
  if (loading.value) {
    return (
      <div class="rank-loading" role="status">
        <span class="rank-spinner" aria-hidden="true" />
        <p>{t("leaderboard_searching")}</p>
      </div>
    );
  }
  const shown = visible(filters.value, entries.value, (e: LeaderboardEntry) => e.hero);
  return (
    <>
      <ol class="rank-list">
        {shown.map((entry) => {
          const peak = entry.peak;
          // A buffed figure means little on its own; the multiplier says how much of it is
          // the weapon and how much is the team standing behind it.
          const boosted = peak.unbuffedDps > 0 && peak.dps > peak.unbuffedDps * 1.01;
          return (
            <RankRow
              key={entry.hero?.name ?? peak.spec.hero}
              rank={entry.rank}
              hero={localised(peak.spec.hero)}
              subtitle={localised(peak.spec.name)}
              detail={conditionsOf(peak)}
              value={fixed(peak.dps, 0)}
              unit="dps"
              color={heroColor(entry.hero?.color)}
              extra={boosted ? `×${fixed(peak.dps / peak.unbuffedDps, 1)}` : null}
            />
          );
        })}
      </ol>
      <p class="rank-footer">{t("leaderboard_footer", computeMillis.value)}</p>
    </>
  );
}

function UltimateList() {
  const { entries: all, withoutDamage } = ultimates.value;
  const shown = visible(filters.value, all, (e) => e.hero);
  return (
    <>
      <ol class="rank-list">
        {shown.map((entry) => {
          let detail = entry.ultimate.detail ?? "";
          if (entry.ultimate.duration !== null) {
            detail += "  ·  " + t("ultimate_duration", trimNumber(entry.ultimate.duration, fixed));
          }
          return (
            <RankRow
              key={`${entry.ultimate.hero}|${entry.ultimate.name}`}
              rank={entry.rank}
              hero={localised(entry.ultimate.hero)}
              subtitle={localised(entry.ultimate.name)}
              detail={detail}
              value={fixed(entry.ultimate.damage ?? 0, 0)}
              unit={t("ultimate_damage", "").trim()}
              color={heroColor(entry.hero?.color)}
            />
          );
        })}
      </ol>
      <p class="rank-footer">
        {plural("ultimate_no_damage", withoutDamage, withoutDamage)}
        <br />
        {t("ultimate_footer")}
      </p>
    </>
  );
}

function HealingList() {
  const shown = visible(filters.value, healing.value, (e) => e.hero);
  return (
    <>
      <ol class="rank-list">
        {shown.map((entry) => (
          <RankRow
            key={`${entry.source.hero}|${entry.source.name}`}
            rank={entry.rank}
            hero={localised(entry.source.hero)}
            subtitle={localised(entry.source.name)}
            detail={entry.source.detail ?? ""}
            value={fixed(entry.healingPerSecond, 0)}
            unit="hps"
            color={heroColor(entry.hero?.color)}
          />
        ))}
      </ol>
      <p class="rank-footer">{t("healing_footer")}</p>
    </>
  );
}

/** Every hero's opening, totalled and ranked. Best case on one target. */
function ComboList() {
  const shown = visibleCombos(filters.value, combos.value);
  return (
    <>
      <p class="rank-note">{t("rank_combos_note")}</p>
      <ol class="combo-list">
        {shown.map((entry) => (
          <li key={entry.heroName}>
            <div class="combo-head">
              <span class="combo-rank">{entry.rank}</span>
              <span class="rank-hero">{localised(entry.heroName)}</span>
              <span class="combo-total" style={{ color: heroColor(entry.hero?.color) }}>
                {roundToInt(entry.total)}
              </span>
            </div>
            <div class="combo-steps">{entry.steps.map((s) => `${s.name} ${roundToInt(s.damage)}`).join("  +  ")}</div>
          </li>
        ))}
      </ol>
    </>
  );
}

/**
 * How many shots each weapon needs against a target you choose: a whole number, unmoved by
 * aim. Point blank, and the screen says so.
 */
function ShotsList() {
  const set = weaponSet.value;
  const targets = useMemo(() => (set ? targetsOf(set) : []), [set]);
  const [target, setTargetState] = useState(() => readIndex(SHOTS_TARGET_KEY));
  const chosen = targets.length ? targets[clampIndex(target, targets.length)] : null;
  const rows = useMemo(() => {
    if (!set || !chosen) return [];
    return set.weapons
      .map((w) => [w, shotsToKill(w, chosen)] as const)
      .filter(([, r]) => r.body >= 1 && r.body <= 40)
      .sort((a, b) => a[1].body - b[1].body);
  }, [set, chosen]);
  if (!chosen) return null;

  return (
    <>
      <p class="rank-note">{t("rank_shots_note")}</p>
      <div class="duel-chips shots-targets">
        {targets.map((option, index) => (
          <button
            key={option.name}
            type="button"
            class="chip"
            aria-pressed={index === clampIndex(target, targets.length)}
            onClick={() => {
              setTargetState(index);
              saveIndex(SHOTS_TARGET_KEY, index);
            }}
          >
            {option.armor > 0 || option.shields > 0 ? `${targetTotal(option)} (${option.name})` : `${targetTotal(option)}`}
          </button>
        ))}
      </div>
      <ul class="shots-list">
        {rows.map(([weapon, result]) => (
          <li key={weapon.hero + weapon.name}>
            <div class="duel-help-name">
              <span class="rank-hero">{localised(weapon.hero)}</span>
              <span class="rank-sub">{localised(weapon.name)}</span>
            </div>
            {/* The head count only earns its place when it removes a shot. */}
            {result.headSaves && <span class="shots-head">{t("rank_shots_head", result.head ?? 0)}</span>}
            <span class="shots-body">{result.body}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

function Content() {
  switch (mode.value) {
    case "Ultimates":
      return <UltimateList />;
    case "Healing":
      return <HealingList />;
    case "Combos":
      return <ComboList />;
    case "Shots":
      return <ShotsList />;
    case "Duel":
      return <DuelView />;
    case "Weapons":
      return <WeaponList />;
  }
}

export default function RankingsScreen(_: { rest: string[] }) {
  if (!weaponSet.value) {
    return (
      <div class="rank-loading" role="status">
        <span class="rank-spinner" aria-hidden="true" />
      </div>
    );
  }
  return (
    <div class="rank-screen">
      <aside class="rank-side">
        <Controls />
      </aside>
      <section class="rank-main" role="tabpanel" aria-label={t(MODE_LABEL[mode.value])}>
        <Content />
      </section>
    </div>
  );
}
