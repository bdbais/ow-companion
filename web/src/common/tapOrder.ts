// The roster-side pieces of ui/wiki/WikiViewModel.kt and WikiScreen.kt (SHORTHAND, SHORTLIST,
// TapOrder), kept here beside the panel they lead to so the wiki screen only has to call
// them. Masked so that reading this file does not spend them.
import { useEffect, useMemo, useState } from "preact/hooks";
import { lazy, maskedList, maskedText } from "./masked";
import { RangeSounds } from "./rangeSounds";

/** A term the roster does not contain. */
export const SHORTHAND = lazy(() => maskedText("PtBfqA=="));

/** What it resolves to, in the order it resolves to. */
export const SHORTLIST = lazy(() => maskedList("DcxYrB77O85ZsXbXNMQjghr+Pw=="));

/** Whether a query is the shorthand rather than a hero anybody is looking for. */
export function narrowed(query: string): boolean {
  return query.trim().toLowerCase() === SHORTHAND().toLowerCase();
}

/** The heroes a narrowed query shows, in SHORTLIST order. */
export function narrowedList<T extends { name: string }>(heroes: readonly T[]): T[] {
  return SHORTLIST().flatMap((name) => heroes.filter((h) => h.name === name).slice(0, 1));
}

/**
 * Keeps the order the cards were tapped in. Deliberately unforgiving: a wrong tap starts
 * the sequence over, so pressing everything in turn gets a noise and nothing else.
 */
export class TapOrder {
  private pressed: string[] = [];
  opened = false;

  constructor(private readonly sounds: { note(): void; miss(): void } | null = null) {}

  tap(name: string): boolean {
    // Every tap answers, right or wrong.
    this.sounds?.note();
    this.sounds?.miss();

    const list = SHORTLIST();
    const next = this.pressed.length;
    if (next < list.length && list[next] === name) {
      this.pressed.push(name);
      if (this.pressed.length === list.length) this.opened = true;
    } else {
      this.pressed = [];
      // A wrong one can still be the first of a fresh attempt.
      if (list[0] === name) this.pressed.push(name);
    }
    return this.opened;
  }

  close(): void {
    this.opened = false;
    this.pressed = [];
  }
}

/** `rememberOrder(active)`: a fresh TapOrder whenever `active` changes, with its sounds. */
export function useTapOrder(active: boolean): { tap: (name: string) => void; opened: boolean; close: () => void } {
  const sounds = useMemo(() => new RangeSounds(), []);
  useEffect(() => () => sounds.release(), [sounds]);
  const order = useMemo(() => new TapOrder(sounds), [active, sounds]);
  const [opened, setOpened] = useState(false);
  useEffect(() => setOpened(false), [order]);
  return {
    tap: (name) => setOpened(order.tap(name)),
    opened,
    close: () => {
      order.close();
      setOpened(false);
    },
  };
}
