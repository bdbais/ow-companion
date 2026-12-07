// Port of ui/chart/ChartScreen.kt: the damage simulator.
//
// On a wide screen the controls sit beside the chart instead of stacking above it; on a phone
// they stack, and fold away to a single distance bar so the chart gets the screen.

import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";
import { t } from "../../i18n";
import { localised, raw } from "../../store";
import { AimTarget } from "./AimTarget";
import { ChartView } from "./ChartView";
import {
  CATEGORY_LABEL,
  FIRE_MODES,
  FIRE_MODE_LABEL,
  HERO_ROLES,
  MAX_DISTANCE,
  MODIFIER_TOGGLES,
  ROLE_LABEL,
  SORT_LABEL,
  SORT_ORDERS,
  WEAPON_CATEGORIES,
  anyChargeScaled,
} from "./chartModel";
import {
  lastComputeMillis,
  loading,
  rows,
  setAim,
  setCategories,
  setDistance,
  setEnergy,
  setFireModes,
  setModifiers,
  setRoles,
  setSortOrder,
  settings,
} from "./chartStore";
import { FilterTaps } from "../../common/filterTaps";
import { fixed, roundToInt } from "./names";
import "./chart.css";

/** Below this the controls stack above the chart; at or above it they sit beside it. */
const WIDE_LAYOUT = "(min-width: 600px)";

/** Which control sections are open. Filters start closed; the rest start open. */
interface OpenSections {
  sort: boolean;
  modifiers: boolean;
  roles: boolean;
  categories: boolean;
  fireModes: boolean;
}
const DEFAULT_SECTIONS: OpenSections = { sort: true, modifiers: true, roles: false, categories: false, fireModes: false };

// rememberSaveable: survives a reload of the tab, not a new visit.
const SECTIONS_KEY = "owc.chart.sections";
const COLLAPSED_KEY = "owc.chart.collapsed";

function readSaved<T>(key: string, fallback: T): T {
  try {
    const value = sessionStorage.getItem(key);
    return value === null ? fallback : { ...fallback, ...JSON.parse(value) };
  } catch {
    return fallback;
  }
}
function save(key: string, value: unknown): void {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Not remembered, still applied.
  }
}

function useMedia(query: string): boolean {
  const [matches, setMatches] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const list = matchMedia(query);
    const on = () => setMatches(list.matches);
    list.addEventListener("change", on);
    // Some engines (and devtools' device emulation) resize without a change event.
    addEventListener("resize", on);
    return () => {
      list.removeEventListener("change", on);
      removeEventListener("resize", on);
    };
  }, [query]);
  return matches;
}

// One tracker per chip row: a double tap means "just this one" only within its own row.
const roleTaps = new FilterTaps<(typeof HERO_ROLES)[number]>();
const modeTaps = new FilterTaps<(typeof FIRE_MODES)[number]>();
const typeTaps = new FilterTaps<(typeof WEAPON_CATEGORIES)[number]>();

function Chevron({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width={20} height={20} aria-hidden="true" fill="currentColor">
      <path d={open ? "M12 8l-6 6 1.41 1.41L12 10.83l4.59 4.58L18 14z" : "M16.59 8.59 12 13.17 7.41 8.59 6 10l6 6 6-6z"} />
    </svg>
  );
}

function FoldIcon({ fold }: { fold: boolean }) {
  // Material UnfoldLess / UnfoldMore.
  return (
    <svg viewBox="0 0 24 24" width={24} height={24} aria-hidden="true" fill="currentColor">
      <path
        d={
          fold
            ? "M7.41 18.59 8.83 20 12 16.83 15.17 20l1.41-1.41L12 14l-4.59 4.59zm9.18-13.18L15.17 4 12 7.17 8.83 4 7.41 5.41 12 10l4.59-4.59z"
            : "M12 5.83 15.17 9l1.41-1.41L12 3 7.41 7.59 8.83 9 12 5.83zm0 12.34L8.83 15l-1.41 1.41L12 21l4.59-4.59L15.17 15 12 18.17z"
        }
      />
    </svg>
  );
}

/**
 * A group of chips under a heading that folds away. The heading carries a summary of what is
 * set inside, so a folded section never hides something quietly changing the numbers.
 */
function Section({
  id,
  title,
  summary,
  open,
  onToggle,
  children,
}: {
  id: string;
  title: string;
  summary: string | null;
  open: boolean;
  onToggle: () => void;
  children: ComponentChildren;
}) {
  return (
    <div class="chart-section">
      <button type="button" class="chart-section-head" aria-expanded={open} aria-controls={id} onClick={onToggle}>
        <Chevron open={open} />
        <span class="chart-section-title">{title}</span>
        {summary !== null && <span class="chart-section-summary">{`  ·  ${summary}`}</span>}
      </button>
      {open && (
        <div class="chart-chips" id={id}>
          {children}
        </div>
      )}
    </div>
  );
}

function Chip({ label, selected, onClick }: { label: string; selected: boolean; onClick: () => void }) {
  // The default selected look barely reads, and these change every number on screen.
  return (
    <button type="button" class="chip" aria-pressed={selected} onClick={onClick}>
      {label}
    </button>
  );
}

function DistanceSlider({ compact }: { compact?: boolean }) {
  const s = settings.value;
  return (
    <input
      type="range"
      min={0}
      max={MAX_DISTANCE}
      step="any"
      value={s.distance}
      aria-label={t("chart_distance", roundToInt(s.distance))}
      class={compact ? "chart-slider compact" : "chart-slider"}
      onInput={(e) => setDistance(Number((e.currentTarget as HTMLInputElement).value))}
    />
  );
}

function ControlPanel({
  sections,
  setSections,
  onCollapse,
}: {
  sections: OpenSections;
  setSections: (next: OpenSections) => void;
  /** Null on a wide screen, where the panel has its own column and nothing to yield. */
  onCollapse: (() => void) | null;
}) {
  const s = settings.value;
  const shown = rows.value;
  const activeModifiers = MODIFIER_TOGGLES.filter((m) => s.modifiers[m.key]).length;
  const hiddenRoles = HERO_ROLES.length - s.roles.size;
  const hiddenModes = FIRE_MODES.length - s.fireModes.size;
  const hiddenTypes = WEAPON_CATEGORIES.length - s.categories.size;
  const flip = (key: keyof OpenSections) => setSections({ ...sections, [key]: !sections[key] });

  return (
    <div class="chart-panel">
      <div class="chart-aim-row">
        <AimTarget aimX={s.aimX} aimZ={s.aimZ} onAimChange={setAim} describedBy="chart-summary" />
        <div class="chart-aim-side">
          <div class="chart-distance-row">
            <span class="chart-distance">{t("chart_distance", roundToInt(s.distance))}</span>
            {onCollapse && (
              <button type="button" class="icon-btn" onClick={onCollapse} aria-label={t("chart_collapse")} title={t("chart_collapse")}>
                <FoldIcon fold />
              </button>
            )}
          </div>
          <DistanceSlider />
          <div class="chart-summary" id="chart-summary">
            {t("chart_summary", fixed(s.aimX, 2), fixed(s.aimZ, 2), shown.length, lastComputeMillis.value)}
          </div>
        </div>
      </div>

      {/* Zarya's damage scales with her charge, and no other weapon reads it - so the slider
          only appears when one of hers is on screen. */}
      {anyChargeScaled(shown) && (
        <label class="chart-energy">
          <span>{t("chart_energy", roundToInt(s.energy))}</span>
          <input
            type="range"
            min={0}
            max={100}
            step="any"
            value={s.energy}
            onInput={(e) => setEnergy(Number((e.currentTarget as HTMLInputElement).value))}
          />
        </label>
      )}

      <Section id="chart-sort" title={t("chart_section_sort")} summary={t(SORT_LABEL[s.sortOrder])} open={sections.sort} onToggle={() => flip("sort")}>
        {SORT_ORDERS.map((order) => (
          <Chip key={order} label={t(SORT_LABEL[order])} selected={s.sortOrder === order} onClick={() => setSortOrder(order)} />
        ))}
      </Section>

      <Section
        id="chart-modifiers"
        title={t("chart_section_modifiers")}
        summary={activeModifiers > 0 ? t("chart_summary_active", activeModifiers) : null}
        open={sections.modifiers}
        onToggle={() => flip("modifiers")}
      >
        {MODIFIER_TOGGLES.map((toggle) => (
          <Chip
            key={toggle.key}
            // Some of these are ability names: the lookup turns them into the game's own.
            label={localised(t(toggle.label))}
            selected={s.modifiers[toggle.key]}
            onClick={() => setModifiers(s.modifiers.copy({ [toggle.key]: !s.modifiers[toggle.key] }))}
          />
        ))}
      </Section>

      {/* Role and weapon type are two independent axes, so they get a heading each. */}
      <Section
        id="chart-roles"
        title={t("chart_section_role")}
        summary={hiddenRoles > 0 ? t("chart_summary_hidden", hiddenRoles) : null}
        open={sections.roles}
        onToggle={() => flip("roles")}
      >
        {HERO_ROLES.map((role) => (
          <Chip
            key={role}
            label={t(ROLE_LABEL[role])}
            selected={s.roles.has(role)}
            onClick={() => setRoles(roleTaps.onTap(role, settings.value.roles, new Set(HERO_ROLES)))}
          />
        ))}
      </Section>

      <Section
        id="chart-modes"
        title={t("chart_section_fire_mode")}
        summary={hiddenModes > 0 ? t("chart_summary_hidden", hiddenModes) : null}
        open={sections.fireModes}
        onToggle={() => flip("fireModes")}
      >
        {FIRE_MODES.map((mode) => (
          <Chip
            key={mode}
            label={t(FIRE_MODE_LABEL[mode])}
            selected={s.fireModes.has(mode)}
            onClick={() => setFireModes(modeTaps.onTap(mode, settings.value.fireModes, new Set(FIRE_MODES)))}
          />
        ))}
      </Section>

      <Section
        id="chart-types"
        title={t("chart_section_weapon_type")}
        summary={hiddenTypes > 0 ? t("chart_summary_hidden", hiddenTypes) : null}
        open={sections.categories}
        onToggle={() => flip("categories")}
      >
        {WEAPON_CATEGORIES.map((category) => (
          <Chip
            key={category}
            label={t(CATEGORY_LABEL[category])}
            selected={s.categories.has(category)}
            onClick={() => setCategories(typeTaps.onTap(category, settings.value.categories, new Set(WEAPON_CATEGORIES)))}
          />
        ))}
      </Section>

      {/* Saying which perks are drawn matters as much as drawing them. */}
      <p class="chart-perks-note">{t("chart_perks_note")}</p>
    </div>
  );
}

/**
 * What is left of the controls when they are folded away. The distance slider stays:
 * sweeping it while watching the rows reorder is the one thing worth doing here.
 */
function CollapsedBar({ onExpand }: { onExpand: () => void }) {
  const s = settings.value;
  const activeModifiers = MODIFIER_TOGGLES.filter((m) => s.modifiers[m.key]).length;
  return (
    <div class="chart-collapsed">
      <span class="chart-distance short">{`${roundToInt(s.distance)} m`}</span>
      <DistanceSlider compact />
      <span class="chart-collapsed-summary">
        {t(SORT_LABEL[s.sortOrder]) + (activeModifiers > 0 ? ` · ${activeModifiers}` : "")}
      </span>
      <button type="button" class="icon-btn" onClick={onExpand} aria-label={t("chart_expand")} title={t("chart_expand")}>
        <FoldIcon fold={false} />
      </button>
    </div>
  );
}

function Body() {
  const s = settings.value;
  const resetKey = useMemo(
    () => [s.sortOrder, [...s.roles].join(), [...s.categories].join()].join("|"),
    [s.sortOrder, s.roles, s.categories],
  );
  if (loading.value || !raw.value) {
    return (
      <div class="chart-loading" role="status">
        <span class="spinner" aria-hidden="true" />
      </div>
    );
  }
  return <ChartView rows={rows.value} distance={s.distance} resetKey={resetKey} />;
}

export default function ChartScreen(_: { rest: string[] }) {
  const wide = useMedia(WIDE_LAYOUT);
  const [sections, setSectionsState] = useState<OpenSections>(() => readSaved(SECTIONS_KEY, DEFAULT_SECTIONS));
  const [collapsed, setCollapsedState] = useState<boolean>(() => readSaved(COLLAPSED_KEY, { v: false }).v);
  const setSections = (next: OpenSections) => {
    setSectionsState(next);
    save(SECTIONS_KEY, next);
  };
  const setCollapsed = (v: boolean) => {
    setCollapsedState(v);
    save(COLLAPSED_KEY, { v });
  };

  return (
    <div class={`chart-screen ${wide ? "wide" : "narrow"}`}>
      <aside class="chart-controls">
        {!wide && collapsed ? (
          <CollapsedBar onExpand={() => setCollapsed(false)} />
        ) : (
          <ControlPanel sections={sections} setSections={setSections} onCollapse={wide ? null : () => setCollapsed(true)} />
        )}
      </aside>
      <section class="chart-body" aria-label={t("tab_chart")}>
        <Body />
      </section>
    </div>
  );
}
