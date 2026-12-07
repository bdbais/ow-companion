// Ports of ui/about/Social.kt, ui/about/Reports.kt and data/Feedback.kt (the parts that
// exist on the web: there is no store listing here, so only the issue tracker is offered).

export type Platform = "Discord" | "Telegram" | "WhatsApp" | "Reddit" | "Twitch" | "Web";

export const PLATFORM_LABELS: Record<Platform, string> = {
  Discord: "social_discord",
  Telegram: "social_telegram",
  WhatsApp: "social_whatsapp",
  Reddit: "social_reddit",
  Twitch: "social_twitch",
  Web: "social_web",
};

const PLATFORM_ORDER: Platform[] = ["Discord", "Telegram", "WhatsApp", "Reddit", "Twitch", "Web"];

export interface SocialLink {
  platform: Platform;
  /** A proper name, so not a string resource. */
  name: string;
  url: string;
}

/** Every link, grouped for display by platform. Nothing guessed: an expired invite is worse. */
export const SOCIAL_LINKS: SocialLink[] = [
  { platform: "Twitch", name: "bais73m", url: "https://www.twitch.tv/bais73m" },
  { platform: "Discord", name: "Zero Hour Community", url: "https://discord.gg/VWz4HwZ5rM" },
  { platform: "Discord", name: "Community 3.0", url: "https://discord.gg/8qsa7p44k5" },
  { platform: "Reddit", name: "r/Overwatch", url: "https://www.reddit.com/r/Overwatch/" },
  { platform: "Reddit", name: "r/OverwatchUniversity", url: "https://www.reddit.com/r/OverwatchUniversity/" },
  { platform: "Reddit", name: "r/CompetitiveOverwatch", url: "https://www.reddit.com/r/CompetitiveOverwatch/" },
  { platform: "Web", name: "Overwatch Forums", url: "https://us.forums.blizzard.com/en/overwatch/" },
  { platform: "Web", name: "Overwatch Wiki", url: "https://overwatch.fandom.com/" },
];

/** Only the platforms that actually have something behind them. */
export const SOCIAL_PLATFORMS: Platform[] = PLATFORM_ORDER.filter((p) => SOCIAL_LINKS.some((l) => l.platform === p));

/** The links matching a typed query (over names) and a chosen platform. */
export function socialMatching(query: string, platform: Platform | null): SocialLink[] {
  const trimmed = query.trim().toLowerCase();
  return SOCIAL_LINKS.filter(
    (link) => (platform === null || link.platform === platform) && (trimmed === "" || link.name.toLowerCase().includes(trimmed)),
  );
}

/** Grouped by platform in first-appearance order, like Kotlin's groupBy. */
export function groupByPlatform(links: SocialLink[]): [Platform, SocialLink[]][] {
  const groups = new Map<Platform, SocialLink[]>();
  for (const link of links) {
    const list = groups.get(link.platform);
    if (list) list.push(link);
    else groups.set(link.platform, [link]);
  }
  return [...groups.entries()];
}

export type ReportStatus = "Fixed" | "Open" | "AsDesigned";

export interface Report {
  number: number;
  title: string;
  status: ReportStatus;
  /** The version it went out in, for the ones that are done. */
  version: string | null;
}

export const REPORTS: Report[] = [
  { number: 1, title: "report_1", status: "Fixed", version: "1.8.0" },
  { number: 2, title: "report_2", status: "Fixed", version: "1.8.0" },
  { number: 3, title: "report_3", status: "Fixed", version: "1.8.0" },
  { number: 4, title: "report_4", status: "Fixed", version: "1.8.0" },
  { number: 5, title: "report_5", status: "Fixed", version: "1.8.0" },
  { number: 6, title: "report_6", status: "Fixed", version: "1.7.9" },
  { number: 7, title: "report_7", status: "Fixed", version: "1.7.9" },
  { number: 8, title: "report_8", status: "Fixed", version: "1.7.1" },
  { number: 9, title: "report_9", status: "AsDesigned", version: null },
  { number: 10, title: "report_10", status: "Fixed", version: "1.7.3" },
  { number: 11, title: "report_11", status: "Fixed", version: "1.7.2" },
  { number: 12, title: "report_12", status: "Fixed", version: "1.8.0" },
];

export const fixedCount = (): number => REPORTS.filter((r) => r.status === "Fixed").length;

/** Where a wrong number can be reported. */
export const ISSUES = "https://github.com/bdbais/ow-companion/issues";
/** On the web there is no Play listing to rate on: the same as a side-loaded copy. */
export const PUBLISHED = false;

/** Where offers go. The app stays free whatever happens here. */
export const DONATE = "https://paypal.me/bellizia";
export const TRANSLATIONS_FILE = "https://github.com/bdbais/ow-companion/blob/master/dataset/names-contributed.json";
/** Credited by name, as data/AiArt.kt's CREDIT. */
export const AI_CREDIT = "pollinations.ai";

/** As AboutScreen.kt's SECTION_STEP. */
export const SECTION_STEP = 7;

/** A language and the flag people recognise it by; `tag` matches web/src/i18n. */
export const LANGUAGE_NAMES: { tag: string; flag: string; name: string }[] = [
  { tag: "en", flag: "🇬🇧", name: "English" },
  { tag: "it", flag: "🇮🇹", name: "Italiano" },
  { tag: "es", flag: "🇪🇸", name: "Español" },
  { tag: "pt-BR", flag: "🇧🇷", name: "Português" },
  { tag: "fr", flag: "🇫🇷", name: "Français" },
  { tag: "de", flag: "🇩🇪", name: "Deutsch" },
  { tag: "pl", flag: "🇵🇱", name: "Polski" },
  { tag: "sv", flag: "🇸🇪", name: "Svenska" },
  { tag: "tr", flag: "🇹🇷", name: "Türkçe" },
  { tag: "ru", flag: "🇷🇺", name: "Русский" },
  { tag: "uk", flag: "🇺🇦", name: "Українська" },
  { tag: "ar", flag: "🇸🇦", name: "العربية" },
  { tag: "ja", flag: "🇯🇵", name: "日本語" },
  { tag: "ko", flag: "🇰🇷", name: "한국어" },
  { tag: "zh-CN", flag: "🇨🇳", name: "简体中文" },
  { tag: "zh-TW", flag: "🇹🇼", name: "繁體中文" },
];
