import gsap from 'gsap';
import {
  FIGHTER_MAP,
  FIGHTERS,
  getCommandList,
  STAGES,
  type FighterId,
  type PlayerSlot,
  type RoomSummary,
  type StageId,
} from '@silat/shared';
import type { AssetManager } from '../engine/assets';
import type { SilatAudioEngine } from '../engine/audio';
import type { AIDifficulty, PracticeDummyMode } from '../game/ai';
import type { CombatHitEvent } from '../game/combat';
import type { GameMode, HudSnapshot, MatchEngine } from '../game/match';
import type { MultiplayerClient } from '../game/netcode';

function qs<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing UI element #${id}`);
  return el as T;
}

/**
 * Plain HTML/CSS + GSAP UI Controller (zero React).
 * Drives screen transitions, Character Select 3D preview sync, Online WebSocket Lobby,
 * Tekken-style health bars with delayed red damage trails, Rage pulse, Combo popups, and Move List.
 */
export class GameUIController {
  private pickingSlot: 0 | 1 = 0;
  private pendingMode: GameMode = 'vs_ai';
  private p1Choice: FighterId = 'satria';
  private p2Choice: FighterId = 'kirana';
  private stageChoice: StageId = 'keraton_pendopo';
  private onlineReady = false;

  private lastP1Combo = 0;
  private lastP2Combo = 0;
  private calloutTl: gsap.core.Timeline | null = null;

  constructor(
    private engine: MatchEngine,
    private assets: AssetManager,
    private audio: SilatAudioEngine,
    private netcode: MultiplayerClient
  ) {
    this.buildRosterStrip();
    this.buildStagePicker();
    this.buildLobbyDropdowns();
    this.bindEvents();
  }

  setLoadingProgress(pct: number, text: string): void {
    gsap.to('#loading-bar-fill', { width: `${pct}%`, duration: 0.3, ease: 'power2.out' });
    qs('loading-status').textContent = text;
  }

  revealTitle(backendLabel: string): void {
    qs('tech-backend').textContent = `${backendLabel} · TSL`;
    const loading = qs('screen-loading');
    const title = qs('screen-title');
    title.hidden = false;
    gsap.to(loading, {
      opacity: 0,
      duration: 0.45,
      ease: 'power2.out',
      onComplete: () => {
        loading.hidden = true;
      },
    });
    gsap.fromTo(
      '.title-header, .menu-btn',
      { x: -30, opacity: 0 },
      { x: 0, opacity: 1, duration: 0.45, stagger: 0.06, ease: 'power3.out' }
    );
  }

  private showOnlyScreen(screenId: 'screen-title' | 'screen-select' | 'screen-lobby' | 'hud-combat'): void {
    for (const id of ['screen-title', 'screen-select', 'screen-lobby', 'hud-combat'] as const) {
      const el = qs(id);
      el.hidden = id !== screenId;
    }
    qs('modal-pause').hidden = true;
    qs('modal-victory').hidden = true;
    qs('modal-movelist').hidden = true;
  }

  private openSelectScreen(mode: GameMode): void {
    this.audio.unlock();
    this.audio.playUiTick();
    this.pendingMode = mode;
    this.pickingSlot = 0;

    const labels: Record<GameMode, string> = {
      vs_ai: 'VS AI · ARCADE DUEL',
      local_2p: 'LOCAL 2-PLAYER DUEL',
      online_ws: 'ONLINE 1V1 WEBSOCKET',
      practice: 'PRACTICE DOJO',
    };
    qs('select-mode-label').textContent = labels[mode];
    qs('select-difficulty-wrap').hidden = mode !== 'vs_ai';
    qs('tab-pick-p2').textContent = mode === 'local_2p' ? 'PLAYER 2' : mode === 'practice' ? 'TRAINING DUMMY' : 'CPU OPPONENT';

    this.showOnlyScreen('screen-select');
    this.refreshSelectUI();
    void this.engine.showCharacterPreview(this.p1Choice);

    gsap.fromTo(
      '.fighter-dossier, .stage-panel, .roster-card',
      { y: 18, opacity: 0 },
      { y: 0, opacity: 1, duration: 0.35, stagger: 0.03, ease: 'power2.out' }
    );
  }

  private async openOnlineLobby(): Promise<void> {
    this.audio.unlock();
    this.audio.playUiTick();
    this.showOnlyScreen('screen-lobby');
    this.onlineReady = false;
    qs('lobby-room-code-wrap').hidden = true;
    qs('lobby-slots').hidden = true;
    qs('btn-lobby-ready').hidden = true;
    qs('lobby-message').textContent = `Connecting to WebSocket arena (${this.netcode.wsUrl})...`;
    const ok = await this.netcode.connect();
    if (!ok) {
      qs('lobby-message').textContent =
        `Could not connect to ${this.netcode.wsUrl}. Start the multiplayer server (npm run dev:mp) or set VITE_WS_URL.`;
    } else {
      qs('lobby-message').textContent = 'Connected! Start Quick Match or Create / Join a Private Room.';
    }
  }

  async launchMatch(mode: GameMode, p1: FighterId, p2: FighterId, stage: StageId, onlineSlot: PlayerSlot = 0): Promise<void> {
    this.audio.unlock();
    this.p1Choice = p1;
    this.p2Choice = p2;
    this.stageChoice = stage;

    const f1 = FIGHTER_MAP[p1];
    const f2 = FIGHTER_MAP[p2];

    qs<HTMLImageElement>('hud-p1-portrait').src = this.assets.getPortraitUrl(p1);
    qs<HTMLImageElement>('hud-p2-portrait').src = this.assets.getPortraitUrl(p2);
    qs('hud-p1-name').textContent = f1.name;
    qs('hud-p1-style').textContent = f1.silatStyle;
    qs('hud-p2-name').textContent = f2.name;
    qs('hud-p2-style').textContent = f2.silatStyle;

    qs('practice-panel').hidden = mode !== 'practice';
    qs('combo-p1').hidden = true;
    qs('combo-p2').hidden = true;

    // Reset health bar widths instantaneously before match intro
    gsap.set(['#hud-p1-hp-fill', '#hud-p1-hp-trail', '#hud-p2-hp-fill', '#hud-p2-hp-trail'], {
      width: '100%',
    });

    this.showOnlyScreen('hud-combat');
    gsap.fromTo('.hud-top', { y: -36, opacity: 0 }, { y: 0, opacity: 1, duration: 0.45, ease: 'power3.out' });

    await this.engine.startMatch(mode, p1, p2, stage, onlineSlot);
  }

  updateHud(hud: HudSnapshot): void {
    const p1Pct = Math.max(0, Math.min(100, (hud.p1Hp / hud.p1MaxHp) * 100));
    const p2Pct = Math.max(0, Math.min(100, (hud.p2Hp / hud.p2MaxHp) * 100));

    // Crisp immediate health bar + Tekken GSAP delayed red damage trail!
    gsap.to('#hud-p1-hp-fill', { width: `${p1Pct}%`, duration: 0.1, overwrite: 'auto' });
    gsap.to('#hud-p1-hp-trail', { width: `${p1Pct}%`, duration: 0.65, delay: 0.18, ease: 'power2.out', overwrite: 'auto' });

    gsap.to('#hud-p2-hp-fill', { width: `${p2Pct}%`, duration: 0.1, overwrite: 'auto' });
    gsap.to('#hud-p2-hp-trail', { width: `${p2Pct}%`, duration: 0.65, delay: 0.18, ease: 'power2.out', overwrite: 'auto' });

    // Rage bars
    const p1RageFill = qs('hud-p1-rage-fill');
    const p2RageFill = qs('hud-p2-rage-fill');
    p1RageFill.style.width = `${hud.p1RageReady ? 100 : hud.p1Rage}%`;
    p2RageFill.style.width = `${hud.p2RageReady ? 100 : hud.p2Rage}%`;
    p1RageFill.classList.toggle('ready', hud.p1RageReady);
    p2RageFill.classList.toggle('ready', hud.p2RageReady);

    const p1RageLabel = qs('hud-p1-rage-label');
    const p2RageLabel = qs('hud-p2-rage-label');
    p1RageLabel.textContent = hud.p1RageReady ? 'RAGE · [L/SPACE]' : 'TENAGA';
    p2RageLabel.textContent = hud.p2RageReady ? 'RAGE READY' : 'TENAGA';
    p1RageLabel.classList.toggle('ready', hud.p1RageReady);
    p2RageLabel.classList.toggle('ready', hud.p2RageReady);

    // Round orbs
    const p1Orbs = qs('hud-p1-rounds').children;
    const p2Orbs = qs('hud-p2-rounds').children;
    for (let i = 0; i < 2; i++) {
      p1Orbs[i]?.classList.toggle('won', i < hud.p1Rounds);
      p2Orbs[i]?.classList.toggle('won', i < hud.p2Rounds);
    }

    qs('hud-round-badge').textContent = this.engine.mode === 'practice' ? 'DOJO' : `RONDE ${hud.roundNumber}`;
    qs('hud-timer').textContent = this.engine.mode === 'practice' ? '∞' : String(hud.timerSeconds).padStart(2, '0');
    qs('hud-perf-badge').textContent = `${hud.physicsStepsPerSec}Hz · ${hud.fps}fps`;

    // Combo Counters
    this.renderComboBox(0, hud.p1Combo, hud.p1ComboDamage);
    this.renderComboBox(1, hud.p2Combo, hud.p2ComboDamage);

    // Practice Frame Data HUD
    if (hud.practiceInfo) {
      qs('pf-move').textContent = hud.practiceInfo.moveName;
      qs('pf-notation').textContent = hud.practiceInfo.notation;
      qs('pf-level').textContent = hud.practiceInfo.hitLevel;
      qs('pf-startup').textContent = `${hud.practiceInfo.startup}f`;
      const adv = hud.practiceInfo.frameAdvantage;
      qs('pf-adv').textContent = `${adv >= 0 ? '+' : ''}${adv}f`;
      qs('pf-dmg').textContent = `${hud.practiceInfo.lastDamage} (${hud.practiceInfo.comboDamage})`;
    }
  }

  private renderComboBox(slot: 0 | 1, hits: number, dmg: number): void {
    const box = qs(slot === 0 ? 'combo-p1' : 'combo-p2');
    const prev = slot === 0 ? this.lastP1Combo : this.lastP2Combo;
    if (hits >= 2) {
      box.hidden = false;
      qs(slot === 0 ? 'combo-p1-hits' : 'combo-p2-hits').textContent = `${hits} HITS`;
      qs(slot === 0 ? 'combo-p1-dmg' : 'combo-p2-dmg').textContent = `${dmg} DMG`;
      if (hits !== prev) {
        gsap.fromTo(box, { scale: 1.32, opacity: 0.7 }, { scale: 1, opacity: 1, duration: 0.22, ease: 'back.out(2)' });
      }
    } else {
      box.hidden = true;
    }
    if (slot === 0) this.lastP1Combo = hits;
    else this.lastP2Combo = hits;
  }

  showHitTag(evt: CombatHitEvent): void {
    const tagEl = qs(evt.attackerSlot === 0 ? 'combo-p1-tag' : 'combo-p2-tag');
    if (evt.isJurus) {
      tagEl.textContent = 'JURUS PAMUNGKAS!';
    } else if (evt.wallSplat) {
      tagEl.textContent = 'WALL SPLAT!';
    } else if (evt.counterHit) {
      tagEl.textContent = 'COUNTER HIT!';
    } else if (evt.blocked) {
      tagEl.textContent = '';
    } else {
      tagEl.textContent = '';
    }
  }

  showCallout(title: string, subtitle = '', tone: 'gold' | 'crimson' | 'jurus' | 'ko' = 'gold'): void {
    const banner = qs('callout-banner');
    qs('callout-title').textContent = title;
    qs('callout-sub').textContent = subtitle;
    banner.className = `callout-banner tone-${tone}`;
    banner.hidden = false;

    this.calloutTl?.kill();
    this.calloutTl = gsap.timeline({
      onComplete: () => {
        banner.hidden = true;
      },
    });
    this.calloutTl
      .fromTo(
        banner,
        { scale: 1.5, opacity: 0 },
        { scale: 1, opacity: 1, duration: 0.24, ease: 'power4.out' }
      )
      .to(banner, { opacity: 1, duration: tone === 'jurus' ? 0.95 : 0.72 })
      .to(banner, { scale: 0.94, opacity: 0, duration: 0.28, ease: 'power2.in' });
  }

  showVictory(winnerName: string, p1Rounds: number, p2Rounds: number): void {
    qs('victory-winner-name').textContent = winnerName === 'DRAW' ? 'DRAW MATCH' : `${winnerName} WINS`;
    qs('victory-score').textContent = `${p1Rounds} — ${p2Rounds}`;
    const modal = qs('modal-victory');
    modal.hidden = false;
    gsap.fromTo('.victory-placard', { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: 0.42, ease: 'power3.out' });
  }

  // --- WebSocket Lobby UI sync hooks ---
  updateWsStatus(status: 'disconnected' | 'connecting' | 'connected', detail?: string): void {
    qs('ws-status-dot').classList.toggle('connected', status === 'connected');
    qs('ws-status-text').textContent =
      status === 'connected' ? 'Connected' : status === 'connecting' ? 'Connecting...' : detail || 'Disconnected';
  }

  updatePing(rttMs: number): void {
    qs('ws-ping-badge').textContent = `${rttMs} ms`;
  }

  updateLobbyRoom(room: RoomSummary, slot: PlayerSlot): void {
    qs('lobby-room-code-wrap').hidden = false;
    qs('lobby-room-code').textContent = room.roomCode;
    qs('lobby-slots').hidden = false;
    qs('btn-lobby-ready').hidden = false;
    qs('lobby-p1-name').textContent = room.fighters[0] ? FIGHTER_MAP[room.fighters[0]].name : 'Waiting...';
    qs('lobby-p2-name').textContent = room.fighters[1] ? FIGHTER_MAP[room.fighters[1]].name : 'Waiting...';
    qs('lobby-p1-ready').textContent = room.ready[0] ? 'READY' : 'PREPARING';
    qs('lobby-p2-ready').textContent = room.ready[1] ? 'READY' : 'PREPARING';
    qs('lobby-message').textContent =
      room.players < 2
        ? `Share room code "${room.roomCode}" with your opponent. You are Player ${slot + 1}.`
        : `Both Pendekar connected! Click READY UP to begin the duel.`;
  }

  setLobbyMessage(msg: string): void {
    qs('lobby-message').textContent = msg;
  }

  private buildRosterStrip(): void {
    const strip = qs('roster-strip');
    strip.innerHTML = '';
    for (const f of FIGHTERS) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'roster-card';
      card.dataset.fighterId = f.id;
      card.innerHTML = `
        <img src="${this.assets.getPortraitUrl(f.id)}" alt="${f.name}" />
        <div class="roster-card-footer">
          <strong>${f.name}</strong>
          <span>${f.weaponName}</span>
        </div>
      `;
      card.addEventListener('click', () => {
        this.audio.unlock();
        this.audio.playUiTick();
        if (this.pickingSlot === 0) this.p1Choice = f.id;
        else this.p2Choice = f.id;
        this.refreshSelectUI();
        void this.engine.showCharacterPreview(f.id);
      });
      strip.appendChild(card);
    }
  }

  private buildStagePicker(): void {
    const list = qs('stage-list');
    list.innerHTML = '';
    for (const st of STAGES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'stage-card';
      btn.dataset.stageId = st.id;
      btn.innerHTML = `<strong>${st.name}</strong><span>${st.subtitle} · ${st.location}</span>`;
      btn.addEventListener('click', () => {
        this.audio.unlock();
        this.audio.playUiTick();
        this.stageChoice = st.id;
        this.refreshSelectUI();
        void this.engine.changeStage(st.id);
      });
      list.appendChild(btn);
    }
  }

  private buildLobbyDropdowns(): void {
    const fSel = qs<HTMLSelectElement>('lobby-fighter-select');
    const sSel = qs<HTMLSelectElement>('lobby-stage-select');
    fSel.innerHTML = FIGHTERS.map((f) => `<option value="${f.id}">${f.name} — ${f.title}</option>`).join('');
    sSel.innerHTML = STAGES.map((s) => `<option value="${s.id}">${s.name} — ${s.subtitle}</option>`).join('');
  }

  private refreshSelectUI(): void {
    const activeId = this.pickingSlot === 0 ? this.p1Choice : this.p2Choice;
    const spec = FIGHTER_MAP[activeId];

    qs('tab-pick-p1').classList.toggle('active', this.pickingSlot === 0);
    qs('tab-pick-p2').classList.toggle('active', this.pickingSlot === 1);

    qs('dossier-style').textContent = spec.silatStyle.toUpperCase();
    qs('dossier-name').textContent = spec.name;
    qs('dossier-meta').textContent = `${spec.archetype} · ${spec.heightCm} cm · ${spec.origin}`;
    qs('dossier-bio').textContent = spec.bio;
    qs('stat-power').style.width = `${spec.stats.power * 10}%`;
    qs('stat-speed').style.width = `${spec.stats.speed * 10}%`;
    qs('stat-range').style.width = `${spec.stats.range * 10}%`;
    qs('stat-tech').style.width = `${spec.stats.technique * 10}%`;
    qs('dossier-weapon-name').textContent = `${spec.weaponName} — ${spec.jurusName}`;
    qs('dossier-jurus-desc').textContent = spec.jurusDescription;

    qs('summary-p1').textContent = FIGHTER_MAP[this.p1Choice].name;
    qs('summary-p2').textContent = FIGHTER_MAP[this.p2Choice].name;

    // Update roster highlights & P1/P2 badges
    const cards = qs('roster-strip').querySelectorAll<HTMLButtonElement>('.roster-card');
    cards.forEach((c) => {
      const id = c.dataset.fighterId as FighterId;
      c.classList.toggle('selected-p1', id === this.p1Choice);
      c.classList.toggle('selected-p2', id === this.p2Choice);
      c.querySelectorAll('.roster-badge').forEach((b) => b.remove());
      if (id === this.p1Choice) {
        const b = document.createElement('span');
        b.className = 'roster-badge roster-badge-p1';
        b.textContent = 'P1';
        c.appendChild(b);
      }
      if (id === this.p2Choice) {
        const b = document.createElement('span');
        b.className = 'roster-badge roster-badge-p2';
        b.textContent = 'P2';
        c.appendChild(b);
      }
    });

    const stageBtns = qs('stage-list').querySelectorAll<HTMLButtonElement>('.stage-card');
    stageBtns.forEach((b) => {
      b.classList.toggle('active', b.dataset.stageId === this.stageChoice);
    });
  }

  private openMoveList(): void {
    const fId = this.engine.selectedP1;
    const spec = FIGHTER_MAP[fId];
    qs('movelist-fighter-title').textContent = `${spec.name} — ${spec.silatStyle.toUpperCase()}`;
    const list = getCommandList(fId);
    qs('movelist-body').innerHTML = list
      .map(
        (m) => `
        <div class="move-row">
          <span class="move-notation">${m.notation}</span>
          <div><strong>${m.name}</strong><span class="move-silat">${m.silatName}</span></div>
          <span class="level-tag level-${m.hitLevel}">${m.hitLevel}</span>
          <span>i${m.startup}f</span>
          <span>${m.damage} dmg</span>
          <span class="move-silat">${m.notes || '—'}</span>
        </div>`
      )
      .join('');
    qs('modal-movelist').hidden = false;
    this.engine.paused = true;
  }

  private closeMoveList(): void {
    qs('modal-movelist').hidden = true;
    if (qs('modal-pause').hidden && qs('modal-victory').hidden) {
      this.engine.paused = false;
    }
  }

  private togglePause(): void {
    if (qs('hud-combat').hidden || !qs('modal-victory').hidden) return;
    const modal = qs('modal-pause');
    const opening = modal.hidden;
    modal.hidden = !opening;
    qs('modal-movelist').hidden = true;
    this.engine.paused = opening;
  }

  private bindEvents(): void {
    // Title screen buttons
    qs('btn-mode-ai').addEventListener('click', () => this.openSelectScreen('vs_ai'));
    qs('btn-mode-local').addEventListener('click', () => this.openSelectScreen('local_2p'));
    qs('btn-mode-practice').addEventListener('click', () => this.openSelectScreen('practice'));
    qs('btn-mode-online').addEventListener('click', () => void this.openOnlineLobby());

    const toggleAudio = () => {
      const muted = this.audio.toggleMute();
      qs('btn-title-mute').textContent = muted ? 'SFX: OFF' : 'SFX: ON';
      qs('btn-hud-mute').textContent = muted ? 'SFX OFF' : 'SFX';
    };
    qs('btn-title-mute').addEventListener('click', toggleAudio);
    qs('btn-hud-mute').addEventListener('click', toggleAudio);

    // Character Select interactions
    qs('btn-select-back').addEventListener('click', () => {
      this.audio.playUiTick();
      this.showOnlyScreen('screen-title');
      void this.engine.showTitleShowcase(this.p1Choice, this.p2Choice);
    });
    qs('tab-pick-p1').addEventListener('click', () => {
      this.pickingSlot = 0;
      this.refreshSelectUI();
      void this.engine.showCharacterPreview(this.p1Choice);
    });
    qs('tab-pick-p2').addEventListener('click', () => {
      this.pickingSlot = 1;
      this.refreshSelectUI();
      void this.engine.showCharacterPreview(this.p2Choice);
    });
    qs<HTMLSelectElement>('select-difficulty').addEventListener('change', (e) => {
      this.engine.setDifficulty((e.target as HTMLSelectElement).value as AIDifficulty);
    });
    qs('btn-start-match').addEventListener('click', () => {
      this.audio.playUiTick();
      void this.launchMatch(this.pendingMode, this.p1Choice, this.p2Choice, this.stageChoice);
    });

    // Online Lobby actions
    const getLobbyFighter = () => qs<HTMLSelectElement>('lobby-fighter-select').value as FighterId;
    const getLobbyStage = () => qs<HTMLSelectElement>('lobby-stage-select').value as StageId;

    qs<HTMLSelectElement>('lobby-fighter-select').addEventListener('change', () => {
      if (this.netcode.room) this.netcode.selectLoadout(getLobbyFighter(), getLobbyStage());
    });
    qs<HTMLSelectElement>('lobby-stage-select').addEventListener('change', () => {
      if (this.netcode.room) this.netcode.selectLoadout(getLobbyFighter(), getLobbyStage());
    });
    qs('btn-quick-match').addEventListener('click', async () => {
      if (!(await this.netcode.connect())) return;
      qs('lobby-message').textContent = 'Searching for an opponent in the Nusantara arena...';
      this.netcode.quickMatch(getLobbyFighter(), getLobbyStage());
    });
    qs('btn-create-room').addEventListener('click', async () => {
      if (!(await this.netcode.connect())) return;
      this.netcode.createRoom(getLobbyFighter(), getLobbyStage());
    });
    qs('btn-join-room').addEventListener('click', async () => {
      const code = qs<HTMLInputElement>('input-room-code').value.trim().toUpperCase();
      if (!code) {
        qs('lobby-message').textContent = 'Enter a 4-character room code first.';
        return;
      }
      if (!(await this.netcode.connect())) return;
      this.netcode.joinRoom(code, getLobbyFighter());
    });
    qs('btn-lobby-ready').addEventListener('click', () => {
      this.onlineReady = !this.onlineReady;
      qs('btn-lobby-ready').textContent = this.onlineReady ? 'CANCEL READY' : 'READY UP';
      this.netcode.setReady(this.onlineReady);
    });
    qs('btn-lobby-back').addEventListener('click', () => {
      this.netcode.leaveRoom();
      this.showOnlyScreen('screen-title');
      void this.engine.showTitleShowcase(this.p1Choice, this.p2Choice);
    });

    // Practice toolbar
    qs<HTMLSelectElement>('practice-dummy-mode').addEventListener('change', (e) => {
      this.engine.practiceDummy = (e.target as HTMLSelectElement).value as PracticeDummyMode;
    });
    qs('btn-practice-hitbox').addEventListener('click', () => {
      const next = !this.engine.practiceShowHitboxes;
      this.engine.setPracticeHitboxes(next);
      qs('btn-practice-hitbox').textContent = next ? 'Hitboxes: ON' : 'Hitboxes: OFF';
    });
    qs('btn-practice-rage').addEventListener('click', () => {
      this.engine.refillPracticeRage();
      this.audio.playUiTick();
    });

    // HUD & Modals
    qs('btn-hud-movelist').addEventListener('click', () => this.openMoveList());
    qs('btn-movelist-close').addEventListener('click', () => this.closeMoveList());
    qs('btn-hud-pause').addEventListener('click', () => this.togglePause());
    qs('btn-pause-resume').addEventListener('click', () => this.togglePause());
    qs('btn-pause-movelist').addEventListener('click', () => {
      qs('modal-pause').hidden = true;
      this.openMoveList();
    });
    qs('btn-pause-select').addEventListener('click', () => {
      this.netcode.leaveRoom();
      this.openSelectScreen(this.engine.mode === 'online_ws' ? 'vs_ai' : this.engine.mode);
    });
    qs('btn-pause-menu').addEventListener('click', () => {
      this.netcode.leaveRoom();
      this.showOnlyScreen('screen-title');
      void this.engine.showTitleShowcase(this.p1Choice, this.p2Choice);
    });

    // Victory screen
    qs('btn-victory-rematch').addEventListener('click', () => {
      qs('modal-victory').hidden = true;
      if (this.engine.mode === 'online_ws' && this.netcode.connected) {
        this.netcode.requestRematch();
        this.showCallout('REMATCH', 'Waiting for opponent...', 'gold');
      } else {
        void this.launchMatch(this.engine.mode, this.p1Choice, this.p2Choice, this.stageChoice);
      }
    });
    qs('btn-victory-select').addEventListener('click', () => {
      this.netcode.leaveRoom();
      this.openSelectScreen(this.engine.mode === 'online_ws' ? 'vs_ai' : this.engine.mode);
    });
    qs('btn-victory-menu').addEventListener('click', () => {
      this.netcode.leaveRoom();
      this.showOnlyScreen('screen-title');
      void this.engine.showTitleShowcase(this.p1Choice, this.p2Choice);
    });

    // Keyboard shortcuts (Escape = Pause, Tab = Move List, M = Mute)
    window.addEventListener('keydown', (e) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.code === 'Escape') {
        if (!qs('modal-movelist').hidden) this.closeMoveList();
        else this.togglePause();
      } else if (e.code === 'Tab' && !qs('hud-combat').hidden) {
        e.preventDefault();
        if (qs('modal-movelist').hidden) this.openMoveList();
        else this.closeMoveList();
      } else if (e.code === 'KeyM') {
        toggleAudio();
      }
    });
  }
}
