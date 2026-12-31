# SANG PENDEKAR — Nusantara 3D Pencak Silat Fighter

A Tekken-inspired 3D Pencak Silat fighting game featuring 5 rigged warriors, 3 Nusantara arenas, 4-limb combat with 3D sidestepping, launchers & air juggles, Rage Art **Jurus Pamungkas** weapon finishers, and live WebSocket multiplayer.

## Architecture & Stack

| Layer | Implementation |
| --- | --- |
| **Rendering** | Three.js `WebGPURenderer` (`three/webgpu`) with custom **TSL** (`three/tsl`) NodeMaterial shaders |
| **UI** | Plain semantic HTML/CSS overlaid over the canvas with **GSAP** timelines (zero React) |
| **Physics** | **Rapier3D (WebAssembly)** stepped at a fixed **120 Hz** (`FIXED_DT = 1/120`) with render interpolation |
| **3D Assets** | Sculpted 23-bone rigged `.glb` fighters (24 animations each) & stages with **Meshopt** (`EXT_meshopt_compression`) & **BasisU KTX2** (`KHR_texture_basisu`) |
| **Hosting** | Frontend configured for **Vercel** (`vercel.json`); heavy `.glb`, `.ktx2`, & `.wasm` decoders served by a **Cloudflare Worker + R2** (`apps/asset-worker`) |
| **Multiplayer** | **WebSockets** (`apps/multiplayer-server`) supporting Quick Match, Private Room codes, RTT ping, live sync & Rematch |

## Playable Roster (All 5 Modeled & Rigged GLBs)

1. **Satria** (`models/satria.glb`, 178 cm) — Setia Hati Keraton · **Keris Pusaka** (`Tusukan Keris Naga`)
2. **Kirana** (`models/kirana.glb`, 168 cm) — Silat Garuda Merah · **Karambit Garuda** (`Cakar Garuda Kembar`)
3. **Ki Ageng** (`models/ki_ageng.glb`, 172 cm) — Cimande Sepuh · **Keris Garuda Sepuh** (`Sabetan Batin Pendekar`)
4. **Bima** (`models/bima.glb`, 188 cm) — Silek Harimau Minang · **Golok Harimau** (`Tebasan Belang Harimau`)
5. **Nayla** (`models/nayla.glb`, 165 cm) — Silat Bayangan Malam · **Karambit Bayangan** (`Tarian Bayangan Malam`)

## Controls (Tekken 4-Limb Layout)

### Player 1 (Keyboard / Gamepad 1)
- **Move**: `A` / `D` | **Crouch**: `S` | **3D Sidestep**: `W` / `Q` / `E`
- **Left Punch (1)**: `U` | **Right Punch (2)**: `I` | **Left Kick (3)**: `J` | **Right Kick (4)**: `K`
- **Guard**: `H` (or Hold Back) | **Throw (`Bantingan`)**: `O` or `U+J`
- **Jurus Pamungkas (Rage Art)**: `L` or `Space` or `U+I` (when HP ≤ 32% or Rage full)
- **Combos & Launchers**: `U, I, K` (`1,2,4`), `U, U, I` (`1,1,2`), `J, K` (`3,4`), `S+D+I` (`d/f+2` Launcher -> Air Juggle!), `S+K` (`d+4` Sweep)

### Player 2 (Local 2-Player / Gamepad 2)
- **Move**: `←` / `→` | **Crouch**: `↓` | **3D Sidestep**: `↑` / `Numpad 0`
- **LP/RP/LK/RK**: `Numpad 4` / `5` / `1` / `2` | **Guard**: `Numpad 3` | **Throw**: `Numpad 6` | **Jurus**: `Enter` / `Numpad +`

## Local Development

```bash
npm install
npm run build:assets   # Regenerates all Meshopt GLBs, KTX2 textures, and portraits
npm run dev            # Launches Asset Worker (:8787), WebSocket Server (:8080), and Vite Web (:5173)
```

## Production Deployment

1. **Cloudflare Worker + R2 (Heavy 3D Assets)**:
   ```bash
   cd apps/asset-worker
   npx wrangler r2 bucket create sang-pendekar-assets
   npm run upload:r2
   npm run deploy
   ```
2. **WebSocket Multiplayer Server**:
   Deploy `apps/multiplayer-server` (`npm run build && npm start`) to Fly.io, Railway, or Render.
3. **Vercel Frontend**:
   Connect repo to Vercel (uses root `vercel.json`) and set `VITE_ASSET_CDN_URL` and `VITE_WS_URL`.
