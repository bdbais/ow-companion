// Port of vocabId() in StadiumScreen.kt.
//
// Ordinary words that arrive from the dataset in English. Item and hero names are proper
// nouns and stay, but "Weapon" and "Common" are not names. Matching on lower case also settles
// one item that spells its stat "shields" where the others say "Shields".

const VOCAB: Record<string, string> = {
  weapon: "vocab_weapon",
  ability: "vocab_ability",
  survival: "vocab_survival",
  gadget: "vocab_gadget",
  common: "vocab_common",
  rare: "vocab_rare",
  epic: "vocab_epic",
  legendary: "vocab_legendary",
  health: "wiki_health",
  armor: "wiki_armor",
  shields: "wiki_shields",
  "weapon power": "stat_weapon_power",
  "attack speed": "stat_attack_speed",
  "ability power": "stat_ability_power",
  "move speed": "stat_move_speed",
  "weapon lifesteal": "stat_weapon_lifesteal",
  "ability lifesteal": "stat_ability_lifesteal",
  "max ammo": "stat_max_ammo",
  "cooldown reduction": "stat_cooldown",
};

/** The string key for a dataset word, or null when it is not one this table knows. */
export function vocabId(word: string): string | null {
  const key = word.toLowerCase();
  return Object.prototype.hasOwnProperty.call(VOCAB, key) ? VOCAB[key] : null;
}
