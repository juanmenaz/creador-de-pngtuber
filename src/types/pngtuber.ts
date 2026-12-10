import type { PngRemixLayerOverride } from './pngremix';

export type BodyType = 'female' | 'male';
export type PartSlot = 'hair' | 'outfit' | 'wings' | 'accessory';
export type TailMode = 'none' | 'tail-1' | 'tail-2' | 'tail-3' | 'all';

export interface PartAsset {
  id: string;
  label: string;
  slot: PartSlot;
  url: string;
  anchorNode: 'Head' | 'Torso';
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
  zOffset: number;
}

export interface RemixVariant {
  id: string;
  name: string;
  bodyType: BodyType;
  skinTone: string;
  irisColor: string;
  tailMode: TailMode;
  tailColor: string;
  earsVisible: boolean;
  earsColor: string;
  hairId: string;
  hairColor: string;
  outfitId: string;
  outfitColor: string;
  wingsId: string;
  wingsColor: string;
  accessoryId: string;
  accessoryColor: string;
  customParts: Partial<Record<PartSlot, string>>;
  layerOverrides: Record<number, PngRemixLayerOverride>;
}

export type ExpressionId = 'idle' | 'drawing' | 'gaming' | 'nod' | 'shake';

export type SceneId =
  | 'sunny-cafe'
  | 'lofi-bedroom'
  | 'sakura-class'
  | 'starlight-atelier'
  | 'neon-terrace'
  | 'dark-studio'
  | 'transparent'
  | 'green-screen'
  | 'custom';

export type FramingMode = 'bust' | 'full';

export type DockTab =
  | 'builder'
  | 'live2d'
  | 'characters'
  | 'ai-studio'
  | 'layers'
  | 'stream';

export interface MotionSettings {
  enabled: boolean;
  headSway: number;
  breathing: number;
  mouthSensitivity: number;
  mouseFollow: boolean;
  squish: boolean;
  dimWhenSilent: boolean;
  rainbowEffect: boolean;
}

export interface MicSettings {
  enabled: boolean;
  deviceId: string;
  threshold: number;
  sensitivity: number;
  testMouth: boolean;
}
