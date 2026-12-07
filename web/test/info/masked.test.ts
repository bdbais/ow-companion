// Port of MaskedTest.kt: the unmasking, checked on values that mean nothing, and the packed
// constants in use pinned by fingerprint rather than by what they say.
import { describe, expect, it } from "vitest";
import { maskedList, maskedText } from "../../src/common/masked";
import { nodeFs } from "./_node";

async function fingerprint(packed: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(maskedText(packed)));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

// Copies of the constants the panels hold, duplicated on purpose.
const HOLD =
  "CeZugjmJDeRqhnbaE+t53CXTG/N53DrTFOEclyHTevJ9lSyJDu154yXfFOAcgTvZ" +
  "EeAc46sheoUZ81vyevJ9lSzFRfRpiirdRe15gj/PRfZwjD7fFOI=";
const RANGE =
  "CeZzkSyJCfFuhijdRfF1jiyJHupyhnbEFfByh0nZDOBu3DrVFfd540m2f5ULp3bU" +
  "H/Zo4zrCCOB9iEm2eoAM8Q2JHvdzkznTHoUc40ymaMEjgknYH/IcgSzFDrp+hjrCeoUc5lmhPg==";
const VAULT = "FfV5jXbUG+Z3";

describe("Masked", () => {
  it("text comes back as it went in", () => {
    expect(maskedText("MsBQrwY=")).toBe("hello");
  });

  it("a list splits on the separator", () => {
    expect(maskedList("NctZ3B3hNbpIqxvzPw==")).toEqual(["one", "two", "three"]);
  });

  it("multi-byte characters survive the round trip", () => {
    expect(maskedText("OcRapao+")).toBe("caffè");
  });

  it("a single value is a list of one", () => {
    expect(maskedList("MsBQrwY=")).toEqual(["hello"]);
  });

  it("nothing readable is left in the packed form", () => {
    expect("MsBQrwY=".includes("hello")).toBe(false);
  });

  it("the packed constants still say what they said", async () => {
    expect(await fingerprint("PtBfqA==")).toBe("2d2370db2447ff8cf4f3accd68c85aa119a9c893effd200a9b69176e9fc5eb98");
    expect(await fingerprint("DcxYrB77O85ZsXbXNMQjghr+Pw==")).toBe("1702fc0bdbf8468d937c497a37a7828027752368a6d6b04521f249d3160cb8b7");
    expect(await fingerprint("LspOoQP5KMsjsBD7N8BIsQg=")).toBe("008300462b2c75a2ca6283e030c0d199fc7d7df3ff3d4984c82a7604749f4df6");
    expect(await fingerprint("A+dm")).toBe("cd7dd52241747e442dcd59691bb223a0f2ef491cb9adce9729942c456973a607");
  });

  it("the packed label lists are whole", async () => {
    expect(maskedList(HOLD)).toHaveLength(9);
    expect(await fingerprint(HOLD)).toBe("47f709f93be400958c0e8fc934170daf185fec6de7cf269066ba2e1652fb2cf7");
    expect(maskedList(RANGE)).toHaveLength(10);
    expect(await fingerprint(RANGE)).toBe("5f2ae7b6da9a60ea809f3e5affa0454648b9b7c2770e6bd3d2f171459e953fe7");
    expect(maskedList(VAULT)).toHaveLength(2);
    expect(await fingerprint(VAULT)).toBe("41948ddd435d88997a30fd14b27f0826dbb529cadeb07f2ad9f87596657dfe12");
  });

  it("the web modules carry the same packed constants as the app", async () => {
    // The sources must hold these exact packed strings, so a stray edit cannot slip past.
    const fs = await nodeFs();
    const read = (p: string) => String(fs.readFileSync(new URL(p, import.meta.url), "utf8")).replace(/"\s*\+\s*"/g, "");
    const text = read("../../src/common/panelText.ts");
    expect(text).toContain(HOLD);
    expect(text).toContain(RANGE);
    expect(read("../../src/common/vaultLetters.ts")).toContain(VAULT);
    expect(read("../../src/common/vaultLetters.ts")).toContain('"A+dm"');
    expect(read("../../src/common/tapOrder.ts")).toContain('"PtBfqA=="');
    expect(read("../../src/common/tapOrder.ts")).toContain('"DcxYrB77O85ZsXbXNMQjghr+Pw=="');
    expect(read("../../src/common/BoardLock.tsx")).toContain('"LspOoQP5KMsjsBD7N8BIsQg="');
  });
});
