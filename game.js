import { Entity, Projectile } from "./entities.js";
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
    this.levelIndex = 0;
    this.score = 0;
    this.combo = 0;
    this.player = new Entity(235, 305, 46, 96, "#35e7f2");
    this.player.health = 3;
    this.player.stamina = 100;
    this.player.state = "IDLE";
    this.player.stateTime = 0;
    this.player.attackCooldown = 0;
    this.player.parryWindow = 0;
    this.player.invulnerability = 0;
    this.enemy = new Entity(680, 305, 46, 96, "#ff4f8b");
    this.enemy.health = 2;
    this.enemy.state = "IDLE";
    this.enemy.stateTime = 0;
    this.projectiles = [];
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

  update(dt) {
    if (this.input.pressed("Backquote")) this.debug = !this.debug;
    if (this.state === GameState.TITLE && (this.input.pressed("Space", "Enter") || this.input.mousePressed)) {
      this.state = GameState.PLAYING;
    }
    if (this.state !== GameState.PLAYING) {
      if (this.state === GameState.LEVEL_CLEAR && this.input.pressed("Space", "Enter")) {
        this.state = GameState.TITLE;
      }
      if (this.state === GameState.GAME_OVER && this.input.pressed("Space", "Enter")) {
        this.resetGame();
        this.state = GameState.TITLE;
      }
      return;
    }

    this.updatePlayer(dt);
    this.updateEnemy(dt);
    this.updateProjectiles(dt);
  }

  updatePlayer(dt) {
    const player = this.player;
    player.stateTime += dt;
    player.attackCooldown = Math.max(0, player.attackCooldown - dt);
    player.invulnerability = Math.max(0, player.invulnerability - dt);
    const blockHeld = this.input.down("ShiftLeft", "ShiftRight", "KeyD") || this.input.blockDown;
    const blockPressed = this.input.pressed("ShiftLeft", "ShiftRight", "KeyD") || this.input.blockPressed;

    if (blockPressed && player.state !== "HIT_STUN") {
      player.state = "PARRY_WINDOW";
      player.stateTime = 0;
      player.parryWindow = 0.14;
    } else if (player.state === "PARRY_WINDOW" && player.stateTime >= 0.14) {
      player.state = blockHeld ? "BLOCKING" : "IDLE";
    } else if (blockHeld && player.state !== "HIT_STUN" && player.state !== "SLASHING") {
      if (player.state !== "BLOCKING" && player.state !== "PARRY_WINDOW") player.stateTime = 0;
      player.state = player.state === "PARRY_WINDOW" ? player.state : "BLOCKING";
    } else if (!blockHeld && ["BLOCKING", "PARRY_WINDOW"].includes(player.state)) {
      player.state = "IDLE";
    }

    if (this.input.pressed("Space") || this.input.mousePressed) {
      if (player.attackCooldown <= 0 && !["HIT_STUN", "PARRY_WINDOW"].includes(player.state)) {
        player.state = "SLASHING";
        player.stateTime = 0;
        player.attackCooldown = 0.64;
      }
    }

    if (player.state === "SLASHING" && player.stateTime >= 0.32) {
      player.state = "COOLDOWN";
      player.stateTime = 0;
    } else if (player.state === "COOLDOWN" && player.stateTime >= 0.18) {
      player.state = blockHeld ? "BLOCKING" : "IDLE";
      player.stateTime = 0;
    } else if (player.state === "HIT_STUN" && player.stateTime >= 0.35) {
      player.state = "IDLE";
      player.stateTime = 0;
    }
  }

  updateEnemy(dt) {
    const enemy = this.enemy;
    enemy.stateTime += dt;
    const level = LEVELS[this.levelIndex];
    if (enemy.state === "IDLE" && enemy.stateTime >= Math.max(0.35, (level.shotIntervalMs / 1000) - 0.8)) {
      enemy.state = "TELEGRAPH";
      enemy.stateTime = 0;
    } else if (enemy.state === "TELEGRAPH" && enemy.stateTime >= 0.8) {
      enemy.state = "FIRING";
      enemy.stateTime = 0;
      for (let i = 0; i < level.shotsPerVolley; i += 1) {
        this.projectiles.push(new Projectile(enemy.x - 12, enemy.y + 49 + i * 12, -340));
      }
    } else if (enemy.state === "FIRING" && enemy.stateTime >= 0.16) {
      enemy.state = "VULNERABLE_OPENING";
      enemy.stateTime = 0;
    } else if (enemy.state === "VULNERABLE_OPENING" && enemy.stateTime >= level.openingMs / 1000) {
      enemy.state = "IDLE";
      enemy.stateTime = 0;
    } else if (enemy.state === "STAGGERED" && enemy.stateTime >= 0.5) {
      enemy.state = "VULNERABLE_OPENING";
      enemy.stateTime = 0;
    }
  }

  updateProjectiles(dt) {
    for (const projectile of this.projectiles) {
      projectile.update(dt);
      if (!projectile.active) continue;

      if (projectile.owner === "enemy") {
        const guard = new Entity(this.player.x + 6, this.player.y + 38, 104, 45);
        const body = new Entity(this.player.x + 8, this.player.y + 42, 30, 48);
        if (projectile.intersects(guard) && ["BLOCKING", "PARRY_WINDOW"].includes(this.player.state)) {
          if (this.player.state === "PARRY_WINDOW" && this.player.stateTime <= 0.14) {
            projectile.owner = "player";
            projectile.vx = Math.abs(projectile.vx) * 1.5;
            projectile.color = "#8affff";
            this.player.stamina = Math.min(100, this.player.stamina + 25);
            this.score += 100;
            this.combo += 1;
            this.enemy.state = "STAGGERED";
            this.enemy.stateTime = 0;
          } else {
            projectile.active = false;
          }
        } else if (projectile.intersects(body) && this.player.invulnerability <= 0) {
          projectile.active = false;
          this.player.health -= 1;
          this.player.state = "HIT_STUN";
          this.player.stateTime = 0;
          this.player.invulnerability = 0.8;
          this.combo = 0;
          if (this.player.health <= 0) this.state = GameState.GAME_OVER;
        }
      } else {
        const enemyBody = new Entity(this.enemy.x, this.enemy.y + 15, this.enemy.width, 72);
        if (projectile.intersects(enemyBody)) {
          projectile.active = false;
          this.damageEnemy(true);
        }
      }

      if (
        projectile.owner === "enemy" &&
        this.player.state === "SLASHING" &&
        this.player.stateTime >= 0.12 &&
        this.player.stateTime < 0.2
      ) {
        const slash = new Entity(this.player.x + 260, this.player.y + 42, 210, 45);
        if (projectile.intersects(slash)) projectile.active = false;
      }
    }
    this.projectiles = this.projectiles.filter((projectile) => projectile.active);

    if (this.player.state === "SLASHING" && this.player.stateTime >= 0.12 && this.player.stateTime < 0.2) {
      const slash = new Entity(this.player.x + 260, this.player.y + 42, 210, 45);
      if (slash.intersects(this.enemy)) {
        this.damageEnemy(false);
        this.player.stateTime = 0.21;
      }
    }
  }

  damageEnemy(reflected) {
    if (this.enemy.state !== "VULNERABLE_OPENING" && this.enemy.state !== "STAGGERED") {
      if (reflected) {
        this.enemy.state = "STAGGERED";
        this.enemy.stateTime = 0;
      }
      return;
    }
    this.enemy.health -= 1;
    this.enemy.state = "STAGGERED";
    this.enemy.stateTime = 0;
    this.score += reflected ? 200 : 150;
    this.combo += 1;
    if (this.enemy.health <= 0) this.state = GameState.LEVEL_CLEAR;
  }

  resetGame() {
    this.levelIndex = 0;
    this.score = 0;
    this.combo = 0;
    this.player.health = 3;
    this.player.stamina = 100;
    this.player.state = "IDLE";
    this.player.stateTime = 0;
    this.player.attackCooldown = 0;
    this.enemy.health = 2;
    this.enemy.state = "IDLE";
    this.enemy.stateTime = 0;
    this.projectiles = [];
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
    let accent = color;
    if (entity.state === "TELEGRAPH") accent = "#ffd166";
    else if (entity.state === "VULNERABLE_OPENING" || entity.state === "STAGGERED") accent = "#83ffb5";
    ctx.save();
    ctx.shadowColor = accent;
    ctx.shadowBlur = entity.state === "BLOCKING" ? 28 : 18;
    ctx.fillStyle = accent;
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
    ctx.fillStyle = accent;
    ctx.fillRect(entity.x + 4, entity.y + 122, 18, 5);
    ctx.fillRect(entity.x + 25, entity.y + 122, 18, 5);
    if (entity.state === "BLOCKING" || entity.state === "PARRY_WINDOW") {
      ctx.strokeStyle = entity.state === "PARRY_WINDOW" ? "#fff59d" : "#51edff";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(entity.x + entity.width + 12, entity.y + 61, 31, -1.1, 1.1);
      ctx.stroke();
    }
    if (entity === this.player && entity.state === "SLASHING" && entity.stateTime >= 0.1 && entity.stateTime < 0.25) {
      ctx.strokeStyle = "#eaffff";
      ctx.lineWidth = 6;
      ctx.shadowColor = "#35e7f2";
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.moveTo(entity.x + 52, entity.y + 63);
      ctx.lineTo(entity.x + 460, entity.y + 48);
      ctx.stroke();
    }
    ctx.restore();
  }

  render() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    this.drawBackground();
    this.drawSamurai(this.player, 1, "#35e7f2");
    this.drawSamurai(this.enemy, -1, "#ff4f8b");
    for (const projectile of this.projectiles) projectile.draw(ctx);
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
      ctx.fillText("SPACE / CLICK TO STRIKE", 480, 489);
    } else if (this.state === GameState.LEVEL_CLEAR) {
      this.drawOverlay("BOT DEFEATED", "Press SPACE to return to the title");
    } else if (this.state === GameState.GAME_OVER) {
      this.drawOverlay("DOJO LOST", "Press SPACE to try again");
    }

    if (this.debug) {
      this.player.drawHitbox(ctx);
      this.enemy.drawHitbox(ctx);
      ctx.fillStyle = "#fff";
      ctx.textAlign = "left";
      ctx.font = "12px monospace";
      ctx.fillText(`STATE ${this.state} / ${this.player.state}  TIME ${this.elapsed.toFixed(2)}s`, 12, 525);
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
