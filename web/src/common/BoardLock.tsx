// Port of BoardLock in ui/board/BoardScreen.kt, kept beside the panels it opens so the board
// screen only has to render it with the hero keys of the tokens on the board.
import { useMemo, useState } from "preact/hooks";
import { HoldPanel } from "./HoldPanel";
import { Vault } from "./Vault";
import { lazy, maskedList } from "./masked";
import { freshSeed } from "./seeded";
import { vaultLetters } from "./vaultLetters";

/** A pair the board watches for, masked so that reading this file does not spend it. */
export const PAIR = lazy(() => new Set(maskedList("LspOoQP5KMsjsBD7N8BIsQg=")));

export function pairPlaced(heroKeys: readonly string[]): boolean {
  const placed = new Set(heroKeys.map((k) => k.toLowerCase()));
  return [...PAIR()].every((it) => placed.has(it));
}

export function BoardLock(props: { heroKeys: readonly string[]; class?: string }) {
  const ready = pairPlaced(props.heroKeys);
  const count = props.heroKeys.length;
  const letters = useMemo(() => vaultLetters(freshSeed()), [count]);
  const [showing, setShowing] = useState(false);
  const [held, setHeld] = useState(false);

  if (!ready) return null;
  if (held) return <HoldPanel ground={count % 3} onDismiss={() => setHeld(false)} />;
  if (showing) {
    return (
      <Vault
        letters={letters}
        onOpen={() => {
          setShowing(false);
          setHeld(true);
        }}
        onDismiss={() => setShowing(false)}
      />
    );
  }
  // Only a plate on the board until it is pressed; the lock itself takes the screen.
  return (
    <button
      class={props.class}
      onClick={() => setShowing(true)}
      aria-label="◉"
      style={{ background: "none", border: 0, color: "#8E99A6", fontSize: "30px", cursor: "pointer", padding: "4px 10px", lineHeight: 1 }}
    >
      ◉
    </button>
  );
}
