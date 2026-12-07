// Port of ui/stadium/StadiumScreen.kt and StadiumViewModel.kt.
//
// The Armory: a hero, their stats, and the items you choose. Items are picked by hand, the
// way they are in the game. The optimiser is a suggestion - it fills the selection, which you
// then argue with, because it can only reason about damage and a build rarely is only that.

import { batch, computed, effect, signal } from "@preact/signals";
import { useEffect, useRef } from "preact/hooks";
import type { StadiumItem, WeaponSet, WeaponSpec } from "../../data/model";
import { lang, plural, t } from "../../i18n";
import { heroOf } from "../../sim/model";
import { applyStadiumItems, boostedAbilities } from "../../sim/stadiumStats";
import { weaponSet } from "../../store";
import { fixed, localised, parseHeroColor } from "../wiki/heroes";
import {
  BUDGET_MAX,
  BUDGET_MIN,
  canAfford,
  categoriesOf,
  chosenItems,
  DEFAULT_BUDGET,
  DEFAULT_HERO_COLOR,
  defaultBuildName,
  heroItems,
  heroWeapon,
  percentStats,
  spentOn,
  toggle,
  visibleItems,
} from "./armoury";
import { BuildRepository, newBuildId, type SavedBuild } from "./builds";
import { compute, type ComputeRequest, type ComputeResponse } from "./compute";
import { vocabId } from "./vocab";
import "./stadium.css";

/** Stats update immediately; the damage figure is a full sweep, debounced and off-thread. */
const DEBOUNCE_MILLIS = 120;

// --- the view model --------------------------------------------------------------------------
// Module-level, so leaving the tab and coming back keeps the build, as a ViewModel would.

const repository = new BuildRepository();

const selectedHero = signal<string | null>(null);
const budget = signal(DEFAULT_BUDGET);
const category = signal("");
const selected = signal<ReadonlySet<string>>(new Set());
const dps = signal<number | null>(null);
const baseDps = signal<number | null>(null);
const computing = signal(false);
const savedBuilds = signal<SavedBuild[]>(repository.all());
const naming = signal(false);
const nameDraft = signal("");

const set = computed<WeaponSet | null>(() => weaponSet.value);
const heroes = computed(() => (set.value ? set.value.heroes.map((h) => h.name).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)) : []));
const hero = computed(() => (set.value && selectedHero.value ? heroOf(set.value, selectedHero.value) : null));
const heroColor = computed(() => hero.value?.color ?? DEFAULT_HERO_COLOR);
const weapon = computed<WeaponSpec | null>(() => (set.value && selectedHero.value ? heroWeapon(set.value, selectedHero.value) : null));
const items = computed<StadiumItem[]>(() => (set.value && selectedHero.value ? heroItems(set.value, selectedHero.value) : []));
const categories = computed(() => categoriesOf(items.value));
const chosen = computed(() => chosenItems(items.value, selected.value));
const spent = computed(() => spentOn(items.value, selected.value));
const stats = computed(() => applyStadiumItems(hero.value, chosen.value));
const boosted = computed(() => boostedAbilities(hero.value, chosen.value));

function selectHero(name: string): void {
  const data = set.value;
  if (!data) return;
  batch(() => {
    selectedHero.value = name;
    category.value = categoriesOf(heroItems(data, name))[0] ?? "";
    selected.value = new Set();
  });
}

// --- the worker ------------------------------------------------------------------------------

let worker: Worker | null | undefined;
let nextId = 1;
const pending = new Map<number, (r: ComputeResponse) => void>();

type Unsent = { [K in ComputeRequest["kind"]]: Omit<Extract<ComputeRequest, { kind: K }>, "id"> }[ComputeRequest["kind"]];

function run(request: Unsent): Promise<ComputeResponse> {
  const id = nextId++;
  const message = { ...request, id } as ComputeRequest;
  if (worker === undefined) {
    try {
      worker = new Worker(new URL("./stadium.worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = (e: MessageEvent<ComputeResponse>) => {
        pending.get(e.data.id)?.(e.data);
        pending.delete(e.data.id);
      };
      worker.onerror = () => {
        // A worker that cannot start answers nothing: finish what was asked in place.
        worker?.terminate();
        worker = null;
        for (const [, resolve] of pending) resolve({ id: 0, kind: "error", message: "worker" });
        pending.clear();
      };
    } catch {
      worker = null;
    }
  }
  if (!worker) return Promise.resolve(compute(message));
  return new Promise((resolve) => {
    pending.set(id, (r) => (r.kind === "error" && r.message === "worker" ? resolve(compute(message)) : resolve(r)));
    worker!.postMessage(message);
  });
}

let dpsTimer: ReturnType<typeof setTimeout> | undefined;
let dpsRequest = 0;

// recompute(): whenever the weapon or the chosen items change.
effect(() => {
  const spec = weapon.value;
  const picked = chosen.value;
  clearTimeout(dpsTimer);
  if (!spec) return;
  const ticket = ++dpsRequest;
  dpsTimer = setTimeout(() => {
    computing.value = true;
    run({ kind: "dps", weapon: spec, chosen: picked }).then((r) => {
      if (ticket !== dpsRequest) return;
      batch(() => {
        computing.value = false;
        if (r.kind === "dps") {
          baseDps.value = r.base;
          dps.value = r.dps;
        }
      });
    });
  }, DEBOUNCE_MILLIS);
});

/** Fills the selection with what the optimiser would buy on this budget. */
function suggest(): void {
  const data = set.value;
  const spec = weapon.value;
  if (!data || !spec) return;
  computing.value = true;
  const forHero = selectedHero.value;
  run({ kind: "suggest", weapon: spec, items: data.stadiumItems, budget: budget.value }).then((r) => {
    if (selectedHero.value !== forHero) return;
    if (r.kind === "suggest") selected.value = new Set(r.names);
    else computing.value = false;
  });
}

function loadBuild(build: SavedBuild): void {
  if (build.hero !== selectedHero.value) selectHero(build.hero);
  selected.value = new Set(build.items);
}

function heroBuildCount(): number {
  return savedBuilds.value.filter((b) => b.hero === selectedHero.value).length;
}

function startNaming(): void {
  batch(() => {
    naming.value = true;
    nameDraft.value = defaultBuildName(selectedHero.value, heroBuildCount());
  });
}

function confirmSave(): void {
  const name = selectedHero.value;
  if (!name) return;
  const draft = nameDraft.value.trim() === "" ? defaultBuildName(name, heroBuildCount()) : nameDraft.value;
  const next = repository.save({
    id: newBuildId(),
    name: draft,
    hero: name,
    weapon: weapon.value?.name ?? "",
    items: chosen.value.map((i) => i.name),
    savedAt: Date.now(),
  });
  batch(() => {
    savedBuilds.value = next;
    naming.value = false;
  });
}

// --- the screen ------------------------------------------------------------------------------

function vocab(word: string): string {
  const id = vocabId(word);
  return id ? t(id) : word;
}

export default function StadiumScreen({ rest }: { rest: string[] }) {
  const data = set.value;

  // The first hero of the dataset on arrival, or the one the address names.
  useEffect(() => {
    if (!data) return;
    const wanted = rest[0]?.toLowerCase();
    const linked = wanted ? data.heroes.find((h) => h.key.toLowerCase() === wanted || h.name.toLowerCase() === wanted) : undefined;
    if (linked && linked.name !== selectedHero.value) selectHero(linked.name);
    else if (!selectedHero.value && data.heroes.length > 0) selectHero(data.heroes[0].name);
  }, [data, rest[0]]);

  if (!data || !selectedHero.value) return <div class="loading" role="status">…</div>;

  const color = parseHeroColor(heroColor.value, "var(--cyan)");

  return (
    <div class="stadium" style={{ "--hero": color }}>
      <div class="stadium-side">
        <HeroAndBudget />
        <StatsPanel />
        <BoostedAbilities />
        <SavedBuilds />
      </div>
      <div class="stadium-main">
        <CategoryTabs />
        <ul class="stadium-items" role="list">
          {visibleItems(items.value, category.value).map((item) => (
            <ItemRow key={item.name} item={item} />
          ))}
        </ul>
        <p class="stadium-footer">{t("stadium_footer_v2")}</p>
      </div>
    </div>
  );
}

function HeroAndBudget() {
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    strip.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [selectedHero.value]);

  return (
    <div class="stadium-top">
      <div ref={strip} class="stadium-heroes" role="group" aria-label={t("tab_stadium")}>
        {heroes.value.map((name) => (
          <button key={name} type="button" class="chip" aria-pressed={name === selectedHero.value} onClick={() => selectHero(name)}>
            {name}
          </button>
        ))}
      </div>
      <label class="stadium-budget">
        <span class="stadium-spent">{t("stadium_spent", Math.round(spent.value), Math.round(budget.value))}</span>
        <input
          type="range"
          min={BUDGET_MIN}
          max={BUDGET_MAX}
          step="any"
          value={budget.value}
          onInput={(e) => (budget.value = Number((e.currentTarget as HTMLInputElement).value))}
          aria-valuetext={t("stadium_spent", Math.round(spent.value), Math.round(budget.value))}
        />
      </label>
      <div class="stadium-actions">
        <button type="button" class="text-btn primary" onClick={suggest}>
          {t("stadium_suggest")}
        </button>
        <button type="button" class="text-btn" onClick={() => (selected.value = new Set())}>
          {t("stadium_clear")}
        </button>
      </div>
    </div>
  );
}

function StatsPanel() {
  const s = stats.value;
  const locale = lang.value;
  const base = baseDps.value;
  const now = dps.value;
  return (
    <div class="stadium-stats">
      <div class="stadium-dps" aria-live="polite">
        <span class="stadium-dps-value">{now !== null ? fixed(now, 0, locale) : "-"}</span>
        {/* " dps" is literal in the Android app too. */}
        <span class="stadium-dps-unit"> dps</span>
        {computing.value && <span class="spinner" role="status" aria-label="…" />}
        {base !== null && now !== null && base > 0 && now > base * 1.001 && (
          <span class="stadium-dps-gain">{`  +${fixed((now / base - 1) * 100, 0, locale)}%`}</span>
        )}
      </div>
      <div class="stadium-statrow">
        <StatChip label={t("wiki_health")} value={String(s.health)} />
        {s.armor > 0 && <StatChip label={t("wiki_armor")} value={String(s.armor)} />}
        {s.shields > 0 && <StatChip label={t("wiki_shields")} value={String(s.shields)} />}
        {percentStats(s).map(([key, value]) => (
          <StatChip key={key} label={t(key)} value={`+${fixed(value, 0, locale)}%`} />
        ))}
      </div>
    </div>
  );
}

function StatChip(props: { label: string; value: string }) {
  return (
    <div class="stat-chip">
      <span class="stat-chip-value">{props.value}</span>
      <span class="stat-chip-label">{props.label}</span>
    </div>
  );
}

function BoostedAbilities() {
  if (boosted.value.length === 0) return null;
  return (
    <section class="stadium-section">
      <h2 class="stadium-h">{t("stadium_boosted")}</h2>
      <ul class="boosted" role="list">
        {boosted.value.map((b) => (
          <li key={b.ability}>
            <span class="boosted-ability">{b.ability}</span>
            <span class="boosted-items">{b.items.map((i) => i.name).join(", ")}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function CategoryTabs() {
  return (
    <section class="stadium-section">
      <h2 class="stadium-h">{t("stadium_armory")}</h2>
      <div class="stadium-cats" role="group" aria-label={t("stadium_armory")}>
        {categories.value.map((c) => (
          <button key={c} type="button" class="chip" aria-pressed={c === category.value} onClick={() => (category.value = c)}>
            {vocab(c)}
          </button>
        ))}
      </div>
    </section>
  );
}

function ItemRow({ item }: { item: StadiumItem }) {
  const isSelected = selected.value.has(item.name);
  const affordable = canAfford(item, items.value, selected.value, budget.value);
  const locale = lang.value;
  const buffs = item.buffs
    .map((buff) => {
      const label = vocab(buff.stat);
      if (buff.value === null) return label;
      return `${label} ${fixed(buff.value, 0, locale)}${buff.percent ? "%" : ""}`;
    })
    .join(" · ");
  return (
    <li>
      <button
        type="button"
        class={`item-row${isSelected ? " selected" : ""}${!isSelected && !affordable ? " dim" : ""}`}
        aria-pressed={isSelected}
        // An item that cannot be paid for is dimmed, not hidden: knowing what is out of reach
        // is part of deciding what to save for.
        aria-disabled={!isSelected && !affordable}
        onClick={() => (selected.value = toggle(item.name, items.value, selected.value, budget.value))}
      >
        <span class="item-text">
          <span class="item-name">{localised(item.name)}</span>
          <span class="item-buffs">{buffs}</span>
        </span>
        <span class="item-meta">
          <span class="item-cost">{Math.round(item.cost ?? 0)}</span>
          <span class="item-rarity">{vocab(item.rarity)}</span>
        </span>
      </button>
    </li>
  );
}

function SavedBuilds() {
  const heroBuilds = savedBuilds.value.filter((b) => b.hero === selectedHero.value);
  return (
    <section class="stadium-section">
      <div class="saved-head">
        <h2 class="stadium-h">{t("build_saved")}</h2>
        <button type="button" class="text-btn" onClick={startNaming}>
          {t("build_save")}
        </button>
      </div>

      {naming.value && (
        <form
          class="saved-naming"
          onSubmit={(e) => {
            e.preventDefault();
            confirmSave();
          }}
        >
          <label class="saved-name-field">
            <span class="small subtle">{t("build_name")}</span>
            <input
              type="text"
              value={nameDraft.value}
              onInput={(e) => (nameDraft.value = (e.currentTarget as HTMLInputElement).value)}
              ref={(el) => el?.focus()}
            />
          </label>
          <button type="submit" class="text-btn">
            {t("build_confirm")}
          </button>
          <button type="button" class="text-btn" onClick={() => (naming.value = false)}>
            {t("build_cancel")}
          </button>
        </form>
      )}

      {heroBuilds.length === 0 && <p class="stadium-none">{t("build_none")}</p>}

      <ul class="saved-list" role="list">
        {heroBuilds.map((saved) => (
          <li key={saved.id} class="saved">
            <button type="button" class="saved-load" onClick={() => loadBuild(saved)}>
              <span class="saved-name">{saved.name}</span>
              <span class="saved-count">{plural("build_item_count", saved.items.length, saved.items.length)}</span>
            </button>
            <button type="button" class="text-btn small" onClick={() => (savedBuilds.value = repository.clone(saved.id))}>
              {t("build_clone")}
            </button>
            <button type="button" class="text-btn small" onClick={() => (savedBuilds.value = repository.delete(saved.id))}>
              {t("build_delete")}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
