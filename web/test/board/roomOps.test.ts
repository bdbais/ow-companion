import { describe, expect, it } from "vitest";
import { apply, diff, isRoomCode, normaliseCode, validBoard, validOp, type Op } from "../../src/screens/board/roomOps";
import type { Board, Token } from "../../src/screens/board/model";

const tok = (id: string, x = 0.5): Token => ({ id, heroKey: "ana", heroName: "Ana", portrait: "portrait_ana.png", side: "Ours", x, y: 0.5 });
const board = (tokens: Token[] = []): Board => ({ name: "", background: null, frames: [{ id: "1", caption: "", tokens, arrows: [] }] });
const replay = (b: Board, ops: Op[]) => ops.reduce(apply, b);

describe("diff and apply", () => {
  it("replaying the diff turns one board into the other", () => {
    const a = board([tok("a"), tok("b")]);
    const b: Board = { ...board([tok("a", 0.9), tok("c")]), name: "Push", background: "/app/maps/kings-row.webp" };
    b.frames[0].caption = "first fight";
    expect(replay(a, diff(a, b))).toEqual(b);
  });

  it("a moved token is one small operation, not a whole board", () => {
    const a = board([tok("a"), tok("b")]);
    const ops = diff(a, board([tok("a", 0.7), tok("b")]));
    expect(ops).toEqual([{ t: "token", f: "1", token: tok("a", 0.7) }]);
  });

  it("two people moving different tokens at once both keep their move", () => {
    const start = board([tok("a"), tok("b")]);
    const mine = diff(start, board([tok("a", 0.1), tok("b")]));
    const theirs = diff(start, board([tok("a"), tok("b", 0.9)]));
    const server = replay(replay(start, mine), theirs);
    expect(server.frames[0].tokens.map((t) => t.x)).toEqual([0.1, 0.9]);
  });

  it("a change to a phase someone deleted is dropped, not crashed on", () => {
    const b = board([tok("a")]);
    expect(apply(b, { t: "token", f: "gone", token: tok("z") })).toBe(b);
  });

  it("adding or removing a phase sends the phases whole", () => {
    const a = board();
    const b: Board = { ...a, frames: [...a.frames, { id: "2", caption: "", tokens: [], arrows: [] }] };
    expect(diff(a, b)).toEqual([{ t: "frames", frames: b.frames }]);
  });
});

describe("validation (runs on the server, on input from anyone with the code)", () => {
  it("accepts what the app produces", () => {
    expect(validBoard(board([tok("a")]))).toEqual(board([tok("a")]));
    expect(validOp({ t: "token", f: "1", token: tok("a") })).not.toBeNull();
  });

  it("refuses foreign picture sources and scripts", () => {
    for (const bg of ["https://evil.example/x.png", "javascript:alert(1)", "data:text/html;base64,PHNjcmlwdD4=", "/app/maps/../../x.webp"]) {
      expect(validOp({ t: "background", value: bg })).toBeNull();
    }
    expect(validOp({ t: "background", value: "data:image/jpeg;base64,AAAA" })).not.toBeNull();
  });

  it("refuses oversized and malformed input", () => {
    expect(validOp({ t: "name", value: "x".repeat(500) })).toBeNull();
    expect(validOp({ t: "token", f: "1", token: { ...tok("a"), x: "0.5" } })).toBeNull();
    expect(validOp({ t: "frames", frames: [] })).toBeNull();
    expect(validOp({ t: "frames", frames: Array.from({ length: 31 }, (_, i) => ({ id: String(i), caption: "", tokens: [], arrows: [] })) })).toBeNull();
    expect(validOp({ t: "explode" })).toBeNull();
  });

  it("keeps positions on the board", () => {
    const op = validOp({ t: "token", f: "1", token: { ...tok("a"), x: 7, y: -3 } });
    expect(op && op.t === "token" && [op.token.x, op.token.y]).toEqual([1, 0]);
  });
});

describe("room codes", () => {
  it("reads codes the way people type them", () => {
    expect(normaliseCode(" bk7-m2q ")).toBe("BK7M2Q");
    expect(isRoomCode("BK7M2Q")).toBe(true);
    expect(isRoomCode("BK7M2O")).toBe(false); // no O, read as zero
  });
});
