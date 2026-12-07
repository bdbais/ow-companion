// The data half of PatchTimeline.kt: the damage series behind the chart, the abilities the
// history can be narrowed to, and the narrowing itself.

import type { HeroWiki, PatchEntry } from "../../data/model";
import { fixed } from "./heroes";

/** Days since 1970-01-01, standing in for java.time.LocalDate. */
export type EpochDay = number;

export interface StatPoint {
  date: EpochDay;
  value: number;
}

/** A single stat's recorded values over time, oldest first. */
export interface StatSeries {
  stat: string;
  points: StatPoint[];
}

export const seriesChanges = (s: StatSeries) => s.points.length - 1;
export const seriesFirst = (s: StatSeries) => s.points[0].value;
export const seriesLast = (s: StatSeries) => s.points[s.points.length - 1].value;

const DAY_MS = 86_400_000;

/** `LocalDate.parse`: strict ISO dates only, and real ones. */
export function parseDate(text: string): EpochDay | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const ms = Date.UTC(y, mo - 1, d);
  const back = new Date(ms);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
  return Math.round(ms / DAY_MS);
}

export function yearOf(day: EpochDay): number {
  return new Date(day * DAY_MS).getUTCFullYear();
}

// "Damage reduction" and "damage taken" are defence, not output; multipliers and percentages
// are ratios that would draw a flat line along the bottom of an axis reaching 200.
const NOT_DAMAGE_OUTPUT = ["reduction", "taken", "resistance", "mitigat", "multiplier", "percent", "%"];

/**
 * Every damage figure the patch notes ever moved, as a series per stat. These are the values
 * the notes state - "from A to B" - chained, with the earliest `from` as the starting point.
 */
export function damageSeries(hero: HeroWiki): StatSeries[] {
  const grouped = new Map<string, { date: EpochDay; from: number; to: number }[]>();

  for (const patch of hero.patches) {
    const date = parseDate(patch.date);
    if (date === null) continue;
    for (const stat of patch.stats) {
      const name = stat.stat.toLowerCase();
      if (!name.includes("damage")) continue;
      if (NOT_DAMAGE_OUTPUT.some((w) => name.includes(w))) continue;
      if (stat.unit === "%" || stat.unit === "x") continue;
      let list = grouped.get(stat.stat);
      if (!list) grouped.set(stat.stat, (list = []));
      list.push({ date, from: stat.from, to: stat.to });
    }
  }

  const out: StatSeries[] = [];
  for (const [stat, entries] of grouped) {
    const sorted = [...entries].sort((a, b) => a.date - b.date);
    if (sorted.length === 0) continue;
    const points: StatPoint[] = [{ date: sorted[0].date, value: sorted[0].from }];
    for (const e of sorted) points.push({ date: e.date, value: e.to });
    out.push({ stat, points });
  }
  return out.filter((s) => seriesChanges(s) >= 2).sort((a, b) => seriesChanges(b) - seriesChanges(a));
}

/** Abilities named in the history, most changed first. */
export function historyAbilities(hero: HeroWiki): string[] {
  const counts = new Map<string, number>();
  for (const patch of hero.patches) {
    for (const change of patch.changes) {
      if (change.ability.trim() === "") continue;
      counts.set(change.ability, (counts.get(change.ability) ?? 0) + 1);
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([ability]) => ability);
}

/** The history narrowed to one ability, or all of it. */
export function filterPatches(hero: HeroWiki, ability: string | null): PatchEntry[] {
  if (ability === null) return hero.patches;
  return hero.patches
    .map((p) => ({ ...p, changes: p.changes.filter((c) => c.ability === ability) }))
    .filter((p) => p.changes.length > 0);
}

export function countDirection(patch: PatchEntry, direction: string): number {
  return patch.stats.filter((s) => s.direction === direction).length;
}

/** A whole number without its ".0", anything else to two places. */
export function trimValue(value: number, locale?: string): string {
  return Number.isInteger(value) ? String(value) : fixed(value, 2, locale);
}
