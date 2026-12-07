// Port of ui/leaderboard/DuelView.kt: can this kill that.
//
// Two answers, because the honest reply has two halves. The breakpoint - how many shots if
// nothing heals - decides almost every real fight; the race between damage and healing
// decides the ones that last.

import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";
import { plural, t } from "../../i18n";
import { raw, weaponSet } from "../../store";
import { targetTotal } from "../../sim/breakpoints";
import { Verdict } from "../../sim/duel";
import { weaponId } from "../../sim/model";
import { selfHealRate, selfHealsFor, type SelfHeal } from "../../sim/selfHeal";
import type { WeaponSpec } from "../../data/model";
import { poolFor, type DuelResult } from "../chart/pool";
import { fixed, localised, roundToInt } from "../chart/names";
import { healing } from "./rankingsStore";
import { attackersOf, clampIndex, readIndex, saveIndex, targetsOf } from "./targets";

const ATTACKER_KEY = "owc.duel.attacker";
const TARGET_KEY = "owc.duel.target";
const HEALER_KEY = "owc.duel.healer";

/** helpFor's cap on how many contributors are listed. */
const HELP_LIMIT = 8;

interface Contributor {
  weapon: WeaponSpec;
  damagePerSecond: number;
  enough: boolean;
}

function useSaved(key: string): [number, (v: number) => void] {
  const [value, setValue] = useState(() => readIndex(key));
  return [
    value,
    (v: number) => {
      setValue(v);
      saveIndex(key, v);
    },
  ];
}

function PickerRow({ title, children }: { title: string; children: ComponentChildren }) {
  return (
    <div class="duel-picker" role="group" aria-label={title}>
      <div class="rank-label">{title}</div>
      <div class="duel-chips">{children}</div>
    </div>
  );
}

function Pick({ label, selected, onClick }: { label: string; selected: boolean; onClick: () => void }) {
  return (
    <button type="button" class="chip" aria-pressed={selected} onClick={onClick}>
      {label}
    </button>
  );
}

/** "%1$.1f" is beyond the shared formatter, so the one number is put in here. */
function secondsText(seconds: number): string {
  return t("duel_seconds").replace(/%1\$\.1f/, fixed(seconds, 1));
}

function VerdictView({ outcome }: { outcome: DuelResult }) {
  const kills = outcome.verdict === Verdict.Kills;
  const title =
    outcome.verdict === Verdict.Kills ? "duel_kills" : outcome.verdict === Verdict.Stalemate ? "duel_stalemate" : "duel_outhealed";
  const body = outcome.shotsToKill;
  const head = outcome.headshotsToKill;
  return (
    <div class="duel-verdict" aria-live="polite">
      <h2 class={kills ? "good" : "bad"}>{t(title)}</h2>
      {body !== null && (
        <p class="duel-shots">{head !== null && head < body ? t("duel_shots_head", body, head) : plural("duel_shots", body, body)}</p>
      )}
      <p class="duel-rates">{t("duel_rates", roundToInt(outcome.damagePerSecond), roundToInt(outcome.healingPerSecond))}</p>
      {outcome.secondsToKill !== null && <p class="duel-seconds">{secondsText(outcome.secondsToKill)}</p>}
    </div>
  );
}

export function DuelView() {
  const set = weaponSet.value;
  const data = raw.value;
  const targets = useMemo(() => (set ? targetsOf(set) : []), [set]);
  const attackers = useMemo(() => (set ? attackersOf(set) : []), [set]);

  const [attacker, setAttacker] = useSaved(ATTACKER_KEY);
  const [target, setTarget] = useSaved(TARGET_KEY);
  const [healer, setHealer] = useSaved(HEALER_KEY);

  const weapon = attackers.length ? attackers[clampIndex(attacker, attackers.length)] : null;
  const chosen = targets.length ? targets[clampIndex(target, targets.length)] : null;

  // What this hero can do for themselves comes first. Its rate can depend on their own
  // output, so that is worked out from their own best weapon rather than assumed.
  const [own, setOwn] = useState<{ name: string; heals: [SelfHeal, number][] } | null>(null);
  useEffect(() => {
    if (!set || !data || !chosen) return;
    const heals = selfHealsFor(chosen.name);
    const mine = set.weapons.filter((w) => w.hero === chosen.name && w.name !== "Quick Melee");
    let live = true;
    const finish = (best: number) => {
      if (live) setOwn({ name: chosen.name, heals: heals.map((h) => [h, selfHealRate(h, best)]) });
    };
    if (heals.length === 0 || mine.length === 0) finish(0);
    else
      poolFor(data.weapons)
        .map<number>("duel-own", mine.map(weaponId), (ids) => ({ op: "dps", ids, x: 0, z: 1, distance: 1 }))
        .then((result) => {
          if (result) finish(Math.max(...mine.map((w) => result.get(weaponId(w)) ?? 0)));
        });
    return () => {
      live = false;
    };
  }, [set, data, chosen?.name]);
  const ownHeals = own && chosen && own.name === chosen.name ? own.heals : [];

  // Position zero is nobody healing, which is the honest default.
  const healers = healing.value;
  const healingPerSecond =
    healer === 0
      ? 0
      : healer <= ownHeals.length
        ? ownHeals[healer - 1][1]
        : healers[healer - ownHeals.length - 1]?.healingPerSecond ?? 0;

  const [outcome, setOutcome] = useState<DuelResult | null>(null);
  useEffect(() => {
    if (!data || !weapon || !chosen) return;
    setOutcome(null);
    let live = true;
    poolFor(data.weapons)
      .one<DuelResult>("duel", { op: "duel", id: weaponId(weapon), target: chosen, healingPerSecond })
      .then((result) => {
        if (live && result) setOutcome(result);
      });
    return () => {
      live = false;
    };
  }, [data, weapon, chosen, healingPerSecond]);

  const [help, setHelp] = useState<Contributor[]>([]);
  useEffect(() => {
    if (!data || !outcome || outcome.verdict === Verdict.Kills) {
      setHelp([]);
      return;
    }
    let live = true;
    const needed = outcome.shortfall;
    poolFor(data.weapons)
      .map<number>("duel-help", attackers.map(weaponId), (ids) => ({ op: "dps", ids, x: 0, z: 1, distance: 1 }))
      .then((result) => {
        if (!live || !result) return;
        setHelp(
          attackers
            .map((w) => {
              const dps = result.get(weaponId(w)) ?? 0;
              return { weapon: w, damagePerSecond: dps, enough: dps >= needed };
            })
            .filter((c) => c.damagePerSecond > 0)
            .sort((a, b) => b.damagePerSecond - a.damagePerSecond)
            .slice(0, HELP_LIMIT),
        );
      });
    return () => {
      live = false;
    };
  }, [data, outcome, attackers]);

  if (!weapon || !chosen) return null;

  return (
    <div class="duel">
      <p class="rank-note">{t("duel_note")}</p>

      <PickerRow title={t("duel_attacker")}>
        {attackers.map((option, index) => (
          <Pick
            key={weaponId(option)}
            label={`${localised(option.hero)} · ${localised(option.name)}`}
            selected={index === clampIndex(attacker, attackers.length)}
            onClick={() => setAttacker(index)}
          />
        ))}
      </PickerRow>

      <PickerRow title={t("duel_target")}>
        {targets.map((option, index) => (
          <Pick
            key={option.name}
            label={`${localised(option.name)} · ${targetTotal(option)}`}
            selected={index === clampIndex(target, targets.length)}
            // A different target has different self-heals, so a kept index would point at
            // somebody else's ability.
            onClick={() => {
              setTarget(index);
              setHealer(0);
            }}
          />
        ))}
      </PickerRow>

      <PickerRow title={t("duel_healer")}>
        <Pick label={t("duel_no_healer")} selected={healer === 0} onClick={() => setHealer(0)} />
        {ownHeals.map(([heal, rate], index) => (
          <Pick
            key={heal.ability}
            label={`${heal.ability} · ${roundToInt(rate)} hps`}
            selected={healer === index + 1}
            onClick={() => setHealer(index + 1)}
          />
        ))}
        {healers.map((option, index) => {
          const slot = ownHeals.length + index + 1;
          return (
            <Pick
              key={`${option.source.hero}|${option.source.name}`}
              label={`${option.source.hero} · ${roundToInt(option.healingPerSecond)} hps`}
              selected={healer === slot}
              onClick={() => setHealer(slot)}
            />
          );
        })}
      </PickerRow>

      {outcome === null ? (
        <p class="duel-working" role="status">
          {t("duel_working")}
        </p>
      ) : (
        <>
          <VerdictView outcome={outcome} />
          {help.length > 0 && (
            <section class="duel-help">
              <h3>{t("duel_help_title", roundToInt(outcome.shortfall))}</h3>
              <ul>
                {help.map((row) => (
                  <li key={weaponId(row.weapon)}>
                    <div class="duel-help-name">
                      <span class="rank-hero">{row.weapon.hero}</span>
                      <span class="rank-sub">{localised(row.weapon.name)}</span>
                    </div>
                    <span class={`duel-help-value${row.enough ? " enough" : ""}`}>{roundToInt(row.damagePerSecond)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
