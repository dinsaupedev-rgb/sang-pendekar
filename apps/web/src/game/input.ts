import type { InputSnapshot } from '@silat/shared';

export function emptyInput(): InputSnapshot {
  return {
    moveX: 0,
    moveZ: 0,
    crouch: false,
    guard: false,
    lp: false,
    rp: false,
    lk: false,
    rk: false,
    throwBtn: false,
    rageBtn: false,
    sidestepUp: false,
    sidestepDown: false,
  };
}

/**
 * Dual Keyboard + Dual Gamepad Input Manager with Tekken-style 4-limb mapping.
 *
 * P1 Keyboard:
 *   Move: A/D | Crouch: S | Sidestep: W / Q / E
 *   LP(1): U  | RP(2): I  | LK(3): J | RK(4): K
 *   Guard: H  | Throw: O  | Jurus Pamungkas (Rage): L / Space
 *
 * P2 Keyboard (Local 2-Player):
 *   Move: ArrowLeft/ArrowRight | Crouch: ArrowDown | Sidestep: ArrowUp / Numpad0
 *   LP(1): Numpad4 | RP(2): Numpad5 | LK(3): Numpad1 | RK(4): Numpad2
 *   Guard: Numpad3 | Throw: Numpad6 | Jurus Pamungkas: NumpadEnter / NumpadAdd
 */
export class InputManager {
  private keys = new Set<string>();
  private virtualInput: [Partial<InputSnapshot>, Partial<InputSnapshot>] = [{}, {}];

  constructor() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    // Allow normal typing inside lobby room code inputs
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    this.keys.add(e.code);
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onBlur = (): void => {
    this.keys.clear();
  };

  /** Allows touch/on-screen or automated test input pulses */
  setVirtualInput(slot: 0 | 1, patch: Partial<InputSnapshot>): void {
    this.virtualInput[slot] = patch;
  }

  poll(slot: 0 | 1): InputSnapshot {
    const k = this.keys;
    const out = emptyInput();

    if (slot === 0) {
      if (k.has('KeyA')) out.moveX -= 1;
      if (k.has('KeyD')) out.moveX += 1;
      out.crouch = k.has('KeyS');
      out.guard = k.has('KeyH') || k.has('ShiftLeft');
      out.lp = k.has('KeyU');
      out.rp = k.has('KeyI');
      out.lk = k.has('KeyJ');
      out.rk = k.has('KeyK');
      out.throwBtn = k.has('KeyO');
      out.rageBtn = k.has('KeyL') || k.has('Space');
      out.sidestepUp = k.has('KeyW') || k.has('KeyQ');
      out.sidestepDown = k.has('KeyE');
    } else {
      if (k.has('ArrowLeft')) out.moveX -= 1;
      if (k.has('ArrowRight')) out.moveX += 1;
      out.crouch = k.has('ArrowDown');
      out.guard = k.has('Numpad3') || k.has('Slash');
      out.lp = k.has('Numpad4') || k.has('BracketLeft');
      out.rp = k.has('Numpad5') || k.has('BracketRight');
      out.lk = k.has('Numpad1') || k.has('Semicolon');
      out.rk = k.has('Numpad2') || k.has('Quote');
      out.throwBtn = k.has('Numpad6') || k.has('Backslash');
      out.rageBtn = k.has('NumpadAdd') || k.has('NumpadEnter') || k.has('Enter');
      out.sidestepUp = k.has('ArrowUp');
      out.sidestepDown = k.has('Numpad0');
    }

    // Merge Gamepad API if connected (standard DualSense/Xbox Tekken 4-face button layout!)
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads[slot];
    if (pad) {
      const lx = pad.axes[0] ?? 0;
      const ly = pad.axes[1] ?? 0;
      if (Math.abs(lx) > 0.25) out.moveX = Math.max(-1, Math.min(1, lx));
      if (pad.buttons[14]?.pressed) out.moveX = -1;
      if (pad.buttons[15]?.pressed) out.moveX = 1;
      if (ly > 0.45 || pad.buttons[13]?.pressed) out.crouch = true;
      if (ly < -0.55 || pad.buttons[12]?.pressed) out.sidestepUp = true;
      if (pad.buttons[2]?.pressed) out.lp = true; // Square / X = 1 (LP)
      if (pad.buttons[3]?.pressed) out.rp = true; // Triangle / Y = 2 (RP)
      if (pad.buttons[0]?.pressed) out.lk = true; // Cross / A = 3 (LK)
      if (pad.buttons[1]?.pressed) out.rk = true; // Circle / B = 4 (RK)
      if (pad.buttons[4]?.pressed || pad.buttons[6]?.pressed) out.guard = true; // L1 / L2
      if (pad.buttons[5]?.pressed) out.throwBtn = true; // R1
      if (pad.buttons[7]?.pressed) out.rageBtn = true; // R2 = Jurus Pamungkas
    }

    Object.assign(out, this.virtualInput[slot]);
    return out;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }
}
