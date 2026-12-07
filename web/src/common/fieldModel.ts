// Port of ui/common/FieldModel.kt: a field of a given shape, stepped by elapsed seconds.
// Nothing here touches the DOM, so the result does not depend on the screen or the frame
// rate and a whole run can be played out in a test.
import { SeededRandom } from "./seeded";

/** The shape used when none is given: a tall screen. */
export const FIELD_W = 100;
export const FIELD_H = 160;

const SUIT_SPEED = 58;
const SUIT_RADIUS = 4.2;
const SUIT_INTEGRITY = 5;

const PILOT_SPEED = 74;
const PILOT_RADIUS = 2.6;

const PRIMARY_INTERVAL = 0.14;
const PRIMARY_SPEED = 105;
const PILOT_INTERVAL = 0.3;
const PILOT_SHOT_SPEED = 120;

const SECONDARY_COOLDOWN = 6;
const SECONDARY_SPEED = 78;
const SECONDARY_DAMAGE = 4;

const CHARGE_PER_DAMAGE = 0.016;
/** On foot the meter fills far faster: eight hits is about three seconds. */
const PILOT_CHARGE_PER_DAMAGE = 0.125;

const BLAST_DAMAGE = 40;
/** How long the prompt stays up once the suit is spent. */
const EJECT_WINDOW = 1;
const FLASH = 1.1;
const STARTING_LIVES = 3;

export const HEAVIES = [
  "REINHARDT", "ROADHOG", "WINSTON", "ORISA", "SIGMA",
  "RAMATTRA", "DOOMFIST", "ZARYA", "MAUGA", "JUNKER QUEEN",
];

const mod = (a: number, n: number) => ((a % n) + n) % n;
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);
const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** Cycles through the list, so the run keeps going past the end of it. */
export function heavyFor(tier: number): string {
  return HEAVIES[mod(tier - 1, HEAVIES.length)];
}

export const Stage = { Running: "Running", Cleared: "Cleared", Finished: "Finished" } as const;
export type Stage = (typeof Stage)[keyof typeof Stage];

/** Suited, the one second in between, and on foot. */
export const Form = { Suit: "Suit", Ejecting: "Ejecting", Pilot: "Pilot" } as const;
export type Form = (typeof Form)[keyof typeof Form];

export const Trace = { Primary: "Primary", Secondary: "Secondary", Incoming: "Incoming" } as const;
export type Trace = (typeof Trace)[keyof typeof Trace];

export interface Mote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  readonly damage: number;
  readonly kind: Trace;
  readonly radius: number;
}

export interface Marker {
  x: number;
  y: number;
  vx: number;
  vy: number;
  health: number;
  readonly maxHealth: number;
  readonly radius: number;
  readonly value: number;
  readonly heavy: boolean;
  readonly label: string | null;
  fireIn: number;
  flash: number;
}

export interface Ripple {
  x: number;
  y: number;
  age: number;
  readonly radius: number;
}

export interface Controls {
  dx: number;
  dy: number;
  primary: boolean;
  secondary: boolean;
  charge: boolean;
}

export function controls(init: Partial<Controls> = {}): Controls {
  return { dx: 0, dy: 0, primary: false, secondary: false, charge: false, ...init };
}

export class FieldModel {
  private readonly random: SeededRandom;

  width: number;
  height: number;
  stage: Stage = Stage.Running;
  form: Form = Form.Suit;
  tally = 0;
  tier = 1;
  lives = STARTING_LIVES;
  integrity = SUIT_INTEGRITY;
  charge = 0;
  secondaryReady = 1;
  ejectIn = 0;
  ownX: number;
  ownY: number;
  private ownFlash = 0;

  readonly markers: Marker[] = [];
  motes: Mote[] = [];
  ripples: Ripple[] = [];

  private toRelease = 0;
  private releaseIn = 0.6;
  private primaryIn = 0;
  private heavyOut = false;
  private clearedIn = 0;

  constructor(seed: number | bigint = 0, startTier = 1, width = FIELD_W, height = FIELD_H) {
    this.random = new SeededRandom(seed);
    this.width = width;
    this.height = height;
    this.ownX = width / 2;
    this.ownY = height - 18;
    this.begin(startTier);
  }

  get maxIntegrity(): number {
    return SUIT_INTEGRITY;
  }

  get heavyLabel(): string | null {
    return this.markers.find((m) => m.heavy)?.label ?? null;
  }

  get radius(): number {
    return this.form === Form.Pilot ? PILOT_RADIUS : SUIT_RADIUS;
  }

  private begin(next: number): void {
    this.tier = next;
    this.toRelease = 6 + next * 2;
    this.releaseIn = 0.5;
    this.heavyOut = false;
    this.markers.length = 0;
    this.motes = [];
  }

  step(input: Controls, dt: number): void {
    if (this.stage === Stage.Finished) return;

    if (this.stage === Stage.Cleared) {
      this.clearedIn -= dt;
      if (this.clearedIn <= 0) {
        this.begin(this.tier + 1);
        this.stage = Stage.Running;
      }
      this.ageRipples(dt);
      return;
    }

    if (this.form === Form.Ejecting) {
      if (input.charge) {
        this.detonate();
      } else {
        this.ejectIn -= dt;
        if (this.ejectIn <= 0) {
          this.spendLife();
          if ((this.stage as Stage) !== Stage.Finished) this.toPilot();
        }
      }
    }

    this.moveOwn(input, dt);
    if (this.form !== Form.Ejecting) this.shoot(input, dt);
    this.release(dt);
    this.moveMarkers(dt);
    this.moveMotes(dt);
    this.resolve();
    this.ageRipples(dt);

    this.ownFlash = Math.max(0, this.ownFlash - dt);
    if (this.form === Form.Suit) {
      this.secondaryReady = Math.min(1, this.secondaryReady + dt / SECONDARY_COOLDOWN);
    }

    if (this.markers.length === 0 && this.toRelease === 0 && this.heavyOut) {
      this.stage = Stage.Cleared;
      this.clearedIn = 2.2;
      this.tally += 250 * this.tier;
    }
  }

  private moveOwn(input: Controls, dt: number): void {
    const speed = this.form === Form.Pilot ? PILOT_SPEED : SUIT_SPEED;
    const length = Math.max(Math.hypot(input.dx, input.dy), 1);
    this.ownX += (input.dx / length) * speed * dt;
    this.ownY += (input.dy / length) * speed * dt;
    this.ownX = clamp(this.ownX, this.radius, this.width - this.radius);
    // The top of the field stays out of reach, so the release points cannot be camped.
    this.ownY = clamp(this.ownY, this.height * 0.42, this.height - this.radius);
  }

  private shoot(input: Controls, dt: number): void {
    this.primaryIn -= dt;
    const interval = this.form === Form.Pilot ? PILOT_INTERVAL : PRIMARY_INTERVAL;
    if (input.primary && this.primaryIn <= 0) {
      this.primaryIn = interval;
      if (this.form === Form.Pilot) {
        // One barrel on foot, and it stings rather than hurts.
        this.motes.push(this.mote(this.ownX, this.ownY - this.radius, 0, -PILOT_SHOT_SPEED, 1, Trace.Primary, 1));
      } else {
        for (const offset of [-2.4, 2.4]) {
          this.motes.push(
            this.mote(this.ownX + offset, this.ownY - this.radius, 0, -PRIMARY_SPEED, 1, Trace.Primary, 1.1),
          );
        }
      }
    }

    if (this.form === Form.Suit && input.secondary && this.secondaryReady >= 1) {
      this.secondaryReady = 0;
      for (const degrees of [-14, 0, 14]) {
        const r = radians(degrees);
        this.motes.push(
          this.mote(
            this.ownX,
            this.ownY - this.radius,
            SECONDARY_SPEED * Math.sin(r),
            -SECONDARY_SPEED * Math.cos(r),
            SECONDARY_DAMAGE,
            Trace.Secondary,
            2,
          ),
        );
      }
    }

    if (input.charge && this.charge >= 1) {
      if (this.form === Form.Pilot) {
        // A full meter on foot buys a new one rather than an explosion.
        this.charge = 0;
        this.form = Form.Suit;
        this.integrity = SUIT_INTEGRITY;
        this.secondaryReady = 1;
        this.ownFlash = FLASH;
        this.ripples.push({ x: this.ownX, y: this.ownY, age: 0, radius: 20 });
      } else {
        this.charge = 0;
        this.detonate();
      }
    }
  }

  private mote(x: number, y: number, vx: number, vy: number, damage: number, kind: Trace, radius: number): Mote {
    return { x, y, vx, vy, damage, kind, radius };
  }

  /** Everything on the field goes up, and the suit with it. */
  private detonate(): void {
    this.ripples.push({ x: this.ownX, y: this.ownY, age: 0, radius: Math.min(this.width, this.height) * 0.9 });
    for (const marker of [...this.markers]) this.hit(marker, BLAST_DAMAGE, false);
    this.motes = this.motes.filter((m) => m.kind !== Trace.Incoming);
    this.toPilot();
  }

  private toPilot(): void {
    this.form = Form.Pilot;
    this.charge = 0;
    this.integrity = 0;
    this.ejectIn = 0;
    this.ownFlash = FLASH;
    this.ownY = Math.min(this.ownY, this.height - PILOT_RADIUS);
  }

  private release(dt: number): void {
    if (this.toRelease <= 0) {
      if (!this.heavyOut) this.releaseHeavy();
      return;
    }
    this.releaseIn -= dt;
    if (this.releaseIn > 0) return;

    this.releaseIn = Math.max(0.28, 1.15 - this.tier * 0.06);
    this.toRelease -= 1;

    const health = 2 + Math.trunc(this.tier / 2);
    const x = 8 + this.random.nextFloat() * (this.width - 16);
    const vx = (this.random.nextFloat() - 0.5) * (7 + this.tier);
    const fireIn = 0.6 + this.random.nextFloat();
    this.markers.push({
      x,
      y: -6,
      vx,
      vy: 11 + this.tier * 1.1,
      health,
      maxHealth: health,
      radius: 4,
      value: 100,
      heavy: false,
      label: null,
      fireIn,
      flash: 0,
    });
  }

  private releaseHeavy(): void {
    this.heavyOut = true;
    const health = 40 + this.tier * 18;
    this.markers.push({
      x: this.width / 2,
      y: -14,
      vx: 15 + this.tier * 1.5,
      vy: 8,
      health,
      maxHealth: health,
      radius: 11,
      value: 1000,
      heavy: true,
      label: heavyFor(this.tier),
      fireIn: 1.2,
      flash: 0,
    });
  }

  private moveMarkers(dt: number): void {
    for (let i = 0; i < this.markers.length; i++) {
      const marker = this.markers[i];
      marker.x += marker.vx * dt;
      marker.y += marker.vy * dt;
      marker.flash = Math.max(0, marker.flash - dt);

      if (marker.heavy) {
        if (marker.y > 22) {
          marker.y = 22;
          marker.vy = 0;
        }
        if (marker.x < marker.radius || marker.x > this.width - marker.radius) {
          marker.vx = -marker.vx;
          marker.x = clamp(marker.x, marker.radius, this.width - marker.radius);
        }
      } else if (marker.x < marker.radius || marker.x > this.width - marker.radius) {
        marker.vx = -marker.vx;
      }

      marker.fireIn -= dt;
      if (marker.fireIn <= 0 && marker.y > 0) {
        marker.fireIn = marker.heavy
          ? Math.max(0.25, 0.9 - this.tier * 0.05)
          : Math.max(0.7, 2.2 - this.tier * 0.09) + this.random.nextFloat();
        this.markerShoot(marker);
      }

      if (marker.y - marker.radius > this.height) {
        this.markers.splice(i, 1);
        i--;
        if (!marker.heavy) this.wound(1);
      }
    }
  }

  private markerShoot(marker: Marker): void {
    const speed = 34 + this.tier * 1.6;
    const spread = marker.heavy ? [-22, 0, 22] : [0];
    const dx = this.ownX - marker.x;
    const dy = this.ownY - marker.y;
    const length = Math.max(Math.hypot(dx, dy), 0.001);
    const nx = dx / length;
    const ny = dy / length;
    for (const degrees of spread) {
      const r = radians(degrees);
      const c = Math.cos(r);
      const s = Math.sin(r);
      this.motes.push(
        this.mote(marker.x, marker.y + marker.radius, (nx * c - ny * s) * speed, (nx * s + ny * c) * speed, 1, Trace.Incoming, 1.4),
      );
    }
  }

  private moveMotes(dt: number): void {
    this.motes = this.motes.filter((mote) => {
      mote.x += mote.vx * dt;
      mote.y += mote.vy * dt;
      return !(mote.y < -8 || mote.y > this.height + 8 || mote.x < -8 || mote.x > this.width + 8);
    });
  }

  private resolve(): void {
    const spent = new Set<Mote>();

    for (const mote of this.motes) {
      if (mote.kind === Trace.Incoming) {
        if (!this.vulnerable()) continue;
        if (Math.hypot(mote.x - this.ownX, mote.y - this.ownY) <= mote.radius + this.radius) {
          spent.add(mote);
          this.wound(mote.damage);
        }
        continue;
      }
      const struck = this.markers.find((it) => Math.hypot(mote.x - it.x, mote.y - it.y) <= mote.radius + it.radius);
      if (!struck) continue;
      spent.add(mote);
      this.hit(struck, mote.damage);
    }
    this.motes = this.motes.filter((m) => !spent.has(m));

    if (this.vulnerable()) {
      const marker = this.markers.find((it) => Math.hypot(it.x - this.ownX, it.y - this.ownY) <= it.radius + this.radius);
      if (marker) {
        this.wound(1);
        if (!marker.heavy) this.hit(marker, 2);
      }
    }
  }

  private vulnerable(): boolean {
    return this.ownFlash <= 0 && this.form !== Form.Ejecting;
  }

  private hit(marker: Marker, amount: number, charges = true): void {
    marker.health -= amount;
    marker.flash = 0.12;
    if (charges) {
      const rate = this.form === Form.Pilot ? PILOT_CHARGE_PER_DAMAGE : CHARGE_PER_DAMAGE;
      this.charge = Math.min(1, this.charge + amount * rate);
    }
    if (marker.health <= 0) {
      const at = this.markers.indexOf(marker);
      if (at >= 0) this.markers.splice(at, 1);
      this.tally += marker.value * this.tier;
      this.ripples.push({ x: marker.x, y: marker.y, age: 0, radius: marker.heavy ? 34 : 9 });
    }
  }

  private wound(amount: number): void {
    if (!this.vulnerable()) return;

    if (this.form === Form.Pilot) {
      // On foot there is nothing left to lose but the life itself.
      this.spendLife();
      if (this.stage !== Stage.Finished) {
        this.ownFlash = FLASH;
        this.ripples.push({ x: this.ownX, y: this.ownY, age: 0, radius: 12 });
      }
      return;
    }

    this.integrity -= amount;
    this.ownFlash = FLASH;
    this.ripples.push({ x: this.ownX, y: this.ownY, age: 0, radius: 12 });
    if (this.integrity <= 0) {
      this.integrity = 0;
      this.form = Form.Ejecting;
      this.ejectIn = EJECT_WINDOW;
    }
  }

  private spendLife(): void {
    this.lives -= 1;
    if (this.lives <= 0) {
      this.lives = 0;
      this.stage = Stage.Finished;
    }
  }

  private ageRipples(dt: number): void {
    for (const ripple of this.ripples) ripple.age += dt;
    this.ripples = this.ripples.filter((r) => r.age <= 0.45);
  }

  /**
   * Takes a new shape without interrupting the run. Everything is scaled in proportion,
   * velocities included, so a descent keeps taking the same time.
   */
  reshape(newWidth: number, newHeight: number): void {
    if (newWidth <= 0 || newHeight <= 0) return;
    const sx = newWidth / this.width;
    const sy = newHeight / this.height;
    if (sx === 1 && sy === 1) return;

    this.width = newWidth;
    this.height = newHeight;
    this.ownX *= sx;
    this.ownY *= sy;
    for (const m of this.markers) {
      m.x *= sx; m.y *= sy; m.vx *= sx; m.vy *= sy;
    }
    for (const m of this.motes) {
      m.x *= sx; m.y *= sy; m.vx *= sx; m.vy *= sy;
    }
    for (const r of this.ripples) {
      r.x *= sx; r.y *= sy;
    }
  }

  flickering(): boolean {
    return this.ownFlash > 0 && Math.trunc(this.ownFlash * 12) % 2 === 0;
  }
}
