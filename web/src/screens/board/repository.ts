// Boards saved by name, so a plan outlives the tab being closed.
// Port of data/BoardRepository.kt: the same list-of-boards JSON, in localStorage.
import { type Board, deleteFrom, parseBoard, saveInto } from "./model";

const KEY = "owc.boards";

export function allBoards(): Board[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(raw) ? (raw.map(parseBoard).filter(Boolean) as Board[]) : [];
  } catch {
    return [];
  }
}

function write(list: Board[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Storage full or refused: the list stays as it was on disk; the screen still shows it.
  }
}

/** Saving under a name that already exists replaces it, which is what "save" means. */
export function saveBoard(board: Board): Board[] {
  const updated = saveInto(allBoards(), board);
  write(updated);
  return updated;
}

export function deleteBoard(name: string): Board[] {
  const updated = deleteFrom(allBoards(), name);
  write(updated);
  return updated;
}
