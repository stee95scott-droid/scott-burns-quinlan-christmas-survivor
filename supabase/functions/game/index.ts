import { createClient } from "npm:@supabase/supabase-js@2";
import { punishments, questions } from "./questions.ts";
import type { Question } from "./questions.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const names = ["Stee", "Paul", "Zoe", "Michelle", "Caroline", "Keith", "Malakai", "Josiah", "Stan", "Pete", "Connie"];
const roundCategories: Record<number, string[]> = {
  1: ["Christmas Trivia"],
  2: ["General Knowledge"],
  3: ["Christmas Films", "Christmas Music"],
  4: ["Geography", "General Knowledge"],
  5: ["History", "Science", "Sport"],
  6: ["Riddles and brain teasers", "Food and drink", "Animals and nature"],
  7: ["Music", "Celebrity trivia", "1980s nostalgia", "1990s nostalgia", "2000s nostalgia"],
  8: ["Difficult General Knowledge"],
  9: ["Impossible Questions", "Family-friendly trick questions"],
  10: ["Impossible Questions", "Difficult General Knowledge"],
};
const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

type Player = {
  id: string;
  name: string;
  tokenHash: string | null;
  connected: boolean;
  score: number;
  eliminated: boolean;
  winner?: boolean;
  punishments: string[];
};
type State = {
  hostTokenHash: string;
  players: Player[];
  status: "lobby" | "question" | "results" | "eliminated" | "final" | "finished";
  round: number;
  questionId?: string;
  question?: { category: string; text: string; choices: string[]; type: string };
  endsAt?: number;
  paused?: boolean;
  pausedAt?: number;
  revealed?: boolean;
  answers?: Record<string, { answer: string; correct: boolean; submittedAt: number }>;
  usedQuestionIds: string[];
  countdownTrack: number;
  tieCandidates?: string[];
  suddenDeath?: boolean;
  finalReady?: boolean;
  lastPunishment?: { name: string; text: string };
};
const now = () => Date.now();
const hash = async (value: string) => {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
};
const token = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
};
const roomCode = () => {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return [...bytes].map((byte) => alphabet[byte % alphabet.length]).join("");
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const fail = (message: string, status = 400) => json({ error: message }, status);
const matchAnswer = (actual: string, expected: string) =>
  actual.trim().normalize("NFKC").toLocaleLowerCase() === expected.trim().normalize("NFKC").toLocaleLowerCase();
const pickPunishment = (round: number) => {
  const tierLimit = Math.min(10, Math.max(1, round));
  const eligible = punishments.filter((item) => item.tier <= tierLimit);
  return eligible[Math.floor(Math.random() * eligible.length)].text;
};

function publicState(state: State, keyHash: string, host: boolean) {
  const players = state.players.map(({ tokenHash: _token, ...player }) => player);
  const output: Record<string, unknown> = {
    status: state.status,
    round: state.round,
    countdownTrack: state.countdownTrack || 0,
    players,
    paused: Boolean(state.paused),
    tie: state.tieCandidates || null,
    tiePending: Boolean(state.tieCandidates?.length && state.status === "results"),
    activeCount: players.filter((player) => !player.eliminated).length,
    question: state.question && state.questionId ? { ...state.question, endsAt: new Date(state.endsAt || 0).toISOString() } : undefined,
    questionNumber: state.usedQuestionIds.length,
    finalReady: Boolean(state.finalReady),
    lastPunishment: state.lastPunishment,
  };
  if (state.revealed && state.questionId) {
    const question = questions.find((item) => item.id === state.questionId);
    if (question) output.revealedQuestion = { answer: question.answer };
  }
  if (host) {
    output.answeredCount = Object.keys(state.answers || {}).length;
    output.submissions = Object.entries(state.answers || {}).map(([hashKey, answer]) => ({
      name: state.players.find((player) => player.tokenHash === hashKey)?.name || "Unknown",
      answer: state.revealed ? answer.answer : undefined,
      correct: state.revealed ? answer.correct : undefined,
    }));
  } else {
    const me = state.players.find((player) => player.tokenHash === keyHash);
    output.meEliminated = Boolean(me?.eliminated);
    output.myAnswer = state.answers?.[keyHash] || null;
  }
  return output;
}

function randomQuestion(state: State, round: number): Question | undefined {
  const categories = roundCategories[round] || roundCategories[10];
  const options = questions.filter((question) =>
    categories.includes(question.category) && !state.usedQuestionIds.includes(question.id)
  );
  if (!options.length) return undefined;
  const minDifficulty = round === 1 ? 1 : Math.max(1, round - 2);
  const maxDifficulty = round === 10 ? 10 : Math.min(10, round + 2);
  const inRange = options.filter((question) => question.difficulty >= minDifficulty && question.difficulty <= maxDifficulty);
  const eligible = inRange.length ? inRange : options;
  return eligible[Math.floor(Math.random() * eligible.length)];
}

function setQuestion(state: State, round: number, final = false) {
  const question = randomQuestion(state, round);
  if (!question) return "There are no unused questions for this round in the bundled question bank.";
  state.status = final ? "final" : "question";
  state.round = round;
  state.questionId = question.id;
  state.question = {
    category: question.category,
    text: question.prompt,
    choices: [...question.choices].sort(() => Math.random() - 0.5),
    type: question.type || "multiple-choice",
  };
  state.endsAt = now() + 10_000;
  state.paused = false;
  state.revealed = false;
  state.answers = {};
  state.usedQuestionIds.push(question.id);
  state.tieCandidates = undefined;
  state.suddenDeath = false;
  return null;
}

async function updateState(code: string, state: State, revision: number) {
  const { data, error } = await db.from("games").update({
    state,
    revision: revision + 1,
    updated_at: new Date().toISOString(),
  }).eq("code", code).eq("revision", revision).select("revision").maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (request.method !== "POST") return fail("Use POST for game actions.", 405);
  if (!supabaseUrl || !serviceKey) return fail("The game server is not configured.", 503);
  let input: Record<string, unknown>;
  try { input = await request.json(); } catch { return fail("Send a valid JSON request."); }
  const action = String(input.action || "");

  if (action === "create") {
    const hostToken = token();
    const state: State = {
      hostTokenHash: await hash(hostToken),
      players: names.map((name) => ({
        id: crypto.randomUUID(), name, tokenHash: null, connected: false,
        score: 0, eliminated: false, punishments: [],
      })),
      status: "lobby",
      round: 0,
      countdownTrack: 0,
      usedQuestionIds: [],
    };
    for (let attempt = 0; attempt < 4; attempt++) {
      const code = roomCode();
      const { error } = await db.from("games").insert({ code, state, revision: 0 });
      if (!error) return json({ code, token: hostToken, game: publicState(state, state.hostTokenHash, true), serverNow: new Date().toISOString() });
      if (error.code !== "23505") return fail(`Could not create the lobby: ${error.message}`, 500);
    }
    return fail("Could not reserve a unique game code. Try creating the lobby again.", 503);
  }

  const code = String(input.code || "").toUpperCase();
  const rawToken = String(input.token || "");
  if (!/^[A-Z0-9]{6}$/.test(code)) return fail("Enter a valid six-character game code.");
  if (!rawToken && action !== "join") return fail("This request is missing a session token.", 401);
  const keyHash = rawToken ? await hash(rawToken) : "";

  for (let attempt = 0; attempt < 5; attempt++) {
    const { data: row, error } = await db.from("games").select("state, revision").eq("code", code).maybeSingle();
    if (error) return fail("Could not read the game state.", 503);
    if (!row) return fail("That game code does not exist.");
    const state = row.state as State;
    const host = state.hostTokenHash === keyHash;
    let player = state.players.find((person) => person.tokenHash === keyHash);
    if (action !== "join" && !host && !player) return fail("Your saved session was not found. Rejoin using your profile.", 401);
    let changed = false;
    let joinToken: string | undefined;
    let correct: boolean | undefined;
    let responseError: string | undefined;

    if (action === "join") {
      if (state.status !== "lobby") responseError = "The show has already started.";
      else if (!names.includes(String(input.name || ""))) responseError = "Choose one of the registered contestant profiles.";
      else {
        player = state.players.find((person) => person.name === input.name);
        if (player?.tokenHash && player.tokenHash !== keyHash) responseError = "That profile is already claimed. Reconnect using the device where it was first joined.";
        else {
          joinToken = player?.tokenHash === keyHash ? String(input.token) : token();
          player!.tokenHash = player?.tokenHash === keyHash ? player.tokenHash : await hash(joinToken);
          player!.connected = true;
          changed = true;
        }
      }
    } else if (action === "snapshot") {
      if (["question", "final"].includes(state.status) && !state.paused && now() >= (state.endsAt || 0)) {
        state.status = "results";
        state.endsAt = undefined;
        for (const missed of state.players.filter((person) =>
          person.tokenHash && !person.eliminated && !state.answers?.[person.tokenHash]
        )) {
          const text = pickPunishment(state.round);
          missed.punishments.push(text);
          state.lastPunishment = { name: missed.name, text };
        }
        changed = true;
      }
    } else if (action === "start") {
      const joined = state.players.filter((person) => person.tokenHash).length;
      if (!host) responseError = "Only the host can start the show.";
      else if (state.status !== "lobby") responseError = "The show has already started.";
      else if (joined !== 11) responseError = `All 11 contestants must claim a profile first (${joined}/11 joined).`;
      else {
        responseError = setQuestion(state, 1) || undefined;
        changed = !responseError;
      }
    } else if (action === "answer") {
      if (host || !player) responseError = "Join a contestant profile to answer.";
      else if (player.eliminated) responseError = "The judges' table is for commentary, not answers.";
      else if (state.status !== "question" && state.status !== "final") responseError = "Answers are locked right now.";
      else if (state.paused) responseError = "The show is paused.";
      else if (now() >= (state.endsAt || 0)) responseError = "Time is up. Your answer is locked.";
      else if (state.answers?.[keyHash]) responseError = "Your answer is already locked.";
      else {
        const question = questions.find((item) => item.id === state.questionId);
        if (!question) responseError = "This question is no longer available.";
        else {
          const answer = String(input.answer || "").slice(0, 250);
          correct = matchAnswer(answer, question.answer);
          state.answers ||= {};
          state.answers[keyHash] = { answer, correct, submittedAt: now() };
          if (state.suddenDeath) {
            // Sudden death is decided by correctness and server-recorded submission time.
          } else if (correct) player.score += 1;
          else {
            const text = pickPunishment(state.round);
            player.punishments.push(text);
            state.lastPunishment = { name: player.name, text };
          }
          changed = true;
        }
      }
    } else if (action === "pause" || action === "resume") {
      if (!host) responseError = "Only the host can control the show.";
      else if (!["question", "final"].includes(state.status)) responseError = "There is no active question to pause.";
      else if (action === "pause" && !state.paused) {
        state.paused = true;
        state.pausedAt = now();
        changed = true;
      } else if (action === "resume" && state.paused) {
        state.endsAt = (state.endsAt || now()) + (now() - (state.pausedAt || now()));
        state.paused = false;
        state.pausedAt = undefined;
        changed = true;
      }
    } else if (action === "set-track") {
      if (!host) responseError = "Only the host can select the countdown track.";
      else if (![0, 1, 2].includes(Number(input.track))) responseError = "Choose one of the available countdown tracks.";
      else {
        state.countdownTrack = Number(input.track);
        changed = true;
      }
    } else if (action === "skip" || action === "reveal") {
      if (!host) responseError = "Only the host can control the show.";
      else if (action === "skip" && !["question", "final"].includes(state.status)) responseError = "There is no active question to skip.";
      else if (action === "reveal" && state.status !== "results") responseError = "Answers can only be revealed after the timer ends.";
      else if (action === "skip") {
        for (const missed of state.players.filter((person) => person.tokenHash && !person.eliminated && !state.answers?.[person.tokenHash])) {
          const text = pickPunishment(state.round);
          missed.punishments.push(text);
          state.lastPunishment = { name: missed.name, text };
        }
        state.status = "results";
        state.endsAt = undefined;
        changed = true;
      } else {
        state.revealed = true;
        changed = true;
      }
    } else if (action === "eliminate") {
      if (!host) responseError = "Only the host can control eliminations.";
      else if (state.status !== "results") responseError = "Finish the active question first.";
      else {
        const contenders = state.players.filter((person) => !person.eliminated && (!state.tieCandidates || state.tieCandidates.includes(person.name)));
        const lowest = Math.min(...contenders.map((person) => person.score));
        const tied = contenders.filter((person) => person.score === lowest);
        if (tied.length > 1) {
          if (state.suddenDeath && state.tieCandidates?.length) {
            const successful = tied
              .filter((person) => person.tokenHash && state.answers?.[person.tokenHash]?.correct)
              .sort((a, b) => (state.answers?.[a.tokenHash!]?.submittedAt || Infinity) - (state.answers?.[b.tokenHash!]?.submittedAt || Infinity));
            if (successful.length) {
              const loser = tied.find((person) => person.id !== successful[0].id)!;
              loser.eliminated = true;
              state.status = "eliminated";
              state.tieCandidates = undefined;
              state.suddenDeath = false;
              state.endsAt = undefined;
              changed = true;
            } else {
              responseError = startSuddenDeath(state, tied.map((person) => person.name)) || undefined;
              changed = !responseError;
            }
          } else {
            responseError = startSuddenDeath(state, tied.map((person) => person.name)) || undefined;
            changed = !responseError;
          }
        } else {
          tied[0].eliminated = true;
          state.status = "eliminated";
          state.tieCandidates = undefined;
          state.suddenDeath = false;
          changed = true;
        }
        if (changed) state.finalReady = state.players.filter((person) => !person.eliminated).length === 2;
      }
    } else if (action === "resolve-tie") {
      if (!host) responseError = "Only the host can control eliminations.";
      else if (state.status !== "results" || !state.suddenDeath) responseError = "There is no sudden-death result to resolve.";
      else {
        const tied = state.players.filter((person) => state.tieCandidates?.includes(person.name) && !person.eliminated);
        const successful = tied.filter((person) => person.tokenHash && state.answers?.[person.tokenHash]?.correct)
          .sort((a, b) => state.answers![a.tokenHash!]!.submittedAt - state.answers![b.tokenHash!]!.submittedAt);
        if (successful.length) {
          tied.filter((person) => person.id !== successful[0].id).forEach((person) => { person.eliminated = true; });
          state.status = "eliminated";
          state.tieCandidates = undefined;
          state.suddenDeath = false;
          state.finalReady = state.players.filter((person) => !person.eliminated).length === 2;
          changed = true;
        } else {
          responseError = startSuddenDeath(state, tied.map((person) => person.name)) || undefined;
          changed = !responseError;
        }
      }
    } else if (action === "next-round") {
      if (!host) responseError = "Only the host can control rounds.";
      else if (!["eliminated", "results"].includes(state.status)) responseError = "Finish the current round first.";
      else {
        const remaining = state.players.filter((person) => !person.eliminated).length;
        if (remaining <= 2 && state.round < 10) responseError = setQuestion(state, 10, true) || undefined;
        else responseError = setQuestion(state, Math.min(9, state.round + 1)) || undefined;
        changed = !responseError;
      }
    } else if (action === "finish") {
      if (!host) responseError = "Only the host can crown the winner.";
      else if (state.status !== "results") responseError = "The final question must be complete.";
      else {
        const finalists = state.players.filter((person) => !person.eliminated);
        const high = Math.max(...finalists.map((person) => person.score));
        const leaders = finalists.filter((person) => person.score === high);
        if (leaders.length === 1) {
          leaders[0].winner = true;
          state.status = "finished";
          changed = true;
        } else if (state.suddenDeath) {
          const correctLeaders = leaders
            .filter((person) => person.tokenHash && state.answers?.[person.tokenHash]?.correct)
            .sort((a, b) => state.answers![a.tokenHash!]!.submittedAt - state.answers![b.tokenHash!]!.submittedAt);
          if (correctLeaders.length) {
            correctLeaders[0].winner = true;
            state.status = "finished";
            changed = true;
          } else {
            responseError = startSuddenDeath(state, leaders.map((person) => person.name)) || undefined;
            changed = !responseError;
          }
        } else {
          responseError = startSuddenDeath(state, leaders.map((person) => person.name)) || undefined;
          changed = !responseError;
        }
      }
    } else if (action === "reset") {
      if (!host) responseError = "Only the host can restart the game.";
      else {
        state.players.forEach((person) => { person.score = 0; person.eliminated = false; person.winner = false; person.punishments = []; });
        state.status = "lobby";
        state.round = 0;
        state.usedQuestionIds = [];
        state.answers = {};
        state.question = undefined;
        state.questionId = undefined;
        state.endsAt = undefined;
        state.revealed = false;
        state.lastPunishment = undefined;
        state.finalReady = false;
        changed = true;
      }
    } else {
      responseError = "Unknown game action.";
    }
    if (responseError) return fail(responseError);
    if (changed) {
      const saved = await updateState(code, state, row.revision);
      if (!saved) continue;
    }
    return json({
      token: joinToken,
      correct,
      game: publicState(state, player?.tokenHash || keyHash, host),
      serverNow: new Date().toISOString(),
    });
  }
  return fail("The room changed while processing your action. Please try again.", 409);
});

function startSuddenDeath(state: State, candidates: string[]) {
  const eligible = questions.filter((question) =>
    question.difficulty >= 8 && !state.usedQuestionIds.includes(question.id)
  );
  if (!eligible.length) return "The sudden-death question bank is exhausted.";
  state.tieCandidates = candidates;
  state.suddenDeath = true;
  const question = eligible[Math.floor(Math.random() * eligible.length)];
  state.status = "question";
  state.questionId = question.id;
  state.question = {
    category: "SUDDEN DEATH · " + question.category,
    text: question.prompt,
    choices: [...question.choices].sort(() => Math.random() - .5),
    type: question.type || "multiple-choice",
  };
  state.endsAt = now() + 10_000;
  state.paused = false;
  state.revealed = false;
  state.answers = {};
  state.usedQuestionIds.push(question.id);
  return null;
}
