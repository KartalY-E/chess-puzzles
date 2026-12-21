const THEMES = [
  { id: "mix", label: "Mix" },
  { id: "mateIn1", label: "Mate in 1" },
  { id: "mateIn2", label: "Mate in 2" },
  { id: "fork", label: "Fork" },
  { id: "pin", label: "Pin" },
  { id: "skewer", label: "Skewer" },
  { id: "discoveredAttack", label: "Discovered attack" },
  { id: "sacrifice", label: "Sacrifice" },
  { id: "endgame", label: "Endgame" },
  { id: "opening", label: "Opening" },
];

const PIECE = "https://cdn.jsdelivr.net/gh/lichess-org/lila@master/public/piece/cburnett/";
const FILES = "abcdefgh";

const saved = JSON.parse(localStorage.getItem("elo-puzzles") || "{}");
const state = {
  elo: saved.elo || 1400,
  theme: saved.theme || "mix",
  streak: saved.streak || 0,
  solved: saved.solved || 0,
  chess: null,
  solution: [],
  ply: 0,
  orientation: "white",
  selected: null,
  last: [],
  locked: false,
  done: false,
  failed: false,
  puzzle: null,
  hintSquare: null,
};

const boardEl = document.getElementById("board");
const eloInput = document.getElementById("elo");
const eloReadout = document.getElementById("elo-readout");
const promptEl = document.getElementById("prompt");
const bannerEl = document.getElementById("banner");
const themesEl = document.getElementById("themes");

function persist() {
  localStorage.setItem("elo-puzzles", JSON.stringify({
    elo: state.elo,
    theme: state.theme,
    streak: state.streak,
    solved: state.solved,
  }));
}

function difficultyFor(elo) {
  if (elo < 1100) return "easiest";
  if (elo < 1300) return "easier";
  if (elo < 1700) return "normal";
  if (elo < 2000) return "harder";
  return "hardest";
}

function pieceSrc(code) {
  const color = code === code.toUpperCase() ? "w" : "b";
  return `${PIECE}${color}${code.toUpperCase()}.svg`;
}

function setBanner(text, kind) {
  if (!text) {
    bannerEl.hidden = true;
    bannerEl.textContent = "";
    bannerEl.className = "banner";
    return;
  }
  bannerEl.hidden = false;
  bannerEl.textContent = text;
  bannerEl.className = `banner ${kind || ""}`;
}

function updateStats(rating) {
  document.getElementById("streak").textContent = state.streak;
  document.getElementById("solved").textContent = state.solved;
  document.getElementById("seen-rating").textContent = rating || "—";
}

function renderThemes() {
  themesEl.innerHTML = "";
  for (const theme of THEMES) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = theme.label;
    button.className = theme.id === state.theme ? "on" : "";
    button.addEventListener("click", () => {
      state.theme = theme.id;
      persist();
      renderThemes();
      loadPuzzle();
    });
    themesEl.appendChild(button);
  }
}

function squareName(file, rank) {
  return FILES[file] + rank;
}

function visualCell(square) {
  const file = FILES.indexOf(square[0]);
  const rank = Number(square[1]);
  const playerIsBlack = state.orientation === "black";
  return {
    x: playerIsBlack ? 7 - file : file,
    y: playerIsBlack ? rank - 1 : 8 - rank,
  };
}

function placePiece(img, square, instant) {
  const cell = visualCell(square);
  const size = boardEl.getBoundingClientRect().width / 8 || 0;
  img.style.width = `${size}px`;
  img.style.height = `${size}px`;
  img.style.left = `${cell.x * size}px`;
  img.style.top = `${cell.y * size}px`;
  img.classList.toggle("instant", instant);
}

function setTurn(extra) {
  const label = document.getElementById("turn-label");
  const disc = document.getElementById("turn-disc");
  if (!state.chess) {
    label.textContent = "Waiting";
    return;
  }
  const white = state.chess.turn() === "w";
  const name = white ? "White" : "Black";
  const yours = state.chess.turn() === state.orientation[0];
  disc.className = `disc ${white ? "white" : "black"}`;
  if (state.done) label.textContent = extra || "Puzzle over";
  else if (state.locked) label.textContent = `${name} to move`;
  else label.textContent = yours ? `${name} to move · you` : `${name} to move`;
}

function render(slide) {
  const chess = state.chess;
  boardEl.innerHTML = "";
  const playerIsBlack = state.orientation === "black";
  const ranks = playerIsBlack ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1];
  const files = playerIsBlack ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const legal = state.selected
    ? chess.moves({ square: state.selected, verbose: true })
    : [];
  const targets = new Map(legal.map((move) => [move.to, move]));
  const turn = chess.turn();
  const inCheck = chess.in_check();
  const pieces = document.createElement("div");
  pieces.className = "pieces";

  for (const rank of ranks) {
    for (const file of files) {
      const name = squareName(file, rank);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "sq " + ((file + rank) % 2 === 0 ? "dark" : "light");
      button.dataset.square = name;
      button.setAttribute("role", "gridcell");
      button.setAttribute("aria-label", name);
      if (state.last.includes(name)) button.classList.add("last");
      if (state.selected === name || state.hintSquare === name) button.classList.add("selected");
      const piece = chess.get(name);
      if (piece && inCheck && piece.type === "k" && piece.color === turn) button.classList.add("check");
      if (file === (playerIsBlack ? 7 : 0)) {
        const rankLabel = document.createElement("span");
        rankLabel.className = "coord rank";
        rankLabel.textContent = rank;
        button.appendChild(rankLabel);
      }
      if (rank === (playerIsBlack ? 8 : 1)) {
        const fileLabel = document.createElement("span");
        fileLabel.className = "coord file";
        fileLabel.textContent = FILES[file];
        button.appendChild(fileLabel);
      }
      if (piece) {
        const img = document.createElement("img");
        img.className = "piece";
        img.alt = `${piece.color === "w" ? "White" : "Black"} ${piece.type}`;
        img.dataset.from = name;
        img.src = pieceSrc(piece.color === "w" ? piece.type.toUpperCase() : piece.type);
        const from = slide && name === slide.to ? slide.from : name;
        placePiece(img, from, true);
        if (from !== name) img.dataset.slide = name;
        pieces.appendChild(img);
      }
      if (targets.has(name)) {
        const mark = document.createElement("span");
        mark.className = chess.get(name) ? "cap" : "dot";
        button.appendChild(mark);
      }
      button.addEventListener("click", () => onSquare(name));
      boardEl.appendChild(button);
    }
  }
  boardEl.appendChild(pieces);
  const moving = pieces.querySelector("[data-slide]");
  if (moving) {
    requestAnimationFrame(() => {
      moving.classList.remove("instant");
      placePiece(moving, moving.dataset.slide, false);
    });
  }
  setTurn();
}

function expectedUci() {
  return state.solution[state.ply] || "";
}

function uciOf(move) {
  return move.from + move.to + (move.promotion || "");
}

function playUci(uci) {
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  const move = state.chess.move({
    from,
    to,
    promotion: uci[4] || "q",
  });
  if (!move) return null;
  state.last = [move.from, move.to];
  state.ply += 1;
  state.selected = null;
  state.hintSquare = null;
  return { from: move.from, to: move.to };
}

function finish(success) {
  state.done = true;
  state.locked = true;
  if (success) {
    state.streak += 1;
    state.solved += 1;
    setBanner("Solved", "good");
    promptEl.textContent = `Solved · rated ${state.puzzle.rating}`;
    setTurn("Solved");
  } else {
    state.streak = 0;
    state.failed = true;
    setBanner("Not the move", "bad");
  }
  persist();
  updateStats(state.puzzle.rating);
  render();
}

function replyIfNeeded() {
  if (state.ply >= state.solution.length) {
    finish(true);
    return;
  }
  // Even plies are the opponent's replies. Odd plies are the player's moves.
  if (state.ply % 2 !== 0) return;
  state.locked = true;
  const reply = state.solution[state.ply];
  setTurn();
  setTimeout(() => {
    const slide = playUci(reply);
    state.locked = state.ply >= state.solution.length;
    if (state.ply >= state.solution.length) finish(true);
    else {
      promptEl.textContent = "Your move.";
      render(slide);
    }
  }, 460);
}

function tryMove(from, to) {
  const legal = state.chess.moves({ square: from, verbose: true });
  const chosen = legal.find((move) => move.to === to);
  if (!chosen) return false;
  const played = uciOf({ ...chosen, promotion: chosen.promotion || (chosen.flags.includes("p") ? "q" : "") });
  const expected = expectedUci();
  const normalized = expected.length === 4 && played.startsWith(expected) ? expected : played;
  if (normalized !== expected && played !== expected) {
    state.streak = 0;
    persist();
    updateStats(state.puzzle.rating);
    setBanner("Not the move", "bad");
    boardEl.classList.remove("shake");
    void boardEl.offsetWidth;
    boardEl.classList.add("shake");
    state.selected = null;
    render();
    return true;
  }
  const slide = playUci(expected);
  setBanner("");
  render(slide);
  replyIfNeeded();
  return true;
}

function onSquare(square) {
  if (state.suppressClick || !state.chess || state.locked || state.done) return;
  const piece = state.chess.get(square);
  const player = state.orientation[0];
  if (state.selected && tryMove(state.selected, square)) return;
  if (piece && piece.color === player) {
    state.selected = square;
    state.hintSquare = null;
    render();
    return;
  }
  state.selected = null;
  render();
}

function squareAt(clientX, clientY) {
  const rect = boardEl.getBoundingClientRect();
  const size = rect.width / 8;
  const x = Math.floor((clientX - rect.left) / size);
  const y = Math.floor((clientY - rect.top) / size);
  if (x < 0 || x > 7 || y < 0 || y > 7) return null;
  if (state.orientation === "black") return FILES[7 - x] + (y + 1);
  return FILES[x] + (8 - y);
}

let drag = null;

function beginDrag(event, square) {
  state.selected = square;
  state.hintSquare = null;
  render();
  const origin = [...boardEl.querySelectorAll(".piece")].find((img) => img.dataset.from === square);
  const piece = state.chess.get(square);
  const ghost = document.createElement("img");
  ghost.className = "drag-ghost";
  ghost.src = pieceSrc(piece.color === "w" ? piece.type.toUpperCase() : piece.type);
  ghost.alt = "";
  const size = boardEl.getBoundingClientRect().width / 8;
  ghost.style.width = `${size}px`;
  ghost.style.height = `${size}px`;
  document.body.appendChild(ghost);
  if (origin) origin.classList.add("lifted");
  drag = { from: square, ghost, moved: false, x: event.clientX, y: event.clientY };
  moveGhost(event);
  window.addEventListener("pointermove", onDragMove);
  window.addEventListener("pointerup", endDrag);
}

function moveGhost(event) {
  drag.ghost.style.left = `${event.clientX}px`;
  drag.ghost.style.top = `${event.clientY}px`;
}

function onDragMove(event) {
  if (!drag) return;
  if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 6) drag.moved = true;
  moveGhost(event);
  const square = squareAt(event.clientX, event.clientY);
  boardEl.querySelectorAll(".sq").forEach((cell) => {
    cell.classList.toggle("drop", drag.moved && cell.dataset.square === square);
  });
}

function endDrag(event) {
  if (!drag) return;
  window.removeEventListener("pointermove", onDragMove);
  window.removeEventListener("pointerup", endDrag);
  const { from, ghost, moved } = drag;
  drag = null;
  ghost.remove();
  const target = squareAt(event.clientX, event.clientY);
  const legal = state.chess && state.chess.moves({ square: from, verbose: true }).some((move) => move.to === target);
  if (moved) {
    state.suppressClick = true;
    setTimeout(() => { state.suppressClick = false; }, 0);
    if (legal) tryMove(from, target);
    else render();
  }
}

boardEl.addEventListener("pointerdown", (event) => {
  if (event.button !== 0 || !state.chess || state.locked || state.done || drag) return;
  const square = squareAt(event.clientX, event.clientY);
  const piece = square && state.chess.get(square);
  if (!piece || piece.color !== state.orientation[0]) return;
  event.preventDefault();
  beginDrag(event, square);
});

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// A puzzle is only shown when the whole line is legal and, after the
// opponent's setup move, the player to move still has a legal move.
// This filters out the rare feed entries that arrive already checkmated
// or stalemated, which would otherwise be impossible to play.
function playablePuzzle(data) {
  const puzzle = data && data.puzzle;
  if (!puzzle || !Array.isArray(puzzle.solution) || puzzle.solution.length < 2) return false;
  const chess = new Chess(puzzle.fen);
  for (let i = 0; i < puzzle.solution.length; i += 1) {
    const uci = puzzle.solution[i];
    const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || "q" });
    if (!move) return false;
    if (i === 0 && chess.moves().length === 0) return false;
  }
  return true;
}

async function fetchPuzzle(params) {
  for (let retry = 0; retry < 4; retry += 1) {
    const response = await fetch(`https://lichess.org/api/puzzle/next?${params}`);
    if (response.status === 429) {
      await sleep(1200 * (retry + 1));
      continue;
    }
    if (!response.ok) throw new Error("Lichess puzzle feed is unavailable.");
    return response.json();
  }
  throw new Error("Lichess puzzle feed is busy. Try Next again in a moment.");
}

async function fetchMatching(elo, theme) {
  const band = 75;
  let closest = null;
  let closestPlayable = null;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const params = new URLSearchParams({ difficulty: difficultyFor(elo) });
    if (theme !== "mix") params.set("angle", theme);
    let data;
    try {
      data = await fetchPuzzle(params);
    } catch (error) {
      await sleep(2000);
      continue;
    }
    const rating = data.puzzle.rating;
    const distance = Math.abs(rating - elo);
    if (!closest || distance < Math.abs(closest.puzzle.rating - elo)) closest = data;
    if (playablePuzzle(data)) {
      if (!closestPlayable || distance < Math.abs(closestPlayable.puzzle.rating - elo)) closestPlayable = data;
      if (distance <= band) return data;
    }
  }
  return closestPlayable || closest;
}

async function loadPuzzle() {
  state.locked = true;
  state.done = false;
  state.failed = false;
  state.selected = null;
  state.hintSquare = null;
  setBanner("Finding a puzzle…");
  promptEl.textContent = `Looking near ${state.elo}…`;
  try {
    const data = await fetchMatching(state.elo, state.theme);
    state.puzzle = data.puzzle;
    state.solution = data.puzzle.solution.slice();
    state.ply = 0;
    state.chess = new Chess(data.puzzle.fen);
    const setup = playUci(state.solution[0]);
    if (!setup || state.chess.moves().length === 0) {
      loadPuzzle();
      return;
    }
    state.orientation = state.chess.turn() === "b" ? "black" : "white";
    state.setupSlide = setup;
    state.locked = false;
    updateStats(data.puzzle.rating);
    const themes = data.puzzle.themes.slice(0, 3).join(" · ");
    promptEl.textContent = `${data.puzzle.rating} · ${themes || "find the best move"}`;
    setBanner("");
    render(state.setupSlide);
  } catch (error) {
    promptEl.textContent = error.message;
    setBanner("Could not load", "bad");
  }
}

function showHint() {
  if (!state.chess || state.done) return;
  const uci = expectedUci();
  if (!uci || state.ply % 2 === 0) return;
  state.hintSquare = uci.slice(0, 2);
  state.selected = uci.slice(0, 2);
  render();
}

function showSolution() {
  if (!state.chess || state.done) return;
  state.locked = true;
  const playRest = () => {
    if (state.ply >= state.solution.length) {
      state.streak = 0;
      state.done = true;
      persist();
      updateStats(state.puzzle.rating);
      setBanner("Solution", "");
      promptEl.textContent = "Line played. Next puzzle when you are ready.";
      render();
      return;
    }
    const slide = playUci(state.solution[state.ply]);
    render(slide);
    setTimeout(playRest, 450);
  };
  playRest();
}

eloInput.value = state.elo;
eloReadout.textContent = state.elo;
eloInput.addEventListener("input", () => {
  state.elo = Number(eloInput.value);
  eloReadout.textContent = state.elo;
  document.querySelectorAll("#presets button").forEach((button) => {
    button.classList.toggle("on", Number(button.dataset.elo) === state.elo);
  });
});
eloInput.addEventListener("change", () => {
  persist();
  loadPuzzle();
});
document.getElementById("presets").addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  state.elo = Number(button.dataset.elo);
  eloInput.value = state.elo;
  eloReadout.textContent = state.elo;
  document.querySelectorAll("#presets button").forEach((item) => item.classList.toggle("on", item === button));
  persist();
  loadPuzzle();
});
document.getElementById("next").addEventListener("click", loadPuzzle);
document.getElementById("hint").addEventListener("click", showHint);
document.getElementById("solution").addEventListener("click", showSolution);

window.addEventListener("resize", () => {
  if (state.chess && !drag) render();
});

renderThemes();
updateStats();
loadPuzzle();
