// Port of ui/custom/ScopeSensitivity.kt: the zoom sensitivity that gives one scope the feel
// another already has. Lives beside the custom bench because the question involves two heroes.
import { useState } from "preact/hooks";
import { tr } from "../../common/text";
import { t } from "../../i18n";
import { DEFAULT_FOV, KNOWN_SCOPES, type Match, convert, format, relative } from "../../sim/sensitivity";

const digitsOnly = (s: string) => s.replace(/[^0-9.]/g, "");

export function ScopeSensitivity() {
  const [fov, setFov] = useState(DEFAULT_FOV);
  const [match, setMatch] = useState<Match>("Centre");
  const [fromSens, setFromSens] = useState("37.89");
  const [targetFov, setTargetFov] = useState("");
  const known = KNOWN_SCOPES[0];
  const from = fromSens.trim() === "" ? NaN : Number(fromSens);
  const target = targetFov.trim() === "" ? NaN : Number(targetFov);

  return (
    <section class="custom-sens">
      <h2 class="custom-h2">{t("sens_title")}</h2>
      <p class="small subtle">{t("sens_intro")}</p>

      <label class="custom-fov" for="sens-fov">{tr("sens_fov", Math.round(fov))}</label>
      <input id="sens-fov" type="range" min={80} max={103} step={1} value={fov} onInput={(e) => setFov(Number((e.currentTarget as HTMLInputElement).value))} />

      <div class="row custom-match">
        <button class="chip" aria-pressed={match === "Centre"} onClick={() => setMatch("Centre")}>{t("sens_match_centre")}</button>
        <button class="chip" aria-pressed={match === "Ratio"} onClick={() => setMatch("Ratio")}>{t("sens_match_ratio")}</button>
      </div>
      <p class="small subtle">{t(match === "Centre" ? "sens_match_centre_note" : "sens_match_ratio_note")}</p>

      {/* What to set on the scopes that have been measured. */}
      {KNOWN_SCOPES.map((scope) => (
        <Answer key={scope.hero} label={`${scope.hero} · ${scope.weapon}`} value={relative(fov, scope.fov, match)} detail={tr("sens_scope_fov", format(scope.fov))} />
      ))}

      <div class="custom-divider" />
      <h3 class="custom-h3">{t("sens_convert_title")}</h3>
      <p class="small subtle">{tr("sens_convert_intro", known.hero)}</p>

      <div class="custom-fields">
        <label class="custom-field">
          <span class="small subtle">{tr("sens_from", known.hero)}</span>
          <input inputMode="decimal" value={fromSens} onInput={(e) => setFromSens(digitsOnly((e.currentTarget as HTMLInputElement).value))} />
        </label>
        <label class="custom-field">
          <span class="small subtle">{t("sens_target_fov")}</span>
          <input inputMode="decimal" value={targetFov} onInput={(e) => setTargetFov(digitsOnly((e.currentTarget as HTMLInputElement).value))} />
        </label>
      </div>

      {Number.isFinite(from) && Number.isFinite(target) && target > 0 ? (
        <Answer label={t("sens_result")} value={convert(from, known.fov, target, match)} detail={t("sens_result_note")} />
      ) : (
        <p class="small subtle">{t("sens_measure")}</p>
      )}
    </section>
  );
}

function Answer(props: { label: string; value: number; detail: string }) {
  return (
    <div class="custom-answer" aria-live="polite">
      <div class="custom-answer-text">
        <div>{props.label}</div>
        <div class="small subtle">{props.detail}</div>
      </div>
      <div class="custom-answer-value">{format(props.value)}%</div>
    </div>
  );
}
