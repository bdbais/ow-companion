// Port of AiPromptTest.kt: what this app is willing to ask an image generator for.
import { describe, expect, it } from "vitest";
import { artUrl, CREDIT, POSES, posePrompt, SCENES, scenePrompt } from "../../src/screens/comics/aiArt";

const everyPrompt = [...POSES.map(posePrompt), ...SCENES.map(scenePrompt)];

describe("AI prompts", () => {
  it("no prompt names a hero, a map or the game", () => {
    const forbidden = [
      "overwatch", "blizzard", "tracer", "reinhardt", "mercy", "genji", "ana",
      "widowmaker", "kiriko", "hanamura", "king's row", "ilios", "busan",
    ];
    for (const prompt of everyPrompt) {
      const words = new Set(prompt.toLowerCase().split(/[^a-z']+/));
      for (const name of forbidden) {
        const parts = name.split(" ");
        const present = parts.length === 1 ? words.has(parts[0]) : prompt.toLowerCase().includes(name);
        expect(present, `${name} appears in: ${prompt}`).toBe(false);
      }
    }
  });

  it("figures are silhouettes of nobody in particular", () => {
    for (const pose of POSES) {
      const prompt = posePrompt(pose).toLowerCase();
      expect(prompt, pose).toContain("silhouette");
      expect(prompt, pose).toContain("plain white background");
      expect(prompt, pose).toContain("no second figure");
      expect(prompt, pose).toContain("no panel");
    }
  });

  it("scenes are empty places, so a panel is not already populated", () => {
    for (const scene of SCENES) {
      const prompt = scenePrompt(scene).toLowerCase();
      expect(prompt, scene).toContain("empty");
      expect(prompt, scene).toContain("no people");
      expect(prompt, scene).toContain("no text");
    }
  });

  it("every pose and place is a distinct request", () => {
    expect(new Set(everyPrompt).size).toBe(everyPrompt.length);
  });

  it("the credit names where the pictures come from", () => {
    expect(CREDIT.trim()).not.toBe("");
  });

  it("asks for the sizes and model the app asks for", () => {
    const url = artUrl(posePrompt("Running"), 7, false);
    expect(url).toContain("width=512&height=512");
    expect(url).toContain("seed=7");
    expect(url).toContain("model=turbo");
    expect(url).toContain("nologo=true");
    expect(artUrl(scenePrompt("Lab"), 1, true)).toContain("width=768&height=512");
  });
});
