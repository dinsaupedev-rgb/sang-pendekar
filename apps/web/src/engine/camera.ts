import * as THREE from 'three/webgpu';

export type CameraMode = 'title' | 'select' | 'combat' | 'jurus' | 'victory';

export class FightingCameraRig {
  private camera: THREE.PerspectiveCamera;
  private currentPos = new THREE.Vector3(0, 2.2, 6.8);
  private currentLook = new THREE.Vector3(0, 1.1, 0);
  private targetPos = new THREE.Vector3(0, 2.2, 6.8);
  private targetLook = new THREE.Vector3(0, 1.1, 0);

  private shakeMagnitude = 0;
  private shakeDecay = 8.5;
  private orbitAngle = 0;
  private jurusTimer = 0;
  private jurusFocus = new THREE.Vector3();
  private jurusSideSign = 1;

  mode: CameraMode = 'title';

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
  }

  addShake(intensity: number): void {
    this.shakeMagnitude = Math.min(0.45, Math.max(this.shakeMagnitude, intensity));
  }

  triggerJurusCinematic(attackerPos: THREE.Vector3, sideSign: number): void {
    this.mode = 'jurus';
    this.jurusTimer = 0.85;
    this.jurusFocus.copy(attackerPos);
    this.jurusSideSign = sideSign;
  }

  update(
    dt: number,
    p1Pos: THREE.Vector3,
    p2Pos: THREE.Vector3,
    showcasePos?: THREE.Vector3
  ): void {
    if (this.mode === 'title') {
      this.orbitAngle += dt * 0.22;
      const r = 6.2;
      this.targetPos.set(Math.sin(this.orbitAngle) * r, 2.05, Math.cos(this.orbitAngle) * r);
      this.targetLook.set(0, 1.12, 0);
    } else if (this.mode === 'select') {
      const focus = showcasePos ?? p1Pos;
      this.orbitAngle += dt * 0.35;
      this.targetPos.set(
        focus.x + Math.sin(this.orbitAngle * 0.5) * 0.7,
        1.18,
        focus.z + 3.55
      );
      this.targetLook.set(focus.x, 0.92, focus.z);
    } else if (this.mode === 'jurus') {
      this.jurusTimer -= dt;
      const sweep = (0.85 - Math.max(0, this.jurusTimer)) * 2.4;
      this.targetPos.set(
        this.jurusFocus.x + Math.sin(sweep) * 2.5 * this.jurusSideSign,
        1.55,
        this.jurusFocus.z + Math.cos(sweep) * 2.7
      );
      this.targetLook.set(this.jurusFocus.x, 1.2, this.jurusFocus.z);
      if (this.jurusTimer <= 0) {
        this.mode = 'combat';
      }
    } else if (this.mode === 'victory') {
      const focus = showcasePos ?? p1Pos;
      this.orbitAngle += dt * 0.45;
      this.targetPos.set(
        focus.x + Math.sin(this.orbitAngle) * 2.4,
        1.48,
        focus.z + Math.cos(this.orbitAngle) * 2.4
      );
      this.targetLook.set(focus.x, 1.15, focus.z);
    } else {
      // Authentic Tekken 3D fighting camera: orbits smoothly perpendicular to fighter-to-fighter axis!
      const midX = (p1Pos.x + p2Pos.x) * 0.5;
      const midY = Math.max(0, (p1Pos.y + p2Pos.y) * 0.5);
      const midZ = (p1Pos.z + p2Pos.z) * 0.5;

      const dx = p2Pos.x - p1Pos.x;
      const dz = p2Pos.z - p1Pos.z;
      const sep = Math.hypot(dx, dz);

      // Perpendicular camera vector keeping P1 on left and P2 on right
      const len = sep > 0.01 ? sep : 1;
      const rightX = dx / len;
      const rightZ = dz / len;
      // Camera normal pointing out from fight line toward viewer (+Z when P1 left, P2 right)
      const camDirX = -rightZ;
      const camDirZ = rightX;

      const dist = THREE.MathUtils.clamp(sep * 1.12 + 3.05, 4.35, 8.8);
      const camHeight = 1.88 + midY * 0.55 + Math.max(0, sep - 3.5) * 0.1;

      this.targetPos.set(midX + camDirX * dist, camHeight, midZ + camDirZ * dist);
      this.targetLook.set(midX, 1.08 + midY * 0.65, midZ);
    }

    const smooth = 1 - Math.exp(-dt * (this.mode === 'jurus' ? 11.0 : 6.5));
    this.currentPos.lerp(this.targetPos, smooth);
    this.currentLook.lerp(this.targetLook, smooth);

    // Apply micro hitstop camera shake
    let sx = 0;
    let sy = 0;
    if (this.shakeMagnitude > 0.002) {
      sx = (Math.random() - 0.5) * 2 * this.shakeMagnitude;
      sy = (Math.random() - 0.5) * 2 * this.shakeMagnitude;
      this.shakeMagnitude *= Math.exp(-dt * this.shakeDecay);
    } else {
      this.shakeMagnitude = 0;
    }

    this.camera.position.set(this.currentPos.x + sx, this.currentPos.y + sy, this.currentPos.z);
    this.camera.lookAt(this.currentLook);
  }
}
