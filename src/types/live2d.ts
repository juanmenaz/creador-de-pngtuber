import type { Vec2 } from './pngremix';

export interface Live2DParameter {
  id: string;
  name: string;
  min: number;
  max: number;
  defaultValue: number;
  value: number;
}

/**
 * 2D Warp Deformer + Rotation Deformer pose for a specific layer at a specific parameter keyvalue.
 */
export interface DeformerKeyPose {
  keyValue: number; // e.g. -30, 0, 30 or 0, 1
  posOffset: Vec2; // translation delta
  rotOffset: number; // rotation delta (degrees)
  scaleOffset: Vec2; // additive scale delta (0, 0 = 1x, 1x)
  opacity: number; // 0..1
  gridCols: number; // default 3 (4x4 vertices)
  gridRows: number; // default 3 (4x4 vertices)
  warpOffsets: Vec2[]; // (gridCols+1)*(gridRows+1) vertex offsets in local sprite px
}

/**
 * Keyframes bound to a parameter for a single sprite_id:
 * Record<paramId, DeformerKeyPose[]>
 */
export type SpriteParameterBindings = Record<string, DeformerKeyPose[]>;

/**
 * Map of sprite_id -> SpriteParameterBindings
 */
export type RigParameterBindings = Record<number, SpriteParameterBindings>;

/**
 * Direct base Warp Deformer mesh per sprite_id (applied at rest even without parameter bindings)
 */
export interface BaseWarpDeformer {
  gridCols: number;
  gridRows: number;
  warpOffsets: Vec2[];
  rotPivotOffset: Vec2;
}

export interface Live2DPhysicsConfig {
  enabled: boolean;
  tailWagAmp: number; // degrees multiplier (default 1.0)
  tailWagSpeed: number; // frequency multiplier (default 1.0)
  stiffness: number; // 0.1..2.0
  damping: number; // 0.1..2.0
  windX: number; // -20..20 wind force
  gravityY: number; // -20..20 gravity
}

export interface Live2DExpressionPreset {
  id: string;
  name: string;
  hotkey: string;
  rigStateIndex?: number;
  paramOverrides: Record<string, number>;
}

export interface MotionTrackPoint {
  time: number; // seconds
  value: number;
}

export interface Live2DMotionClip {
  id: string;
  name: string;
  duration: number; // seconds
  fps: number;
  loop: boolean;
  tracks: Record<string, MotionTrackPoint[]>; // paramId -> sorted keyframes
}

export function createZeroWarpOffsets(cols = 3, rows = 3): Vec2[] {
  const count = (cols + 1) * (rows + 1);
  return Array.from({ length: count }, () => ({ x: 0, y: 0 }));
}

export const DEFAULT_LIVE2D_PARAMETERS: Live2DParameter[] = [
  { id: 'ParamAngleX', name: 'Ángulo Cabeza X', min: -30, max: 30, defaultValue: 0, value: 0 },
  { id: 'ParamAngleY', name: 'Ángulo Cabeza Y', min: -30, max: 30, defaultValue: 0, value: 0 },
  { id: 'ParamAngleZ', name: 'Inclinación Cabeza Z', min: -30, max: 30, defaultValue: 0, value: 0 },
  { id: 'ParamBodyAngleX', name: 'Cuerpo Giro X', min: -10, max: 10, defaultValue: 0, value: 0 },
  { id: 'ParamEyeOpen', name: 'Apertura Ojos', min: 0, max: 1, defaultValue: 1, value: 1 },
  { id: 'ParamEyeBallX', name: 'Mirada Iris X', min: -1, max: 1, defaultValue: 0, value: 0 },
  { id: 'ParamEyeBallY', name: 'Mirada Iris Y', min: -1, max: 1, defaultValue: 0, value: 0 },
  { id: 'ParamMouthOpenY', name: 'Apertura Boca', min: 0, max: 1, defaultValue: 0, value: 0 },
  { id: 'ParamBreath', name: 'Respiración', min: 0, max: 1, defaultValue: 0.5, value: 0.5 },
  { id: 'ParamTailWag', name: 'Ondulación Cola', min: -1, max: 1, defaultValue: 0, value: 0 },
];

export const DEFAULT_LIVE2D_PHYSICS: Live2DPhysicsConfig = {
  enabled: true,
  tailWagAmp: 1.0,
  tailWagSpeed: 1.0,
  stiffness: 1.0,
  damping: 0.85,
  windX: 0,
  gravityY: 0,
};

export const DEFAULT_LIVE2D_EXPRESSIONS: Live2DExpressionPreset[] = [
  {
    id: 'exp-idle',
    name: 'Idle Natural',
    hotkey: '1',
    rigStateIndex: 0,
    paramOverrides: {},
  },
  {
    id: 'exp-drawing',
    name: 'Modo Dibujo',
    hotkey: '2',
    rigStateIndex: 1,
    paramOverrides: { ParamAngleZ: -6, ParamAngleY: -8 },
  },
  {
    id: 'exp-gaming',
    name: 'Modo Gaming',
    hotkey: '3',
    rigStateIndex: 2,
    paramOverrides: { ParamAngleY: -5, ParamBodyAngleX: 3 },
  },
  {
    id: 'exp-tilt-happy',
    name: 'Inclinación Tierna',
    hotkey: '4',
    rigStateIndex: 0,
    paramOverrides: { ParamAngleZ: 16, ParamAngleX: 10, ParamTailWag: 0.7 },
  },
  {
    id: 'exp-look-side',
    name: 'Mirada Lateral',
    hotkey: '5',
    rigStateIndex: 0,
    paramOverrides: { ParamAngleX: -22, ParamEyeBallX: -0.8, ParamBodyAngleX: -6 },
  },
];

export const STARTER_MOTION_CLIPS: Live2DMotionClip[] = [
  {
    id: 'clip-idle-sway',
    name: 'Idle Respiración 2.5D',
    duration: 4.0,
    fps: 60,
    loop: true,
    tracks: {
      ParamAngleX: [
        { time: 0, value: 0 },
        { time: 1.0, value: 8 },
        { time: 2.0, value: 0 },
        { time: 3.0, value: -8 },
        { time: 4.0, value: 0 },
      ],
      ParamAngleZ: [
        { time: 0, value: 0 },
        { time: 1.0, value: 5 },
        { time: 3.0, value: -5 },
        { time: 4.0, value: 0 },
      ],
      ParamBreath: [
        { time: 0, value: 0 },
        { time: 2.0, value: 1 },
        { time: 4.0, value: 0 },
      ],
      ParamTailWag: [
        { time: 0, value: -0.6 },
        { time: 1.0, value: 0.6 },
        { time: 2.0, value: -0.6 },
        { time: 3.0, value: 0.6 },
        { time: 4.0, value: -0.6 },
      ],
    },
  },
  {
    id: 'clip-greet',
    name: 'Saludo y Asentir',
    duration: 2.4,
    fps: 60,
    loop: false,
    tracks: {
      ParamAngleY: [
        { time: 0, value: 0 },
        { time: 0.4, value: -18 },
        { time: 0.8, value: 10 },
        { time: 1.2, value: -14 },
        { time: 1.8, value: 4 },
        { time: 2.4, value: 0 },
      ],
      ParamAngleZ: [
        { time: 0, value: 0 },
        { time: 0.6, value: 14 },
        { time: 1.6, value: -8 },
        { time: 2.4, value: 0 },
      ],
      ParamMouthOpenY: [
        { time: 0, value: 0 },
        { time: 0.5, value: 0.8 },
        { time: 1.5, value: 0.6 },
        { time: 2.4, value: 0 },
      ],
    },
  },
];
