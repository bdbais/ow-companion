// Strips saved by name, so a comic outlives the tab being closed.
// Port of data/StripRepository.kt: the same list-of-strips JSON, in localStorage.
import { deleteFrom, parseStrip, saveInto, type Strip } from "./model";

const KEY = "owc.strips";

export function allStrips(): Strip[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(raw) ? (raw.map(parseStrip).filter(Boolean) as Strip[]) : [];
  } catch {
    return [];
  }
}

function write(list: Strip[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Storage full or refused.
  }
}

export function saveStrip(strip: Strip): Strip[] {
  const updated = saveInto(allStrips(), strip);
  write(updated);
  return updated;
}

export function deleteStrip(name: string): Strip[] {
  const updated = deleteFrom(allStrips(), name);
  write(updated);
  return updated;
}
