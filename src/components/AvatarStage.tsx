import React, { useEffect, useRef, useState } from 'react';
import { PART_CATALOG, SCENES } from '../data/remixCatalog';
import type {
  BaseWarpDeformer,
  Live2DParameter,
  Live2DPhysicsConfig,
  RigParameterBindings,
} from '../types/live2d';
import type { PngRemixModel, Vec2 } from '../types/pngremix';
import type {
  ExpressionId,
  FramingMode,
  MotionSettings,
  RemixVariant,
  SceneId,
} from '../types/pngtuber';
import {
  drawPngRemixModel,
  type SelectedDeformerScreenInfo,
} from '../utils/pngremixRenderer';

interface AvatarStageProps {
  remixModel: PngRemixModel | null;
  variant: RemixVariant;
  isTalking: boolean;
  mouthOpen: number;
  expression: ExpressionId;
  framing: FramingMode;
  zoom: number;
  onZoomChange: (nextZoom: number) => void;
  scene: SceneId;
  sceneBlur: boolean;
  customBgUrl: string | null;
  motion: MotionSettings;
  reactionTrigger?: { type: 'bounce' | 'shake'; seq: number } | null;
  imageCacheRef: React.MutableRefObject<Record<string, HTMLImageElement>>;
  canvasElementRef?: React.MutableRefObject<HTMLCanvasElement | null>;
  // Live2D props
  parameters: Live2DParameter[];
  manualParamMode: boolean;
  rigBindings: RigParameterBindings;
  baseDeformers: Record<number, BaseWarpDeformer>;
  physics: Live2DPhysicsConfig;
  deformerEditSpriteId: number | null;
  onDragWarpVertex?: (spriteId: number, vertexIndex: number, nextOffset: Vec2) => void;
  obsMode?: boolean;
}

export const AvatarStage: React.FC<AvatarStageProps> = ({
  remixModel,
  variant,
  isTalking,
  mouthOpen,
  expression,
  framing,
  zoom,
  onZoomChange,
  scene,
  sceneBlur,
  customBgUrl,
  motion,
  reactionTrigger,
  imageCacheRef,
  canvasElementRef,
  parameters,
  manualParamMode,
  rigBindings,
  baseDeformers,
  physics,
  deformerEditSpriteId,
  onDragWarpVertex,
  obsMode = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });

  const selectedDeformerRef = useRef<SelectedDeformerScreenInfo | null>(null);
  const vertexDragRef = useRef<{
    active: boolean;
    spriteId: number;
    vertexIdx: number;
    invMatrix: DOMMatrix;
    restLocalX: number;
    restLocalY: number;
  } | null>(null);

  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ active: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  const liveRef = useRef({
    remixModel,
    variant,
    isTalking,
    mouthOpen,
    expression,
    framing,
    zoom,
    pan,
    motion,
    parameters,
    manualParamMode,
    rigBindings,
    baseDeformers,
    physics,
    deformerEditSpriteId,
  });
  useEffect(() => {
    liveRef.current = {
      remixModel,
      variant,
      isTalking,
      mouthOpen,
      expression,
      framing,
      zoom,
      pan,
      motion,
      parameters,
      manualParamMode,
      rigBindings,
      baseDeformers,
      physics,
      deformerEditSpriteId,
    };
  }, [
    remixModel,
    variant,
    isTalking,
    mouthOpen,
    expression,
    framing,
    zoom,
    pan,
    motion,
    parameters,
    manualParamMode,
    rigBindings,
    baseDeformers,
    physics,
    deformerEditSpriteId,
  ]);

  // Preload all .pngremix rig images + modular parts + custom/AI parts
  useEffect(() => {
    const urls = new Set<string>(['/assets/parts/male-torso.png']);
    for (const part of PART_CATALOG) urls.add(part.url);

    if (remixModel) {
      for (const img of Object.values(remixModel.images)) {
        if (img.url) urls.add(img.url);
      }
    }
    for (const ov of Object.values(variant.layerOverrides)) {
      if (ov.customUrl) urls.add(ov.customUrl);
    }
    for (const url of Object.values(variant.customParts)) {
      if (url) urls.add(url);
    }

    for (const url of urls) {
      if (!imageCacheRef.current[url]) {
        const image = new Image();
        image.crossOrigin = 'anonymous';
        image.src = url;
        imageCacheRef.current[url] = image;
      }
    }
  }, [remixModel, variant, imageCacheRef]);

  const mouseTargetRef = useRef({ x: 0, y: 0 });
  const mouseSmoothRef = useRef({ x: 0, y: 0 });
  const impulseRef = useRef({ bounce: 0, shake: 0 });

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      mouseTargetRef.current = {
        x: (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1,
        y: (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1,
      };
    };
    window.addEventListener('mousemove', onMove);
    return () => window.removeEventListener('mousemove', onMove);
  }, []);

  useEffect(() => {
    if (!reactionTrigger) return;
    if (reactionTrigger.type === 'bounce') impulseRef.current.bounce = 1;
    if (reactionTrigger.type === 'shake') impulseRef.current.shake = 1;
  }, [reactionTrigger]);

  // 60fps animation loop
  useEffect(() => {
    let raf = 0;
    let blinkTimer = 0;
    let isBlinking = false;
    let prevTalking = false;
    let voiceBounce = 0;
    let lastTime = performance.now();

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const t = now / 1000;

      blinkTimer += dt;
      if (!isBlinking && blinkTimer > 3.2) {
        isBlinking = true;
        blinkTimer = 0;
      } else if (isBlinking && blinkTimer > 0.14) {
        isBlinking = false;
        blinkTimer = 0;
      }

      const st = liveRef.current;
      if (st.isTalking && !prevTalking) voiceBounce = 1;
      prevTalking = st.isTalking;
      voiceBounce = Math.max(0, voiceBounce - dt * 5.5);

      mouseSmoothRef.current.x +=
        (mouseTargetRef.current.x - mouseSmoothRef.current.x) * Math.min(1, dt * 8);
      mouseSmoothRef.current.y +=
        (mouseTargetRef.current.y - mouseSmoothRef.current.y) * Math.min(1, dt * 8);
      impulseRef.current.bounce = Math.max(0, impulseRef.current.bounce - dt * 3.2);
      impulseRef.current.shake = Math.max(0, impulseRef.current.shake - dt * 2.5);

      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (canvas && container) {
        if (canvasElementRef) canvasElementRef.current = canvas;
        const rect = container.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = Math.max(300, Math.floor(rect.width));
        const h = Math.max(300, Math.floor(rect.height));

        if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
          canvas.width = Math.floor(w * dpr);
          canvas.height = Math.floor(h * dpr);
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, w, h);

          if (st.remixModel) {
            // Build live parameter map (auto-computed when manualParamMode is false)
            const pMap: Record<string, Live2DParameter> = {};
            for (const p of st.parameters) {
              let val = p.value;
              if (!st.manualParamMode) {
                if (p.id === 'ParamAngleX') val = mouseSmoothRef.current.x * 16;
                else if (p.id === 'ParamAngleY') val = -mouseSmoothRef.current.y * 12;
                else if (p.id === 'ParamEyeBallX') val = mouseSmoothRef.current.x * 0.7;
                else if (p.id === 'ParamEyeBallY') val = -mouseSmoothRef.current.y * 0.6;
                else if (p.id === 'ParamEyeOpen') val = isBlinking ? 0 : 1;
                else if (p.id === 'ParamMouthOpenY') val = st.isTalking ? Math.max(0.35, st.mouthOpen) : 0;
                else if (p.id === 'ParamBreath') val = Math.sin(t * 2.1) * 0.5 + 0.5;
              }
              pMap[p.id] = { ...p, value: val };
            }

            const panZoomMatrix = new DOMMatrix()
              .translateSelf(w / 2 + st.pan.x, h / 2 + st.pan.y)
              .scaleSelf(st.zoom, st.zoom)
              .translateSelf(-w / 2, -h / 2);

            ctx.save();
            ctx.transform(
              panZoomMatrix.a,
              panZoomMatrix.b,
              panZoomMatrix.c,
              panZoomMatrix.d,
              panZoomMatrix.e,
              panZoomMatrix.f
            );

            drawPngRemixModel(ctx, w, h, st.remixModel, st.variant, imageCacheRef.current, {
              time: t,
              isTalking: st.isTalking,
              isBlinking,
              expression: st.expression,
              framing: st.framing,
              motion: st.motion,
              voiceBounce,
              mouseNorm: mouseSmoothRef.current,
              triggerShake: impulseRef.current.shake,
              triggerBounce: impulseRef.current.bounce,
              live2dParams: pMap,
              rigBindings: st.rigBindings,
              baseDeformers: st.baseDeformers,
              physics: st.physics,
              deformerEditSpriteId: st.deformerEditSpriteId,
              onSelectedDeformerInfo: (info) => {
                if (!info) {
                  selectedDeformerRef.current = null;
                } else {
                  selectedDeformerRef.current = {
                    ...info,
                    worldMatrix: DOMMatrix.fromMatrix(panZoomMatrix).multiplySelf(info.worldMatrix),
                  };
                }
              },
            });

            ctx.restore();
          }
        }
      }

      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [imageCacheRef, canvasElementRef]);

  const handlePointerDown = (e: React.PointerEvent) => {
    if (obsMode) return;
    const container = containerRef.current;
    if (container && deformerEditSpriteId != null && selectedDeformerRef.current && onDragWarpVertex) {
      const rect = container.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const info = selectedDeformerRef.current;
      const cols = info.gridCols;
      const rows = info.gridRows;

      // Hit-test vertices in screen space
      let bestIdx = -1;
      let bestDist = 18; // 18px grab radius
      let bestRestX = 0;
      let bestRestY = 0;

      for (let r = 0; r <= rows; r++) {
        for (let c = 0; c <= cols; c++) {
          const idx = r * (cols + 1) + c;
          const restX = info.dstX + (c / cols) * info.dstW;
          const restY = info.dstY + (r / rows) * info.dstH;
          const off = info.currentWarpOffsets[idx] ?? { x: 0, y: 0 };
          const ptScreen = info.worldMatrix.transformPoint(
            new DOMPoint(restX + off.x, restY + off.y)
          );
          const dist = Math.hypot(ptScreen.x - mx, ptScreen.y - my);
          if (dist < bestDist) {
            bestDist = dist;
            bestIdx = idx;
            bestRestX = restX;
            bestRestY = restY;
          }
        }
      }

      if (bestIdx >= 0) {
        vertexDragRef.current = {
          active: true,
          spriteId: info.spriteId,
          vertexIdx: bestIdx,
          invMatrix: info.worldMatrix.inverse(),
          restLocalX: bestRestX,
          restLocalY: bestRestY,
        };
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        return;
      }
    }

    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (vertexDragRef.current?.active && containerRef.current && onDragWarpVertex) {
      const rect = containerRef.current.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const vd = vertexDragRef.current;
      const localPt = vd.invMatrix.transformPoint(new DOMPoint(mx, my));
      onDragWarpVertex(vd.spriteId, vd.vertexIdx, {
        x: localPt.x - vd.restLocalX,
        y: localPt.y - vd.restLocalY,
      });
      return;
    }

    if (!dragRef.current.active) return;
    setPan({
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
    });
  };

  const handlePointerUp = () => {
    vertexDragRef.current = null;
    dragRef.current.active = false;
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (obsMode) return;
    const delta = e.deltaY > 0 ? -0.08 : 0.08;
    onZoomChange(Math.min(2.2, Math.max(0.5, Number((zoom + delta).toFixed(2)))));
  };

  const sceneObj = SCENES.find((s) => s.id === scene);

  const renderBackground = () => {
    if (scene === 'transparent') {
      return obsMode ? null : <div className="absolute inset-0 checkerboard-bg" />;
    }
    if (scene === 'green-screen') {
      return <div className="absolute inset-0 bg-[#00ff00]" />;
    }
    if (scene === 'custom' && customBgUrl) {
      return (
        <div
          className={`absolute inset-0 bg-cover bg-center transition-all duration-300 ${
            sceneBlur ? 'blur-md scale-105' : ''
          }`}
          style={{ backgroundImage: `url(${customBgUrl})` }}
        />
      );
    }
    return (
      <div
        className={`absolute inset-0 bg-gradient-to-br ${
          sceneObj?.gradient ?? 'from-indigo-950 via-purple-950 to-slate-950'
        } transition-all duration-500 ${sceneBlur ? 'blur-md scale-105' : ''}`}
      >
        <div className="pointer-events-none absolute -top-24 left-1/4 h-96 w-96 rounded-full bg-white/5 blur-3xl" />
        <div className="pointer-events-none absolute bottom-10 right-1/4 h-80 w-80 rounded-full bg-violet-400/10 blur-3xl" />
      </div>
    );
  };

  return (
    <div
      ref={containerRef}
      data-avatar-stage="true"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onDoubleClick={() => !obsMode && setPan({ x: 0, y: 0 })}
      onWheel={handleWheel}
      className={`relative h-full w-full overflow-hidden select-none ${
        obsMode
          ? 'cursor-default'
          : deformerEditSpriteId != null
          ? 'cursor-crosshair'
          : 'cursor-grab active:cursor-grabbing'
      }`}
    >
      {renderBackground()}
      <canvas ref={canvasRef} className="relative z-10 h-full w-full block" />
      {deformerEditSpriteId != null && !obsMode && (
        <div className="pointer-events-none absolute left-4 top-16 z-30 rounded-xl border border-cyan-400/40 bg-zinc-950/85 px-3 py-1.5 text-[11px] font-medium text-cyan-300 backdrop-blur-md">
          Modo Warp Deformer activo · Arrastra los puntos rojos/cian
        </div>
      )}
      {!remixModel && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
          <div className="rounded-2xl border border-white/10 bg-zinc-950/80 px-5 py-3 text-xs text-zinc-300 backdrop-blur-md">
            Cargando modelo base `.pngremix`…
          </div>
        </div>
      )}
    </div>
  );
};
