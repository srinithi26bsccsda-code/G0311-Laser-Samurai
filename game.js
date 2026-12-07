import { Entity } from "./entities.js";
import { LEVELS } from "./levels.js";

const WIDTH = 960;
const HEIGHT = 540;
const GameState = Object.freeze({
  TITLE: "TITLE",
  PLAYING: "PLAYING",
  LEVEL_CLEAR: "LEVEL_CLEAR",
  GAME_OVER: "GAME_OVER",
});

class Input {
  constructor(canvas) {
    this.keysDown = new Set();
    this.keysPressed = new Set();
    this.mouseDown = false;
    this.mousePressed = false;
    this.blockDown = false;
    this.blockPressed = false;
    this.canvas = canvas;
    window.addEventListener("keydown", (event) => {
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code)) {
        event.preventDefault();
      }
      if (!this.keysDown.has(event.code)) this.keysPressed.add(event.code);
      this.keysDown.add(event.code);
    });
    window.addEventListener("keyup", (event) => this.keysDown.delete(event.code));
    canvas.addEventListener("pointerdown", (event) => {
      if (event.button === 2) {
        this.blockDown = true;
        this.blockPressed = true;
      } else {
        this.mouseDown = true;
        this.mousePressed = true;
      }
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener("pointerup", (event) => {
      if (event.button === 2) this.blockDown = false;
      else this.mouseDown = false;
    });
    canvas.addEventListener("contextmenu", (event) => event.preventDefault());
  }

  down(...codes) {
    return codes.some((code) => this.keysDown.has(code));
  }

  pressed(...codes) {
    return codes.some((code) => this.keysPressed.has(code));
  }

  endFrame() {
    this.keysPressed.clear();
    this.mousePressed = false;
    this.blockPressed = false;
  }
}

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    if (!this.ctx) throw new Error("This browser does not support the canvas game.");
    this.input = new Input(canvas);
    this.state = GameState.TITLE;
    this.debug = false;
    this.elapsed = 0;
    this.lastTime = 0;
    this.player = new Entity(235, 305, 46, 96, "#35e7f2");
    this.enemy = new Entity(680, 305, 46, 96, "#ff4f8b");
    this.loop = this.loop.bind(this);
  }

  start() {
    requestAnimationFrame(this.loop);
  }

  loop(timestamp) {
    const dt = this.lastTime ? Math.min((timestamp - this.lastTime) / 1000, 0.05) : 0;
    this.lastTime = timestamp;
    this.elapsed += dt;
    this.update(dt);
    this.render();
    this.input.endFrame();
    requestAnimationFrame(this.loop);
  }

  update() {
    if (this.input.pressed("Backquote")) this.debug = !this.debug;
    if (this.state === GameState.TITLE && (this.input.pressed("Space", "Enter") || this.input.mousePressed)) {
      this.state = GameState.PLAYING;
    }
    if (this.state === GameState.PLAYING && this.input.pressed("Escape")) this.state = GameState.TITLE;
  }

  drawBackground() {
    const ctx = this.ctx;
    const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    sky.addColorStop(0, "#0b1024");
    sky.addColorStop(0.65, "#101936");
    sky.addColorStop(1, "#161c32");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    ctx.fillStyle = "rgba(48, 219, 255, 0.08)";
    ctx.beginPath();
    ctx.arc(480, 200, 125, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(54, 222, 255, 0.18)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(480, 200, 92, 0, Math.PI * 2);
    ctx.stroke();

    for (let x = 0; x < WIDTH; x += 64) {
      ctx.strokeStyle = "rgba(66, 202, 255, 0.12)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(480, 285);
      ctx.lineTo(x, HEIGHT);
      ctx.stroke();
    }
    for (let y = 316; y < HEIGHT; y += 28) {
      const progress = (y - 285) / (HEIGHT - 285);
      ctx.strokeStyle = `rgba(66, 202, 255, ${0.08 + progress * 0.1})`;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(WIDTH, y);
      ctx.stroke();
    }

    ctx.fillStyle = "#0a1020";
    ctx.fillRect(0, 285, WIDTH, 15);
    this.drawPedestal(258, "#31def0");
    this.drawPedestal(658, "#ff4f8b");
  }

  drawPedestal(x, color) {
    const ctx = this.ctx;
    ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
    ctx.beginPath();
    ctx.ellipse(x, 421, 76, 17, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#202a44";
    ctx.fillRect(x - 64, 388, 128, 24);
    ctx.fillStyle = color;
    ctx.fillRect(x - 64, 386, 128, 3);
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    ctx.fillRect(x - 56, 393, 112, 2);
  }

  drawSamurai(entity, facing, color) {
    const ctx = this.ctx;
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = 18;
    ctx.fillStyle = color;
    ctx.fillRect(entity.x + 8, entity.y + 42, entity.width - 16, 49);
    ctx.fillRect(entity.x + 4, entity.y + 53, entity.width - 8, 24);
    ctx.beginPath();
    ctx.arc(entity.x + entity.width / 2, entity.y + 25, 22, Math.PI, 0);
    ctx.lineTo(entity.x + entity.width - 1, entity.y + 32);
    ctx.lineTo(entity.x + 1, entity.y + 32);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#10182b";
    ctx.fillRect(entity.x + (facing > 0 ? 24 : 4), entity.y + 28, 17, 4);
    ctx.fillStyle = "#f4fdff";
    ctx.fillRect(entity.x + (facing > 0 ? 29 : 6), entity.y + 29, 9, 2);
    ctx.fillStyle = "rgba(255,255,255,0.5)";
    ctx.fillRect(entity.x + 5, entity.y + 96, 12, 31);
    ctx.fillRect(entity.x + 28, entity.y + 96, 12, 31);
    ctx.fillStyle = color;
    ctx.fillRect(entity.x + 4, entity.y + 122, 18, 5);
    ctx.fillRect(entity.x + 25, entity.y + 122, 18, 5);
    ctx.restore();
  }

  render() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    this.drawBackground();
    this.drawSamurai(this.player, 1, "#35e7f2");
    this.drawSamurai(this.enemy, -1, "#ff4f8b");
    ctx.fillStyle = "#9cb1d2";
    ctx.font = "600 12px Rajdhani, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("PLAYER", 258, 446);
    ctx.fillText("TRAINING BOT", 702, 446);

    if (this.state === GameState.TITLE) {
      this.drawOverlay("READY YOUR BLADE", "Press SPACE or click to enter the dojo");
    } else if (this.state === GameState.PLAYING) {
      ctx.textAlign = "left";
      ctx.fillStyle = "#c5d5ef";
      ctx.font = "600 13px Rajdhani, sans-serif";
      ctx.fillText("DOJO TRAINING  /  WAVE 1", 30, 36);
      ctx.textAlign = "right";
      ctx.fillStyle = "#35e7f2";
      ctx.fillText("BLOCK  SHIFT / RIGHT CLICK", 930, 36);
      ctx.textAlign = "center";
      ctx.fillStyle = "#9cb1d2";
      ctx.fillText("Combat systems initializing...", 480, 489);
    }

    if (this.debug) {
      this.player.drawHitbox(ctx);
      this.enemy.drawHitbox(ctx);
      ctx.fillStyle = "#fff";
      ctx.textAlign = "left";
      ctx.font = "12px monospace";
      ctx.fillText(`STATE ${this.state}  TIME ${this.elapsed.toFixed(2)}s`, 12, 525);
    }
  }

  drawOverlay(title, subtitle) {
    const ctx = this.ctx;
    ctx.fillStyle = "rgba(5, 8, 18, 0.63)";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.textAlign = "center";
    ctx.shadowColor = "#32e6f4";
    ctx.shadowBlur = 20;
    ctx.fillStyle = "#f0fbff";
    ctx.font = "700 36px Orbitron, sans-serif";
    ctx.fillText(title, WIDTH / 2, 235);
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#9beefa";
    ctx.font = "600 18px Rajdhani, sans-serif";
    ctx.fillText(subtitle, WIDTH / 2, 274);
    ctx.fillStyle = "#8798b5";
    ctx.font = "500 14px Rajdhani, sans-serif";
    ctx.fillText(`${LEVELS.length} LEVELS  ·  PARRY  ·  STRIKE  ·  SURVIVE`, WIDTH / 2, 313);
  }
}
