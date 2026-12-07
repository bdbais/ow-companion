// Voice for the people in a room, browser to browser.
//
// Every pair of people who switched voice on gets a direct WebRTC connection; the room only
// passes the setup messages along, so the audio itself never touches our server. That is a
// mesh: fine for a team (each person sends one stream per teammate), not meant for crowds,
// hence the cap. Without a relay server (TURN) a few strict networks - company or school
// firewalls - cannot connect at all; the panel says so for the person it fails with.
import { signal } from "@preact/signals";
import { onRoomMessage, room, send, type Person } from "./room";

export const MAX_VOICES = 6;

export interface VoiceState {
  on: boolean;
  muted: boolean;
  error: "denied" | "unsupported" | null;
  /** People whose connection could not be made. */
  failed: string[];
  /** People currently talking, by a simple loudness check. */
  speaking: string[];
}

export const voice = signal<VoiceState>({ on: false, muted: false, error: null, failed: [], speaking: [] });

// Cloudflare's public STUN server: tells each browser its public address, carries no audio.
const ICE: RTCConfiguration = { iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }] };

let local: MediaStream | null = null;
const peers = new Map<string, { pc: RTCPeerConnection; audio: HTMLAudioElement; level?: () => number }>();
let audioCtx: AudioContext | null = null;
let meter: number | undefined;
let unsubscribe: (() => void) | null = null;

function patch(change: Partial<VoiceState>) {
  voice.value = { ...voice.value, ...change };
}

function levelOf(stream: MediaStream): () => number {
  audioCtx ??= new AudioContext();
  const analyser = audioCtx.createAnalyser();
  analyser.fftSize = 512;
  audioCtx.createMediaStreamSource(stream).connect(analyser);
  const data = new Uint8Array(analyser.fftSize);
  return () => {
    analyser.getByteTimeDomainData(data);
    let sum = 0;
    for (const v of data) sum += (v - 128) ** 2;
    return Math.sqrt(sum / data.length);
  };
}

function peer(id: string): RTCPeerConnection {
  const existing = peers.get(id);
  if (existing) return existing.pc;
  const pc = new RTCPeerConnection(ICE);
  const audio = new Audio();
  audio.autoplay = true;
  local?.getTracks().forEach((track) => pc.addTrack(track, local!));
  const entry: { pc: RTCPeerConnection; audio: HTMLAudioElement; level?: () => number } = { pc, audio };
  pc.ontrack = (e) => {
    audio.srcObject = e.streams[0];
    void audio.play().catch(() => {});
    entry.level = levelOf(e.streams[0]);
  };
  pc.onicecandidate = (e) => e.candidate && send({ type: "rtc", to: id, data: { candidate: e.candidate.toJSON() } });
  pc.onconnectionstatechange = () => {
    const failed = new Set(voice.value.failed);
    if (pc.connectionState === "failed") failed.add(id);
    if (pc.connectionState === "connected") failed.delete(id);
    patch({ failed: [...failed] });
  };
  peers.set(id, entry);
  return pc;
}

function drop(id: string) {
  const entry = peers.get(id);
  if (!entry) return;
  entry.pc.close();
  entry.audio.srcObject = null;
  peers.delete(id);
}

/** The one with the smaller id makes the offer, so two people never call each other at once. */
async function call(id: string) {
  const me = room.value?.you;
  if (!me || me > id) return;
  const pc = peer(id);
  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  send({ type: "rtc", to: id, data: { sdp: pc.localDescription } });
}

function sync(people: Person[]) {
  if (!voice.value.on) return;
  const me = room.value?.you;
  const talking = new Set(people.filter((p) => p.voice && p.id !== me).map((p) => p.id));
  for (const id of [...peers.keys()]) if (!talking.has(id)) drop(id);
  for (const id of talking) if (!peers.has(id)) void call(id);
}

async function onRtc(from: string, data: { sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit }) {
  if (!voice.value.on) return;
  const pc = peer(from);
  if (data.sdp) {
    await pc.setRemoteDescription(data.sdp);
    if (data.sdp.type === "offer") {
      await pc.setLocalDescription(await pc.createAnswer());
      send({ type: "rtc", to: from, data: { sdp: pc.localDescription } });
    }
  } else if (data.candidate) {
    await pc.addIceCandidate(data.candidate).catch(() => {});
  }
}

export async function startVoice(): Promise<void> {
  if (voice.value.on || !room.value) return;
  if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === "undefined") {
    patch({ error: "unsupported" });
    return;
  }
  try {
    local = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch {
    patch({ error: "denied" });
    return;
  }
  patch({ on: true, muted: false, error: null, failed: [] });
  const mine = levelOf(local);
  unsubscribe = onRoomMessage((msg) => {
    if (msg.type === "people") sync(msg.people as Person[]);
    else if (msg.type === "rtc") void onRtc(msg.from as string, msg.data as never);
    else if (msg.type === "welcome") {
      // Reconnected: the old connections belong to the old session.
      for (const id of [...peers.keys()]) drop(id);
      send({ type: "voice", on: true });
    }
  });
  send({ type: "voice", on: true });
  sync(room.value.people);
  meter = window.setInterval(() => {
    const me = room.value?.you;
    const loud = [...peers.entries()].filter(([, p]) => (p.level?.() ?? 0) > 6).map(([id]) => id);
    if (me && !voice.value.muted && mine() > 6) loud.push(me);
    if (loud.join() !== voice.value.speaking.join()) patch({ speaking: loud });
  }, 150);
}

export function setMuted(muted: boolean): void {
  local?.getAudioTracks().forEach((t) => (t.enabled = !muted));
  patch({ muted });
}

export function stopVoice(): void {
  if (!voice.value.on) return;
  clearInterval(meter);
  unsubscribe?.();
  unsubscribe = null;
  for (const id of [...peers.keys()]) drop(id);
  local?.getTracks().forEach((t) => t.stop());
  local = null;
  send({ type: "voice", on: false });
  patch({ on: false, muted: false, failed: [], speaking: [] });
}
