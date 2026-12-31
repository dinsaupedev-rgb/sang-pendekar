export type StageId = 'keraton_pendopo' | 'candi_senja' | 'gelanggang_bambu';

export interface StageSpec {
  id: StageId;
  name: string;
  subtitle: string;
  location: string;
  description: string;
  arenaRadius: number;
  floorColor: string;
  floorAccent: string;
  skyTop: string;
  skyHorizon: string;
  fogColor: string;
  fogDensity: number;
  sunColor: string;
  sunIntensity: number;
  sunPosition: [number, number, number];
  ambientColor: string;
  ambientIntensity: number;
  rimLightColor: string;
  torchPositions: [number, number, number][];
  propModelFile: string;
  wetness: number;
  mistColor: string;
}

export const STAGES: readonly StageSpec[] = [
  {
    id: 'keraton_pendopo',
    name: 'KERATON PENDOPO',
    subtitle: 'Torchlit Royal Courtyard',
    location: 'Yogyakarta Palace Grounds',
    description: 'Carved teak pillars, blazing brass braziers, and rain-kissed basalt stone under a twilight moon.',
    arenaRadius: 7.4,
    floorColor: '#25211e',
    floorAccent: '#6b4f2b',
    skyTop: '#0d101b',
    skyHorizon: '#2a1c19',
    fogColor: '#1a1414',
    fogDensity: 0.024,
    sunColor: '#ffad5c',
    sunIntensity: 2.8,
    sunPosition: [7, 11, 8],
    ambientColor: '#4c5775',
    ambientIntensity: 0.85,
    rimLightColor: '#ff9642',
    torchPositions: [
      [-6.5, 2.4, -5.5],
      [6.5, 2.4, -5.5],
      [-7.2, 2.4, 2.5],
      [7.2, 2.4, 2.5],
    ],
    propModelFile: 'models/stage_pendopo.glb',
    wetness: 0.62,
    mistColor: '#c97e42',
  },
  {
    id: 'candi_senja',
    name: 'CANDI SENJA',
    subtitle: 'Ancient Volcanic Temple',
    location: 'Magelang Highland Ruins',
    description: 'Weathered andesite stupas and relief walls bathed in blazing Nusantara dusk.',
    arenaRadius: 7.6,
    floorColor: '#3a332d',
    floorAccent: '#825236',
    skyTop: '#1b1429',
    skyHorizon: '#b94e2c',
    fogColor: '#462621',
    fogDensity: 0.02,
    sunColor: '#ff7a3b',
    sunIntensity: 3.4,
    sunPosition: [-10, 6.5, -9],
    ambientColor: '#8d5b54',
    ambientIntensity: 0.9,
    rimLightColor: '#ffaa55',
    torchPositions: [
      [-6.2, 1.9, -6.0],
      [6.2, 1.9, -6.0],
    ],
    propModelFile: 'models/stage_candi.glb',
    wetness: 0.25,
    mistColor: '#e07a47',
  },
  {
    id: 'gelanggang_bambu',
    name: 'GELANGGANG BAMBU',
    subtitle: 'Mist-Shrouded Bamboo Ring',
    location: 'West Java Mountain Grove',
    description: 'Swaying emerald bamboo stalks, stone gapura gates, and silver mountain mist drifting across packed earth.',
    arenaRadius: 7.2,
    floorColor: '#262920',
    floorAccent: '#465438',
    skyTop: '#0d1b20',
    skyHorizon: '#2e494a',
    fogColor: '#1d2f31',
    fogDensity: 0.028,
    sunColor: '#b7e6dc',
    sunIntensity: 2.5,
    sunPosition: [5, 13, -7],
    ambientColor: '#567876',
    ambientIntensity: 0.95,
    rimLightColor: '#8be3cb',
    torchPositions: [
      [-5.8, 1.7, -5.8],
      [5.8, 1.7, -5.8],
    ],
    propModelFile: 'models/stage_bambu.glb',
    wetness: 0.4,
    mistColor: '#78b8ad',
  },
] as const;

export const STAGE_MAP: Record<StageId, StageSpec> = Object.fromEntries(
  STAGES.map((s) => [s.id, s])
) as Record<StageId, StageSpec>;
