# Foghorn Rules — your rule, their island

[![Made with pollinations.ai](https://raw.githubusercontent.com/pollinations/pollinations/main/packages/ui/src/brand/badge-made-with.svg)](https://pollinations.ai/?ref=badge)

You keep the lighthouse on **Gullrock**, a tiny fictional island with six
residents — a ferry captain, a baker, a radio operator, a retired diver,
a schoolteacher, and Biscuit the goat. The harbour festival is in seven
days. Each morning you decree **one rule**, then watch the island live
with it: resident reactions, a newspaper headline, unexpected side
effects, and four island meters (Morale, Order, Supplies, Weirdness)
that carry over from day to day. After day seven the festival judges
your week, from "Beloved keeper" to "Deposed by acclamation" — the goat
takes over.

Built for the Pollinations community quest
[#24033 — Your rule, their town](https://github.com/pollinations/pollinations/issues/24033).

## How it works

- **Sign in and pay from your own balance.** The page uses the official
  Pollinations Connect drop-in (`<polli-connect>`, no App Key needed).
  Players approve a small budget ($1 cap, 7-day key, one model) on the
  Pollinations consent screen; the app reads the scoped key from the
  element and never asks for, shows, or stores a key.
- **One text call per day.** Each decree is one
  `POST https://gen.pollinations.ai/v1/chat/completions` call to
  `openai/gpt-5.4-nano` (`paid_only: false`, so quest credit works and a
  full week costs a fraction of a cent). The model returns the day as
  JSON — headline, three resident reactions, meter changes, a side
  effect and a hint for tomorrow — which the app parses defensively
  (fences/prose tolerated, unknown residents renamed, deltas clamped).
  Recent days and current meters are fed back in, so rules have
  consequences that compound. Cruel or dangerous decrees make residents
  push back and morale fall.
- **3-day sample island.** "Play the 3-day sample" runs a complete
  scripted mini-week (job swap, free bread day, mayor goat) with no
  sign-in and nothing billed, so anyone can see the full loop first.
- **Nothing stored.** No backend, no analytics, no local storage of
  decrees. The week lives in page memory; the connect element keeps its
  key in `sessionStorage` until the tab closes.
- **Errors in plain words.** 401/403 (sign-in refused), 402 (balance),
  429 (rate limit) and 5xx replies become short messages that say what
  to do next, and a failed or garbled day is never recorded.
- **Copy the island log.** One click copies every decree, headline and
  reaction as Markdown.

## Run it

Static files, no build step:

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

Or deploy the folder to any static host (GitHub Pages works as-is).

## Files

- `index.html` — page structure and the `<polli-connect>` element
- `style.css` — all styling
- `app.js` — residents, prompts, day simulation, meters, endings
  (also exports its pure helpers for Node tests)

## Notes

Gullrock and everyone on it are fictional. The game asks for no name or
personal details, and the goat has approved this README by eating a
corner of it.
