// Port of HeroBreakpoints.kt.
//
// How many shots this hero needs, against everyone. One column per distinct health pool
// rather than per hero - every 225 health hero dies to the same count - and point blank,
// which the heading says. Plain arithmetic, a few hundred divisions: no worker needed.

import { useMemo } from "preact/hooks";
import type { HeroWiki, WeaponSpec } from "../../data/model";
import { t } from "../../i18n";
import { localised } from "../../store";
import { makeTarget, shotsToKill, targetsFrom, targetTotal, type BreakpointResult, type Target } from "../../sim/breakpoints";

export interface WeaponBreakpoints {
  weapon: WeaponSpec;
  counts: { pool: Target; result: BreakpointResult }[];
}

export function rosterPools(roster: readonly HeroWiki[]): Target[] {
  return targetsFrom(
    roster.map((other) =>
      makeTarget({ name: other.name, health: other.health ?? 0, armor: other.armor ?? 0, shields: other.shields ?? 0 }),
    ),
  );
}

/** Every weapon of this hero bar the generic melee, with the pools it kills in 1-30 shots. */
export function heroBreakpoints(heroName: string, pools: readonly Target[], weapons: readonly WeaponSpec[]): WeaponBreakpoints[] {
  // The generated quick melee is on every hero and says the same thing about all of them.
  const mine = weapons.filter((w) => w.hero === heroName && w.name !== "Quick Melee");
  if (pools.length === 0 || mine.length === 0) return [];
  return mine
    .map((weapon) => ({
      weapon,
      counts: pools
        .map((pool) => ({ pool, result: shotsToKill(weapon, pool) }))
        // Beyond a couple of dozen the answer is "it does not", and a count there would
        // only look precise.
        .filter(({ result }) => result.body >= 1 && result.body <= 30),
    }))
    .filter((w) => w.counts.length > 0);
}

export function HeroBreakpoints(props: { hero: HeroWiki; roster: HeroWiki[]; weapons: WeaponSpec[] }) {
  const pools = useMemo(() => rosterPools(props.roster), [props.roster]);
  const rows = useMemo(() => heroBreakpoints(props.hero.name, pools, props.weapons), [props.hero.name, pools, props.weapons]);
  const anyWeapon = props.weapons.some((w) => w.hero === props.hero.name && w.name !== "Quick Melee");
  if (pools.length === 0 || !anyWeapon) return null;

  return (
    <section class="wiki-section">
      <h2 class="wiki-h">{t("wiki_breakpoints")}</h2>
      <p class="wiki-note">{t("wiki_breakpoints_note")}</p>
      {rows.map(({ weapon, counts }, i) => (
        <div class="bp-weapon" key={`${weapon.name}-${weapon.mousebutton ?? ""}-${i}`}>
          <h3 class="bp-name">{localised(weapon.name)}</h3>
          <ul class="bp-row" role="list">
            {counts.map(({ pool, result }) => (
              <li class="bp-cell" key={pool.name}>
                <span class="bp-pool">{targetTotal(pool)}</span>
                <span class="bp-count">
                  {result.body}
                  {/* The head count earns its place only when it saves a shot. */}
                  {result.headSaves && <span class="bp-head">{t("wiki_breakpoints_head", result.head ?? 0)}</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
