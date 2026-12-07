import { Blocker, Entity, Particle, Projectile } from "./entities.js";
import { LEVELS } from "./levels.js";

const WIDTH = 960;
const HEIGHT = 540;
function phaseOpening(level, bossPhase) {
  const phase = level.bossPhases && level.bossPhases[bossPhase - 1];
  return phase && phase.openingMs ? phase.openingMs : level.openingMs;
}

const GameState = Object.freeze({
  TITLE: "TITLE",
  PLAYING: "PLAYING",
  PAUSED: "PAUSED",
  LEVEL_CLEAR: "LEVEL_CLEAR",
  GAME_OVER: "GAME_OVER",
  VICTORY: "VICTORY",
});

class Input {
  constructor(canvas) {
    this.keysDown = new Set();
    this.keysPressed = new Set();
    this.mouseDown = false;
    this.mousePressed = false;
    this.blockDown = false;
    this.blockPressed = false;
    this.blockPointers = new Set();
    window.addEventListener("keydown", (event) => {
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code)) {
        event.preventDefault();
      }
      if (!this.keysDown.has(event.code)) this.keysPressed.add(event.code);
      this.keysDown.add(event.code);
    });
    window.addEventListener("keyup", (event) => this.keysDown.delete(event.code));
    canvas.addEventListener("pointerdown", (event) => {
      const touchBlock = event.pointerType === "touch" && event.offsetX >= canvas.clientWidth / 2;
      if (event.button === 2 || touchBlock) {
        this.blockDown = true;
        this.blockPressed = true;
        this.blockPointers.add(event.pointerId);
      } else {
        this.mouseDown = true;
        this.mousePressed = true;
      }
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener("pointerup", (event) => {
      if (this.blockPointers.has(event.pointerId) || event.button === 2) {
        this.blockPointers.delete(event.pointerId);
        this.blockDown = this.blockPointers.size > 0;
      }
      else this.mouseDown = false;
    });
    canvas.addEventListener("pointercancel", (event) => {
      this.blockPointers.delete(event.pointerId);
      this.blockDown = this.blockPointers.size > 0;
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

class SoundSynth {
  constructor() {
    this.context = null;
  }

  play(kind) {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    if (!this.context) this.context = new Audio();
    if (this.context.state === "suspended") this.context.resume();
    const now = this.context.currentTime;
    const settings = {
      laser: [170, 0.13, "sawtooth"],
      parry: [740, 0.22, "triangle"],
      slash: [310, 0.16, "sawtooth"],
      hit: [120, 0.2, "square"],
    }[kind];
    if (!settings) return;
    const [frequency, duration, type] = settings;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(45, frequency * 0.42), now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.12, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(gain);
    gain.connect(this.context.destination);
    oscillator.start(now);
    oscillator.stop(now + duration);
  }
}

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    if (!this.ctx) throw new Error("This browser does not support the canvas game.");
    this.input = new Input(canvas);
    this.resizeCanvas();
    window.addEventListener("resize", () => this.resizeCanvas());
    this.saveData = this.loadSaveData();
    this.selectedLevel = this.saveData.unlockedLevel;
    this.state = GameState.TITLE;
    this.debug = false;
    this.elapsed = 0;
    this.lastTime = 0;
    this.frameDt = 0;
    this.levelIndex = 0;
    this.waveIndex = 0;
    this.score = 0;
    this.combo = 0;
    this.parries = 0;
    this.shotsFired = 0;
    this.player = new Entity(235, 305, 46, 96, "#35e7f2");
    this.player.health = 3;
    this.player.stamina = 100;
    this.player.state = "IDLE";
    this.player.stateTime = 0;
    this.player.attackCooldown = 0;
    this.player.parryWindow = 0;
    this.player.invulnerability = 0;
    this.player.lane = "mid";
    this.enemy = new Entity(680, 305, 46, 96, "#ff4f8b");
    this.enemy.health = 2;
    this.enemy.maxHealth = 2;
    this.enemy.armor = 0;
    this.enemy.maxArmor = 0;
    this.enemy.bossPhase = 0;
    this.enemy.armorRegenTime = 0;
    this.enemy.feintCooldown = 0;
    this.enemy.volleyIndex = 0;
    this.enemy.state = "IDLE";
    this.enemy.stateTime = 0;
    this.projectiles = [];
    this.projectilePool = [];
    this.blockers = [];
    this.particles = [];
    this.sound = new SoundSynth();
    this.hitStop = 0;
    this.shake = 0;
    this.tutorialText = "[HOLD BLOCK] catch the incoming bolt";
    this.tutorialAlpha = 1;
    this.loop = this.loop.bind(this);
  }

  start() {
    requestAnimationFrame(this.loop);
  }

  resizeCanvas() {
    const ratio = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    this.canvas.width = WIDTH * ratio;
    this.canvas.height = HEIGHT * ratio;
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  loadSaveData() {
    const empty = { unlockedLevel: 0, highScores: Array(LEVELS.length).fill(0) };
    try {
      const raw = window.localStorage.getItem("laserSamuraiSaveV1");
      if (!raw) return empty;
      const saved = JSON.parse(raw);
      if (!saved || !Number.isInteger(saved.unlockedLevel) || !Array.isArray(saved.highScores)) return empty;
      return {
        unlockedLevel: Math.max(0, Math.min(LEVELS.length - 1, saved.unlockedLevel)),
        highScores: LEVELS.map((_, index) => Number.isFinite(saved.highScores[index]) ? saved.highScores[index] : 0),
      };
    } catch (error) {
      console.warn("Could not read the Laser Samurai save data.", error);
      return empty;
    }
  }

  saveProgress() {
    try {
      window.localStorage.setItem("laserSamuraiSaveV1", JSON.stringify(this.saveData));
    } catch (error) {
      console.warn("Could not save Laser Samurai progress.", error);
    }
  }

  spawnProjectile(x, y, vx, vy = 0, owner = "enemy", lane = "mid") {
    const projectile = this.projectilePool.pop();
    this.projectiles.push(
      projectile
        ? projectile.reset(x, y, vx, vy, owner, lane)
        : new Projectile(x, y, vx, vy, owner, lane),
    );
  }

  clearProjectiles() {
    this.projectilePool.push(...this.projectiles);
    this.projectiles.length = 0;
  }

  loop(timestamp) {
    const dt = this.lastTime ? Math.min((timestamp - this.lastTime) / 1000, 0.05) : 0;
    this.frameDt = dt;
    this.lastTime = timestamp;
    this.elapsed += dt;
    if (this.hitStop > 0) this.hitStop = Math.max(0, this.hitStop - dt);
    else this.update(dt);
    this.shake = Math.max(0, this.shake - dt * 2.5);
    for (const particle of this.particles) particle.update(dt);
    this.particles = this.particles.filter((particle) => particle.life > 0);
    this.tutorialAlpha = Math.max(0, this.tutorialAlpha - dt * 0.04);
    this.render();
    this.input.endFrame();
    requestAnimationFrame(this.loop);
  }

  update(dt) {
    if (this.input.pressed("Backquote")) this.debug = !this.debug;
    if (this.state === GameState.TITLE) {
      if (this.input.pressed("ArrowUp", "KeyW")) {
        this.selectedLevel = Math.max(0, this.selectedLevel - 1);
      }
      if (this.input.pressed("ArrowDown", "KeyS")) {
        this.selectedLevel = Math.min(this.saveData.unlockedLevel, this.selectedLevel + 1);
      }
      if (this.input.pressed("Space", "Enter") || this.input.mousePressed) {
        this.beginLevel(this.selectedLevel);
        this.sound.play("parry");
        this.tutorialAlpha = 1;
      }
    }
    if (this.state === GameState.PAUSED) {
      if (this.input.pressed("Escape", "Enter", "Space")) this.state = GameState.PLAYING;
      return;
    }
    if (this.state === GameState.PLAYING && this.input.pressed("Escape")) {
      this.state = GameState.PAUSED;
      return;
    }
    if (this.state === GameState.LEVEL_CLEAR && this.input.pressed("Space", "Enter")) {
      if (this.levelIndex + 1 < LEVELS.length) this.beginLevel(this.levelIndex + 1);
      else this.state = GameState.VICTORY;
      return;
    }
    if (this.state === GameState.VICTORY && this.input.pressed("Space", "Enter")) {
      this.state = GameState.TITLE;
      return;
    }
    if (this.state !== GameState.PLAYING) {
      if (this.state === GameState.GAME_OVER && this.input.pressed("Space", "Enter")) {
        this.resetGame();
        this.state = GameState.TITLE;
      }
      return;
    }

    this.updatePlayer(dt);
    this.updateEnemy(dt);
    for (const blocker of this.blockers) blocker.update(dt);
    this.updateProjectiles(dt);
  }

  beginLevel(index) {
    this.levelIndex = index;
    this.waveIndex = 0;
    const level = LEVELS[this.levelIndex];
    this.enemy.health = 2;
    this.enemy.maxHealth = 2;
    this.enemy.maxArmor = level.armorLayers || 0;
    this.enemy.armor = this.enemy.maxArmor;
    this.enemy.bossPhase = 0;
    this.enemy.armorRegenTime = 0;
    this.enemy.feintCooldown = 0;
    this.enemy.volleyIndex = 0;
    this.enemy.state = "IDLE";
    this.enemy.stateTime = 0;
    this.player.health = Math.max(1, this.player.health);
    this.player.state = "IDLE";
    this.player.stateTime = 0;
    this.player.attackCooldown = 0;
    this.player.lane = "mid";
    this.player.y = 305;
    this.clearProjectiles();
    this.parries = 0;
    this.shotsFired = 0;
    this.enemy.maxHealth = level.bossHealth || 2;
    this.enemy.health = this.enemy.maxHealth;
    this.blockers = [];
    if (level.blocker) {
      if (level.splitBarrier) {
        this.blockers.push(new Blocker(548, 328, 18, 68, "y", 40, 2.2));
        this.blockers.push(new Blocker(620, 365, 18, 68, "y", 40, 2.8));
      } else {
        this.blockers.push(new Blocker(575, 344, 24, 84, "y", 48, 2.2));
      }
    }
    this.state = GameState.PLAYING;
  }

  laneOffset(lane) {
    if (lane === "high") return -26;
    if (lane === "low") return 26;
    return 0;
  }

  laneY(lane) {
    return 354 + this.laneOffset(lane);
  }

  updatePlayer(dt) {
    const player = this.player;
    player.stateTime += dt;
    player.attackCooldown = Math.max(0, player.attackCooldown - dt);
    player.invulnerability = Math.max(0, player.invulnerability - dt);
    const blockHeld = this.input.down("ShiftLeft", "ShiftRight", "KeyD") || this.input.blockDown;
    const blockPressed = this.input.pressed("ShiftLeft", "ShiftRight", "KeyD") || this.input.blockPressed;
    player.lane = this.input.down("ArrowUp", "KeyW")
      ? "high"
      : this.input.down("ArrowDown", "KeyS")
        ? "low"
        : "mid";
    player.y = 305 + this.laneOffset(player.lane);

    if (blockPressed && player.state !== "HIT_STUN") {
      player.state = "PARRY_WINDOW";
      player.stateTime = 0;
      player.parryWindow = 0.14;
    } else if (player.state === "PARRY_WINDOW" && player.stateTime >= 0.14) {
      player.state = blockHeld ? "BLOCKING" : "IDLE";
    } else if (blockHeld && player.state !== "HIT_STUN" && player.state !== "SLASHING") {
      if (player.state !== "BLOCKING" && player.state !== "PARRY_WINDOW") player.stateTime = 0;
      player.state = player.state === "PARRY_WINDOW" ? player.state : "BLOCKING";
    } else if (!blockHeld && player.state === "BLOCKING") {
      player.state = "IDLE";
    }

    if (this.input.pressed("Space") || this.input.mousePressed) {
      if (player.attackCooldown <= 0 && !["HIT_STUN", "PARRY_WINDOW"].includes(player.state)) {
        player.state = "SLASHING";
        player.stateTime = 0;
        player.attackCooldown = 0.64;
        this.sound.play("slash");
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
    enemy.feintCooldown = Math.max(0, enemy.feintCooldown - dt);
    const level = LEVELS[this.levelIndex];
    if (level.bossPhases) {
      const phaseIndex = level.bossPhases.reduce(
        (last, phase, index) => (enemy.health <= phase.healthAtOrBelow ? index : last),
        -1,
      );
      enemy.bossPhase = phaseIndex < 0 ? 0 : phaseIndex + 1;
    }
    if (level.armorRegenMs && enemy.armor < enemy.maxArmor) {
      enemy.armorRegenTime += dt;
      if (enemy.armorRegenTime >= level.armorRegenMs / 1000) {
        enemy.armor += 1;
        enemy.armorRegenTime = 0;
        this.burst(enemy.x + 18, enemy.y + 52, "#b28cff", 8);
      }
    }
    if (enemy.state === "IDLE" && enemy.stateTime >= Math.max(0.35, (level.shotIntervalMs / 1000) - 0.8)) {
      enemy.state = "TELEGRAPH";
      enemy.stateTime = 0;
    } else if (enemy.state === "TELEGRAPH" && enemy.stateTime >= 0.8) {
      if (level.feint && enemy.feintCooldown <= 0 && Math.random() < 0.2) {
        enemy.state = "FEINT";
        enemy.stateTime = 0;
        enemy.feintCooldown = 4;
        return;
      }
      enemy.state = "FIRING";
      enemy.stateTime = 0;
      this.sound.play("laser");
      const phase = level.bossPhases && level.bossPhases[enemy.bossPhase - 1];
      const shots = phase ? phase.shotsPerVolley : level.shotsPerVolley;
      const lanes = level.shotLanes || ["mid"];
      this.shotsFired += shots;
      for (let i = 0; i < shots; i += 1) {
        const lane = lanes[(enemy.volleyIndex + i) % lanes.length];
        this.spawnProjectile(enemy.x - 12, this.laneY(lane), -340, 0, "enemy", lane);
      }
      enemy.volleyIndex += shots;
    } else if (enemy.state === "FIRING" && enemy.stateTime >= 0.16) {
      enemy.state = "VULNERABLE_OPENING";
      enemy.stateTime = 0;
    } else if (
      enemy.state === "VULNERABLE_OPENING" &&
      enemy.stateTime >= (phaseOpening(level, enemy.bossPhase) / 1000)
    ) {
      enemy.state = "IDLE";
      enemy.stateTime = 0;
    } else if (enemy.state === "FEINT" && enemy.stateTime >= 0.32) {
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
      if (this.blockers.some((blocker) => projectile.intersects(blocker))) {
        projectile.active = false;
        this.burst(projectile.x, projectile.y, "#aaa5ff", 5);
        continue;
      }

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
            this.parries += 1;
            this.enemy.state = "STAGGERED";
            this.enemy.stateTime = 0;
            this.hitStop = 0.05;
            this.shake = 0.2;
            this.burst(this.player.x + 98, this.player.y + 61, "#9fffff", 12);
            this.sound.play("parry");
            this.tutorialText = "[STRIKE NOW!] enemy staggered";
            this.tutorialAlpha = 1;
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
          this.burst(this.player.x + 25, this.player.y + 58, "#ff557f", 9);
          this.sound.play("hit");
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
    const activeProjectiles = [];
    for (const projectile of this.projectiles) {
      if (projectile.active) activeProjectiles.push(projectile);
      else this.projectilePool.push(projectile);
    }
    this.projectiles = activeProjectiles;

    if (this.player.state === "SLASHING" && this.player.stateTime >= 0.12 && this.player.stateTime < 0.2) {
      const slash = new Entity(this.player.x + 260, this.player.y + 42, 210, 45);
      if (this.blockers.some((blocker) => slash.intersects(blocker))) {
        this.burst(575, slash.y + 20, "#aaa5ff", 5);
        this.player.stateTime = 0.21;
      } else if (slash.intersects(this.enemy)) {
        const opening = ["VULNERABLE_OPENING", "STAGGERED"].includes(this.enemy.state);
        this.damageEnemy(false);
        if (!opening && LEVELS[this.levelIndex].counterSlash) {
          this.spawnProjectile(this.enemy.x - 12, this.laneY(this.player.lane), -520);
          this.burst(this.enemy.x, this.enemy.y + 54, "#ff557f", 8);
        }
        this.player.stateTime = 0.21;
      }
    }
  }

  damageEnemy(reflected) {
    if (this.enemy.armor > 0) {
      if (!reflected) return;
      this.enemy.armor -= 1;
      this.enemy.state = this.enemy.armor === 0 ? "VULNERABLE_OPENING" : "STAGGERED";
      this.enemy.stateTime = 0;
      this.score += 250;
      this.burst(this.enemy.x + 18, this.enemy.y + 52, "#b28cff", 18);
      this.hitStop = 0.06;
      this.shake = 0.35;
      this.sound.play("parry");
      this.tutorialText = this.enemy.armor === 0 ? "ARMOR SHATTERED — STRIKE!" : "ARMOR DAMAGED — PARRY AGAIN";
      this.tutorialAlpha = 1;
      return;
    }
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
    this.hitStop = 0.055;
    this.shake = 0.3;
    this.burst(this.enemy.x + 18, this.enemy.y + 56, "#b1ffca", 14);
    this.sound.play("hit");
    this.tutorialAlpha = 0;
    if (this.enemy.health <= 0) {
      const level = LEVELS[this.levelIndex];
      if (this.waveIndex + 1 < level.waves) {
        this.waveIndex += 1;
        this.enemy.health = 2;
        this.enemy.maxHealth = 2;
        this.enemy.armor = this.enemy.maxArmor;
        this.enemy.state = "IDLE";
        this.enemy.stateTime = 0;
        this.burst(this.enemy.x + 18, this.enemy.y + 56, "#ffd166", 18);
        this.tutorialText = `WAVE ${this.waveIndex + 1} INCOMING`;
        this.tutorialAlpha = 1;
        this.state = GameState.PLAYING;
      } else {
        this.state = GameState.LEVEL_CLEAR;
        this.recordLevelClear();
      }
    }
  }

  burst(x, y, color, count) {
    for (let i = 0; i < count; i += 1) {
      const angle = (Math.PI * 2 * i) / count;
      const speed = 35 + Math.random() * 120;
      this.particles.push(
        new Particle(x, y, color, Math.cos(angle) * speed, Math.sin(angle) * speed, 0.25 + Math.random() * 0.25),
      );
    }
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
    this.clearProjectiles();
    this.waveIndex = 0;
    this.blockers = [];
  }

  recordLevelClear() {
    this.saveData.highScores[this.levelIndex] = Math.max(
      this.saveData.highScores[this.levelIndex],
      this.score,
    );
    this.saveData.unlockedLevel = Math.max(
      this.saveData.unlockedLevel,
      Math.min(LEVELS.length - 1, this.levelIndex + 1),
    );
    this.selectedLevel = Math.min(this.levelIndex + 1, this.saveData.unlockedLevel);
    this.saveProgress();
  }

  rank() {
    const accuracy = this.shotsFired === 0 ? 0 : this.parries / this.shotsFired;
    if (accuracy >= 0.8) return "S";
    if (accuracy >= 0.55) return "A";
    if (accuracy >= 0.3) return "B";
    return "C";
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
    const gridOffsetX = (this.elapsed * 16) % 64;
    for (let x = gridOffsetX - 64; x < WIDTH; x += 64) {
      ctx.strokeStyle = "rgba(66, 202, 255, 0.12)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(480, 285);
      ctx.lineTo(x, HEIGHT);
      ctx.stroke();
    }
    const gridOffsetY = (this.elapsed * 10) % 28;
    for (let y = 316 + gridOffsetY; y < HEIGHT; y += 28) {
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
    else if (entity.state === "FEINT") accent = "#ff8c56";
    else if (entity.state === "VULNERABLE_OPENING" || entity.state === "STAGGERED") accent = "#83ffb5";
    else if (entity.armor > 0) accent = "#b28cff";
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
    ctx.save();
    if (this.shake > 0) {
      ctx.translate((Math.random() - 0.5) * this.shake * 28, (Math.random() - 0.5) * this.shake * 22);
    }
    this.drawBackground();
    for (const blocker of this.blockers) blocker.draw(ctx);
    this.drawSamurai(this.player, 1, "#35e7f2");
    this.drawSamurai(this.enemy, -1, "#ff4f8b");
    for (const projectile of this.projectiles) projectile.draw(ctx);
    for (const particle of this.particles) particle.draw(ctx);
    ctx.fillStyle = "#9cb1d2";
    ctx.font = "600 12px Rajdhani, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("PLAYER", 258, 446);
    ctx.fillText(this.levelIndex === 4 ? "GRANDMASTER" : this.levelIndex === 3 ? "MIRROR SAMURAI" : "TRAINING BOT", 702, 446);

    if (this.state === GameState.TITLE) {
      this.drawTitleScreen();
    } else if (this.state === GameState.PLAYING) {
      ctx.textAlign = "left";
      ctx.fillStyle = "#c5d5ef";
      ctx.font = "600 13px Rajdhani, sans-serif";
      ctx.fillText(`${LEVELS[this.levelIndex].name.toUpperCase()} / WAVE ${this.waveIndex + 1}`, 30, 36);
      ctx.textAlign = "right";
      ctx.fillStyle = "#35e7f2";
      ctx.fillText("BLOCK  SHIFT / RIGHT CLICK", 930, 36);
      ctx.textAlign = "center";
      ctx.fillStyle = "#9cb1d2";
      ctx.fillText("SPACE / CLICK STRIKE  ·  SHIFT / RIGHT CLICK BLOCK", 480, 489);
      this.drawHud();
      if (this.tutorialAlpha > 0) {
        ctx.globalAlpha = this.tutorialAlpha;
        ctx.fillStyle = "#fff2a8";
        ctx.font = "700 14px Orbitron, sans-serif";
        ctx.fillText(this.tutorialText, 480, 72);
        ctx.globalAlpha = 1;
      }
    } else if (this.state === GameState.LEVEL_CLEAR) {
      const nextName = LEVELS[this.levelIndex + 1] ? LEVELS[this.levelIndex + 1].name : "your victory summary";
      this.drawOverlay("LEVEL CLEAR", `Press SPACE to continue to ${nextName}`);
      this.drawResultSummary();
    } else if (this.state === GameState.GAME_OVER) {
      this.drawOverlay("DOJO LOST", "Press SPACE to try again");
    } else if (this.state === GameState.PAUSED) {
      this.drawOverlay("PAUSED", "Press ESC, ENTER, or SPACE to resume");
    } else if (this.state === GameState.VICTORY) {
      this.drawOverlay("GRANDMASTER DEFEATED", "The five-level dojo is complete");
      this.drawResultSummary();
    }

    if (this.debug) {
      this.player.drawHitbox(ctx);
      this.enemy.drawHitbox(ctx);
      for (const projectile of this.projectiles) projectile.drawHitbox(ctx);
      for (const blocker of this.blockers) blocker.drawHitbox(ctx);
      ctx.fillStyle = "#fff";
      ctx.textAlign = "left";
      ctx.font = "12px monospace";
      ctx.fillText(
        `STATE ${this.state} / PLAYER ${this.player.state} ${this.player.stateTime.toFixed(2)}s / ENEMY ${this.enemy.state} ${this.enemy.stateTime.toFixed(2)}s / DT ${(this.frameDt * 1000).toFixed(1)}ms`,
        12,
        116,
      );
    }
    ctx.restore();
  }

  drawTitleScreen() {
    const ctx = this.ctx;
    ctx.fillStyle = "rgba(5, 8, 18, 0.76)";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.textAlign = "center";
    ctx.shadowColor = "#32e6f4";
    ctx.shadowBlur = 20;
    ctx.fillStyle = "#f0fbff";
    ctx.font = "700 36px Orbitron, sans-serif";
    ctx.fillText("READY YOUR BLADE", WIDTH / 2, 166);
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#9beefa";
    ctx.font = "600 16px Rajdhani, sans-serif";
    ctx.fillText("SELECT A DOJO", WIDTH / 2, 207);
    for (let index = 0; index < LEVELS.length; index += 1) {
      const unlocked = index <= this.saveData.unlockedLevel;
      const selected = index === this.selectedLevel;
      ctx.fillStyle = selected ? "#35e7f2" : unlocked ? "#d4e5ff" : "#59647b";
      ctx.font = `${selected ? "700" : "600"} 16px Rajdhani, sans-serif`;
      ctx.fillText(
        `${selected ? "›  " : "   "}${index + 1}. ${LEVELS[index].name}${unlocked ? `  /  BEST ${this.saveData.highScores[index]}` : "  /  LOCKED"}`,
        WIDTH / 2,
        244 + index * 31,
      );
    }
    ctx.fillStyle = "#9cb1d2";
    ctx.font = "600 14px Rajdhani, sans-serif";
    ctx.fillText("W / ↑  ·  S / ↓ TO SELECT     SPACE / CLICK TO START", WIDTH / 2, 421);
    ctx.fillText("SPACE STRIKE  ·  SHIFT / D / RIGHT CLICK BLOCK  ·  W/S HIGH/LOW LANES", WIDTH / 2, 448);
    ctx.fillText("PARRY THE RED BOLTS, THEN STRIKE DURING THE GREEN OPENING", WIDTH / 2, 475);
  }

  drawResultSummary() {
    const ctx = this.ctx;
    const accuracy = this.shotsFired === 0 ? 0 : Math.round((this.parries / this.shotsFired) * 100);
    ctx.textAlign = "center";
    ctx.fillStyle = "#d4e5ff";
    ctx.font = "600 18px Rajdhani, sans-serif";
    ctx.fillText(`RANK ${this.rank()}  ·  PARRY ACCURACY ${accuracy}%  ·  SCORE ${this.score}`, WIDTH / 2, 350);
  }

  drawHud() {
    const ctx = this.ctx;
    ctx.textAlign = "left";
    ctx.font = "600 12px Rajdhani, sans-serif";
    ctx.fillStyle = "#b8c8e3";
    ctx.fillText("VITALS", 30, 60);
    for (let i = 0; i < 3; i += 1) {
      ctx.fillStyle = i < this.player.health ? "#41e9f2" : "#26334b";
      ctx.beginPath();
      ctx.arc(40 + i * 18, 78, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#1c2940";
    ctx.fillRect(30, 92, 82, 5);
    ctx.fillStyle = "#78f5ff";
    ctx.fillRect(30, 92, 82 * (this.player.stamina / 100), 5);

    ctx.textAlign = "right";
    ctx.fillStyle = "#b8c8e3";
    ctx.fillText("ENEMY INTEGRITY", 930, 60);
    ctx.fillStyle = "#311b32";
    ctx.fillRect(848, 70, 82, 9);
    ctx.fillStyle = "#ff4f8b";
    ctx.fillRect(848, 70, 82 * Math.max(0, this.enemy.health / this.enemy.maxHealth), 9);
    if (this.enemy.maxArmor > 0) {
      ctx.fillStyle = "#261d3f";
      ctx.fillRect(848, 83, 82, 5);
      ctx.fillStyle = "#b28cff";
      ctx.fillRect(848, 83, 82 * (this.enemy.armor / this.enemy.maxArmor), 5);
    }

    ctx.textAlign = "center";
    ctx.fillStyle = "#d4e5ff";
    ctx.fillText(`LEVEL ${this.levelIndex + 1}  /  WAVE ${this.waveIndex + 1} OF ${LEVELS[this.levelIndex].waves}`, 480, 24);
    ctx.fillStyle = "#8ea2c3";
    ctx.fillText(`SCORE ${this.score}     COMBO x${this.combo}`, 480, 511);
    ctx.fillStyle = "#9cb1d2";
    ctx.font = "600 11px Rajdhani, sans-serif";
    ctx.fillText(`LANE ${this.player.lane.toUpperCase()}  ·  W / ↑ HIGH  ·  S / ↓ LOW`, 480, 531);
    ctx.beginPath();
    ctx.strokeStyle = "#263650";
    ctx.lineWidth = 4;
    ctx.arc(480, 468, 17, -Math.PI / 2, Math.PI * 1.5);
    ctx.stroke();
    const ready = 1 - this.player.attackCooldown / 0.64;
    ctx.beginPath();
    ctx.strokeStyle = ready >= 1 ? "#83ffb5" : "#35e7f2";
    ctx.lineWidth = 4;
    ctx.arc(480, 468, 17, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, Math.min(ready, 1)));
    ctx.stroke();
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
