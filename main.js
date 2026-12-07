import { Game } from "./game.js";

const canvas = document.querySelector("#game");
const loadStatus = document.querySelector("#load-status");

if (!(canvas instanceof HTMLCanvasElement)) {
  throw new Error("Laser Samurai could not find its game canvas.");
}

new Game(canvas).start();
loadStatus?.remove();
