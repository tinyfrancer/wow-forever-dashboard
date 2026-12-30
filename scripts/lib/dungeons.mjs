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
