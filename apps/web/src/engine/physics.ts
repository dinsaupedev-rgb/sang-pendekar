import RAPIER from '@dimforge/rapier3d-compat';
import { PHYSICS_DT, PHYSICS_HZ } from '@silat/shared';

export interface PhysicsFighterBody {
  slot: 0 | 1;
  rigidBody: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  prevPos: { x: number; y: number; z: number };
  currPos: { x: number; y: number; z: number };
  grounded: boolean;
  touchingWall: boolean;
  wallNormal: { x: number; z: number };
  mass: number;
}

const CAPSULE_HALF_HEIGHT = 0.52;
const CAPSULE_RADIUS = 0.36;
const BODY_CENTER_OFFSET_Y = CAPSULE_HALF_HEIGHT + CAPSULE_RADIUS; // 0.88m so feet sit at y = 0

/**
 * Rapier3D WebAssembly Physics World locked at a fixed 120 steps per second.
 * Handles fighter movement, Tekken-style air juggle launch arcs, pushbox separation,
 * floor grounding, and octagonal arena boundary wall splat detection.
 */
export class RapierPhysicsWorld {
  static initialized = false;

  readonly hz = PHYSICS_HZ;
  readonly fixedDt = PHYSICS_DT;

  private world!: RAPIER.World;
  private wallColliders: RAPIER.Collider[] = [];
  private bodies: [PhysicsFighterBody | null, PhysicsFighterBody | null] = [null, null];
  private accumulator = 0;
  private arenaRadius = 7.4;

  totalSteps = 0;
  lastFrameSteps = 0;

  async init(): Promise<void> {
    if (!RapierPhysicsWorld.initialized) {
      await RAPIER.init();
      RapierPhysicsWorld.initialized = true;
    }
    // Snappy arcade-fighter gravity (-21 m/s^2) for responsive air juggle arcs!
    this.world = new RAPIER.World({ x: 0, y: -21.0, z: 0 });
    this.world.integrationParameters.dt = this.fixedDt;

    // Ground floor static plane collider (top surface at y = 0)
    const floorDesc = RAPIER.ColliderDesc.cuboid(30, 0.5, 30)
      .setTranslation(0, -0.5, 0)
      .setFriction(0.9)
      .setRestitution(0.0);
    this.world.createCollider(floorDesc);

    this.buildArenaWalls(this.arenaRadius);
  }

  buildArenaWalls(radius: number): void {
    for (const c of this.wallColliders) {
      this.world.removeCollider(c, false);
    }
    this.wallColliders = [];
    this.arenaRadius = radius;

    // 16-sided circular arena wall matching visual stone curb!
    const segments = 16;
    const segWidth = (2 * Math.PI * radius) / segments;
    for (let i = 0; i < segments; i++) {
      const angle = (i / segments) * Math.PI * 2;
      const wx = Math.cos(angle) * (radius + 0.3);
      const wz = Math.sin(angle) * (radius + 0.3);
      const halfY = angle * 0.5;
      const wall = RAPIER.ColliderDesc.cuboid(0.3, 4.0, segWidth * 0.56)
        .setTranslation(wx, 4.0, wz)
        .setRotation({ x: 0, y: Math.sin(-halfY), z: 0, w: Math.cos(-halfY) })
        .setFriction(0.2)
        .setRestitution(0.15);
      this.wallColliders.push(this.world.createCollider(wall));
    }
  }

  createFighterBody(slot: 0 | 1, x: number, z: number, weight = 1.0): PhysicsFighterBody {
    const existing = this.bodies[slot];
    if (existing) {
      this.world.removeRigidBody(existing.rigidBody);
    }

    const rbDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, BODY_CENTER_OFFSET_Y, z)
      .lockRotations()
      .setLinearDamping(0.25)
      .setCcdEnabled(true);
    const rigidBody = this.world.createRigidBody(rbDesc);

    const colDesc = RAPIER.ColliderDesc.capsule(CAPSULE_HALF_HEIGHT, CAPSULE_RADIUS)
      .setDensity(1.5 * weight)
      .setFriction(0.0)
      .setRestitution(0.0);
    const collider = this.world.createCollider(colDesc, rigidBody);

    const body: PhysicsFighterBody = {
      slot,
      rigidBody,
      collider,
      prevPos: { x, y: 0, z },
      currPos: { x, y: 0, z },
      grounded: true,
      touchingWall: false,
      wallNormal: { x: 0, z: 0 },
      mass: weight,
    };
    this.bodies[slot] = body;
    return body;
  }

  resetFighterPosition(slot: 0 | 1, x: number, z: number): void {
    const b = this.bodies[slot];
    if (!b) return;
    b.rigidBody.setTranslation({ x, y: BODY_CENTER_OFFSET_Y, z }, true);
    b.rigidBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
    b.prevPos = { x, y: 0, z };
    b.currPos = { x, y: 0, z };
    b.grounded = true;
    b.touchingWall = false;
  }

  setHorizontalVelocity(slot: 0 | 1, vx: number, vz: number): void {
    const b = this.bodies[slot];
    if (!b) return;
    const cur = b.rigidBody.linvel();
    b.rigidBody.setLinvel({ x: vx, y: cur.y, z: vz }, true);
  }

  applyKnockbackAndLaunch(slot: 0 | 1, vx: number, vy: number, vz: number): void {
    const b = this.bodies[slot];
    if (!b) return;
    const cur = b.rigidBody.linvel();
    const scale = 1 / Math.max(0.75, b.mass);
    const nextVy = vy > 0 ? Math.max(vy * scale, cur.y * 0.35 + vy * 0.7) : cur.y;
    b.rigidBody.setLinvel({ x: vx * scale, y: nextVy, z: vz * scale }, true);
    if (vy > 0.5) {
      b.grounded = false;
    }
  }

  syncDirectState(slot: 0 | 1, x: number, y: number, z: number, vx: number, vy: number, vz: number): void {
    const b = this.bodies[slot];
    if (!b) return;
    b.rigidBody.setTranslation({ x, y: y + BODY_CENTER_OFFSET_Y, z }, true);
    b.rigidBody.setLinvel({ x: vx, y: vy, z: vz }, true);
    b.currPos = { x, y, z };
    b.prevPos = { x, y, z };
    b.grounded = y <= 0.04;
  }

  /**
   * Advances Rapier at a strict fixed 120Hz rate and invokes onSubstep on every 1/120s tick.
   * Returns interpolation alpha [0..1] for butter-smooth rendering at any monitor refresh rate.
   */
  advance(deltaSeconds: number, onSubstep?: (dt: number, stepIndex: number) => void): number {
    const clamped = Math.min(deltaSeconds, 0.05);
    this.accumulator += clamped;
    this.lastFrameSteps = 0;

    while (this.accumulator >= this.fixedDt) {
      for (const b of this.bodies) {
        if (!b) continue;
        const t = b.rigidBody.translation();
        b.prevPos.x = t.x;
        b.prevPos.y = Math.max(0, t.y - BODY_CENTER_OFFSET_Y);
        b.prevPos.z = t.z;
      }

      if (onSubstep) {
        onSubstep(this.fixedDt, this.totalSteps);
      }

      this.world.step();
      this.enforcePushboxesAndArena();

      for (const b of this.bodies) {
        if (!b) continue;
        const t = b.rigidBody.translation();
        const v = b.rigidBody.linvel();
        const footY = Math.max(0, t.y - BODY_CENTER_OFFSET_Y);
        b.currPos.x = t.x;
        b.currPos.y = footY;
        b.currPos.z = t.z;
        b.grounded = footY <= 0.045 && v.y <= 0.25;
      }

      this.accumulator -= this.fixedDt;
      this.totalSteps++;
      this.lastFrameSteps++;
    }

    return this.accumulator / this.fixedDt;
  }

  /**
   * Prevents fighters from tunneling through each other and detects octagonal arena wall contacts.
   */
  private enforcePushboxesAndArena(): void {
    const b0 = this.bodies[0];
    const b1 = this.bodies[1];

    if (b0 && b1) {
      const p0 = b0.rigidBody.translation();
      const p1 = b1.rigidBody.translation();
      const dx = p1.x - p0.x;
      const dz = p1.z - p0.z;
      const dist = Math.hypot(dx, dz);
      const minSep = 0.88;
      if (dist < minSep && Math.abs(p0.y - p1.y) < 1.35) {
        const nx = dist > 0.001 ? dx / dist : 1;
        const nz = dist > 0.001 ? dz / dist : 0;
        const push = (minSep - dist) * 0.5;
        b0.rigidBody.setTranslation({ x: p0.x - nx * push, y: p0.y, z: p0.z - nz * push }, true);
        b1.rigidBody.setTranslation({ x: p1.x + nx * push, y: p1.y, z: p1.z + nz * push }, true);
      }
    }

    const maxR = this.arenaRadius - 0.58;
    for (const b of this.bodies) {
      if (!b) continue;
      const p = b.rigidBody.translation();
      const r = Math.hypot(p.x, p.z);
      if (r >= maxR) {
        const nx = p.x / (r || 1);
        const nz = p.z / (r || 1);
        b.rigidBody.setTranslation({ x: nx * maxR, y: Math.max(BODY_CENTER_OFFSET_Y, p.y), z: nz * maxR }, true);
        b.touchingWall = true;
        b.wallNormal = { x: -nx, z: -nz };
      } else {
        b.touchingWall = false;
      }
      if (p.y < BODY_CENTER_OFFSET_Y) {
        const v = b.rigidBody.linvel();
        b.rigidBody.setTranslation({ x: p.x, y: BODY_CENTER_OFFSET_Y, z: p.z }, true);
        if (v.y < 0) {
          b.rigidBody.setLinvel({ x: v.x, y: 0, z: v.z }, true);
        }
      }
    }
  }

  getInterpolatedPos(slot: 0 | 1, alpha: number): { x: number; y: number; z: number } {
    const b = this.bodies[slot];
    if (!b) return { x: 0, y: 0, z: 0 };
    return {
      x: b.prevPos.x + (b.currPos.x - b.prevPos.x) * alpha,
      y: b.prevPos.y + (b.currPos.y - b.prevPos.y) * alpha,
      z: b.prevPos.z + (b.currPos.z - b.prevPos.z) * alpha,
    };
  }

  getBody(slot: 0 | 1): PhysicsFighterBody | null {
    return this.bodies[slot];
  }

  getVelocity(slot: 0 | 1): { x: number; y: number; z: number } {
    const b = this.bodies[slot];
    if (!b) return { x: 0, y: 0, z: 0 };
    const v = b.rigidBody.linvel();
    return { x: v.x, y: v.y, z: v.z };
  }
}
