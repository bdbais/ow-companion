// Port of ui/custom/CustomScreen.kt and CustomViewModel.kt: "what if this hero reloaded a
// third of a second faster?" Pick a real weapon, move its numbers, see where the hero lands.
//
// Reached from the hero roster's custom card on Android (WikiScreen's onOpenLab); the wiki
// screen renders this component with `onBack`.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { parseWeaponSet, type WeaponSet, type WeaponSpec } from "../../data/model";
import { DamageOptimizer, type DamagePeak } from "../../sim/damageOptimizer";
import { Modifiers } from "../../sim/modifiers";
import { WeaponModel } from "../../sim/weaponModel";
import { fixed, tr } from "../../common/text";
import { t } from "../../i18n";
import { localName, raw } from "../../store";
import {
  type RankedHero,
  SLIDERS,
  type TunableStat,
  type Tuning,
  applyTuning,
  factor,
  formatValue,
  isPristine,
  neighbours,
  originalValue,
  rankOf,
} from "./customModel";
import { ScopeSensitivity } from "./ScopeSensitivity";
import "./custom.css";

/** No buffs: a what-if is clearer measured against the plain hero. */
const MODIFIERS = Modifiers.NONE;
const DEBOUNCE_MILLIS = 120;
const optimizer = new DamageOptimizer();

/** Computed once per dataset and kept, as the view model keeps it across visits. */
let baselineCache: { set: WeaponSet; baseline: RankedHero[] } | null = null;

const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

async function computeBaseline(set: WeaponSet, onProgress: (done: number) => void): Promise<RankedHero[]> {
  const best = new Map<string, { spec: WeaponSpec; dps: number }>();
  let done = 0;
  for (const spec of set.weapons) {
    // One weapon per task, so the page keeps answering while the ranking is built.
    await pause();
    const peak = optimizer.bestFor(new WeaponModel(spec), MODIFIERS);
    const current = best.get(spec.hero);
    if (!current || peak.dps > current.dps) best.set(spec.hero, { spec, dps: peak.dps });
    onProgress(++done);
  }
  return [...best.entries()]
    .map(([hero, b]) => ({
      name: hero,
      weapon: b.spec.name,
      dps: b.dps,
      color: set.heroes.find((h) => h.name === hero)?.color ?? "#9aa4b2",
    }))
    .sort((a, b) => b.dps - a.dps);
}

export default function CustomScreen(props: { onBack?: () => void }) {
  const set = useMemo(() => {
    const weapons = raw.value?.weapons;
    return weapons ? parseWeaponSet(weapons) : null;
  }, [raw.value]);

  const [baseline, setBaseline] = useState<RankedHero[] | null>(baselineCache && baselineCache.set === set ? baselineCache.baseline : null);
  const [progress, setProgress] = useState(0);
  const [selectedHero, setSelectedHero] = useState<string | null>(null);
  const [selectedWeapon, setSelectedWeapon] = useState<string | null>(null);
  const [tuning, setTuning] = useState<Tuning>({});
  const [result, setResult] = useState<{ originalDps: number; originalRank: number; tunedPeak: DamagePeak; tunedRank: number } | null>(null);
  const [computing, setComputing] = useState(false);

  useEffect(() => {
    if (!set || baseline) return;
    let live = true;
    computeBaseline(set, (n) => live && setProgress(n)).then((b) => {
      baselineCache = { set, baseline: b };
      if (live) setBaseline(b);
    });
    return () => {
      live = false;
    };
  }, [set]);

  const heroes = useMemo(() => (set ? set.heroes.map((h) => h.name).sort((a, b) => a.localeCompare(b)) : []), [set]);
  // Quick Melee is the same on everyone, so it makes a dull thing to tune.
  const weaponsForHero = useMemo(() => (set && selectedHero ? set.weapons.filter((w) => w.hero === selectedHero && w.name !== "Quick Melee") : []), [set, selectedHero]);
  const spec = weaponsForHero.find((w) => w.name === selectedWeapon) ?? null;

  const selectHero = (name: string) => {
    setSelectedHero(name);
    const weapons = set ? set.weapons.filter((w) => w.hero === name && w.name !== "Quick Melee") : [];
    setSelectedWeapon(weapons[0]?.name ?? null);
    setTuning({});
  };

  useEffect(() => {
    if (baseline && selectedHero === null && set) selectHero(baseline[0]?.name ?? set.heroes[0].name);
  }, [baseline]);

  // Recomputes after a short pause, so dragging a slider costs one run, not fifty.
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!spec || !baseline) return;
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setComputing(true);
      // Let the spinner paint before the work starts.
      requestAnimationFrame(() =>
        setTimeout(() => {
          const original = optimizer.bestFor(new WeaponModel(spec), MODIFIERS);
          const tuned = optimizer.bestFor(new WeaponModel(applyTuning(tuning, spec)), MODIFIERS);
          setResult({
            originalDps: original.dps,
            originalRank: rankOf(baseline, original.dps, spec.hero),
            tunedPeak: tuned,
            tunedRank: rankOf(baseline, tuned.dps, spec.hero),
          });
          setComputing(false);
        }, 0),
      );
    }, DEBOUNCE_MILLIS);
    return () => clearTimeout(timer.current);
  }, [spec, tuning, baseline]);

  const back = props.onBack && (
    <button class="btn ghost custom-back" onClick={props.onBack}>
      {t("custom_hero_back")}
    </button>
  );

  if (!set || !baseline) {
    return (
      <div class="screen custom">
        {back}
        <div class="custom-wait" role="status">
          <span class="custom-spinner" aria-hidden="true" />
          {set && <span class="small subtle">{`${progress} / ${set.weapons.length}`}</span>}
        </div>
      </div>
    );
  }

  const color = baseline.find((h) => h.name === selectedHero)?.color ?? "var(--orange)";
  const tunedRank = result?.tunedRank ?? 0;

  return (
    <div class="screen custom stack">
      {back}
      <h2 class="custom-h2">{t("custom_hero_name")}</h2>

      <div class="panel custom-pick">
        <div class="small subtle">{t("custom_pick_hero")}</div>
        <div class="custom-strip" role="group" aria-label={t("custom_pick_hero")}>
          {heroes.map((hero) => (
            <button key={hero} class="chip" aria-pressed={hero === selectedHero} onClick={() => selectHero(hero)}>
              {localName(hero)}
            </button>
          ))}
        </div>
        {weaponsForHero.length > 1 && (
          <>
            <div class="small subtle">{t("custom_pick_weapon")}</div>
            <div class="row custom-weapons" role="group" aria-label={t("custom_pick_weapon")}>
              {weaponsForHero.map((w) => (
                <button
                  key={w.name}
                  class="chip"
                  aria-pressed={w.name === selectedWeapon}
                  onClick={() => {
                    setSelectedWeapon(w.name);
                    setTuning({});
                  }}
                >
                  {localName(w.name)}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      <div class="custom-layout">
        <div class="custom-main">
          <ResultPanel
            color={color}
            computing={computing}
            peak={result?.tunedPeak ?? null}
            originalDps={result?.originalDps ?? 0}
            originalRank={result?.originalRank ?? 0}
            tunedRank={tunedRank}
            total={baseline.length}
            pristine={isPristine(tuning)}
          />

          {SLIDERS.map((slider) => {
            const f = factor(tuning, slider.stat);
            const original = spec ? originalValue(spec, slider.stat) : null;
            const untouched = Math.abs(f - 1) < 0.005;
            const id = `custom-${slider.stat}`;
            return (
              <div key={slider.stat} class="custom-slider">
                <div class="custom-slider-head">
                  <label for={id} class="custom-slider-label">{t(slider.label)}</label>
                  <span class="custom-slider-value" style={untouched ? undefined : { color }}>
                    {original === null ? "-" : untouched ? formatValue(original * f) : `${formatValue(original)} → ${formatValue(original * f)}`}
                  </span>
                </div>
                <input
                  id={id}
                  type="range"
                  min={0.25}
                  max={3}
                  step={0.01}
                  value={f}
                  onInput={(e) => setTuning({ ...tuning, [slider.stat as TunableStat]: Number((e.currentTarget as HTMLInputElement).value) })}
                />
              </div>
            );
          })}
          <button class="btn ghost" onClick={() => setTuning({})}>{t("custom_reset")}</button>
        </div>

        <div class="custom-side">
          <h2 class="custom-h2">{t("custom_neighbours")}</h2>
          {/* "Ahead of one hero, behind another" beats "rank 14". */}
          <ol class="custom-neighbours">
            {neighbours(baseline, selectedHero, tunedRank).map((entry) => (
              <li key={entry.name} class="custom-neighbour">
                <span class="custom-rank">{entry.rank}</span>
                <span class="custom-neighbour-name" style={{ color: entry.color }}>{localName(entry.name)}</span>
                <span class="custom-neighbour-dps">{Math.round(entry.dps)}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>

      {/* A different question from the sliders, but the same kind: a number found by feel. */}
      <div class="custom-divider" />
      <ScopeSensitivity />
    </div>
  );
}

function ResultPanel(props: {
  color: string;
  computing: boolean;
  peak: DamagePeak | null;
  originalDps: number;
  originalRank: number;
  tunedRank: number;
  total: number;
  pristine: boolean;
}) {
  const { peak } = props;
  const delta = peak && props.originalDps > 0 ? (peak.dps / props.originalDps - 1) * 100 : null;
  return (
    <div class="custom-result" aria-live="polite">
      <div class="custom-dps">
        <span class="stat" style={{ color: props.color }}>{peak ? Math.round(peak.dps) : "-"}</span>
        <span class="small subtle"> dps</span>
        {props.computing && <span class="custom-spinner tiny" aria-hidden="true" />}
      </div>
      {props.originalRank > 0 && (
        <div class="custom-rankline">
          {tr("custom_rank", props.tunedRank, props.total) +
            (props.tunedRank !== props.originalRank ? " · " + tr("custom_rank_was", props.originalRank) : "")}
        </div>
      )}
      {props.pristine ? (
        <p class="small subtle">{t("custom_unchanged")}</p>
      ) : delta !== null ? (
        <p style={{ color: delta >= 0 ? props.color : "var(--bad)" }}>{tr("custom_delta", (delta >= 0 ? "+" : "") + fixed(delta, 1))}</p>
      ) : null}
    </div>
  );
}
