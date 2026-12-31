export type FighterId = 'satria' | 'kirana' | 'ki_ageng' | 'bima' | 'nayla';

export type WeaponType = 'keris' | 'karambit_dual' | 'keris_garuda' | 'golok' | 'karambit_stealth';

export interface FighterPalette {
  skin: string;
  skinShadow: string;
  hair: string;
  tunic: string;
  tunicTrim: string;
  batikPrimary: string;
  batikSecondary: string;
  batikAccent: string;
  leather: string;
  brass: string;
  trousers: string;
  boots: string;
  auraColor: string;
  emissiveAccent: string;
}

export interface FighterSpec {
  id: FighterId;
  name: string;
  title: string;
  archetype: string;
  silatStyle: string;
  origin: string;
  heightCm: number;
  scale: number;
  build: 'balanced' | 'athletic_female' | 'elder_master' | 'heavy_muscular' | 'stealth_female';
  maxHealth: number;
  walkSpeed: number;
  backdashSpeed: number;
  sidestepSpeed: number;
  powerMultiplier: number;
  weight: number;
  weaponType: WeaponType;
  weaponName: string;
  jurusName: string;
  jurusDescription: string;
  bio: string;
  modelFile: string;
  portraitFile: string;
  palette: FighterPalette;
  stats: {
    power: number;
    speed: number;
    range: number;
    technique: number;
  };
}

export const FIGHTERS: readonly FighterSpec[] = [
  {
    id: 'satria',
    name: 'SATRIA',
    title: 'Pencak Silat Warrior',
    archetype: 'Balanced All-Rounder',
    silatStyle: 'Setia Hati Keraton',
    origin: 'Yogyakarta, Java',
    heightCm: 178,
    scale: 1.0,
    build: 'balanced',
    maxHealth: 180,
    walkSpeed: 3.15,
    backdashSpeed: 2.85,
    sidestepSpeed: 3.8,
    powerMultiplier: 1.0,
    weight: 1.0,
    weaponType: 'keris',
    weaponName: 'Keris Pusaka',
    jurusName: 'TUSUKAN KERIS NAGA',
    jurusDescription: 'Draws the wavy Keris Pusaka for a blazing 3-slash crimson spiral finishing strike.',
    bio: 'Sworn guardian of the royal pendopo, balancing textbook kuda-kuda footwork with razor-sharp counters.',
    modelFile: 'models/satria.glb',
    portraitFile: 'portraits/satria.webp',
    palette: {
      skin: '#c48d68',
      skinShadow: '#8d5b3e',
      hair: '#171516',
      tunic: '#1e1d20',
      tunicTrim: '#b8904a',
      batikPrimary: '#5e1e1b',
      batikSecondary: '#2d1413',
      batikAccent: '#d29e4a',
      leather: '#5c3c28',
      brass: '#c59c4d',
      trousers: '#1a1a1d',
      boots: '#24201c',
      auraColor: '#e8a238',
      emissiveAccent: '#ff7b29',
    },
    stats: { power: 8, speed: 8, range: 8, technique: 9 },
  },
  {
    id: 'kirana',
    name: 'KIRANA',
    title: 'Garuda Blade Warrior',
    archetype: 'Speed & Counter-Hit',
    silatStyle: 'Silat Garuda Merah',
    origin: 'Bandung, West Java',
    heightCm: 168,
    scale: 0.945,
    build: 'athletic_female',
    maxHealth: 170,
    walkSpeed: 3.55,
    backdashSpeed: 3.25,
    sidestepSpeed: 4.35,
    powerMultiplier: 0.96,
    weight: 0.9,
    weaponType: 'karambit_dual',
    weaponName: 'Karambit Garuda',
    jurusName: 'CAKAR GARUDA KEMBAR',
    jurusDescription: 'Unsheathes twin curved Karambit blades in a whirlwind crimson cross-rending combo.',
    bio: 'Fierce disciple bearing the golden Garuda crest, famous for lightning sidesteps and ruthless counter strings.',
    modelFile: 'models/kirana.glb',
    portraitFile: 'portraits/kirana.webp',
    palette: {
      skin: '#cea07c',
      skinShadow: '#986a4c',
      hair: '#181414',
      tunic: '#1d1d21',
      tunicTrim: '#c49849',
      batikPrimary: '#7d1e1e',
      batikSecondary: '#3b1111',
      batikAccent: '#dfaf55',
      leather: '#583826',
      brass: '#cc9f4b',
      trousers: '#19191d',
      boots: '#29201a',
      auraColor: '#df3c2d',
      emissiveAccent: '#ff5138',
    },
    stats: { power: 7, speed: 10, range: 7, technique: 9 },
  },
  {
    id: 'ki_ageng',
    name: 'KI AGENG',
    title: 'Grandmaster Pendekar',
    archetype: 'Technical Parry Master',
    silatStyle: 'Cimande Sepuh',
    origin: 'Surakarta, Central Java',
    heightCm: 172,
    scale: 0.968,
    build: 'elder_master',
    maxHealth: 175,
    walkSpeed: 3.0,
    backdashSpeed: 2.95,
    sidestepSpeed: 3.9,
    powerMultiplier: 1.04,
    weight: 0.96,
    weaponType: 'keris_garuda',
    weaponName: 'Keris Garuda Sepuh',
    jurusName: 'SABETAN BATIN PENDEKAR',
    jurusDescription: 'Channels inner tenaga dalam through his Garuda-hilted Keris for an unstoppable emerald shockwave.',
    bio: 'Venerable elder of the Nusantara silat lineage whose serene palms redirect thunderous blows effortlessly.',
    modelFile: 'models/ki_ageng.glb',
    portraitFile: 'portraits/ki_ageng.webp',
    palette: {
      skin: '#be8a66',
      skinShadow: '#85583c',
      hair: '#878b8e',
      tunic: '#20262b',
      tunicTrim: '#b49e55',
      batikPrimary: '#243c2a',
      batikSecondary: '#16241b',
      batikAccent: '#cbb25a',
      leather: '#5e3c25',
      brass: '#bfa354',
      trousers: '#1a1c1f',
      boots: '#453020',
      auraColor: '#48b878',
      emissiveAccent: '#5cf2a0',
    },
    stats: { power: 8, speed: 7, range: 8, technique: 10 },
  },
  {
    id: 'bima',
    name: 'BIMA',
    title: 'Pendekar Harimau',
    archetype: 'Heavy Grappler & Bruiser',
    silatStyle: 'Silek Harimau Minang',
    origin: 'Padang, West Sumatra',
    heightCm: 188,
    scale: 1.06,
    build: 'heavy_muscular',
    maxHealth: 205,
    walkSpeed: 2.75,
    backdashSpeed: 2.45,
    sidestepSpeed: 3.3,
    powerMultiplier: 1.18,
    weight: 1.18,
    weaponType: 'golok',
    weaponName: 'Golok Harimau',
    jurusName: 'TEBASAN BELANG HARIMAU',
    jurusDescription: 'Unleashes the heavy Golok Harimau in a ground-shattering overhead cleave of golden flame.',
    bio: 'Towering titan clad in brass tiger-head armor, blending ferocious low Harimau stances with crushing grapples.',
    modelFile: 'models/bima.glb',
    portraitFile: 'portraits/bima.webp',
    palette: {
      skin: '#b87f5a',
      skinShadow: '#7f4f33',
      hair: '#181412',
      tunic: '#201e1c',
      tunicTrim: '#a87d3c',
      batikPrimary: '#6d251e',
      batikSecondary: '#361411',
      batikAccent: '#d6a44e',
      leather: '#5d3922',
      brass: '#c99c47',
      trousers: '#1c1b1b',
      boots: '#3d2c20',
      auraColor: '#f28c28',
      emissiveAccent: '#ffb738',
    },
    stats: { power: 10, speed: 6, range: 9, technique: 7 },
  },
  {
    id: 'nayla',
    name: 'NAYLA',
    title: 'Pesilat Bayangan',
    archetype: 'Stealth Rushdown Mixup',
    silatStyle: 'Silat Bayangan Malam',
    origin: 'Banten, Java',
    heightCm: 165,
    scale: 0.93,
    build: 'stealth_female',
    maxHealth: 165,
    walkSpeed: 3.7,
    backdashSpeed: 3.4,
    sidestepSpeed: 4.55,
    powerMultiplier: 0.94,
    weight: 0.88,
    weaponType: 'karambit_stealth',
    weaponName: 'Karambit Bayangan',
    jurusName: 'TARIAN BAYANGAN MALAM',
    jurusDescription: 'Vanishes behind an indigo veil before striking with twin blackened Karambit fangs from every angle.',
    bio: 'Phantom operative of the night watch, overwhelming foes with feints, low sweeps, and relentless blade pressure.',
    modelFile: 'models/nayla.glb',
    portraitFile: 'portraits/nayla.webp',
    palette: {
      skin: '#cca07e',
      skinShadow: '#94674a',
      hair: '#131418',
      tunic: '#181b21',
      tunicTrim: '#7c6b4d',
      batikPrimary: '#242938',
      batikSecondary: '#151822',
      batikAccent: '#8d836b',
      leather: '#352b25',
      brass: '#8d7a52',
      trousers: '#16181f',
      boots: '#1b1d22',
      auraColor: '#5c84d6',
      emissiveAccent: '#80b3ff',
    },
    stats: { power: 7, speed: 10, range: 7, technique: 9 },
  },
] as const;

export const FIGHTER_MAP: Record<FighterId, FighterSpec> = Object.fromEntries(
  FIGHTERS.map((f) => [f.id, f])
) as Record<FighterId, FighterSpec>;
