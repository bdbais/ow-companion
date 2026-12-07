// Port of HeroGuides.kt.
//
// Guides for playing a hero, made by people who actually play them. The app writes none of
// this itself: every number in here is traceable, and "how to play Ana at Diamond" is
// judgement, not data - so it points at the people who have the expertise, and names them.
// Every identifier was checked against YouTube's oEmbed service.

export type GuideLevel = "Basics" | "Deeper";

export interface HeroGuide {
  hero: string;
  id: string;
  author: string;
  title: string;
  level: GuideLevel;
}

export const HERO_GUIDES: readonly HeroGuide[] = [
  { hero: "Ana", id: "Br9QUAoGcP4", author: "OhDough", title: "Ana Guide for Beginners and Pros", level: "Basics" },
  { hero: "Ana", id: "SE8BDyXrRE8", author: "Samito", title: "The Ultimate Ana Guide", level: "Deeper" },
  { hero: "Reinhardt", id: "8OcwtIWNdZk", author: "Recall", title: "Reinhardt For Dummies", level: "Basics" },
  { hero: "Reinhardt", id: "fyhtUwYia8w", author: "Kajor", title: "The Best Reinhardt Guide", level: "Deeper" },
];

const LEVEL_ORDER: Record<GuideLevel, number> = { Basics: 0, Deeper: 1 };

export function guideUrl(guide: HeroGuide): string {
  return `https://www.youtube.com/watch?v=${guide.id}`;
}

/** The guides for a hero, basics first. Most heroes have none until the list grows. */
export function guidesFor(hero: string): HeroGuide[] {
  return HERO_GUIDES.filter((g) => g.hero === hero).sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level]);
}
