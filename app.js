"use strict";

/* Foghorn Rules — your rule, their island.
   Browser-only. Pollinations is the only backend: players connect their own
   account with the official <polli-connect> drop-in and every model call is
   billed to their balance (quest credit works with the default model).
   One call per in-game day; the island state lives in page memory. */

const MODEL = "openai/gpt-5.4-nano"; // paid_only: false — quest credit works
const API_URL = "https://gen.pollinations.ai/v1/chat/completions";
const DAYS = 7;

const RESIDENTS = [
  { name: "Maren", role: "ferry captain, punctual to the minute" },
  { name: "Tomas", role: "baker, believes most problems are bread-shaped" },
  { name: "Ivy", role: "radio operator, 16, hears everything first" },
  { name: "Old Petter", role: "retired diver, keeper of island grudges since 1974" },
  { name: "Sanna", role: "schoolteacher and unofficial mayor" },
  { name: "Biscuit", role: "the goat. Has eaten two decrees already" },
];

const METERS = [
  { key: "morale", label: "Morale", hint: "how the island feels" },
  { key: "order", label: "Order", hint: "ferries, queues, sanity" },
  { key: "supplies", label: "Supplies", hint: "flour, fuel, lamp oil" },
  { key: "weirdness", label: "Weirdness", hint: "goat-related incidents" },
];

const START = { morale: 55, order: 60, supplies: 50, weirdness: 20 };

const EXAMPLE_RULES = [
  "Everyone trades jobs for a day: the baker runs the ferry, the captain bakes, the goat supervises.",
  "No one may speak above a whisper until noon, to let the island hear the sea.",
  "All bread is free today, but whoever takes a loaf must teach someone a skill.",
  "The ferry only sails when someone aboard sings the whole way across.",
  "Every resident must plant something edible before sunset.",
  "Biscuit the goat is mayor for the day. Her decisions are final.",
];

/* A scripted 3-day sample so anyone can play before signing in.
   Written to match what the live prompt produces; no model was billed.
   In sample mode the player picks from these three decrees. */
const SAMPLE_DAYS = [
  {
    rule: EXAMPLE_RULES[0],
    headline: "Ferry arrives sideways; bread arrives perfect",
    reactions: [
      { name: "Maren", text: "Tomas steered my ferry like it was a mixing bowl. We docked. Eventually. The passengers applauded out of relief." },
      { name: "Tomas", text: "Captain Maren's sourdough rose like a tide table — precise, smug, and honestly better than mine. I am furious and taking notes." },
      { name: "Ivy", text: "Radio log, 09:14: the goat supervised from the harbour wall and headbutted only one person. A record low." },
    ],
    deltas: { morale: 9, order: -6, supplies: -2, weirdness: 5 },
    sideEffect: "Two residents quietly ask to keep their swapped jobs on Fridays.",
    tomorrow: "The swapped-job volunteers want a rota. Sanna is already drafting one.",
  },
  {
    rule: EXAMPLE_RULES[2],
    headline: "Free bread day ends with a juggling class and no flour",
    reactions: [
      { name: "Sanna", text: "By ten o'clock the whole island could tie a bowline, mend a net, or juggle three onions. Education has never smelled this good." },
      { name: "Old Petter", text: "I taught the ferry boy to read clouds. He taught me a card trick. The bread was adequate. The day was not — it was better." },
      { name: "Tomas", text: "I gave away forty loaves and gained a apprentice, a repaired oven door, and an empty flour bin. Worth it. Mostly." },
    ],
    deltas: { morale: 11, order: 2, supplies: -12, weirdness: 3 },
    sideEffect: "The flour shortage means tomorrow's bread depends on the mainland ferry.",
    tomorrow: "Fog is forecast. The ferry — and the flour — may not come.",
  },
  {
    rule: EXAMPLE_RULES[5],
    headline: "Mayor Biscuit governs by headbutt; island approves",
    reactions: [
      { name: "Ivy", text: "Her first act was eating the harbour noticeboard. Her second was standing on it. Nobody could read the ferry times, so nobody was late." },
      { name: "Maren", text: "I refuse to salute a goat. I did, however, move my crates where she pointed with her horns, and the dock has never been tidier." },
      { name: "Sanna", text: "Minutes of the mayoral day: three naps, one parade, zero taxes. Approval rating, by acclamation, embarrassingly high." },
    ],
    deltas: { morale: 8, order: -4, supplies: -3, weirdness: 14 },
    sideEffect: "Someone has carved a tiny mayoral chain. Biscuit ate half of it.",
    tomorrow: "Festival bunting goes up tomorrow — if the goat permits.",
  },
];

function clampMeter(v) {
  return Math.max(0, Math.min(100, Math.round(v)));
}

function clampDelta(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.max(-15, Math.min(15, Math.round(n)));
}

function applyDeltas(meters, deltas) {
  const next = {};
  for (const m of METERS) next[m.key] = clampMeter(meters[m.key] + clampDelta(deltas[m.key]));
  return next;
}

function dayMessages(state, rule) {
  const system =
    "You simulate Gullrock, a tiny fictional island with a lighthouse, one ferry, " +
    "one bakery and six residents: " +
    RESIDENTS.map((r) => r.name + " (" + r.role + ")").join("; ") +
    ". The player is the lighthouse keeper and decrees one rule per day. " +
    "The harbour festival is on day 8; today is day " + state.day + " of " + DAYS + ". " +
    "Reply with ONLY a JSON object, no markdown fences, with keys: " +
    '"headline" (a short newspaper-style headline for the day, max 12 words), ' +
    '"reactions" (array of exactly 3 objects {"name","text"} from three different ' +
    "residents, each 1-2 sentences in their voice, showing how they lived with the rule), " +
    '"deltas" (object with integer changes -15..15 for "morale","order","supplies","weirdness"), ' +
    '"sideEffect" (one unexpected consequence nobody planned, 1 sentence), ' +
    '"tomorrow" (one sentence hinting at tomorrow\'s pressure or opportunity). ' +
    "Be warm, specific and funny; consequences must follow from the rule and the " +
    "island's recent history. If the rule is cruel or dangerous, residents push back " +
    "and morale falls. Write in the same language as the rule.";
  let user =
    "Island meters now: " +
    METERS.map((m) => m.key + " " + state.meters[m.key] + "/100").join(", ") +
    ".";
  if (state.history.length) {
    user += "\nRecent days:";
    for (const h of state.history.slice(-3)) {
      user += "\n- Day " + h.day + " rule: \"" + h.rule + "\" → " + h.headline;
    }
  }
  user += "\n\nToday's decree: \"" + rule + "\"\nSimulate today.";
  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

/* Defensive JSON extraction + shape validation: models sometimes wrap JSON
   in fences or prose, invent residents, or send out-of-range deltas. */
function parseDay(raw) {
  if (!raw) return null;
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  let obj;
  try {
    obj = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
  if (typeof obj.headline !== "string" || !obj.headline.trim()) return null;
  if (!Array.isArray(obj.reactions) || obj.reactions.length === 0) return null;
  const known = new Set(RESIDENTS.map((r) => r.name));
  const reactions = [];
  for (const r of obj.reactions) {
    if (r && typeof r.name === "string" && typeof r.text === "string" && r.text.trim()) {
      reactions.push({ name: known.has(r.name) ? r.name : "A resident", text: r.text.trim() });
    }
    if (reactions.length === 3) break;
  }
  if (!reactions.length) return null;
  const deltas = {};
  for (const m of METERS) deltas[m.key] = clampDelta(obj.deltas ? obj.deltas[m.key] : 0);
  return {
    headline: obj.headline.trim(),
    reactions,
    deltas,
    sideEffect: typeof obj.sideEffect === "string" ? obj.sideEffect.trim() : "",
    tomorrow: typeof obj.tomorrow === "string" ? obj.tomorrow.trim() : "",
  };
}

function endingFor(meters, daysPlayed) {
  const score =
    meters.morale * 0.4 + meters.order * 0.25 + meters.supplies * 0.2 +
    Math.min(meters.weirdness, 60) * 0.15;
  let grade, title, text;
  if (score >= 68) {
    grade = "S — Beloved keeper";
    title = "Festival morning: bunting, bread, and your name in a song";
    text = "The ferry comes in on time, the bakery queue is laughing, and someone has written a verse about your week. Gullrock would keep you.";
  } else if (score >= 55) {
    grade = "A — Steady hand";
    title = "Festival morning: a good week, honestly earned";
    text = "Not every decree landed, but the island is fed, mostly orderly, and still speaking to you. Sanna nods once. That is high praise.";
  } else if (score >= 42) {
    grade = "B — Chaotic but afloat";
    title = "Festival morning: it happens, somehow";
    text = "The bunting is crooked, the supplies are thin, and the goat is wearing something official. The festival goes ahead. So does the gossip.";
  } else if (score >= 30) {
    grade = "C — The island endures you";
    title = "Festival morning: muted, with side-eye";
    text = "Residents bring their own sandwiches and their own opinions about your rules. The lighthouse still shines. Barely anyone claps.";
  } else {
    grade = "D — Deposed by acclamation";
    title = "Festival morning: Biscuit is in charge now";
    text = "By unanimous, unspoken agreement, the island has handed your foghorn to the goat. She has already eaten the festival programme.";
  }
  if (daysPlayed < DAYS) {
    title = "The sample ends — the island wants a full week";
    text = "That was the three-day sample. Connect your Pollinations account and decree seven real days of your own; the residents are already arguing about it.";
  }
  return { grade, title, text, score: Math.round(score) };
}

function friendlyError(status) {
  if (status === 401 || status === 403)
    return "Your Pollinations sign-in was refused or has expired. Disconnect and connect again (top right), then re-sound the foghorn.";
  if (status === 402)
    return "Your Pollinations balance could not cover this day. Top up or earn quest credit, then retry — nothing was charged for the failed call.";
  if (status === 429)
    return "Pollinations is rate-limiting right now. Wait a minute and enact the decree again.";
  if (status >= 500)
    return "Pollinations had a server hiccup (" + status + "). Try again in a moment.";
  return "The model call failed (" + status + "). Try again.";
}

async function callModel(apiKey, messages) {
  const res = await fetch(API_URL, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ model: MODEL, messages, temperature: 0.9, max_tokens: 700 }),
  });
  if (!res.ok) {
    const err = new Error(friendlyError(res.status));
    err.status = res.status;
    throw err;
  }
  const data = await res.json();
  const text =
    data && data.choices && data.choices[0] && data.choices[0].message
      ? data.choices[0].message.content
      : "";
  if (!text || !text.trim()) throw new Error("The island returned silence. Sound the foghorn again.");
  return text.trim();
}

function logText(history, ending) {
  let out = "# Foghorn Rules — a week on Gullrock\n";
  for (const h of history) {
    out += "\n## Day " + h.day + ": " + h.headline + "\n\n**Decree:** " + h.rule + "\n";
    for (const r of h.reactions) out += "\n- **" + r.name + ":** " + r.text;
    if (h.sideEffect) out += "\n\n*Side effect:* " + h.sideEffect;
    out += "\n";
  }
  if (ending) out += "\n## " + ending.title + "\n\n" + ending.text + "\n\nGrade: " + ending.grade + "\n";
  return out;
}

/* ---------- browser wiring (skipped under Node tests) ---------- */

if (typeof document !== "undefined") {
  const $ = (id) => document.getElementById(id);
  let apiKey = null;
  let running = false;
  let state = freshState(false);

  function freshState(sample) {
    return { day: 1, meters: { ...START }, history: [], sample: !!sample, done: false };
  }

  function setStatus(msg) {
    $("status").textContent = msg || "";
  }

  function refreshConnectHint() {
    $("connect-hint").textContent = apiKey
      ? "Connected — each day is billed to your Pollinations balance."
      : "Connect your Pollinations account (top right) to rule the live island.";
  }

  function renderBoard() {
    const total = state.sample ? SAMPLE_DAYS.length : DAYS;
    $("day-label").textContent =
      "day " + Math.min(state.day, total) + " of " + total;
    $("mode-label").textContent = state.sample
      ? "Sample island — nothing billed"
      : "Live island";
    const wrap = $("meters");
    wrap.innerHTML = "";
    for (const m of METERS) {
      const box = document.createElement("div");
      box.className = "meter";
      const head = document.createElement("div");
      head.className = "meter-head";
      const label = document.createElement("span");
      label.textContent = m.label;
      const val = document.createElement("span");
      val.className = "meter-val";
      val.textContent = state.meters[m.key];
      head.append(label, val);
      const bar = document.createElement("div");
      bar.className = "bar";
      const fill = document.createElement("div");
      fill.className = "fill fill-" + m.key;
      fill.style.width = state.meters[m.key] + "%";
      bar.appendChild(fill);
      const hint = document.createElement("p");
      hint.className = "meter-hint";
      hint.textContent = m.hint;
      box.append(head, bar, hint);
      wrap.appendChild(box);
    }
  }

  function renderChips() {
    const chips = $("chips");
    chips.innerHTML = "";
    const rules = state.sample
      ? SAMPLE_DAYS.map((d) => d.rule)
      : EXAMPLE_RULES;
    for (const rule of rules) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "chip";
      b.textContent = rule;
      b.addEventListener("click", () => {
        $("rule").value = rule;
        $("rule").dispatchEvent(new Event("input"));
        setStatus("");
      });
      chips.appendChild(b);
    }
  }

  function deltaText(deltas) {
    return METERS.map((m) => {
      const d = deltas[m.key];
      return m.label + " " + (d > 0 ? "+" + d : d);
    }).join(" · ");
  }

  function renderDay(entry) {
    const card = document.createElement("article");
    card.className = "day-card";
    const h = document.createElement("h3");
    h.textContent = "Day " + entry.day + " — " + entry.headline;
    const decree = document.createElement("p");
    decree.className = "decree-line";
    decree.textContent = "Decree: " + entry.rule;
    card.append(h, decree);
    for (const r of entry.reactions) {
      const p = document.createElement("p");
      p.className = "reaction";
      const who = document.createElement("strong");
      who.textContent = r.name + ": ";
      p.append(who, document.createTextNode(r.text));
      card.appendChild(p);
    }
    if (entry.sideEffect) {
      const p = document.createElement("p");
      p.className = "side-effect";
      p.textContent = "Side effect: " + entry.sideEffect;
      card.appendChild(p);
    }
    const d = document.createElement("p");
    d.className = "deltas";
    d.textContent = deltaText(entry.deltas);
    card.appendChild(d);
    if (entry.tomorrow) {
      const p = document.createElement("p");
      p.className = "tomorrow";
      p.textContent = "Tomorrow: " + entry.tomorrow;
      card.appendChild(p);
    }
    $("log").prepend(card);
  }

  function finishWeek() {
    state.done = true;
    const ending = endingFor(state.meters, state.history.length);
    state.ending = ending;
    $("ending-title").textContent = ending.title;
    $("ending-text").textContent = ending.text;
    $("ending-grade").textContent = ending.grade;
    $("ending").hidden = false;
    $("enact").disabled = true;
    $("restart").hidden = false;
    $("ending").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function advance(entry) {
    state.meters = applyDeltas(state.meters, entry.deltas);
    state.history.push(entry);
    renderDay(entry);
    state.day += 1;
    renderBoard();
    const total = state.sample ? SAMPLE_DAYS.length : DAYS;
    if (state.history.length >= total) finishWeek();
  }

  async function enact() {
    if (running || state.done) return;
    const rule = $("rule").value.trim();
    if (rule.length < 8) {
      setStatus("Decree something first — one sentence is plenty. The goat is waiting.");
      $("rule").focus();
      return;
    }
    if (state.sample) {
      const scripted = SAMPLE_DAYS.find((d) => d.rule === rule) ||
        SAMPLE_DAYS[state.history.length];
      if (!scripted) return;
      advance({ day: state.day, rule, ...scripted });
      $("rule").value = "";
      $("rule").dispatchEvent(new Event("input"));
      setStatus(state.done ? "" : "Sample day done — pick the next decree below.");
      return;
    }
    if (!apiKey) {
      setStatus("Connect your Pollinations account first (top right), or play the 3-day sample. You approve a small budget there; each day is billed to your own balance, and quest credit works.");
      return;
    }
    running = true;
    $("enact").disabled = true;
    setStatus("The foghorn sounds. Gullrock is living with your rule…");
    try {
      const raw = await callModel(apiKey, dayMessages(state, rule));
      const day = parseDay(raw);
      if (!day) {
        setStatus("The island's report came back garbled. Sound the foghorn again — nothing was recorded.");
      } else {
        advance({ day: state.day, rule, ...day });
        $("rule").value = "";
        $("rule").dispatchEvent(new Event("input"));
        setStatus(state.done ? "" : "Day " + (state.day - 1) + " is in the log. Decree tomorrow's rule.");
      }
    } catch (err) {
      setStatus(err.message);
    }
    running = false;
    if (!state.done) $("enact").disabled = false;
  }

  function reset(sample) {
    state = freshState(sample);
    $("log").innerHTML = "";
    $("ending").hidden = true;
    $("enact").disabled = false;
    $("restart").hidden = true;
    $("rule").value = "";
    $("rule").dispatchEvent(new Event("input"));
    renderBoard();
    renderChips();
    setStatus(sample
      ? "Sample island — pick one of the three decrees, then sound the foghorn. No sign-in, nothing billed."
      : "");
  }

  document.addEventListener("DOMContentLoaded", () => {
    const connect = document.querySelector("polli-connect");
    if (connect) {
      connect.addEventListener("change", () => {
        apiKey = connect.apiKey || null;
        refreshConnectHint();
      });
    }
    refreshConnectHint();
    $("residents").textContent =
      "Residents: " + RESIDENTS.map((r) => r.name + " (" + r.role + ")").join(" · ");
    const rule = $("rule");
    const update = () => {
      $("rule-count").textContent = rule.value.length + " / " + rule.maxLength;
    };
    rule.addEventListener("input", update);
    update();
    renderBoard();
    renderChips();
    $("enact").addEventListener("click", enact);
    $("sample").addEventListener("click", () => reset(true));
    $("restart").addEventListener("click", () => reset(false));
    $("again").addEventListener("click", () => {
      reset(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
      $("rule").focus();
    });
    $("copy").addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(logText(state.history, state.ending));
        setStatus("Island log copied.");
      } catch {
        setStatus("Copy was blocked by the browser. Select the log text manually instead.");
      }
    });
  });
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    MODEL, DAYS, RESIDENTS, METERS, START, EXAMPLE_RULES, SAMPLE_DAYS,
    clampMeter, clampDelta, applyDeltas, dayMessages, parseDay,
    endingFor, friendlyError, logText, callModel,
  };
}
