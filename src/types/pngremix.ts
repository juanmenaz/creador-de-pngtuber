export interface RgbaColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface PngRemixNodeState {
  visible: boolean;
  folder: boolean;
  position: Vec2;
  offset: Vec2;
  scale: Vec2;
  rotation: number;
  z_index: number;
  should_talk: boolean;
  open_mouth: boolean;
  should_blink: boolean;
  open_eyes: boolean;
  hframes: number;
  vframes: number;
  animation_speed: number;
  frame: number;
  tint: RgbaColor;
  colored: RgbaColor;
  blend_mode: string;
  clip: number;
  xAmp: number;
  xFrq: number;
  yAmp: number;
  yFrq: number;
  wiggle: boolean;
  wiggle_amp: number;
  wiggle_freq: number;
  // WiggleApp (wiggly_appendage_2d) native fields
  wiggle_segm: number;
  segm_length: number;
  appendage_angle: number;
  auto_wag: boolean;
  wag_speed: number;
  wag_freq: number;
  wiggle_max_angle: number;
  wiggle_gravity: Vec2;
  flip_sprite_h: boolean;
  flip_sprite_v: boolean;
  ignore_bounce: boolean;
}

export interface PngRemixNode {
  sprite_id: number;
  parent_id: number;
  sprite_name: string;
  sprite_type: string; // 'Sprite2D' | 'WiggleApp' | 'Comment' | etc.
  image_id: number;
  layer_color: RgbaColor;
  flipped_h: boolean;
  flipped_v: boolean;
  states: PngRemixNodeState[];
}

export interface PngRemixImage {
  id: number;
  image_name: string;
  url: string;
  trimmed: boolean;
  offset: Vec2;
}

export interface PngRemixLayerOverride {
  visible?: boolean;
  tintHex?: string;
  customUrl?: string;
  blendMode?: GlobalCompositeOperation;
  opacity?: number;
  clipToParent?: boolean;
}

export interface PngRemixModel {
  id: string;
  name: string;
  version: string;
  stateCount: number;
  activeStateIndex: number;
  nodes: PngRemixNode[];
  images: Record<number, PngRemixImage>;
  overrides: Record<number, PngRemixLayerOverride>;
}
