import './styles/main.css';
import { AssetManager } from './engine/assets';
import { SilatAudioEngine } from './engine/audio';
import { createWebGPURendererContext } from './engine/renderer';
import { MatchEngine } from './game/match';
import { MultiplayerClient } from './game/netcode';
import { GameUIController } from './ui/ui';

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  if (!canvas) throw new Error('Missing #game-canvas');

  const statusEl = document.getElementById('loading-status');
  const setStatus = (msg: string) => {
    if (statusEl) statusEl.textContent = msg;
  };

  try {
    setStatus('Initializing Three.js WebGPURenderer & TSL pipeline...');
    const ctx = await createWebGPURendererContext(canvas);

    const assets = new AssetManager(ctx.renderer);
    const audio = new SilatAudioEngine();

    let ui!: GameUIController;
    let engine!: MatchEngine;

    const netcode = new MultiplayerClient({
      onStatusChange: (status, detail) => ui?.updateWsStatus(status, detail),
      onPingUpdate: (rtt) => ui?.updatePing(rtt),
      onQueueWaiting: (pos) => ui?.setLobbyMessage(`Queued for Quick Match (position #${pos}). Waiting for opponent...`),
      onRoomJoined: (room, slot) => ui?.updateLobbyRoom(room, slot),
      onRoomUpdated: (room) => {
        if (netcode.slot !== null) ui?.updateLobbyRoom(room, netcode.slot);
      },
      onMatchStart: (room) => {
        const p1 = room.fighters[0] ?? 'satria';
        const p2 = room.fighters[1] ?? 'kirana';
        const mySlot = netcode.slot ?? 0;
        void ui?.launchMatch('online_ws', p1, p2, room.stageId, mySlot);
      },
      onRemoteFrame: (slot, _frame, _input, state) => {
        if (state && engine) {
          engine.applyRemoteSnapshot(slot, state);
        }
      },
      onRoundSync: (winnerSlot, roundNum) => engine?.applyRemoteRoundSync(winnerSlot, roundNum),
      onRematchStart: (room) => {
        const p1 = room.fighters[0] ?? 'satria';
        const p2 = room.fighters[1] ?? 'kirana';
        void ui?.launchMatch('online_ws', p1, p2, room.stageId, netcode.slot ?? 0);
      },
      onOpponentLeft: (reason) => {
        ui?.showCallout('OPPONENT LEFT', reason, 'crimson');
        ui?.setLobbyMessage(reason);
      },
      onError: (msg) => ui?.setLobbyMessage(`Error: ${msg}`),
    });

    engine = new MatchEngine(ctx, assets, audio, {
      onHudUpdate: (hud) => ui?.updateHud(hud),
      onCallout: (title, sub, tone) => ui?.showCallout(title, sub, tone),
      onHitBanner: (evt) => ui?.showHitTag(evt),
      onMatchOver: (_winner, name, p1R, p2R) => ui?.showVictory(name, p1R, p2R),
    });
    engine.netcode = netcode;

    ui = new GameUIController(engine, assets, audio, netcode);
    ui.setLoadingProgress(40, 'Loading Meshopt GLB + KTX2 assets from Cloudflare Worker CDN...');

    await assets.preloadCoreRoster();
    ui.setLoadingProgress(75, 'Booting Rapier3D WASM at fixed 120Hz...');

    await engine.init();
    ui.setLoadingProgress(100, 'Arena ready!');
    ui.revealTitle(ctx.backendLabel);

    // Expose read-only debug handle for inspection & automated verification
    (window as unknown as Record<string, unknown>).__SILAT_GAME__ = {
      backend: ctx.backendLabel,
      cdnBaseUrl: assets.cdnBaseUrl,
      wsUrl: netcode.wsUrl,
      engine,
      ui,
      netcode,
    };
  } catch (err) {
    console.error('Sang Pendekar init error:', err);
    setStatus(`Initialization error: ${err instanceof Error ? err.message : String(err)}`);
  }
}

void bootstrap();
