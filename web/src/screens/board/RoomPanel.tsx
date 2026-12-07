// "Plan together": open a room, share its code, see who is in, talk.
import { useState } from "preact/hooks";
import { t } from "../../i18n";
import { createRoom, inviteLink, joinRoom, leave, room, roomError, saveName, savedName } from "./room";
import { MAX_VOICES, setMuted, startVoice, stopVoice, voice } from "./voice";

export function RoomPanel() {
  const r = room.value;
  const [name, setName] = useState(savedName);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const who = () => {
    const trimmed = name.trim();
    saveName(trimmed);
    return trimmed;
  };

  if (!r) {
    const error = roomError.value;
    return (
      <section class="room panel" aria-labelledby="room-title">
        <h3 id="room-title" class="room-title">{t("board_room_title")}</h3>
        <p class="small subtle">{t("board_room_intro")}</p>
        <input
          type="text"
          value={name}
          maxLength={24}
          placeholder={t("board_room_name_hint")}
          aria-label={t("board_room_name_hint")}
          onInput={(e) => setName((e.currentTarget as HTMLInputElement).value)}
        />
        <button
          type="button"
          class="btn"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await createRoom(who());
            setBusy(false);
          }}
        >
          {t("board_room_create")}
        </button>
        <form
          class="room-join"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            await joinRoom(code, who());
            setBusy(false);
          }}
        >
          <input
            type="text"
            class="room-code-input"
            value={code}
            maxLength={8}
            autoCapitalize="characters"
            autoComplete="off"
            spellcheck={false}
            placeholder={t("board_room_code_hint")}
            aria-label={t("board_room_code_hint")}
            onInput={(e) => setCode((e.currentTarget as HTMLInputElement).value.toUpperCase())}
          />
          <button type="submit" class="btn ghost" disabled={busy || code.trim().length < 6}>
            {t("board_room_join")}
          </button>
        </form>
        <p class="small subtle">{t("board_room_replace")}</p>
        {error && (
          <p class="room-error small" role="alert">
            {t(error === "notfound" ? "board_room_not_found" : error === "full" ? "board_room_full" : "board_room_network")}
          </p>
        )}
      </section>
    );
  }

  const v = voice.value;
  const voices = r.people.filter((p) => p.voice).length;
  const statusText =
    r.status === "live" ? null : t(r.status === "connecting" ? "board_room_connecting" : "board_room_offline");

  return (
    <section class="room panel is-live" aria-labelledby="room-title">
      <div class="room-head">
        <h3 id="room-title" class="room-title">{t("board_room_title")}</h3>
        <span class={`room-dot status-${r.status}`} aria-hidden="true" />
      </div>
      <div class="room-code" aria-label={t("board_room_code_label")}>
        {r.code.split("").map((c, i) => (
          <span key={i}>{c}</span>
        ))}
      </div>
      <div class="row">
        <button
          type="button"
          class="btn ghost"
          onClick={async () => {
            const link = inviteLink(r.code);
            try {
              if (navigator.share && matchMedia("(hover: none)").matches) await navigator.share({ url: link, title: "OW Companion" });
              else await navigator.clipboard.writeText(link);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            } catch {
              // The share sheet was dismissed: nothing to report.
            }
          }}
        >
          {copied ? t("board_room_copied") : t("board_room_copy")}
        </button>
        <button type="button" class="btn ghost" onClick={() => { stopVoice(); leave(); }}>
          {t("board_room_leave")}
        </button>
      </div>
      {statusText && <p class="small room-status" role="status">{statusText}</p>}

      <h4 class="room-sub">{t("board_room_people")}</h4>
      <ul class="room-people" role="list">
        {r.people.map((p) => (
          <li key={p.id} class={v.speaking.includes(p.id) ? "is-speaking" : undefined}>
            <span class="room-swatch" style={{ background: p.color }} aria-hidden="true" />
            <span class="room-name">
              {p.name || "—"}
              {p.id === r.you && <span class="subtle"> ({t("board_room_you")})</span>}
            </span>
            {p.voice && (
              <svg class="room-mic" viewBox="0 0 24 24" aria-label={t("voice_title")}>
                <path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z" />
              </svg>
            )}
            {v.failed.includes(p.id) && <span class="room-error small">{t("voice_failed", p.name || "—")}</span>}
          </li>
        ))}
      </ul>

      <h4 class="room-sub">{t("voice_title")}</h4>
      {!v.on ? (
        <button
          type="button"
          class="btn"
          disabled={r.status !== "live" || voices >= MAX_VOICES}
          onClick={() => void startVoice()}
        >
          {t("voice_join")}
        </button>
      ) : (
        <div class="row">
          <button type="button" class="btn" aria-pressed={v.muted} onClick={() => setMuted(!v.muted)}>
            {v.muted ? t("voice_unmute") : t("voice_mute")}
          </button>
          <button type="button" class="btn ghost" onClick={stopVoice}>
            {t("voice_leave")}
          </button>
        </div>
      )}
      {voices >= MAX_VOICES && !v.on && <p class="small subtle">{t("voice_full", MAX_VOICES)}</p>}
      {v.error && <p class="room-error small" role="alert">{t(v.error === "denied" ? "voice_denied" : "voice_unsupported")}</p>}
      <p class="small subtle">{t("voice_note")}</p>
      <p class="small subtle">{t("board_room_expiry")}</p>
    </section>
  );
}
