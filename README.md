# wow-forever-dashboard

Personal dashboard for my own WoW: Forever character, Rommoirak Bombadil.

Every three hours a GitHub Action asks Blizzard's API for the character, works out what is worth doing next, and publishes the page to GitHub Pages. Blizzard only updates a character after it logs out.

- `scripts/fetch.mjs` downloads the raw data into `data/` and icons into `site/media/`, with every recipe of the character's professions and the auction house's asking prices for what goes into them (kept in `cache/`, one summary line a day in `data/prices.json`)
- `scripts/quests.mjs` works out which quests the character can take, and where they are, and keeps the Loremaster book of every quest left
- `scripts/build.mjs` plans the route, crafting, dungeon nights and goals, and turns everything into `site/data.json`
- `scripts/lib/plan.mjs` finds the cheapest crafts from the current skill to 300
- `scripts/lib/legacy.mjs` lists all 65 Legacy Point challenges, reads which are done from Blizzard, and says what to do for the rest
- `scripts/lib/sixty.mjs` lays out the road to 60: zones in order, the gold for the fast mount, and the trip to Uldaman for Enchanting. What each quest left pays comes from Blizzard's data in `data/ref/rewards.json`; the build lists the quests to look up in `data/ref/rewards-wanted.json`
- `scripts/lib/talents.mjs` holds the Arcane plan: what to have at each level from 40 to 60, by the rows and ranks of Blizzard's talent tree
- `scripts/lib/arms.mjs` holds the weapons to go for, with the spell power Blizzard's data leaves out, and compares them with what the character holds
- `site/index.html` is the page: Now (the next stop and the best next step in everything else), Places (every zone and dungeon, with a map of who has a quest), Craft, Mage and Find. Opened out on a wide screen, a list and a page stand side by side
- `site/app.webmanifest` and the icons let it run from the Home Screen

What's ticked or typed on the page stays in the browser, under `route`, `forty` (gold and portals), `hold`, `uldaman`, `legacy`, `got` and `moon`. Keep those names, or the ticks are lost.

## Setup

1. Create an API client at develop.battle.net and add it as the repository secrets `BLIZZARD_CLIENT_ID` and `BLIZZARD_CLIENT_SECRET`.
2. In Battle.net privacy settings, turn on "Community Sites and Apps".
3. In Settings > Pages, set Source to "GitHub Actions".

To refresh by hand: Actions > Update dashboard > Run workflow. To follow another character, change the defaults at the top of `scripts/fetch.mjs`.

To work on the page locally: `node scripts/quests.mjs`, `node scripts/build.mjs`, then serve `site/`, for example with `npx serve site`.

Riding prices, spell costs and what quests pay on average are from players' guides to Forever, named in `scripts/lib/sixty.mjs`. Where the talent build and the weapons' numbers come from is at the top of their files.

Game data and images belong to Blizzard Entertainment. Not affiliated with or endorsed by Blizzard. Fonts: Grenze and Grenze Gotisch (SIL Open Font License).

Quest levels, places and chains come from [QuestieDB](https://github.com/Questie/QuestieDB), by the Questie team and contributors. It is downloaded when the page is built and kept in `cache/`, never in this repository; only the character's own route and the quests it has left are published, with what to do for the ones within reach. Which quests are not in the game comes from [Questie](https://github.com/Questie/Questie) itself. QuestieDB's contributions are under mixed terms: see its license before reusing any of it. This project is not connected to Questie.

Skill ranges, reagents and where recipes come from are read from [SkillUp Forever](https://github.com/cjber/skillup-forever) by cjber (GPL-3.0), which builds them from the game's files and [CMaNGOS](https://github.com/cmangos/classic-db). They are downloaded when the page is built and kept in `cache/`, never in this repository; only the character's own plan is published. This project is not connected to either.
