import { useCallback, useEffect, useRef, useState } from 'react';
import { AvatarStage } from './components/AvatarStage';
import { Sidebar } from './components/Sidebar';
import { StageOverlays } from './components/StageOverlays';
import { TimelinePanel } from './components/TimelinePanel';
import { DEFAULT_VARIANT, STARTER_VARIANTS } from './data/remixCatalog';
import { useMicrophone } from './hooks/useMicrophone';
import {
  createZeroWarpOffsets,
  DEFAULT_LIVE2D_EXPRESSIONS,
  DEFAULT_LIVE2D_PARAMETERS,
  DEFAULT_LIVE2D_PHYSICS,
  STARTER_MOTION_CLIPS,
  type BaseWarpDeformer,
  type DeformerKeyPose,
  type Live2DExpressionPreset,
  type Live2DMotionClip,
  type Live2DParameter,
  type Live2DPhysicsConfig,
  type RigParameterBindings,
} from './types/live2d';
import type { PngRemixModel, Vec2 } from './types/pngremix';
import type {
  DockTab,
  ExpressionId,
  FramingMode,
  MicSettings,
  MotionSettings,
  RemixVariant,
  SceneId,
} from './types/pngtuber';
import { recordCanvasToWebM } from './utils/live2dExporters';
import { sampleMotionClip } from './utils/meshDeformer';
import { parsePngRemixBuffer } from './utils/pngremixParser';
import { exportRemixStatePng } from './utils/pngremixRenderer';
import { exportRig2DFile, importRig2DFile } from './utils/rig2dFormat';

const VARIANTS_STORAGE_KEY = 'pngtuber-remix-variants-v3';
const ACTIVE_VARIANT_KEY = 'pngtuber-remix-active-v3';

export function App() {
  const params = new URLSearchParams(window.location.search);
  const obsMode = params.get('obs') === '1';
  const obsScene = (params.get('scene') as SceneId) || 'transparent';

  const [remixModel, setRemixModel] = useState<PngRemixModel | null>(null);
  const imageCacheRef = useRef<Record<string, HTMLImageElement>>({});
  const canvasElementRef = useRef<HTMLCanvasElement | null>(null);

  const [savedVariants, setSavedVariants] = useState<RemixVariant[]>(() => {
    try {
      const raw = localStorage.getItem(VARIANTS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as RemixVariant[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // fallback
    }
    return STARTER_VARIANTS;
  });

  const [variant, setVariant] = useState<RemixVariant>(() => {
    try {
      const raw = localStorage.getItem(ACTIVE_VARIANT_KEY);
      if (raw) return JSON.parse(raw) as RemixVariant;
    } catch {
      // fallback
    }
    return DEFAULT_VARIANT;
  });

  const [activeTab, setActiveTab] = useState<DockTab>('builder');
  const [framing, setFraming] = useState<FramingMode>('bust');
  const [zoom, setZoom] = useState(1);
  const [scene, setScene] = useState<SceneId>(obsMode ? obsScene : 'starlight-atelier');
  const [sceneBlur, setSceneBlur] = useState(false);
  const [customBgUrl, setCustomBgUrl] = useState<string | null>(null);
  const [expression, setExpression] = useState<ExpressionId>('idle');
  const [reactionTrigger, setReactionTrigger] = useState<{
    type: 'bounce' | 'shake';
    seq: number;
  } | null>(null);

  const [motion, setMotion] = useState<MotionSettings>({
    enabled: true,
    headSway: 100,
    breathing: 100,
    mouthSensitivity: 100,
    mouseFollow: true,
    squish: true,
    dimWhenSilent: false,
    rainbowEffect: false,
  });

  const [mic, setMic] = useState<MicSettings>({
    enabled: obsMode,
    deviceId: '',
    threshold: 18,
    sensitivity: 100,
    testMouth: false,
  });

  // =============================================
  // LIVE2D CUBISM-STYLE RIGGING & ANIMATION STATE
  // =============================================
  const [parameters, setParameters] = useState<Live2DParameter[]>(DEFAULT_LIVE2D_PARAMETERS);
  const [manualParamMode, setManualParamMode] = useState(false);
  const [selectedSpriteId, setSelectedSpriteId] = useState<number | null>(null);
  const [deformerEditActive, setDeformerEditActive] = useState(false);
  const [activeBindParamId, setActiveBindParamId] = useState<string>('ParamAngleX');
  const [baseDeformers, setBaseDeformers] = useState<Record<number, BaseWarpDeformer>>({});
  const [rigBindings, setRigBindings] = useState<RigParameterBindings>({});
  const [physics, setPhysics] = useState<Live2DPhysicsConfig>(DEFAULT_LIVE2D_PHYSICS);
  const [l2dExpressions, setL2dExpressions] = useState<Live2DExpressionPreset[]>(
    DEFAULT_LIVE2D_EXPRESSIONS
  );

  // Motion Timeline state
  const [clips, setClips] = useState<Live2DMotionClip[]>(STARTER_MOTION_CLIPS);
  const [activeClipId, setActiveClipId] = useState<string>(STARTER_MOTION_CLIPS[0].id);
  const [timelinePlaying, setTimelinePlaying] = useState(false);
  const [timelineTime, setTimelineTime] = useState(0);
  const [recordingWebM, setRecordingWebM] = useState(false);

  const handleModelSwap = useCallback((nextModel: PngRemixModel) => {
    setRemixModel((prev) => {
      if (!prev || prev.id !== nextModel.id) {
        const headNode = nextModel.nodes.find((n) => n.sprite_name.toLowerCase() === 'head');
        setSelectedSpriteId(headNode ? headNode.sprite_id : (nextModel.nodes[0]?.sprite_id ?? null));
        setBaseDeformers({});
        setRigBindings({});
      }
      return nextModel;
    });
  }, []);
  useEffect(() => {
    let cancelled = false;
    fetch('/models/sample.pngremix')
      .then((res) => {
        if (!res.ok) throw new Error('No se encontró sample.pngremix');
        return res.arrayBuffer();
      })
      .then((buf) => {
        if (cancelled) return;
        const parsed = parsePngRemixBuffer(buf, 'Modelo Base Remix');
        setRemixModel(parsed);
        const headNode = parsed.nodes.find((n) => n.sprite_name.toLowerCase() === 'head');
        if (headNode) setSelectedSpriteId(headNode.sprite_id);
      })
      .catch((err) => {
        console.error('Error cargando base .pngremix:', err);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Timeline playback loop driving Live2D parameters
  useEffect(() => {
    if (!timelinePlaying) return;
    const clip = clips.find((c) => c.id === activeClipId) ?? clips[0];
    if (!clip) return;

    setManualParamMode(true);
    let raf = 0;
    let last = performance.now();
    let cur = timelineTime;

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      cur += dt;
      if (cur >= clip.duration) {
        if (clip.loop) {
          cur = cur % clip.duration;
        } else {
          cur = clip.duration;
          setTimelinePlaying(false);
        }
      }
      setTimelineTime(cur);
      const sampled = sampleMotionClip(clip, cur);
      setParameters((prev) =>
        prev.map((p) => (sampled[p.id] !== undefined ? { ...p, value: sampled[p.id] } : p))
      );
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [timelinePlaying, activeClipId, clips]);

  const handleSeekTimeline = (t: number) => {
    setTimelinePlaying(false);
    setTimelineTime(t);
    const clip = clips.find((c) => c.id === activeClipId) ?? clips[0];
    if (!clip) return;
    setManualParamMode(true);
    const sampled = sampleMotionClip(clip, t);
    setParameters((prev) =>
      prev.map((p) => (sampled[p.id] !== undefined ? { ...p, value: sampled[p.id] } : p))
    );
  };

  // Persist active variant & saved variants
  useEffect(() => {
    try {
      localStorage.setItem(ACTIVE_VARIANT_KEY, JSON.stringify(variant));
    } catch {
      // ignore
    }
  }, [variant]);

  useEffect(() => {
    try {
      localStorage.setItem(VARIANTS_STORAGE_KEY, JSON.stringify(savedVariants));
    } catch {
      // ignore
    }
  }, [savedVariants]);

  // Keyboard hotkeys 1-5
  useEffect(() => {
    const map: Record<string, ExpressionId> = {
      '1': 'idle',
      '2': 'drawing',
      '3': 'gaming',
      '4': 'nod',
      '5': 'shake',
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      const next = map[e.key];
      if (next) setExpression(next);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const { level, mouthOpen, isTalking, devices, error, calibrating, autoCalibrate } = useMicrophone(
    mic,
    (threshold) => setMic((prev) => ({ ...prev, threshold }))
  );

  // Dragging a Warp Deformer vertex on the canvas updates either the active keyframe or base deformer!
  const handleDragWarpVertex = useCallback(
    (spriteId: number, vertexIndex: number, nextOffset: Vec2) => {
      const param = parameters.find((p) => p.id === activeBindParamId);
      const existingPoses = rigBindings[spriteId]?.[activeBindParamId];

      if (manualParamMode && param && existingPoses && existingPoses.length > 0) {
        // Update or insert keyframe at current parameter value
        setRigBindings((prev) => {
          const spriteBind = { ...(prev[spriteId] ?? {}) };
          const list = [...(spriteBind[param.id] ?? [])];
          const idx = list.findIndex((kp) => Math.abs(kp.keyValue - param.value) < 0.06);
          if (idx >= 0) {
            const updatedOffsets = [...list[idx].warpOffsets];
            updatedOffsets[vertexIndex] = nextOffset;
            list[idx] = { ...list[idx], warpOffsets: updatedOffsets };
          } else {
            const offsets = createZeroWarpOffsets(3, 3);
            offsets[vertexIndex] = nextOffset;
            list.push({
              keyValue: Number(param.value.toFixed(2)),
              posOffset: { x: 0, y: 0 },
              rotOffset: 0,
              scaleOffset: { x: 0, y: 0 },
              opacity: 1,
              gridCols: 3,
              gridRows: 3,
              warpOffsets: offsets,
            });
          }
          spriteBind[param.id] = list;
          return { ...prev, [spriteId]: spriteBind };
        });
      } else {
        // Edit Base Warp Deformer directly
        setBaseDeformers((prev) => {
          const cur = prev[spriteId] ?? {
            gridCols: 3,
            gridRows: 3,
            warpOffsets: createZeroWarpOffsets(3, 3),
            rotPivotOffset: { x: 0, y: 0 },
          };
          const nextOffsets = [...cur.warpOffsets];
          nextOffsets[vertexIndex] = nextOffset;
          return {
            ...prev,
            [spriteId]: { ...cur, warpOffsets: nextOffsets },
          };
        });
      }
    },
    [activeBindParamId, manualParamMode, parameters, rigBindings]
  );

  const handleUpsertPoseBinding = (
    spriteId: number,
    paramId: string,
    keyValue: number,
    patch: Partial<DeformerKeyPose>
  ) => {
    setManualParamMode(true);
    setRigBindings((prev) => {
      const spriteBind = { ...(prev[spriteId] ?? {}) };
      const list = [...(spriteBind[paramId] ?? [])];
      const idx = list.findIndex((kp) => Math.abs(kp.keyValue - keyValue) < 0.06);
      if (idx >= 0) {
        list[idx] = { ...list[idx], ...patch };
      } else {
        list.push({
          keyValue: Number(keyValue.toFixed(2)),
          posOffset: patch.posOffset ?? { x: 0, y: 0 },
          rotOffset: patch.rotOffset ?? 0,
          scaleOffset: patch.scaleOffset ?? { x: 0, y: 0 },
          opacity: patch.opacity ?? 1,
          gridCols: 3,
          gridRows: 3,
          warpOffsets: patch.warpOffsets ?? createZeroWarpOffsets(3, 3),
        });
      }
      spriteBind[paramId] = list;
      return { ...prev, [spriteId]: spriteBind };
    });
  };

  const handleInitThreeKeyframes = (spriteId: number, paramId: string) => {
    const param = parameters.find((p) => p.id === paramId);
    if (!param) return;
    setRigBindings((prev) => {
      const spriteBind = { ...(prev[spriteId] ?? {}) };
      const existing = spriteBind[paramId] ?? [];
      const next = [...existing];
      for (const kv of [param.min, param.defaultValue, param.max]) {
        if (!next.some((kp) => Math.abs(kp.keyValue - kv) < 0.06)) {
          next.push({
            keyValue: kv,
            posOffset: { x: 0, y: 0 },
            rotOffset: 0,
            scaleOffset: { x: 0, y: 0 },
            opacity: 1,
            gridCols: 3,
            gridRows: 3,
            warpOffsets: createZeroWarpOffsets(3, 3),
          });
        }
      }
      spriteBind[paramId] = next;
      return { ...prev, [spriteId]: spriteBind };
    });
  };

  const handleResetSpriteDeformer = (spriteId: number) => {
    setBaseDeformers((prev) => {
      const copy = { ...prev };
      delete copy[spriteId];
      return copy;
    });
    setRigBindings((prev) => {
      const copy = { ...prev };
      delete copy[spriteId];
      return copy;
    });
  };

  const handleApplyExpressionPreset = (preset: Live2DExpressionPreset) => {
    if (preset.rigStateIndex !== undefined && remixModel) {
      setRemixModel({ ...remixModel, activeStateIndex: preset.rigStateIndex });
    }
    const hasOverrides = Object.keys(preset.paramOverrides).length > 0;
    setManualParamMode(hasOverrides);
    setParameters((prev) =>
      prev.map((p) => ({
        ...p,
        value: preset.paramOverrides[p.id] ?? p.defaultValue,
      }))
    );
  };

  const handleRecordWebM = async (durationSec: number) => {
    if (!canvasElementRef.current || recordingWebM) return;
    setRecordingWebM(true);
    setTimelinePlaying(true);
    try {
      await recordCanvasToWebM(
        canvasElementRef.current,
        durationSec,
        `${variant.name.toLowerCase().replace(/\s+/g, '-')}-live2d.webm`
      );
    } catch (err) {
      console.error(err);
    } finally {
      setRecordingWebM(false);
    }
  };

  const handleSaveVariant = (v: RemixVariant) => {
    setVariant(v);
    setSavedVariants((prev) => {
      const exists = prev.some((c) => c.id === v.id);
      return exists ? prev.map((c) => (c.id === v.id ? v : c)) : [v, ...prev];
    });
  };

  const handleDeleteVariant = (id: string) => {
    setSavedVariants((prev) => prev.filter((c) => c.id !== id));
  };

  const handleExportPng = useCallback(
    (label: string, talking: boolean, blinking: boolean) => {
      if (!remixModel) return;
      const dataUrl = exportRemixStatePng(
        remixModel,
        variant,
        imageCacheRef.current,
        talking,
        blinking,
        framing
      );
      if (!dataUrl) return;
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `${variant.name.toLowerCase().replace(/\s+/g, '-')}-${label}.png`;
      a.click();
    },
    [remixModel, variant, framing]
  );

  const handleExportRig2D = useCallback(async () => {
    if (!remixModel) return;
    await exportRig2DFile({
      model: remixModel,
      variant,
      parameters,
      rigBindings,
      baseDeformers,
      physics,
      expressions: l2dExpressions,
      clips,
    });
  }, [remixModel, variant, parameters, rigBindings, baseDeformers, physics, l2dExpressions, clips]);

  const handleImportRig2D = useCallback(async (file: File) => {
    const loaded = await importRig2DFile(file);
    setRemixModel(loaded.model);
    if (loaded.variant) setVariant(loaded.variant);
    if (loaded.parameters.length > 0) setParameters(loaded.parameters);
    setBaseDeformers(loaded.baseDeformers);
    setRigBindings(loaded.rigBindings);
    setPhysics(loaded.physics);
    if (loaded.expressions.length > 0) setL2dExpressions(loaded.expressions);
    if (loaded.clips.length > 0) {
      setClips(loaded.clips);
      setActiveClipId(loaded.clips[0].id);
    }
  }, []);

  // Pure .pngremix base bridge
  const getReferenceSnapshot = useCallback(() => {
    if (!remixModel) return '';
    const pureBaseVariant: RemixVariant = {
      ...variant,
      hairId: 'none',
      outfitId: 'none',
      wingsId: 'none',
      accessoryId: 'none',
      customParts: {},
    };
    return exportRemixStatePng(
      remixModel,
      pureBaseVariant,
      imageCacheRef.current,
      false,
      false,
      'full'
    );
  }, [remixModel, variant]);

  if (obsMode) {
    return (
      <div className="h-screen w-screen overflow-hidden bg-transparent">
        <AvatarStage
          remixModel={remixModel}
          variant={variant}
          isTalking={isTalking}
          mouthOpen={mouthOpen}
          expression={expression}
          framing={framing}
          zoom={zoom}
          onZoomChange={setZoom}
          scene={scene}
          sceneBlur={sceneBlur}
          customBgUrl={customBgUrl}
          motion={motion}
          reactionTrigger={reactionTrigger}
          imageCacheRef={imageCacheRef}
          parameters={parameters}
          manualParamMode={false}
          rigBindings={rigBindings}
          baseDeformers={baseDeformers}
          physics={physics}
          deformerEditSpriteId={null}
          obsMode
        />
      </div>
    );
  }

  return (
    <div className="flex h-screen w-screen flex-col-reverse overflow-hidden bg-[#09090f] md:flex-row">
      <Sidebar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        remixModel={remixModel}
        onRemixModelChange={handleModelSwap}
        variant={variant}
        onVariantChange={setVariant}
        savedVariants={savedVariants}
        onSaveVariant={handleSaveVariant}
        onDeleteVariant={handleDeleteVariant}
        onExportPng={handleExportPng}
        onExportRig2D={handleExportRig2D}
        onImportRig2D={handleImportRig2D}
        getReferenceSnapshot={getReferenceSnapshot}
        parameters={parameters}
        onParametersChange={setParameters}
        manualParamMode={manualParamMode}
        onManualParamModeChange={setManualParamMode}
        selectedSpriteId={selectedSpriteId}
        onSelectedSpriteIdChange={setSelectedSpriteId}
        deformerEditActive={deformerEditActive}
        onDeformerEditActiveChange={setDeformerEditActive}
        activeBindParamId={activeBindParamId}
        onActiveBindParamIdChange={setActiveBindParamId}
        baseDeformers={baseDeformers}
        onResetSpriteDeformer={handleResetSpriteDeformer}
        rigBindings={rigBindings}
        onUpsertPoseBinding={handleUpsertPoseBinding}
        onInitThreeKeyframes={handleInitThreeKeyframes}
        physics={physics}
        onPhysicsChange={setPhysics}
        expressions={l2dExpressions}
        onExpressionsChange={setL2dExpressions}
        onApplyExpressionPreset={handleApplyExpressionPreset}
      />

      <main className="relative flex-1 min-h-[45vh] overflow-hidden">
        <AvatarStage
          remixModel={remixModel}
          variant={variant}
          isTalking={isTalking}
          mouthOpen={mouthOpen}
          expression={expression}
          framing={framing}
          zoom={zoom}
          onZoomChange={setZoom}
          scene={scene}
          sceneBlur={sceneBlur}
          customBgUrl={customBgUrl}
          motion={motion}
          reactionTrigger={reactionTrigger}
          imageCacheRef={imageCacheRef}
          canvasElementRef={canvasElementRef}
          parameters={parameters}
          manualParamMode={manualParamMode}
          rigBindings={rigBindings}
          baseDeformers={baseDeformers}
          physics={physics}
          deformerEditSpriteId={activeTab === 'live2d' && deformerEditActive ? selectedSpriteId : null}
          onDragWarpVertex={handleDragWarpVertex}
        />
        <StageOverlays
          mic={mic}
          onMicChange={setMic}
          micLevel={level}
          micDevices={devices}
          micError={error}
          calibrating={calibrating}
          onAutoCalibrate={autoCalibrate}
          motion={motion}
          onMotionChange={setMotion}
          framing={framing}
          onFramingChange={setFraming}
          zoom={zoom}
          onZoomChange={setZoom}
          scene={scene}
          onSceneChange={setScene}
          sceneBlur={sceneBlur}
          onSceneBlurChange={setSceneBlur}
          onUploadBg={setCustomBgUrl}
          expression={expression}
          onExpressionChange={setExpression}
          onTriggerReaction={(type) =>
            setReactionTrigger((prev) => ({ type, seq: (prev?.seq ?? 0) + 1 }))
          }
        />
        <TimelinePanel
          clips={clips}
          activeClipId={activeClipId}
          onSelectClip={setActiveClipId}
          onUpdateClips={setClips}
          isPlaying={timelinePlaying}
          onTogglePlay={() => setTimelinePlaying((v) => !v)}
          currentTime={timelineTime}
          onSeek={handleSeekTimeline}
          parameters={parameters}
          onRecordWebM={handleRecordWebM}
          recordingWebM={recordingWebM}
        />
      </main>
    </div>
  );
}

export default App;
