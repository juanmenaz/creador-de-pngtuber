import type { ExpressionId, PartAsset, RemixVariant, SceneId, TailMode } from '../types/pngtuber';

export interface ColorSwatch {
  id: string;
  label: string;
  hex: string;
}

export const SKIN_SWATCHES: ColorSwatch[] = [
  { id: 'original', label: 'Base Gris', hex: '#ffffff' },
  { id: 'porcelain', label: 'Porcelana', hex: '#ffece2' },
  { id: 'natural', label: 'Natural', hex: '#fbd5bd' },
  { id: 'tan', label: 'Bronceado', hex: '#e3ac87' },
  { id: 'olive', label: 'Oliva', hex: '#cc9773' },
  { id: 'deep', label: 'Oscuro', hex: '#946148' },
  { id: 'lavender', label: 'Fantasía Lila', hex: '#e0d6ff' },
  { id: 'mint', label: 'Slime Menta', hex: '#c8f7e4' },
];

export const COLOR_SWATCHES: ColorSwatch[] = [
  { id: 'white', label: 'Blanco / Plata', hex: '#f4f6fa' },
  { id: 'obsidian', label: 'Negro Azabache', hex: '#2a2f3d' },
  { id: 'espresso', label: 'Café Espresso', hex: '#634137' },
  { id: 'sakura', label: 'Rosa Sakura', hex: '#f9a8d4' },
  { id: 'crimson', label: 'Rojo Carmesí', hex: '#e11d48' },
  { id: 'amber', label: 'Ámbar / Miel', hex: '#f59e0b' },
  { id: 'emerald', label: 'Esmeralda', hex: '#10b981' },
  { id: 'cyan', label: 'Cian Cyber', hex: '#22d3ee' },
  { id: 'indigo', label: 'Azul Índigo', hex: '#4f46e5' },
  { id: 'violet', label: 'Violeta Astral', hex: '#a855f7' },
];

export const TAIL_MODES: { id: TailMode; label: string }[] = [
  { id: 'none', label: 'Sin cola' },
  { id: 'tail-1', label: 'Cola 1' },
  { id: 'tail-2', label: 'Cola 2' },
  { id: 'tail-3', label: 'Cola 3' },
  { id: 'all', label: 'Todas (3)' },
];

// Modular parts calibrated to the 922x1823 sample.pngremix coordinate space.
// Kept empty by default so the pure .pngremix base model is used without pre-built outfits.
export const PART_CATALOG: PartAsset[] = [];

export const DEFAULT_CUSTOM_SLOT_LAYOUT: Record<
  'hair' | 'outfit' | 'wings' | 'accessory',
  Omit<PartAsset, 'id' | 'label' | 'slot' | 'url'>
> = {
  hair: { anchorNode: 'Head', offsetX: 0, offsetY: 16, width: 340, height: 380, zOffset: 36 },
  outfit: { anchorNode: 'Torso', offsetX: 0, offsetY: 95, width: 440, height: 700, zOffset: 0.5 },
  wings: { anchorNode: 'Torso', offsetX: 0, offsetY: -75, width: 940, height: 560, zOffset: -55 },
  accessory: { anchorNode: 'Head', offsetX: 0, offsetY: -50, width: 260, height: 220, zOffset: 50 },
};

export const SCENES: { id: SceneId; label: string; gradient?: string }[] = [
  { id: 'sunny-cafe', label: 'Café soleado', gradient: 'from-amber-950 via-orange-950/90 to-stone-950' },
  { id: 'lofi-bedroom', label: 'Dormitorio lo-fi', gradient: 'from-indigo-950 via-purple-950 to-slate-950' },
  { id: 'sakura-class', label: 'Aula de sakura', gradient: 'from-rose-950 via-pink-950/90 to-slate-950' },
  { id: 'starlight-atelier', label: 'Atelier estelar', gradient: 'from-violet-950 via-indigo-950 to-zinc-950' },
  { id: 'neon-terrace', label: 'Terraza de neón', gradient: 'from-cyan-950 via-fuchsia-950/80 to-slate-950' },
  { id: 'dark-studio', label: 'Estudio oscuro', gradient: 'from-zinc-900 via-zinc-950 to-black' },
  { id: 'transparent', label: 'Transparente' },
  { id: 'green-screen', label: 'Verde OBS' },
];

export const EXPRESSIONS: { id: ExpressionId; key: string; label: string }[] = [
  { id: 'idle', key: '1', label: 'Idle' },
  { id: 'drawing', key: '2', label: 'Dibujar' },
  { id: 'gaming', key: '3', label: 'Gaming' },
  { id: 'nod', key: '4', label: 'Asentir' },
  { id: 'shake', key: '5', label: 'Negar' },
];

export const DEFAULT_VARIANT: RemixVariant = {
  id: 'base-remix-default',
  name: 'Modelo Base (.pngremix)',
  bodyType: 'female',
  skinTone: '#ffffff',
  irisColor: '#ffffff',
  tailMode: 'tail-3',
  tailColor: '#f4f6fa',
  earsVisible: true,
  earsColor: '#ffffff',
  hairId: 'none',
  hairColor: '#ffffff',
  outfitId: 'none',
  outfitColor: '#ffffff',
  wingsId: 'none',
  wingsColor: '#ffffff',
  accessoryId: 'none',
  accessoryColor: '#ffffff',
  customParts: {},
  layerOverrides: {},
};

export const STARTER_VARIANTS: RemixVariant[] = [
  DEFAULT_VARIANT,
  {
    ...DEFAULT_VARIANT,
    id: 'base-remix-male',
    name: 'Base Masculina (.pngremix)',
    bodyType: 'male',
    tailMode: 'none',
  },
];

export function randomizeVariant(current: RemixVariant): RemixVariant {
  const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
  const skin = pick(SKIN_SWATCHES).hex;

  return {
    ...current,
    bodyType: Math.random() > 0.5 ? 'female' : 'male',
    skinTone: skin,
    earsColor: skin,
    irisColor: pick(COLOR_SWATCHES).hex,
    tailMode: pick(TAIL_MODES).id,
    tailColor: pick(COLOR_SWATCHES).hex,
  };
}
