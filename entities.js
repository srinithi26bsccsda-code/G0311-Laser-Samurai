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
