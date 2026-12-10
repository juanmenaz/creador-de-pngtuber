import { DEFAULT_CUSTOM_SLOT_LAYOUT, PART_CATALOG } from '../data/remixCatalog';
import type {
  BaseWarpDeformer,
  Live2DParameter,
  Live2DPhysicsConfig,
  RigParameterBindings,
} from '../types/live2d';
import type { PngRemixModel, PngRemixNode, PngRemixNodeState, Vec2 } from '../types/pngremix';
import type {
  ExpressionId,
  FramingMode,
  MotionSettings,
  PartSlot,
  RemixVariant,
} from '../types/pngtuber';
import {
  drawWarpedMesh,
  drawWiggleAppendage,
  evaluateSpriteBindings,
} from './meshDeformer';

export interface SelectedDeformerScreenInfo {
  spriteId: number;
  worldMatrix: DOMMatrix; // full canvas-space transform of the sprite center
  dstX: number;
  dstY: number;
  dstW: number;
  dstH: number;
  gridCols: number;
  gridRows: number;
  currentWarpOffsets: Vec2[];
}

export interface RemixRenderContext {
  time: number;
  isTalking: boolean;
  isBlinking: boolean;
  expression: ExpressionId;
  framing: FramingMode;
  motion: MotionSettings;
  voiceBounce: number;
  mouseNorm: { x: number; y: number };
  triggerShake: number;
  triggerBounce: number;
  // Live2D Editor extensions
  live2dParams?: Record<string, Live2DParameter>;
  rigBindings?: RigParameterBindings;
  baseDeformers?: Record<number, BaseWarpDeformer>;
  physics?: Live2DPhysicsConfig;
  deformerEditSpriteId?: number | null;
  onSelectedDeformerInfo?: (info: SelectedDeformerScreenInfo | null) => void;
}

interface DrawItem {
  spriteId?: number;
  isWiggleApp?: boolean;
  nodeState?: PngRemixNodeState;
  img: HTMLImageElement;
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
  matrix: DOMMatrix;
  zIndex: number;
  order: number;
  tintHex?: string;
  opacity: number;
  blendMode: GlobalCompositeOperation;
  gridCols: number;
  gridRows: number;
  warpOffsets: Vec2[] | null;
}

const SKIN_NODE_NAMES = new Set([
  'torso',
  'head',
  'skin',
  'duplicateskin',
  'nose',
  'arm-r',
  'arm-l',
  'forearm',
  'hand',
  'fingers',
  'pinky',
  'thumb',
  'thumb-r',
  'thumb-l',
  'arm-draw-r',
  'arm-game-r',
  'arm-game-l',
  'chest-l',
  'chest-r',
  'thigh-l',
  'thigh-r',
  'calf-l',
  'calf-r',
  'foot-l',
  'foot-r',
  'booty-fangs',
]);

// Offscreen canvas cache per dimension or reusable scratch canvas for tinting
const tintCanvasPool: Record<string, HTMLCanvasElement> = {};
function getTintedFrame(
  img: HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  hex: string
): HTMLCanvasElement {
  const cw = Math.max(1, Math.round(sw));
  const ch = Math.max(1, Math.round(sh));
  const key = 'shared';
  let tc = tintCanvasPool[key];
  if (!tc) {
    tc = document.createElement('canvas');
    tintCanvasPool[key] = tc;
  }
  if (tc.width !== cw || tc.height !== ch) {
    tc.width = cw;
    tc.height = ch;
  }
  const tctx = tc.getContext('2d');
  if (!tctx) return tc;
  tctx.clearRect(0, 0, cw, ch);
  tctx.globalCompositeOperation = 'source-over';
  tctx.drawImage(img, sx, sy, sw, sh, 0, 0, cw, ch);
  tctx.globalCompositeOperation = 'multiply';
  tctx.fillStyle = hex;
  tctx.fillRect(0, 0, cw, ch);
  tctx.globalCompositeOperation = 'destination-in';
  tctx.drawImage(img, sx, sy, sw, sh, 0, 0, cw, ch);
  tctx.globalCompositeOperation = 'source-over';
  return tc;
}

function mapBlendMode(raw?: string, override?: GlobalCompositeOperation): GlobalCompositeOperation {
  if (override) return override;
  switch ((raw ?? 'Normal').toLowerCase()) {
    case 'multiply':
      return 'multiply';
    case 'add':
    case 'linear dodge':
      return 'lighter';
    case 'screen':
      return 'screen';
    case 'overlay':
      return 'overlay';
    default:
      return 'source-over';
  }
}

function rgbaToHex(c?: { r: number; g: number; b: number; a: number }): string | undefined {
  if (!c) return undefined;
  if (c.r >= 0.99 && c.g >= 0.99 && c.b >= 0.99) return undefined;
  const toHex = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v * 255)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(c.r)}${toHex(c.g)}${toHex(c.b)}`;
}

function isNeutralWhite(hex?: string): boolean {
  if (!hex) return true;
  const h = hex.toLowerCase();
  return h === '#ffffff' || h === '#fff';
}

export function drawPngRemixModel(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  model: PngRemixModel,
  variant: RemixVariant,
  imageCache: Record<string, HTMLImageElement>,
  rc: RemixRenderContext
) {
  const t = rc.time;
  const motionMult = rc.motion.enabled ? 1 : 0;
  const pMap = rc.live2dParams ?? {};

  const pAngleX = pMap.ParamAngleX?.value ?? 0; // -30..30
  const pAngleY = pMap.ParamAngleY?.value ?? 0; // -30..30
  const pAngleZ = pMap.ParamAngleZ?.value ?? 0; // -30..30
  const pBodyX = pMap.ParamBodyAngleX?.value ?? 0; // -10..10
  const pEyeOpen = pMap.ParamEyeOpen?.value ?? (rc.isBlinking ? 0 : 1);
  const pEyeBallX = pMap.ParamEyeBallX?.value ?? 0;
  const pEyeBallY = pMap.ParamEyeBallY?.value ?? 0;
  const pMouthOpen = pMap.ParamMouthOpenY?.value ?? (rc.isTalking ? 0.8 : 0);
  const pBreath = pMap.ParamBreath?.value ?? (Math.sin(t * 2.1) * 0.5 + 0.5);
  const pTailWag = pMap.ParamTailWag?.value ?? 0;

  const effectiveTalking = rc.isTalking || pMouthOpen > 0.18;
  const effectiveBlinking = rc.isBlinking || pEyeOpen < 0.3;

  const breathY =
    (Math.sin(t * 2.1) * 4.5 * motionMult + (pBreath - 0.5) * 8) *
    (rc.motion.breathing / 100);
  const swayRot =
    Math.sin(t * 0.9) * 0.02 * (rc.motion.headSway / 100) * motionMult +
    (rc.motion.mouseFollow ? rc.mouseNorm.x * 0.028 * motionMult : 0) +
    (pBodyX * Math.PI) / 180 * 0.45;
  const bounceY = -(rc.voiceBounce * 12 + rc.triggerBounce * 26) * motionMult;
  const squishScaleY = rc.motion.squish && motionMult ? 1 - rc.voiceBounce * 0.045 : 1;
  const squishScaleX = rc.motion.squish && motionMult ? 1 + rc.voiceBounce * 0.035 : 1;
  const shakeImpulseX = rc.triggerShake > 0 ? Math.sin(t * 48) * 14 * rc.triggerShake : 0;
  const mouseOffsetX =
    (rc.motion.mouseFollow ? rc.mouseNorm.x * 12 * motionMult : 0) + pBodyX * 1.8;
  const mouseOffsetY = rc.motion.mouseFollow ? rc.mouseNorm.y * 8 * motionMult : 0;

  const effectiveStateIdx =
    rc.expression === 'drawing'
      ? Math.min(1, model.stateCount - 1)
      : rc.expression === 'gaming'
      ? Math.min(2, model.stateCount - 1)
      : model.activeStateIndex;

  const childrenMap = new Map<number, PngRemixNode[]>();
  for (const node of model.nodes) {
    const pid = node.parent_id || 0;
    const arr = childrenMap.get(pid);
    if (arr) arr.push(node);
    else childrenMap.set(pid, [node]);
  }

  const drawItems: DrawItem[] = [];
  const anchorMatrices: Record<'Head' | 'Torso', { matrix: DOMMatrix; z: number } | undefined> = {
    Head: undefined,
    Torso: undefined,
  };
  let orderCounter = 0;

  const physicsCfg: Live2DPhysicsConfig = rc.physics ?? {
    enabled: true,
    tailWagAmp: 1,
    tailWagSpeed: 1,
    stiffness: 1,
    damping: 0.85,
    windX: 0,
    gravityY: 0,
  };

  const visit = (
    node: PngRemixNode,
    parentMatrix: DOMMatrix,
    parentZ: number,
    parentVisible: boolean
  ) => {
    const state: PngRemixNodeState | undefined =
      node.states[effectiveStateIdx] ?? node.states[0];
    if (!state) return;

    const lower = node.sprite_name.toLowerCase();
    const override = variant.layerOverrides[node.sprite_id];
    const isWiggle = node.sprite_type === 'WiggleApp';

    let variantVisible = state.visible;
    if (variant.bodyType === 'male' && (lower === 'chest-l' || lower === 'chest-r')) {
      variantVisible = false;
    }
    if (lower === 'ears') {
      variantVisible = variant.earsVisible;
    }
    if (lower === 'tail-1' || lower === 'tail-2' || lower === 'tail-3') {
      variantVisible = variant.tailMode === 'all' || variant.tailMode === lower;
    }

    const isVisible = (override?.visible ?? variantVisible) && parentVisible;
    if (!isVisible) return;

    if (state.should_talk && state.open_mouth !== effectiveTalking) return;
    if (state.should_blink && state.open_eyes === effectiveBlinking) return;

    // Evaluate Live2D Parameter bindings + Base Warp Deformer for this layer
    const evalBind = evaluateSpriteBindings(
      rc.rigBindings?.[node.sprite_id],
      pMap,
      rc.baseDeformers?.[node.sprite_id]
    );

    const m = DOMMatrix.fromMatrix(parentMatrix);
    let extraX =
      (state.xAmp ? Math.sin(t * (state.xFrq || 1)) * state.xAmp : 0) + evalBind.posOffset.x;
    let extraY =
      (state.yAmp ? Math.sin(t * (state.yFrq || 1)) * state.yAmp : 0) + evalBind.posOffset.y;
    let extraRotDeg = evalBind.rotOffset;

    if (lower === 'head') {
      extraRotDeg +=
        Math.sin(t * 1.1) * 2.2 * (rc.motion.headSway / 100) * motionMult + pAngleZ * 0.65;
      extraX += pAngleX * 0.55;
      extraY -= pAngleY * 0.45;
      if (rc.motion.mouseFollow && motionMult) {
        extraX += rc.mouseNorm.x * 7;
        extraY += rc.mouseNorm.y * 5;
        extraRotDeg += rc.mouseNorm.x * 3.2;
      }
      if (rc.expression === 'nod') {
        extraY += Math.sin(t * 11) * 14;
        extraRotDeg += Math.sin(t * 11) * 4;
      } else if (rc.expression === 'shake') {
        extraX += Math.sin(t * 13) * 16;
        extraRotDeg -= Math.sin(t * 13) * 5;
      }
    } else if (lower === 'iris-l' || lower === 'iris-r') {
      extraX += pEyeBallX * 7 + (rc.motion.mouseFollow && motionMult ? rc.mouseNorm.x * 5 : 0);
      extraY -= pEyeBallY * 5 - (rc.motion.mouseFollow && motionMult ? rc.mouseNorm.y * 3 : 0);
    } else if (
      lower === 'nose' ||
      lower.startsWith('mouth') ||
      lower.startsWith('eyes-') ||
      lower.startsWith('eyebrows')
    ) {
      // Subtle 2.5D facial parallax driven by ParamAngleX / ParamAngleY!
      extraX += pAngleX * 0.35;
      extraY -= pAngleY * 0.25;
    } else if (lower === 'ears') {
      // Ears shift opposite to face turn for 2.5D depth illusion!
      extraX -= pAngleX * 0.32;
      extraY += pAngleY * 0.18;
    }

    m.translateSelf(state.position.x + extraX, state.position.y + extraY);

    let rotDeg = (state.rotation * 180) / Math.PI + extraRotDeg;
    if (!isWiggle && state.wiggle && state.wiggle_amp && state.wiggle_amp <= 5) {
      rotDeg += Math.sin(t * (state.wiggle_freq || 2)) * state.wiggle_amp;
    }
    if (rotDeg !== 0) m.rotateSelf(rotDeg);

    let sx =
      ((state.scale.x || 1) + evalBind.scaleOffset.x) *
      (state.flip_sprite_h || node.flipped_h ? -1 : 1);
    const sy =
      ((state.scale.y || 1) + evalBind.scaleOffset.y) *
      (state.flip_sprite_v || node.flipped_v ? -1 : 1);
    if (lower === 'torso' && variant.bodyType === 'male') {
      sx *= 1.07;
    }
    if (sx !== 1 || sy !== 1) m.scaleSelf(sx, sy);

    let currentZ = parentZ + (state.z_index || 0);
    if (lower === 'arms-drawing' || lower === 'arms-gaming') {
      currentZ = Math.max(currentZ, 0.8);
    }

    const childBaseMatrix = DOMMatrix.fromMatrix(m);
    if (!isWiggle && (state.offset?.x || state.offset?.y)) {
      childBaseMatrix.translateSelf(state.offset.x || 0, state.offset.y || 0);
    }

    if (lower === 'head') {
      anchorMatrices.Head = { matrix: DOMMatrix.fromMatrix(childBaseMatrix), z: currentZ };
    } else if (lower === 'torso') {
      anchorMatrices.Torso = { matrix: DOMMatrix.fromMatrix(childBaseMatrix), z: currentZ };
    }

    let autoTint: string | undefined;
    if (override?.tintHex && !isNeutralWhite(override.tintHex)) {
      autoTint = override.tintHex;
    } else if (lower === 'iris-l' || lower === 'iris-r') {
      autoTint = !isNeutralWhite(variant.irisColor) ? variant.irisColor : undefined;
    } else if (lower === 'ears') {
      autoTint = !isNeutralWhite(variant.earsColor) ? variant.earsColor : undefined;
    } else if (lower.startsWith('tail-')) {
      autoTint = !isNeutralWhite(variant.tailColor) ? variant.tailColor : undefined;
    } else if (SKIN_NODE_NAMES.has(lower)) {
      autoTint = !isNeutralWhite(variant.skinTone) ? variant.skinTone : undefined;
    } else {
      autoTint = rgbaToHex(state.tint) ?? rgbaToHex(state.colored);
    }

    if (!state.folder) {
      const customUrl = override?.customUrl;
      const imgEntry = model.images[node.image_id];
      const src = customUrl ?? imgEntry?.url;
      if (src) {
        const img = imageCache[src];
        if (img && img.complete && img.naturalWidth > 0) {
          const hf = Math.max(1, state.hframes || 1);
          const vf = Math.max(1, state.vframes || 1);
          const totalFrames = hf * vf;
          const frameIdx =
            totalFrames > 1
              ? Math.floor(t * Math.max(1, state.animation_speed || 6)) % totalFrames
              : Math.min(totalFrames - 1, Math.max(0, state.frame || 0));

          const col = frameIdx % hf;
          const row = Math.floor(frameIdx / hf);
          const fw = Math.floor(img.naturalWidth / hf);
          const fh = Math.floor(img.naturalHeight / vf);

          // Only use triangle warp mesh when explicitly deformed by user or in-place [wiggle]
          let finalWarp = evalBind.warpOffsets;

          // Smooth in-place ribbon wave mesh for PSD [wiggle] / Tail / Hair_Back layers!
          if (!isWiggle && state.wiggle && state.wiggle_amp > 5 && physicsCfg.enabled) {
            const cols = evalBind.gridCols;
            const rows = evalBind.gridRows;
            const waveAmp = state.wiggle_amp * physicsCfg.tailWagAmp;
            const waveFreq = (state.wiggle_freq || 2.6) * physicsCfg.tailWagSpeed;
            const waveGrid: Vec2[] = [];
            for (let r = 0; r <= rows; r++) {
              const ny = r / rows; // 0 (top/root) .. 1 (bottom/tip)
              for (let c = 0; c <= cols; c++) {
                const nx = Math.abs((c / cols) * 2 - 1); // 0 center .. 1 outer tips
                const weight = Math.max(ny, nx * 0.85);
                const idx = r * (cols + 1) + c;
                const existing = finalWarp?.[idx] ?? { x: 0, y: 0 };
                const waveOffset = Math.sin(t * waveFreq * 1.8 - weight * 2.8 + pTailWag * 2) * waveAmp * weight;
                waveGrid.push({
                  x: existing.x + waveOffset * 0.65,
                  y: existing.y + waveOffset,
                });
              }
            }
            finalWarp = waveGrid;
          }

          drawItems.push({
            spriteId: node.sprite_id,
            isWiggleApp: isWiggle,
            nodeState: state,
            img,
            sx: col * fw,
            sy: row * fh,
            sw: fw,
            sh: fh,
            dx: isWiggle ? 0 : -fw / 2,
            dy: -fh / 2,
            dw: fw,
            dh: fh,
            matrix: isWiggle ? m : childBaseMatrix,
            zIndex: currentZ,
            order: orderCounter++,
            tintHex: autoTint,
            opacity: Math.max(0, Math.min(1, (override?.opacity ?? 1) * evalBind.opacity)),
            blendMode: mapBlendMode(state.blend_mode, override?.blendMode),
            gridCols: evalBind.gridCols,
            gridRows: evalBind.gridRows,
            warpOffsets: finalWarp,
          });
        }
      }
    }

    const kids = childrenMap.get(node.sprite_id);
    if (kids) {
      for (const child of kids) {
        visit(child, childBaseMatrix, currentZ, isVisible);
      }
    }
  };

  const roots = childrenMap.get(0) ?? [];
  const identity = new DOMMatrix();
  for (const r of roots) {
    visit(r, identity, 0, true);
  }

  // Male chest overlay if bodyType === 'male'
  if (variant.bodyType === 'male' && anchorMatrices.Torso) {
    const maleImg = imageCache['/assets/parts/male-torso.png'];
    if (maleImg && maleImg.complete && maleImg.naturalWidth > 0) {
      const mw = 390;
      const mh = 450;
      drawItems.push({
        img: maleImg,
        sx: 0,
        sy: 0,
        sw: maleImg.naturalWidth,
        sh: maleImg.naturalHeight,
        dx: -mw / 2,
        dy: -mh / 2 - 42,
        dw: mw,
        dh: mh,
        matrix: anchorMatrices.Torso.matrix,
        zIndex: anchorMatrices.Torso.z,
        order: 0.5,
        tintHex: !isNeutralWhite(variant.skinTone) ? variant.skinTone : undefined,
        opacity: 1,
        blendMode: 'source-over',
        gridCols: 3,
        gridRows: 3,
        warpOffsets: null,
      });
    }
  }

  // Attached Modular / AI Parts
  const slots: { slot: PartSlot; selectedId: string; color: string }[] = [
    { slot: 'wings', selectedId: variant.wingsId, color: variant.wingsColor },
    { slot: 'outfit', selectedId: variant.outfitId, color: variant.outfitColor },
    { slot: 'hair', selectedId: variant.hairId, color: variant.hairColor },
    { slot: 'accessory', selectedId: variant.accessoryId, color: variant.accessoryColor },
  ];

  for (const entry of slots) {
    if (entry.selectedId === 'none') continue;
    const isCustom = entry.selectedId === 'custom';
    const partDef = !isCustom ? PART_CATALOG.find((p) => p.id === entry.selectedId) : undefined;
    const customUrl = isCustom ? variant.customParts[entry.slot] : undefined;
    const url = customUrl ?? partDef?.url;
    if (!url) continue;

    const layout = partDef ?? DEFAULT_CUSTOM_SLOT_LAYOUT[entry.slot];
    const anchor = anchorMatrices[layout.anchorNode];
    const img = imageCache[url];
    if (!anchor || !img || !img.complete || img.naturalWidth === 0) continue;

    const pm = DOMMatrix.fromMatrix(anchor.matrix);
    if (entry.slot === 'wings' && motionMult) {
      const flap = 1 + Math.sin(t * 2.4) * 0.045 * (rc.motion.breathing / 100);
      pm.scaleSelf(flap, 1);
    }

    let dw = layout.width;
    let dh = layout.height;
    if (isCustom) {
      const aspect = img.naturalWidth / img.naturalHeight;
      if (aspect > dw / dh) dh = dw / aspect;
      else dw = dh * aspect;
    }

    drawItems.push({
      img,
      sx: 0,
      sy: 0,
      sw: img.naturalWidth,
      sh: img.naturalHeight,
      dx: -dw / 2 + layout.offsetX,
      dy: -dh / 2 + layout.offsetY,
      dw,
      dh,
      matrix: pm,
      zIndex: anchor.z + layout.zOffset,
      order: orderCounter++,
      tintHex: !isNeutralWhite(entry.color) ? entry.color : undefined,
      opacity: 1,
      blendMode: 'source-over',
      gridCols: 3,
      gridRows: 3,
      warpOffsets: null,
    });
  }

  drawItems.sort((a, b) => (a.zIndex !== b.zIndex ? a.zIndex - b.zIndex : a.order - b.order));

  ctx.save();
  if (rc.motion.dimWhenSilent && !effectiveTalking) {
    ctx.filter = 'brightness(0.68)';
  } else if (rc.motion.rainbowEffect) {
    ctx.filter = `hue-rotate(${Math.floor((t * 90) % 360)}deg)`;
  }

  // Build explicit stage framing matrix so we can also pass exact screen coords to the Warp Deformer overlay!
  const stageMatrix = new DOMMatrix();
  if (rc.framing === 'bust') {
    const bustScale = Math.min(width, height) / 860;
    stageMatrix.translateSelf(
      width / 2 + shakeImpulseX + mouseOffsetX,
      height * 0.54 + breathY + bounceY + mouseOffsetY
    );
    stageMatrix.scaleSelf(bustScale * squishScaleX, bustScale * squishScaleY);
    stageMatrix.translateSelf(0, 540);
  } else {
    const fullScale = Math.min(width, height) / 2020;
    stageMatrix.translateSelf(
      width / 2 + shakeImpulseX + mouseOffsetX,
      height * 0.5 + breathY + bounceY + mouseOffsetY
    );
    stageMatrix.scaleSelf(fullScale * squishScaleX, fullScale * squishScaleY);
    stageMatrix.translateSelf(0, 40);
  }
  stageMatrix.rotateSelf((swayRot * 180) / Math.PI);

  ctx.transform(
    stageMatrix.a,
    stageMatrix.b,
    stageMatrix.c,
    stageMatrix.d,
    stageMatrix.e,
    stageMatrix.f
  );

  let foundSelectedInfo: SelectedDeformerScreenInfo | null = null;

  for (const item of drawItems) {
    ctx.save();
    ctx.globalAlpha = item.opacity;
    ctx.globalCompositeOperation = item.blendMode;
    ctx.transform(
      item.matrix.a,
      item.matrix.b,
      item.matrix.c,
      item.matrix.d,
      item.matrix.e,
      item.matrix.f
    );

    const source: CanvasImageSource = item.tintHex
      ? getTintedFrame(item.img, item.sx, item.sy, item.sw, item.sh, item.tintHex)
      : item.img;
    const srcX = item.tintHex ? 0 : item.sx;
    const srcY = item.tintHex ? 0 : item.sy;
    const srcW = item.tintHex ? (source as HTMLCanvasElement).width : item.sw;
    const srcH = item.tintHex ? (source as HTMLCanvasElement).height : item.sh;

    if (item.isWiggleApp && item.nodeState) {
      drawWiggleAppendage(
        ctx,
        source,
        srcW,
        srcH,
        item.nodeState,
        t,
        physicsCfg,
        pTailWag,
        rc.motion.mouseFollow ? rc.mouseNorm.x : 0
      );
    } else if (item.warpOffsets) {
      drawWarpedMesh(
        ctx,
        source,
        srcX,
        srcY,
        srcW,
        srcH,
        item.dx,
        item.dy,
        item.dw,
        item.dh,
        item.gridCols,
        item.gridRows,
        item.warpOffsets
      );
    } else {
      ctx.drawImage(source, srcX, srcY, srcW, srcH, item.dx, item.dy, item.dw, item.dh);
    }

    // Check if this layer is currently open in the Live2D Warp Deformer editor!
    if (
      rc.deformerEditSpriteId != null &&
      item.spriteId === rc.deformerEditSpriteId &&
      !item.isWiggleApp
    ) {
      const fullWorld = DOMMatrix.fromMatrix(stageMatrix).multiplySelf(item.matrix);
      const cols = item.gridCols;
      const rows = item.gridRows;
      const offsets =
        item.warpOffsets ??
        Array.from({ length: (cols + 1) * (rows + 1) }, () => ({ x: 0, y: 0 }));

      foundSelectedInfo = {
        spriteId: item.spriteId,
        worldMatrix: fullWorld,
        dstX: item.dx,
        dstY: item.dy,
        dstW: item.dw,
        dstH: item.dh,
        gridCols: cols,
        gridRows: rows,
        currentWarpOffsets: offsets,
      };

      // Draw Live2D Cubism-style Warp Deformer Grid + Handles
      ctx.save();
      ctx.globalAlpha = 0.92;
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2;

      const pt = (r: number, c: number) => {
        const idx = r * (cols + 1) + c;
        const off = offsets[idx] ?? { x: 0, y: 0 };
        return {
          x: item.dx + (c / cols) * item.dw + off.x,
          y: item.dy + (r / rows) * item.dh + off.y,
        };
      };

      // Horizontal & vertical mesh lines + diagonal triangulation lines
      for (let r = 0; r <= rows; r++) {
        ctx.beginPath();
        for (let c = 0; c <= cols; c++) {
          const p = pt(r, c);
          if (c === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      }
      for (let c = 0; c <= cols; c++) {
        ctx.beginPath();
        for (let r = 0; r <= rows; r++) {
          const p = pt(r, c);
          if (r === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      }

      // Outer red Cubism deformer border
      ctx.strokeStyle = '#f43f5e';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      const tl = pt(0, 0);
      const tr = pt(0, cols);
      const br = pt(rows, cols);
      const bl = pt(rows, 0);
      ctx.moveTo(tl.x, tl.y);
      ctx.lineTo(tr.x, tr.y);
      ctx.lineTo(br.x, br.y);
      ctx.lineTo(bl.x, bl.y);
      ctx.closePath();
      ctx.stroke();

      // Control vertex handles
      for (let r = 0; r <= rows; r++) {
        for (let c = 0; c <= cols; c++) {
          const p = pt(r, c);
          const isCorner = (r === 0 || r === rows) && (c === 0 || c === cols);
          ctx.fillStyle = isCorner ? '#f43f5e' : '#22d3ee';
          ctx.strokeStyle = '#09090f';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(p.x, p.y, isCorner ? 7.5 : 6, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    ctx.restore();
  }

  ctx.restore();

  if (rc.onSelectedDeformerInfo) {
    rc.onSelectedDeformerInfo(foundSelectedInfo);
  }
}

export function exportRemixStatePng(
  model: PngRemixModel,
  variant: RemixVariant,
  imageCache: Record<string, HTMLImageElement>,
  isTalking: boolean,
  isBlinking: boolean,
  framing: FramingMode
): string {
  const canvas = document.createElement('canvas');
  canvas.width = 1000;
  canvas.height = 1000;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  drawPngRemixModel(ctx, 1000, 1000, model, variant, imageCache, {
    time: 0,
    isTalking,
    isBlinking,
    expression: 'idle',
    framing,
    motion: {
      enabled: false,
      headSway: 0,
      breathing: 0,
      mouthSensitivity: 100,
      mouseFollow: false,
      squish: false,
      dimWhenSilent: false,
      rainbowEffect: false,
    },
    voiceBounce: 0,
    mouseNorm: { x: 0, y: 0 },
    triggerShake: 0,
    triggerBounce: 0,
  });

  return canvas.toDataURL('image/png');
}
