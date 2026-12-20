const PEOPLE = ["Stee", "Paul", "Zoe", "Michelle", "Caroline", "Keith", "Malakai", "Josiah", "Stan", "Pete", "Connie"];
const CONFIG = window.GAME_CONFIG || {};
const el = (id) => document.getElementById(id);
const home = el("home-screen");
const screen = el("game-screen");
const content = el("game-content");
const roomCodeWrap = el("room-code-wrap");
const roomCodeLabel = el("room-code");
const phaseLabel = el("phase-label");
const joinDialog = el("join-dialog");
const setupDialog = el("setup-dialog");
const sessionKey = "christmas-survivor-session";
const profilePrefix = "christmas-survivor-profile:";
const audio = { context: null, master: null, timer: null, loop: null, track: 0, muted: false, lastTick: -1 };

function readSession() {
  try { return JSON.parse(localStorage.getItem(sessionKey) || "null"); } catch { return null; }
}
let session = readSession();
let game = null;
let pollTimer = null;
let countdownTimer = null;
let submitting = false;

function saveSession(value) {
  session = value;
  localStorage.setItem(sessionKey, JSON.stringify(value));
  if (value.role === "player") localStorage.setItem(`${profilePrefix}${value.code}:${value.name}`, JSON.stringify(value));
}
function setError(id, message) { el(id).textContent = message || ""; }
function getApiUrl() {
  if (!CONFIG.supabaseUrl || !CONFIG.supabaseAnonKey) throw new Error("The game server is not configured yet. Ask the host to finish the free Supabase setup in the README.");
  return `${CONFIG.supabaseUrl.replace(/\/$/, "")}/functions/v1/game`;
}
async function request(action, args = {}) {
  const response = await fetch(getApiUrl(), {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: CONFIG.supabaseAnonKey, Authorization: `Bearer ${CONFIG.supabaseAnonKey}` },
    body: JSON.stringify({ action, code: session?.code, token: session?.token, ...args })
  });
  let body;
  try { body = await response.json(); } catch { throw new Error("The game server returned an unreadable response."); }
  if (!response.ok) throw new Error(body.error || `The game server returned ${response.status}.`);
  if (body.game) body.game.clockOffset = Date.parse(body.serverNow) - Date.now();
  return body;
}
function h(tag, attributes = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) {
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2).toLowerCase(), value);
    else node.setAttribute(key, value);
  }
  for (const child of children) node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  return node;
}
function addSnow() {
  const layer = document.querySelector(".snow");
  for (let i = 0; i < 32; i++) {
    const flake = h("span", { class: "flake", text: ["✦", "·", "❄"][i % 3] });
    flake.style.left = `${Math.random() * 100}%`;
    flake.style.animationDuration = `${8 + Math.random() * 14}s`;
    flake.style.animationDelay = `${Math.random() * -18}s`;
    flake.style.fontSize = `${7 + Math.random() * 9}px`;
    layer.append(flake);
  }
}
function ensureAudio() {
  if (!audio.context) {
    audio.context = new AudioContext();
    audio.master = audio.context.createGain();
    audio.master.gain.value = audio.muted ? 0 : Number(el("volume-control").value) / 100 * 0.28;
    audio.master.connect(audio.context.destination);
  }
  return audio.context.resume();
}
function tone(freq, duration, type = "sine", when = 0, gain = 0.25) {
  if (!audio.context || audio.muted) return;
  const now = audio.context.currentTime + when;
  const oscillator = audio.context.createOscillator();
  const volume = audio.context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(freq, now);
  volume.gain.setValueAtTime(0.0001, now);
  volume.gain.exponentialRampToValueAtTime(gain, now + 0.012);
  volume.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  oscillator.connect(volume);
  volume.connect(audio.master);
  oscillator.start(now);
  oscillator.stop(now + duration + 0.03);
}
function stopMusic() {
  if (audio.loop) clearInterval(audio.loop);
  audio.loop = null;
  audio.lastTick = -1;
}
function startMusic(track = 0) {
  if (!audio.context || audio.muted) return;
  stopMusic();
  audio.track = track % 3;
  const patterns = [[659, 784, 988, 784, 880, 784, 659, 587], [523, 659, 784, 659, 698, 659, 587, 523], [784, 880, 988, 1175, 988, 880, 784, 659]];
  let step = 0;
  audio.loop = setInterval(() => {
    const notes = patterns[audio.track];
    tone(notes[step % notes.length], 0.18, "sine", 0, 0.16);
    tone(notes[step % notes.length] * 2, 0.12, "triangle", 0.02, 0.055);
    step++;
  }, 270);
}
function sound(name) {
  if (!audio.context || audio.muted) return;
  if (name === "buzzer") { tone(175, .48, "sawtooth", 0, .34); tone(138, .62, "square", .2, .2); }
  if (name === "correct") { tone(784, .16); tone(988, .22, "sine", .12); tone(1175, .28, "sine", .24); }
  if (name === "wrong") { tone(210, .2, "triangle", 0, .28); tone(155, .32, "triangle", .17, .24); }
  if (name === "tick") { tone(880, .055, "square", 0, .14); }
  if (name === "victory") { [523, 659, 784, 1047, 784, 1047].forEach((n, i) => tone(n, .35, "sine", i * .16, .24)); }
}
function remainingSeconds() {
  const deadline = Date.parse(game?.question?.endsAt || "");
  if (!Number.isFinite(deadline)) return 0;
  return Math.max(0, Math.ceil((deadline - (Date.now() + (game?.clockOffset || 0))) / 1000));
}
function showGame() {
  home.classList.add("hidden");
  screen.classList.remove("hidden");
  roomCodeWrap.classList.remove("hidden");
  el("switch-profile").classList.toggle("hidden", session?.role !== "player");
  roomCodeLabel.textContent = session?.code || "";
}
function leaderboard(players, includeEliminated = true) {
  const sorted = [...players].filter((p) => includeEliminated || !p.eliminated).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  const table = h("table", { class: "leaderboard" });
  const head = h("thead");
  const header = h("tr");
  ["#", "CONTESTANT", "STATUS", "POINTS"].forEach((t) => header.append(h("th", { text: t })));
  head.append(header); table.append(head);
  const body = h("tbody");
  sorted.forEach((p, i) => {
    const row = h("tr", { class: p.eliminated ? "eliminated" : "" });
    row.append(h("td", { class: "rank", text: String(i + 1).padStart(2, "0") }));
    const nameCell = h("td");
    nameCell.append(h("span", { text: p.name }));
    nameCell.append(h("small", { class: "player-subline", text: `${p.punishments?.length || 0} punishments` }));
    row.append(nameCell);
    row.append(h("td", { text: p.eliminated ? "JUDGES' TABLE" : game.status === "lobby" ? p.connected ? "IN THE LOBBY" : "WAITING" : "STILL IN IT" }));
    row.append(h("td", { class: "score", text: `${p.score} PTS` }));
    body.append(row);
  });
  table.append(body);
  return table;
}
function heading(kicker, title, detail) {
  const wrap = h("div", { class: "screen-heading" });
  wrap.append(h("div", { class: "eyebrow", text: kicker }));
  wrap.append(h("h2", { text: title }));
  if (detail) wrap.append(h("p", { text: detail }));
  return wrap;
}
function hostButton(label, action, className = "small-button") {
  return h("button", { class: className, text: label, onclick: action });
}
function renderLobby() {
  phaseLabel.textContent = "LOBBY";
  content.replaceChildren(heading("THE ROOM IS OPEN", "Gather the contestants", "Share the code. Claim your profile. Keep your dignity while you can."));
  const codeLine = h("div", { class: "lobby-code" });
  codeLine.append(document.createTextNode("GAME CODE"));
  codeLine.append(h("strong", { text: session.code }));
  codeLine.append(h("button", { class: "copy-button", text: "COPY INVITE", onclick: shareInvite }));
  content.append(codeLine);
  const card = h("div", { class: "card" });
  card.append(h("p", { class: "callout", text: `${game.players.filter((p) => p.connected).length} of 11 contestants have claimed a profile.` }));
  const grid = h("div", { class: "player-grid" });
  game.players.forEach((player) => {
    const chip = h("div", { class: `player-chip ${player.connected ? "joined" : ""}` });
    chip.append(h("span", { text: player.name }));
    chip.append(h("small", { text: player.connected ? "READY ✓" : "WAITING" }));
    grid.append(chip);
  });
  card.append(grid);
  card.append(h("p", { class: "callout", text: "Stan and Josiah can share a phone — just switch profiles between turns." }));
  content.append(card);
  if (session.role === "host") {
    const controls = h("div", { class: "lobby-actions" });
    controls.append(h("button", { class: "button button-gold", text: "START SHOW", onclick: async () => { await ensureAudio(); await doAction("start"); } }));
    content.append(controls);
  } else {
    content.append(h("div", { class: "lobby-actions" }, [h("p", { class: "callout", text: "You're in! Keep this tab open; the show will begin when the host is ready." })]));
  }
}
function renderQuestion() {
  phaseLabel.textContent = `ROUND ${game.round}`;
  const q = game.question;
  const card = h("section", { class: "card question-card" });
  const meta = h("div", { class: "question-meta" });
  meta.append(h("span", { text: `ROUND ${game.round} · ${q.category.toUpperCase()}` }));
  meta.append(h("span", { text: `QUESTION ${game.questionNumber || 1}` }));
  card.append(meta);
  const timer = h("div", { class: "countdown", id: "countdown", text: String(remainingSeconds()) });
  card.append(timer);
  card.append(h("h2", { class: "question-text", text: q.text }));
  if (["question", "final"].includes(game.status) && session.role === "player" && !game.meEliminated) {
    if (q.type === "typed") {
      const answerForm = h("form", { class: "typed-answer", onsubmit: (event) => {
        event.preventDefault();
        const answer = answerForm.querySelector("input").value.trim();
        if (answer) submitAnswer(answer);
      } });
      answerForm.append(h("input", { type: "text", maxlength: "80", placeholder: "Type your answer", "aria-label": "Your answer", autocomplete: "off", ...(game.myAnswer ? { disabled: "disabled" } : {}) }));
      answerForm.append(h("button", { class: "button button-gold", text: "LOCK IT IN", ...(game.myAnswer ? { disabled: "disabled" } : {}) }));
      card.append(answerForm);
    } else {
      const choices = h("div", { class: "answer-list" });
      q.choices.forEach((choice, index) => {
        choices.append(h("button", { class: "answer-option", text: q.type === "true-false" ? choice : `${String.fromCharCode(65 + index)}  ${choice}`, ...(game.myAnswer ? { disabled: "disabled" } : {}), onclick: () => submitAnswer(choice) }));
      });
      card.append(choices);
    }
    card.append(h("p", { class: "question-status", id: "answer-status", text: game.myAnswer ? "Answer locked. Good luck, legend." : "Choose wisely. You have one shot." }));
  } else {
    card.append(h("p", { class: "question-status", text: session.role === "host" ? `${game.answeredCount || 0} / ${game.activeCount || 11} answers received. The answer stays hidden until time's up.` : game.meEliminated ? "You're at the judges' table now. Heckling is encouraged." : "Lock in your answer before the clock runs out." }));
  }
  content.replaceChildren(heading("THE CLOCK IS TICKING", "No pressure. Just everyone watching.", null), card);
  if (session.role === "host") {
    const controls = h("div", { class: "host-tools" });
    controls.append(hostButton("PAUSE / RESUME", () => doAction(game.paused ? "resume" : "pause")));
    controls.append(hostButton("SKIP QUESTION", () => doAction("skip")));
    controls.append(hostButton(`TRACK ${Number(game.countdownTrack || 0) + 1} · CHANGE`, () => doAction("set-track", { track: (Number(game.countdownTrack || 0) + 1) % 3 })));
    content.append(controls);
  }
}
function renderResults() {
  phaseLabel.textContent = game.status === "final" ? "GRAND FINAL" : `ROUND ${game.round} RESULTS`;
  const title = game.status === "final" ? "THE FINAL SHOWDOWN" : "The damage report";
  content.replaceChildren(heading("THE CLOCK HAS SPOKEN", title, game.status === "final" ? "Only one can wear the tinsel crown." : "Points are in. The judges are absolutely not impartial."));
  const card = h("div", { class: "card" });
  if (game.revealedQuestion) {
    card.append(h("p", { class: "callout", text: `Correct answer: ${game.revealedQuestion.answer}` }));
  }
  card.append(leaderboard(game.players));
  if (game.lastPunishment) {
    card.append(h("p", { class: "callout", text: `PUNISHMENT: ${game.lastPunishment.name} — ${game.lastPunishment.text}` }));
  }
  if (session.role === "host" && game.revealed && game.submissions?.length) {
    const submissions = h("div", { class: "submission-list" });
    submissions.append(h("h3", { text: "LOCKED ANSWERS" }));
    game.submissions.forEach((submission) => {
      submissions.append(h("p", { class: "callout", text: `${submission.name}: ${submission.answer || "No answer"}${submission.correct === undefined ? "" : submission.correct ? " ✓" : " ✕"}` }));
    });
    card.append(submissions);
  }
  content.append(card);
  if (session.role === "host") {
    const controls = h("div", { class: "host-tools" });
    controls.append(hostButton("REVEAL ANSWERS", () => doAction("reveal")));
    if (game.round === 10) {
      controls.append(hostButton(game.tie ? "RESOLVE TIE" : "CROWN THE WINNER", () => doAction(game.tie ? "resolve-tie" : "finish"), "button button-gold"));
    } else {
      controls.append(hostButton(game.tie ? "RESOLVE TIE" : "ELIMINATE LOWEST", () => doAction(game.tie ? "resolve-tie" : "eliminate")));
      controls.append(hostButton("NEXT ROUND", () => doAction("next-round"), "button button-gold"));
    }
    controls.append(hostButton("PAUSE / RESUME", () => doAction(game.paused ? "resume" : "pause")));
    content.append(controls);
  }
}
function renderChampion() {
  phaseLabel.textContent = "CHAMPION";
  const winner = game.players.find((p) => p.winner);
  const block = h("div", { class: "champion" });
  const confetti = h("div", { class: "celebration", "aria-hidden": "true" });
  for (let i = 0; i < 34; i++) {
    const piece = h("span", { text: ["✦", "◆", "●"][i % 3] });
    piece.style.left = `${Math.random() * 100}%`;
    piece.style.animationDelay = `${Math.random() * -4}s`;
    piece.style.animationDuration = `${2.8 + Math.random() * 2.7}s`;
    confetti.append(piece);
  }
  block.append(confetti);
  block.append(h("div", { class: "champion-trophy", text: "🏆" }));
  block.append(h("div", { class: "eyebrow", text: "SCOTT • BURNS • QUINLAN" }));
  block.append(h("h2", { text: "CHRISTMAS SURVIVOR CHAMPION" }));
  block.append(h("div", { class: "champion-name", text: winner?.name || "??? " }));
  block.append(h("p", { class: "tagline", text: "CHAMPION. LEGEND. PROBABLY STILL GROUNDED." }));
  content.replaceChildren(block);
  sound("victory");
  if (session.role === "host") content.append(h("div", { class: "host-tools" }, [hostButton("START A NEW GAME", () => doAction("reset"), "button button-gold")]));
}
function render() {
  if (!game) return;
  showGame();
  roomCodeLabel.textContent = session.code;
  audio.track = Number(game.countdownTrack || 0);
  stopMusic();
  clearInterval(countdownTimer);
  if (game.status === "lobby") renderLobby();
  else if (game.question && ["question", "final"].includes(game.status)) renderQuestion();
  else if (game.status === "results" || game.status === "final" || game.status === "eliminated") renderResults();
  else if (game.status === "finished") renderChampion();
  if (["question", "final"].includes(game.status) && game.question && !game.paused) startQuestionAudio();
  else if (game.paused) content.prepend(h("p", { class: "callout", text: "⏸ SHOW PAUSED BY THE HOST" }));
}
function startQuestionAudio() {
  startMusic(audio.track);
  clearInterval(countdownTimer);
  countdownTimer = setInterval(() => {
    const remaining = remainingSeconds();
    const node = el("countdown");
    if (node) {
      node.textContent = String(remaining);
      node.classList.toggle("urgent", remaining <= 5 && remaining > 0);
    }
    if (remaining <= 5 && remaining > 0 && audio.lastTick !== remaining) { sound("tick"); audio.lastTick = remaining; }
    if (remaining <= 0) {
      clearInterval(countdownTimer);
      stopMusic();
      sound("buzzer");
      if (session.role === "host") refresh();
    }
  }, 160);
}
async function submitAnswer(answer) {
  if (submitting) return;
  submitting = true;
  document.querySelectorAll(".answer-option, .typed-answer input, .typed-answer button").forEach((button) => { button.disabled = true; });
  const status = el("answer-status");
  if (status) status.textContent = "Answer locked. Let's hope it's not the embarrassing one.";
  try {
    const result = await request("answer", { answer });
    if (result.correct) sound("correct"); else sound("wrong");
    game = result.game;
    render();
  } catch (error) {
    submitting = false;
    if (status) status.textContent = error.message;
    document.querySelectorAll(".answer-option, .typed-answer input, .typed-answer button").forEach((button) => { button.disabled = false; });
  }
}
async function doAction(action, args = {}) {
  try {
    await ensureAudio();
    const result = await request(action, args);
    game = result.game;
    if (result.message) window.alert(result.message);
    render();
  } catch (error) { window.alert(error.message); }
}
async function refresh() {
  if (!session) return;
  try {
    const result = await request("snapshot");
    const priorStatus = game?.status;
    const priorPaused = game?.paused;
    const priorQuestion = game?.question?.text;
      const priorTrack = game?.countdownTrack;
    game = result.game;
    submitting = Boolean(game.myAnswer);
      if (priorStatus !== game.status || priorPaused !== game.paused || priorQuestion !== game.question?.text || priorTrack !== game.countdownTrack) render();
    else if (["question", "final"].includes(game.status)) {
      const current = el("countdown");
      if (current) current.textContent = String(remainingSeconds());
      const status = el("answer-status");
      if (status && game.myAnswer) status.textContent = "Answer locked. Good luck, legend.";
    } else render();
  } catch (error) {
    if (/token|session|not found|expired/i.test(error.message)) {
      clearInterval(pollTimer);
      localStorage.removeItem(sessionKey);
      session = null;
      localStorage.removeItem(sessionKey);
      window.alert("Your saved session couldn't reconnect. Rejoin using the game code and your profile.");
      location.reload();
    }
  }
}
async function shareInvite() {
  const url = `${location.origin}${location.pathname}?code=${encodeURIComponent(session.code)}`;
  try {
    if (navigator.share) await navigator.share({ title: "Christmas Survivor", text: `Join the Christmas Survivor game. Code: ${session.code}`, url });
    else { await navigator.clipboard.writeText(`${url}\nGame code: ${session.code}`); window.alert("Invite link and code copied!"); }
  } catch (error) { if (error.name !== "AbortError") window.alert("Could not share the invite on this device."); }
}
function setupJoinOptions() {
  const picker = el("join-name");
  picker.replaceChildren(h("option", { value: "", text: "Select your profile" }));
  PEOPLE.forEach((name) => picker.append(h("option", { value: name, text: name })));
}

el("host-button").addEventListener("click", () => { setError("setup-error", ""); setupDialog.showModal(); });
el("join-button").addEventListener("click", () => {
  setError("join-error", "");
  const code = new URLSearchParams(location.search).get("code");
  if (code) el("join-code").value = code.toUpperCase();
  joinDialog.showModal();
});
el("create-game").addEventListener("click", async (event) => {
  event.preventDefault();
  const button = event.currentTarget;
  button.disabled = true;
  try {
    await ensureAudio();
    const result = await request("create", { hostName: el("host-name").value.trim() || "Host" });
    saveSession({ code: result.code, token: result.token, role: "host" });
    game = result.game;
    setupDialog.close();
    render();
    pollTimer = setInterval(refresh, 1800);
    history.replaceState(null, "", `?code=${result.code}`);
  } catch (error) { setError("setup-error", error.message); }
  finally { button.disabled = false; }
});
el("join-submit").addEventListener("click", async (event) => {
  event.preventDefault();
  const button = event.currentTarget;
  button.disabled = true;
  try {
    await ensureAudio();
    const code = el("join-code").value.trim().toUpperCase();
    const name = el("join-name").value;
    if (!/^[A-Z0-9]{4,8}$/.test(code)) throw new Error("Enter the 4–8 character game code.");
    if (!PEOPLE.includes(name)) throw new Error("Pick your contestant profile first.");
    const savedProfile = JSON.parse(localStorage.getItem(`${profilePrefix}${code}:${name}`) || "null");
    const result = await request("join", { code, name, ...(savedProfile ? { token: savedProfile.token } : {}) });
    saveSession({ code, token: result.token, role: "player", name });
    game = result.game;
    joinDialog.close();
    render();
    pollTimer = setInterval(refresh, 1800);
    history.replaceState(null, "", `?code=${code}`);
  } catch (error) { setError("join-error", error.message); }
  finally { button.disabled = false; }
});
el("switch-profile").addEventListener("click", () => {
  clearInterval(pollTimer);
  clearInterval(countdownTimer);
  stopMusic();
  session = null;
  game = null;
  screen.classList.add("hidden");
  home.classList.remove("hidden");
  el("join-code").value = new URLSearchParams(location.search).get("code") || roomCodeLabel.textContent;
  setError("join-error", "");
  joinDialog.showModal();
});
el("sound-toggle").addEventListener("click", async () => {
  audio.muted = !audio.muted;
  el("sound-toggle").innerHTML = `${audio.muted ? "♫̸" : "♫"} <span>Sound ${audio.muted ? "off" : "on"}</span>`;
  if (!audio.muted) {
    await ensureAudio();
    audio.master.gain.setTargetAtTime(Number(el("volume-control").value) / 100 * 0.28, audio.context.currentTime, .03);
    if (game?.status === "question" && !game.paused) startMusic(audio.track);
  }
  else { stopMusic(); }
});
el("volume-control").addEventListener("input", (event) => {
  const volume = Number(event.currentTarget.value) / 100;
  if (audio.context && audio.master && !audio.muted) audio.master.gain.setTargetAtTime(volume * 0.28, audio.context.currentTime, .03);
});
window.addEventListener("online", refresh);
window.addEventListener("storage", (event) => { if (event.key === sessionKey) session = readSession(); });
setupJoinOptions();
addSnow();

if (session?.code && session?.token) {
  refresh().then(() => { pollTimer = setInterval(refresh, 1800); });
} else if (new URLSearchParams(location.search).has("code")) {
  el("join-code").value = new URLSearchParams(location.search).get("code").toUpperCase();
  joinDialog.showModal();
}
