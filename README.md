# wow-forever-dashboard

Personal dashboard for my own WoW: Forever character, Rommoirak Bombadil.

Every three hours a GitHub Action asks Blizzard's API for the character, works out what is worth doing next, and publishes the page to GitHub Pages. Blizzard only updates a character after it logs out.

- `scripts/fetch.mjs` downloads the raw data into `data/` and icons into `site/media/`
- `scripts/build.mjs` turns it into `site/data.json`
- `site/index.html` is the page

## Setup

1. Create an API client at develop.battle.net and add it as the repository secrets `BLIZZARD_CLIENT_ID` and `BLIZZARD_CLIENT_SECRET`.
2. In Battle.net privacy settings, turn on "Community Sites and Apps".
3. In Settings > Pages, set Source to "GitHub Actions".

To refresh by hand: Actions > Update dashboard > Run workflow. To follow another character, change the defaults at the top of `scripts/fetch.mjs`.

To work on the page locally: `node scripts/build.mjs`, then serve `site/`, for example with `npx serve site`.

Game data and images belong to Blizzard Entertainment. Not affiliated with or endorsed by Blizzard. Fonts: Grenze and Grenze Gotisch (SIL Open Font License).
