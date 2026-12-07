export class Entity {
  constructor(x, y, width, height, color = "#ffffff") {
    this.x = x;
    this.y = y;
    this.width = width;
    this.height = height;
    this.color = color;
    this.active = true;
  }

  get bounds() {
    return {
      left: this.x,
      top: this.y,
      right: this.x + this.width,
      bottom: this.y + this.height,
    };
  }

  intersects(other) {
    const a = this.bounds;
    const b = other.bounds;
    return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  }

  draw(ctx) {
    ctx.fillStyle = this.color;
    ctx.fillRect(this.x, this.y, this.width, this.height);
  }

  drawHitbox(ctx) {
    const { left, top, right, bottom } = this.bounds;
    ctx.save();
    ctx.strokeStyle = "#ff4f91";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(left, top, right - left, bottom - top);
    ctx.restore();
  }
}

export class Projectile extends Entity {
  constructor(x, y, vx, vy = 0, owner = "enemy", lane = "mid") {
    super(x, y, 22, 6, owner === "player" ? "#8affff" : "#ff648f");
    this.reset(x, y, vx, vy, owner, lane);
  }

  reset(x, y, vx, vy = 0, owner = "enemy", lane = "mid") {
    this.x = x;
    this.y = y;
    this.vx = vx;
    this.vy = vy;
    this.owner = owner;
    this.lane = lane;
    this.active = true;
    this.color = owner === "player" ? "#8affff" : "#ff648f";
    return this;
  }

  update(dt) {
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    if (this.x < -40 || this.x > 1000 || this.y < 240 || this.y > 460) this.active = false;
  }

  draw(ctx) {
    ctx.save();
    ctx.shadowColor = this.color;
    ctx.shadowBlur = 14;
    ctx.fillStyle = this.color;
    ctx.fillRect(this.x, this.y, this.width, this.height);
    ctx.restore();
  }
}

export class Particle {
  constructor(x, y, color, vx, vy, life = 0.35, size = 3) {
    this.x = x;
    this.y = y;
    this.color = color;
    this.vx = vx;
    this.vy = vy;
    this.life = life;
    this.maxLife = life;
    this.size = size;
  }

  update(dt) {
    this.life -= dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.vy += 70 * dt;
  }

  draw(ctx) {
    ctx.globalAlpha = Math.max(0, this.life / this.maxLife);
    ctx.fillStyle = this.color;
    ctx.fillRect(this.x, this.y, this.size, this.size);
    ctx.globalAlpha = 1;
  }
}

export class Blocker extends Entity {
  constructor(x, y, width, height, axis = "y", amplitude = 65, period = 2.4) {
    super(x, y, width, height, "#7b72ff");
    this.originX = x;
    this.originY = y;
    this.axis = axis;
    this.amplitude = amplitude;
    this.period = period;
    this.phase = 0;
  }

  update(dt) {
    this.phase += dt;
    const offset = Math.sin((this.phase / this.period) * Math.PI * 2) * this.amplitude;
    if (this.axis === "x") this.x = this.originX + offset;
    else this.y = this.originY + offset;
  }

  draw(ctx) {
    ctx.save();
    ctx.shadowColor = this.color;
    ctx.shadowBlur = 18;
    ctx.fillStyle = "rgba(123, 114, 255, 0.3)";
    ctx.fillRect(this.x, this.y, this.width, this.height);
    ctx.strokeStyle = "#aaa5ff";
    ctx.lineWidth = 3;
    ctx.strokeRect(this.x, this.y, this.width, this.height);
    ctx.restore();
  }
}
