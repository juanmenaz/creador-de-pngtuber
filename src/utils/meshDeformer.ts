import type {
  BaseWarpDeformer,
  DeformerKeyPose,
  Live2DMotionClip,
  Live2DParameter,
  Live2DPhysicsConfig,
  SpriteParameterBindings,
} from '../types/live2d';
import type { PngRemixNodeState, Vec2 } from '../types/pngremix';

/**
 * Evaluates a motion clip track at time t (seconds) using smooth cosine/linear interpolation.
 */
export function sampleMotionClip(clip: Live2DMotionClip, tSec: number): Record<string, number> {
  const out: Record<string, number> = {};
  const localT = clip.loop
    ? ((tSec % clip.duration) + clip.duration) % clip.duration
    : Math.min(clip.duration, Math.max(0, tSec));

  for (const [paramId, pts] of Object.entries(clip.tracks)) {
    if (!pts || pts.length === 0) continue;
    if (localT <= pts[0].time) {
      out[paramId] = pts[0].value;
      continue;
    }
    if (localT >= pts[pts.length - 1].time) {
      out[paramId] = pts[pts.length - 1].value;
      continue;
    }
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (localT >= a.time && localT <= b.time) {
        const span = Math.max(0.0001, b.time - a.time);
        const raw = (localT - a.time) / span;
        // Smoothstep curve like Cubism bezier tangents
        const smooth = raw * raw * (3 - 2 * raw);
        out[paramId] = a.value + (b.value - a.value) * smooth;
        break;
      }
    }
  }
  return out;
}

/**
 * Evaluates all parameter bindings for a single sprite given current parameter values.
 * Combines additive posOffset, rotOffset, scaleOffset, multiplicative opacity, and additive warpOffsets!
 */
export function evaluateSpriteBindings(
  bindings: SpriteParameterBindings | undefined,
  paramsMap: Record<string, Live2DParameter>,
  baseDeformer?: BaseWarpDeformer
): {
  posOffset: Vec2;
  rotOffset: number;
  scaleOffset: Vec2;
  opacity: number;
  gridCols: number;
  gridRows: number;
  warpOffsets: Vec2[] | null;
} {
  const gridCols = baseDeformer?.gridCols ?? 3;
  const gridRows = baseDeformer?.gridRows ?? 3;
  const totalVerts = (gridCols + 1) * (gridRows + 1);

  let posX = 0;
  let posY = 0;
  let rot = 0;
  let scaleX = 0;
  let scaleY = 0;
  let opacity = 1;
  let hasWarp = false;
  const warp: Vec2[] = Array.from({ length: totalVerts }, (_, idx) => {
    const b = baseDeformer?.warpOffsets?.[idx];
    if (b && (Math.abs(b.x) > 0.05 || Math.abs(b.y) > 0.05)) hasWarp = true;
    return { x: b?.x ?? 0, y: b?.y ?? 0 };
  });

  if (bindings) {
    for (const [paramId, poses] of Object.entries(bindings)) {
      if (!poses || poses.length === 0) continue;
      const param = paramsMap[paramId];
      if (!param) continue;
      const val = param.value;
      const sorted = [...poses].sort((a, b) => a.keyValue - b.keyValue);

      let interp: DeformerKeyPose | null = null;
      if (sorted.length === 1) {
        interp = sorted[0];
      } else if (val <= sorted[0].keyValue) {
        interp = sorted[0];
      } else if (val >= sorted[sorted.length - 1].keyValue) {
        interp = sorted[sorted.length - 1];
      } else {
        for (let i = 0; i < sorted.length - 1; i++) {
          const a = sorted[i];
          const b = sorted[i + 1];
          if (val >= a.keyValue && val <= b.keyValue) {
            const t = (val - a.keyValue) / Math.max(0.0001, b.keyValue - a.keyValue);
            const warpInterp: Vec2[] = Array.from({ length: totalVerts }, (_, k) => ({
              x: (a.warpOffsets[k]?.x ?? 0) * (1 - t) + (b.warpOffsets[k]?.x ?? 0) * t,
              y: (a.warpOffsets[k]?.y ?? 0) * (1 - t) + (b.warpOffsets[k]?.y ?? 0) * t,
            }));
            interp = {
              keyValue: val,
              posOffset: {
                x: a.posOffset.x * (1 - t) + b.posOffset.x * t,
                y: a.posOffset.y * (1 - t) + b.posOffset.y * t,
              },
              rotOffset: a.rotOffset * (1 - t) + b.rotOffset * t,
              scaleOffset: {
                x: a.scaleOffset.x * (1 - t) + b.scaleOffset.x * t,
                y: a.scaleOffset.y * (1 - t) + b.scaleOffset.y * t,
              },
              opacity: a.opacity * (1 - t) + b.opacity * t,
              gridCols,
              gridRows,
              warpOffsets: warpInterp,
            };
            break;
          }
        }
      }

      if (interp) {
        posX += interp.posOffset.x;
        posY += interp.posOffset.y;
        rot += interp.rotOffset;
        scaleX += interp.scaleOffset.x;
        scaleY += interp.scaleOffset.y;
        opacity *= interp.opacity;
        for (let k = 0; k < totalVerts; k++) {
          const wk = interp.warpOffsets[k];
          if (wk && (Math.abs(wk.x) > 0.05 || Math.abs(wk.y) > 0.05)) {
            hasWarp = true;
            warp[k].x += wk.x;
            warp[k].y += wk.y;
          }
        }
      }
    }
  }

  return {
    posOffset: { x: posX, y: posY },
    rotOffset: rot,
    scaleOffset: { x: scaleX, y: scaleY },
    opacity,
    gridCols,
    gridRows,
    warpOffsets: hasWarp ? warp : null,
  };
}

/**
 * Draws a 2D textured triangle (u0,v0..u2,v2 in source pixels -> x0,y0..x2,y2 in local canvas coords)
 * using exact affine matrix decomposition and triangle path clipping.
 */
function drawTexturedTriangle(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  u2: number,
  v2: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
) {
  const denom = u0 * (v2 - v1) - u1 * v2 + u2 * v1 + (u1 - u2) * v0;
  if (Math.abs(denom) < 0.0001) return;

  // Slightly expand triangle from centroid by 1.1px to eliminate anti-aliased subpixel seam lines
  const cx = (x0 + x1 + x2) / 3;
  const cy = (y0 + y1 + y2) / 3;
  const expand = (px: number, py: number): [number, number] => {
    const dx = px - cx;
    const dy = py - cy;
    const len = Math.hypot(dx, dy) || 1;
    return [px + (dx / len) * 1.1, py + (dy / len) * 1.1];
  };
  const [ex0, ey0] = expand(x0, y0);
  const [ex1, ey1] = expand(x1, y1);
  const [ex2, ey2] = expand(x2, y2);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(ex0, ey0);
  ctx.lineTo(ex1, ey1);
  ctx.lineTo(ex2, ey2);
  ctx.closePath();
  ctx.clip();

  const a = -(v0 * (x2 - x1) - v1 * x2 + v2 * x1 + (v1 - v2) * x0) / denom;
  const b = (v1 * y2 + v0 * (y1 - y2) - v2 * y1 + (v2 - v1) * y0) / denom;
  const c = (u0 * (x2 - x1) - u1 * x2 + u2 * x1 + (u1 - u2) * x0) / denom;
  const d = -(u1 * y2 + u0 * (y1 - y2) - u2 * y1 + (u2 - u1) * y0) / denom;
  const e = (u0 * (v2 * x1 - v1 * x2) + v0 * (u1 * x2 - u2 * x1) + (u2 * v1 - u1 * v2) * x0) / denom;
  const f = (u0 * (v2 * y1 - v1 * y2) + v0 * (u1 * y2 - u2 * y1) + (u2 * v1 - u1 * v2) * y0) / denom;

  ctx.transform(a, b, c, d, e, f);
  ctx.drawImage(source, 0, 0);
  ctx.restore();
}

/**
 * Renders a sprite warped by a (gridCols x gridRows) Live2D-style Warp Deformer mesh!
 */
export function drawWarpedMesh(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  srcX: number,
  srcY: number,
  srcW: number,
  srcH: number,
  dstX: number,
  dstY: number,
  dstW: number,
  dstH: number,
  cols: number,
  rows: number,
  warpOffsets: Vec2[]
) {
  const verts: Vec2[] = [];
  const uvs: Vec2[] = [];

  for (let r = 0; r <= rows; r++) {
    const vNorm = r / rows;
    for (let c = 0; c <= cols; c++) {
      const uNorm = c / cols;
      const idx = r * (cols + 1) + c;
      const off = warpOffsets[idx] ?? { x: 0, y: 0 };
      verts.push({
        x: dstX + uNorm * dstW + off.x,
        y: dstY + vNorm * dstH + off.y,
      });
      uvs.push({
        x: srcX + uNorm * srcW,
        y: srcY + vNorm * srcH,
      });
    }
  }

  const stride = cols + 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i00 = r * stride + c;
      const i10 = i00 + 1;
      const i01 = (r + 1) * stride + c;
      const i11 = i01 + 1;

      const p00 = verts[i00];
      const p10 = verts[i10];
      const p01 = verts[i01];
      const p11 = verts[i11];

      const uv00 = uvs[i00];
      const uv10 = uvs[i10];
      const uv01 = uvs[i01];
      const uv11 = uvs[i11];

      drawTexturedTriangle(
        ctx,
        source,
        uv00.x,
        uv00.y,
        uv10.x,
        uv10.y,
        uv11.x,
        uv11.y,
        p00.x,
        p00.y,
        p10.x,
        p10.y,
        p11.x,
        p11.y
      );
      drawTexturedTriangle(
        ctx,
        source,
        uv00.x,
        uv00.y,
        uv11.x,
        uv11.y,
        uv01.x,
        uv01.y,
        p00.x,
        p00.y,
        p11.x,
        p11.y,
        p01.x,
        p01.y
      );
    }
  }
}

/**
 * Renders a PNGTuber Remix `WiggleApp` (segmented appendage like tail-1, tail-2, tail-3)
 * with authentic multi-segment ribbon bending, progressive wave propagation, gravity & wind!
 */
export function drawWiggleAppendage(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  state: PngRemixNodeState,
  time: number,
  physics: Live2DPhysicsConfig,
  tailWagParam: number,
  mouseSwing: number
) {
  const strips = 16;
  const segLen = srcW / strips;
  const wagFreq = (state.wag_freq || 3) * (physics.enabled ? physics.tailWagSpeed : 0);
  const wagSpeed = state.wag_speed || 0.8;
  // Base curvature per segment from appendage_angle (degrees across wiggle_segm)
  const baseSegmCount = Math.max(3, state.wiggle_segm || 6);
  const baseBendPerStrip =
    ((state.appendage_angle || 0) * (Math.PI / 180)) / (strips / baseSegmCount) * 0.35;

  const wagAmpRad =
    ((Math.min(35, Math.max(10, state.wiggle_max_angle || 18)) * Math.PI) / 180) *
    0.16 *
    (physics.enabled ? physics.tailWagAmp : 0);

  let curX = 0;
  let curY = 0;
  let curAngle = 0;

  for (let i = 0; i < strips; i++) {
    const progress = i / strips;
    // Progressive wave delay from root (0) to tip (1)
    const wave =
      state.auto_wag && physics.enabled
        ? Math.sin(time * wagFreq * 1.6 * wagSpeed - progress * 3.1) * wagAmpRad * (0.35 + progress * 0.9)
        : 0;

    // Parameter ParamTailWag + mouse inertia + wind/gravity
    const manualBend = (tailWagParam * 0.09 + mouseSwing * 0.04) * (0.4 + progress * 0.8);
    const windBend = physics.enabled
      ? ((physics.windX * 0.004 + (physics.gravityY * 0.003)) * progress) / Math.max(0.25, physics.stiffness)
      : 0;

    curAngle += baseBendPerStrip + wave + manualBend + windBend;

    const sx = i * segLen;
    const sw = Math.min(srcW - sx, segLen + 1.4); // +1.4px overlap prevents seam gaps

    ctx.save();
    ctx.translate(curX, curY);
    ctx.rotate(curAngle);
    ctx.drawImage(source, sx, 0, sw, srcH, 0, -srcH / 2, sw, srcH);
    ctx.restore();

    curX += Math.cos(curAngle) * segLen;
    curY += Math.sin(curAngle) * segLen;
  }
}
