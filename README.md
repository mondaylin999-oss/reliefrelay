# ReliefRelay

Agentic disaster-relief matching board for the **HackBeyondBorders** hackathon (Agentic AI track).

ReliefRelay lets volunteers post needs and offers, then runs a four-step agent pipeline: triage, match, dispatch, and gap report. Coordinators approve or override matches on a live board. The drill scenario is a fictional monsoon flood along the Hlaing corridor.

The app runs locally with **no paid services**. Matching is rule-based and works offline. If `GROQ_API_KEY`, `OPENAI_API_KEY`, or `GEMINI_API_KEY` is set, the pipeline still matches with rules and may ask the model only for a coordinator briefing. If the model call fails, the offline template briefing is used.

This repository is a prototype. It has not been submitted to Unstop.

## Requirements

- Node.js 18 or newer
- npm

## Exact run instructions

From the extracted folder (this zip puts the files at the zip root, so there is no inner `reliefrelay/` folder):

```bash
npm install
npm start
```

Then open [http://127.0.0.1:4310](http://127.0.0.1:4310).

`npm start` builds the React client and serves it with the API on port 4310.

Optional development mode (API on 4310, Vite UI on 5173):

```bash
npm install
npm run dev
```

Then open [http://127.0.0.1:5173](http://127.0.0.1:5173).

Optional LLM briefing (not required):

```bash
cp .env.example .env
# put a key in the environment, for example:
# export GROQ_API_KEY=your_key_here
npm start
```

Do not commit API keys.

## Demo workflow

1. Open the board. The seeded drill already lists needs and offers.
2. Click **Run agent pipeline**.
3. Open **Agent trace** to see triage, match, dispatch, gap report, and briefing.
4. On **Coordinator board**, approve a suggested match, or override it.
5. After approval, click **Mark delivered**.
6. Open **Gaps and dispatch** for unmet needs, surplus, and the delivery plan.
7. Use **Post need or offer** to add a record, then run the pipeline again.
8. **Reset drill** restores the seed file.

## Seeded demo data

`data/seed.json` is the training scenario. On first start the server copies it to `data/runtime.json`. Contacts are placeholders.

## Idea PDF

Round 1 of HackBeyondBorders asks for a structured idea PDF:

- `docs/ReliefRelay-idea.pdf`
- Source: `docs/idea-source.html`

## Project layout

```
reliefrelay/
  data/seed.json          seeded flood drill
  docs/                   idea PDF and HTML source
  server/                 Express API and agent pipeline
  src/                    React + TypeScript UI
  README.md
```

## Limitations

- Distances are map units on a schematic board, not road routing.
- The LLM never decides matches; it only drafts a briefing when a key works.
- Data stays in a local JSON file. There is no login and no live NGO feed.

## GitHub Pages demo

The docs/ folder is a static copy of this app for GitHub Pages. It runs entirely in the browser. There is no Node or Python server on Pages.

The original server behavior is included in docs/static-api.js, with the seeded demo data. Requests the app would send to /api are handled in the page. Changes that the original app saved on the server are stored in this browser's localStorage, so they stay after a reload on the same browser and are not shared with anyone else. Asset paths are relative, so the demo works from https://mondaylin999-oss.github.io/reliefrelay/docs/.

To publish it, set GitHub Pages to deploy from the main branch and the /docs folder. To try it locally, serve this repository folder with any static file server and open /docs/. Opening docs/index.html directly from disk may not load the scripts.

The source app at the repository root is unchanged and still runs with its own local server, as described above.
