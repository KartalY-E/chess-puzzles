const fs = require("fs");
const vm = require("vm");
const context = { console };
vm.createContext(context);
vm.runInContext(fs.readFileSync("chess.min.js", "utf8"), context);
const Chess = context.Chess;
if (typeof Chess !== "function") {
  throw new Error("Chess global missing");
}

const sample = {
  fen: "8/6p1/3k4/1pp2PbP/4K3/1P2N3/8/8 b - - 1 1",
  solution: ["g5e3", "e4e3", "d6e5", "f5f6", "e5f6"],
};

const chess = new Chess(sample.fen);
for (const uci of sample.solution) {
  const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || "q" });
  if (!move) throw new Error("illegal solution move " + uci);
}
if (!chess.in_checkmate() && chess.moves().length === 0) {
  throw new Error("expected a finished line");
}

function inBand(rating, elo) {
  return Math.abs(rating - elo) <= 75;
}
if (!inBand(1374, 1400) || inBand(1600, 1400)) {
  throw new Error("rating band check failed");
}

const player = new Chess(sample.fen);
player.move({ from: "g5", to: "e3" });
const orientation = player.turn() === "b" ? "black" : "white";
if (orientation !== "white") throw new Error("player should be white after setup");

console.log("logic ok");
