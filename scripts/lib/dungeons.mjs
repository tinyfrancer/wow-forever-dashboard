// Level ranges and where each dungeon is, from Wowhead's Forever overview (Dec 2026).
export const DUNGEON_LEVELS = {
  "Ragefire Chasm": [13, 18, "Orgrimmar"],
  "Hall of Thanes": [13, 18, "Ironforge"],
  "Ruins of Lordaeron": [15, 20, "Tirisfal Glades, above the Undercity"],
  "Wailing Caverns": [15, 25, "The Barrens"],
  "The Deadmines": [18, 23, "Westfall"],
  "Shadowfang Keep": [22, 30, "Silverpine Forest"],
  "The Stockade": [22, 30, "Stormwind City"],
  "Excavation Site: Wetlands": [24, 29, "Wetlands"],
  "Blackfathom Deeps": [24, 32, "Ashenvale, on the Zoram Strand"],
  "City of Dalaran": [28, 33, "Alterac Mountains"],
  "Gnomeregan": [29, 38, "Dun Morogh"],
  "Razorfen Kraul": [30, 40, "The Barrens"],
  "Scarlet Monastery": [28, 45, "Tirisfal Glades"],
  "The Drowned City": [35, 40, "Stranglethorn Vale, under the sea"],
  "Razorfen Downs": [37, 46, "The Barrens"],
  "Krol'dok Stronghold": [40, 45, "Riverglades"],
  "Uldaman": [42, 52, "Badlands"],
  "Zul'Farrak": [44, 54, "Tanaris"],
  "Maraudon": [45, 57, "Desolace"],
  "Alcaz Prison": [48, 53, "Dustwallow Marsh"],
  "Temple of Atal'Hakkar": [50, 60, "Swamp of Sorrows"],
  "Blackrock Depths": [52, 60, "Searing Gorge"],
  "Blackmaw Hold": [55, 60, "Azshara"],
  "Blackrock Spire": [55, 60, "Searing Gorge"],
  "Shaper's Terrace": [58, 60, "Un'Goro Crater"],
  "Dire Maul": [58, 60, "Feralas"],
  "Scholomance": [58, 60, "Western Plaguelands"],
  "Stratholme": [58, 60, "Eastern Plaguelands"],
};

// The level of each dungeon's last boss. The older ones are from QuestieDB, the new ones from timesaver.gg's list of
// solo runs (Dec 28, 2026). Two new dungeons have no published figure, so theirs is the top of the level range.
export const LAST_BOSS = {
  "Ragefire Chasm": 16, "Hall of Thanes": 16, "Ruins of Lordaeron": 20, "Wailing Caverns": 22, "The Deadmines": 21, "Shadowfang Keep": 26,
  "The Stockade": 29, "Excavation Site: Wetlands": 31, "Blackfathom Deeps": 28, "City of Dalaran": 33, "Gnomeregan": 34, "Razorfen Kraul": 33,
  "Scarlet Monastery": 42, "The Drowned City": 40, "Razorfen Downs": 41, "Krol'dok Stronghold": 45, "Uldaman": 47, "Zul'Farrak": 48,
};
// Players who went in alone were mostly 10 to 15 levels above the last boss, cloth wearers nearer 15 or more.
export const TRY_ALONE = 10, EASY_ALONE = 15;
// What the quest text leaves out, from players' guides to the new dungeons and QuestieDB's map points.
export const HINTS = {
  95216: "Witherfang is the first boss, just inside.",
  92401: "Edward is near the last boss, Rath'mael, so it's the whole dungeon.",
  6563: "The sapphires are also in the cave before the entrance, so you may not need to go in.",
};
export const DUNGEON_NOTES = {
  "Hall of Thanes": "Getting past the city's guards is the hard part.",
};

// The boss that counts for each dungeon on the Spelunker lists, with its level. Levels are from QuestieDB, the new dungeons'
// from timesaver.gg's list of solo runs; three have none published. The names on the left are Blizzard's.
export const FINAL_BOSS = {
  "Ragefire Chasm or Hall of Thanes": ["Bazzalan or Durgen Dirgehammer", 16], "Ruins of Lordaeron": ["Rath'mael", 20], "Wailing Caverns": ["Mutanus the Devourer", 22],
  "The Deadmines": ["Edwin VanCleef", 21], "Shadowfang Keep": ["Archmage Arugal", 26], "Excavation Site: Wetlands": ["the Relic Guardian", 31],
  "City of Dalaran": ["the Shade of the Archmage", 33], "Blackfathom Deeps": ["Aku'mai", 28], "Gnomeregan": ["Mekgineer Thermaplugg", 34], "The Drowned City": ["Min'loth the Serpent", 40],
  "Scarlet Monastery: Graveyard": ["Bloodmage Thalnos", 34], "Scarlet Monastery: Library": ["Arcanist Doan", 37], "Scarlet Monastery: Armory": ["Herod", 40], "Scarlet Monastery: Cathedral": ["Scarlet Commander Mograine", 42],
  "Razorfen Kraul": ["Charlga Razorflank", 33], "Krol'dok Stronghold": ["Overlord Mugg", 45],
  "Razorfen Downs": ["Amnennar the Coldbringer", 41], "Uldaman": ["Archaedas", 47], "Zul'Farrak": ["Chief Ukorz Sandscalp", 48], "Maraudon": ["Princess Theradras", 51], "Alcaz Prison": ["Blazeroar"],
  "The Temple of Atal'Hakkar": ["the Shade of Eranikus", 55], "Blackrock Depths": ["Emperor Dagran Thaurissan", 59], "Blackmaw Hold": ["Varrox Bleakhoof"], "Lower Blackrock Spire": ["Overlord Wyrmthalak", 60],
  "Upper Blackrock Spire": ["General Drakkisath", 62], "Scholomance": ["Darkmaster Gandling", 61], "Stratholme: Live": ["Balnazzar", 62], "Stratholme: Dead": ["Baron Rivendare", 62],
  "Dire Maul: East": ["Alzzin the Wildshaper", 58], "Dire Maul: North": ["King Gordok", 62], "Dire Maul: West": ["Immol'thar", 61], "The Shaper's Terrace": ["Nanaya"],
};
// For the ones worth going to for the point alone: how the Horde gets there and what to watch for. From Warcraft Tavern,
// Conquest Capped, LFCarry and timesaver.gg.
export const DUNGEON_WAYS = {
  "The Deadmines": {
    way: "Take the zeppelin to Grom'gol and follow the coast north into Westfall. The way in is the barn on the west side of Moonbrook, around 42, 72.",
    tip: "Elites fill the mine before the entrance. Gunpowder from the goblins' foundry fires the cannon that opens the way to the ship, and VanCleef calls two more guards at half health.",
    proof: "Others have done it alone from 21 to 38.",
  },
  "Excavation Site: Wetlands": {
    way: "From Hammerfall in Arathi, ride south over the Thandol Span. The path up starts by Thelgen Rock, around 54, 65, and the entrance is near 48, 56.",
    tip: "Raptors hide in the tall grass, so clear them before Shadetooth, whose roar can send you running into them. The Relic Guardian only wakes when you touch the panel beside it, so drink first.",
    proof: "A druid and a hunter did it alone at 32. No mage's run turned up.",
  },
};
