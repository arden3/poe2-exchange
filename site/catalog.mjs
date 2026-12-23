// Metadata basename, acquisition gold per unit, English exchange name. Source: PoE2DB.
export const catalog = new Map(
  `
TalismanRabbit 850 Rabbit Idol
TalismanSpecial4 1000 Idol of Eeshta
TalismanSpecial6 1000 Idol of Maxarius
SoulCoreChaos 500 Soul Core of Tacati
SoulCoreIgnite 850 Soul Core of Puhuarte
SoulCoreShock 850 Soul Core of Xopec
SoulCoreFreeze 850 Soul Core of Tzamoto
SoulCoreEnlighten 850 Soul Core of Citaqualotl
SoulCoreMaxLife 850 Soul Core of Jiquani
SoulCoreDexterity 1000 Soul Core of Cholotl
SoulCoreMaxMana 850 Soul Core of Zalatl
SoulCoreCrit 850 Soul Core of Ticaba
SoulCoreLight 1000 Soul Core of Azcapa
SoulCoreBleed 500 Soul Core of Opiloti
SoulCoreSpeed 850 Soul Core of Quipolatl
SoulCoreSpecial30 1000 Atziri's Soul Core of Vitality
RuneWarpingMarksmanInfluence 1500 Kolr's Hunt
RuneWarpingCreateJewelSocket 1500 Cadigan's Epiphany
RuneWarpingDecayInfluence 1500 Katla's Gloom
CurrencyVerisiumAlloy10 1500 Celestial Alloy
CurrencyJewelQualityMinion 2800 Refined Necrotic Catalyst
CurrencyAddModToRare 120 Exalted Orb
CurrencyAddModToRare2 360 Greater Exalted Orb
CurrencyAddModToRare3 1000 Perfect Exalted Orb
CurrencyAddModToMagic3 180 Perfect Orb of Augmentation
CurrencyRerollRare 160 Chaos Orb
CurrencyRerollRare2 500 Greater Chaos Orb
CurrencyRerollRare3 1500 Perfect Chaos Orb
CurrencyModValues 800 Divine Orb
CurrencyCorrupt 160 Vaal Orb
CurrencyFractureRare 1000 Fracturing Orb
CurrencyUpgradeToRare 200 Orb of Alchemy
CurrencyUpgradeRandomly 1000 Orb of Chance
CurrencyUpgradeMagicToRare 120 Regal Orb
CurrencyRemoveMod 1000 Orb of Annulment
CurrencyAddSkillGemSocket4 600 Greater Jeweller's Orb
CurrencyAddSkillGemSocket5 1000 Perfect Jeweller's Orb
CurrencyGemQuality 1000 Gemcutter's Prism
CurrencyDuplicate 25000 Mirror of Kalandra
CurrencyHinekorasLock 6000 Hinekora's Lock
SkillGemUncut20 16107 Uncut Skill Gem (Level 20)
ReservationGemUncut20 16107 Uncut Spirit Gem (Level 20)
OmenOnChanceNotDestroy 1000 Omen of Chance
OmenOnChaosLowestLevelMod 800 Omen of Whittling
OmenOnAnnulRemoveAbyssMod 1000 Omen of Light
OmenOnAbyssRerollOptions 1000 Omen of Abyssal Echoes
OmenOnDivineSanctify 1000 Omen of Sanctification
OmenOnDeathPreventExpLoss 450 Omen of Amelioration
OmenOnChaosSuffix 1000 Omen of Dextral Erasure
OmenOnChaosPrefix 1000 Omen of Sinistral Erasure
OmenOnAnnulRemoveSuffixes 1000 Omen of Dextral Annulment
OmenOnAnnulRemovePrefixes 1000 Omen of Sinistral Annulment
OmenOnVaalRemoveDoNothingOutcome 450 Omen of Corruption
OmenOnLowLifeFullyHeal 120 Omen of Resurgence
OmenOnExaltAddExistingModType 600 Omen of Homogenising Exaltation
OmenOnExaltAddPrefixes 450 Omen of Sinistral Exaltation
OmenOnExaltAddSuffixes 450 Omen of Dextral Exaltation
`
    .trim()
    .split("\n")
    .map((line) => {
      const [id, g, ...name] = line.split(" ");
      return [id, { id, gold: +g, name: name.join(" ") }];
    }),
);
