// Port of ui/meta/MetaTab.kt and ui/meta/MetaScreen.kt.
//
// The tab has two halves, everyone's meta and your own career, chosen by a segmented row as
// on Android. The second half lives at #/meta/you so it can be linked and survives a reload.
import { useEffect, useState } from "preact/hooks";
import { navigate } from "../../App";
import { t } from "../../i18n";
import { fixed, tr } from "../../common/text";
import { Icon } from "../../icons";
import { localName } from "../../store";
import PlayerScreen from "../player/PlayerScreen";
import { WORLD, isSliced, url } from "./metaRepository";
import {
  INPUTS,
  META_MAPS,
  META_SORTS,
  REGION_OPTIONS,
  ROLES,
  TIERS,
  effectiveSort,
  hasBans,
  sorted,
  sorts,
  summaryLabels,
  tint,
  valueOf,
} from "./metaState";
import * as vm from "./metaViewModel";
import "./meta.css";

export default function MetaScreen({ rest }: { rest: string[] }) {
  const mine = rest[0] === "you";
  return (
    <div class="screen meta">
      <div class="meta-switch" role="tablist" aria-label={t("tab_meta")}>
        <button role="tab" aria-selected={!mine} class="meta-seg" onClick={() => navigate("meta")}>
          {t("meta_tab_everyone")}
        </button>
        <button role="tab" aria-selected={mine} class="meta-seg" onClick={() => navigate("meta", "you")}>
          {t("meta_tab_you")}
        </button>
      </div>
      {mine ? <PlayerScreen /> : <Everyone />}
    </div>
  );
}

/**
 * Which heroes are being banned, picked and won with right now. The one screen that needs a
 * connection, and it says so when it has not got one.
 */
function Everyone() {
  useEffect(() => vm.ensureStarted(), []);
  const heroes = vm.heroes.value;
  const sort = effectiveSort(vm.sort.value, heroes);
  const bans = hasBans(heroes);
  const list = sorted(vm.sort.value, heroes);
  const peak = list.length ? Math.max(...list.map((h) => valueOf(sort, h))) : 1;

  return (
    <div class="stack meta-everyone">
      <Filters />
      {vm.loading.value ? (
        <div class="meta-wait" role="status" aria-live="polite">
          <span class="meta-spinner" aria-hidden="true" />
          <span class="visually-hidden">…</span>
        </div>
      ) : vm.error.value !== null ? (
        <div class="meta-offline" role="alert">
          <p>{t("meta_offline")}</p>
          <p class="small subtle">{vm.error.value}</p>
          <button class="btn" onClick={vm.reload}>
            {t("meta_retry")}
          </button>
        </div>
      ) : (
        <ol class="meta-list">
          {list.map((hero) => (
            <HeroRateRow key={hero.slug} hero={hero} value={valueOf(sort, hero)} peak={peak} color={tint(sort)} bans={bans} />
          ))}
        </ol>
      )}
      <div class="meta-credit">
        <p class="small subtle">{t("meta_credit")}</p>
        <a class="btn ghost" href={url(vm.filters.value)} target="_blank" rel="noopener noreferrer">
          {t("meta_open_source")}
        </a>
      </div>
    </div>
  );
}

function Filters() {
  // Expanded, the filter rows push the first hero off a phone screen, so they start folded
  // behind a line that says what they currently are.
  const [expanded, setExpanded] = useState(false);
  const filters = vm.filters.value;
  const heroes = vm.heroes.value;
  const current = effectiveSort(vm.sort.value, heroes);

  return (
    <div class="meta-filters">
      {/* Sorting is the question being asked, so it stays out where it can be seen. */}
      <ChipRow title={t("meta_sort")}>
        {sorts(heroes).map((s) => (
          <button key={s} class="chip" aria-pressed={current === s} onClick={() => vm.sortBy(s)}>
            {t(META_SORTS.find((x) => x.id === s)!.label)}
          </button>
        ))}
      </ChipRow>

      <button
        class="meta-summary"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
        title={t(expanded ? "meta_filters_hide" : "meta_filters_show")}
      >
        <span class="meta-summary-text">{summaryLabels(filters).map((l) => t(l)).join("  ·  ")}</span>
        <span class={"meta-chevron" + (expanded ? " open" : "")} aria-hidden="true">
          <Icon name="expand" />
        </span>
        <span class="visually-hidden">{t(expanded ? "meta_filters_hide" : "meta_filters_show")}</span>
      </button>

      {expanded && (
        <div class="meta-more">
          <ChipRow title={t("meta_region")}>
            {REGION_OPTIONS.map((o) => (
              <button key={o.value} class="chip" aria-pressed={filters.region === o.value} onClick={() => vm.refilter({ region: o.value })}>
                {t(o.label)}
              </button>
            ))}
          </ChipRow>
          {filters.region === WORLD && <p class="small subtle">{t("meta_region_world_note")}</p>}
          <ChipRow title={t("meta_input")}>
            {INPUTS.map((o) => (
              <button key={o.value} class="chip" aria-pressed={filters.input === o.value} onClick={() => vm.refilter({ input: o.value })}>
                {t(o.label)}
              </button>
            ))}
          </ChipRow>
          <ChipRow title={t("meta_role")}>
            {ROLES.map((o) => (
              <button key={o.value} class="chip" aria-pressed={filters.role === o.value} onClick={() => vm.refilter({ role: o.value })}>
                {t(o.label)}
              </button>
            ))}
          </ChipRow>
          <ChipRow title={t("meta_tier")}>
            {TIERS.map((o) => (
              <button key={o.value} class="chip" aria-pressed={filters.tier === o.value} onClick={() => vm.refilter({ tier: o.value })}>
                {t(o.label)}
              </button>
            ))}
          </ChipRow>
          <label class="meta-map">
            <span class="small subtle">{t("meta_map")}</span>
            <select
              value={filters.map}
              onChange={(e) => {
                const slug = (e.currentTarget as HTMLSelectElement).value;
                vm.chooseMap(META_MAPS.find((m) => m.slug === slug) ?? null);
              }}
            >
              <option value="all-maps">{t("meta_map_all")}</option>
              {META_MAPS.map((m) => (
                <option key={m.slug} value={m.slug}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
          {isSliced(filters) && <p class="small subtle">{t("meta_slice_note")}</p>}
        </div>
      )}
    </div>
  );
}

function ChipRow(props: { title: string; children: preact.ComponentChildren }) {
  return (
    <div class="meta-chiprow" role="group" aria-label={props.title}>
      <div class="small subtle meta-chiprow-title">{props.title}</div>
      <div class="row meta-chips">{props.children}</div>
    </div>
  );
}

function HeroRateRow(props: { hero: import("./metaRepository").HeroRate; value: number; peak: number; color: string; bans: boolean }) {
  const { hero, value, peak } = props;
  const name = localName(hero.name);
  return (
    <li class="meta-row">
      {hero.portrait ? (
        <img class="portrait" src={hero.portrait} alt={name} width={40} height={40} loading="lazy" referrerpolicy="no-referrer" />
      ) : (
        <span class="portrait meta-noface" aria-hidden="true" />
      )}
      <div class="meta-row-body">
        <div class="meta-row-head">
          <span class="meta-name">{name}</span>
          <span class="meta-value">{fixed(value, 1)}%</span>
        </div>
        <div class="meta-bar" aria-hidden="true">
          <div style={{ width: `${peak > 0 ? Math.max(0, Math.min(1, value / peak)) * 100 : 0}%`, background: props.color }} />
        </div>
        <div class="meta-detail">
          {/* A ban figure on every row is worth reading; fifty-three zeroes are not. */}
          {props.bans ? tr("meta_row_detail", hero.ban, hero.pick, hero.win) : tr("meta_row_detail_no_bans", hero.pick, hero.win)}
        </div>
      </div>
    </li>
  );
}
