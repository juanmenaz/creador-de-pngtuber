import React, { useMemo, useState } from 'react';
import {
  Download,
  Grid,
  Move3d,
  Plus,
  RotateCcw,
  Sliders,
  Sparkles,
  Wind,
} from 'lucide-react';
import {
  createZeroWarpOffsets,
  type BaseWarpDeformer,
  type DeformerKeyPose,
  type Live2DExpressionPreset,
  type Live2DParameter,
  type Live2DPhysicsConfig,
  type RigParameterBindings,
} from '../types/live2d';
import type { PngRemixModel } from '../types/pngremix';
import type { RemixVariant } from '../types/pngtuber';
import {
  exportLive2DExp3Json,
  exportLive2DPhysics3Json,
} from '../utils/live2dExporters';

interface Live2DStudioTabProps {
  remixModel: PngRemixModel | null;
  variant: RemixVariant;
  onVariantChange: (next: RemixVariant) => void;
  parameters: Live2DParameter[];
  onParametersChange: (next: Live2DParameter[]) => void;
  manualParamMode: boolean;
  onManualParamModeChange: (val: boolean) => void;
  selectedSpriteId: number | null;
  onSelectedSpriteIdChange: (id: number | null) => void;
  deformerEditActive: boolean;
  onDeformerEditActiveChange: (active: boolean) => void;
  activeBindParamId: string;
  onActiveBindParamIdChange: (paramId: string) => void;
  baseDeformers: Record<number, BaseWarpDeformer>;
  onResetSpriteDeformer: (spriteId: number) => void;
  rigBindings: RigParameterBindings;
  onUpsertPoseBinding: (
    spriteId: number,
    paramId: string,
    keyValue: number,
    patch: Partial<DeformerKeyPose>
  ) => void;
  onInitThreeKeyframes: (spriteId: number, paramId: string) => void;
  physics: Live2DPhysicsConfig;
  onPhysicsChange: (next: Live2DPhysicsConfig) => void;
  expressions: Live2DExpressionPreset[];
  onExpressionsChange: (next: Live2DExpressionPreset[]) => void;
  onApplyExpressionPreset: (preset: Live2DExpressionPreset) => void;
}

export const Live2DStudioTab: React.FC<Live2DStudioTabProps> = ({
  remixModel,
  variant,
  onVariantChange,
  parameters,
  onParametersChange,
  manualParamMode,
  onManualParamModeChange,
  selectedSpriteId,
  onSelectedSpriteIdChange,
  deformerEditActive,
  onDeformerEditActiveChange,
  activeBindParamId,
  onActiveBindParamIdChange,
  onResetSpriteDeformer,
  rigBindings,
  onUpsertPoseBinding,
  onInitThreeKeyframes,
  physics,
  onPhysicsChange,
  expressions,
  onExpressionsChange,
  onApplyExpressionPreset,
}) => {
  const [subTab, setSubTab] = useState<'deformer' | 'params' | 'expr' | 'physics'>('deformer');
  const [newParamName, setNewParamName] = useState('');
  const [newExprName, setNewExprName] = useState('');

  const drawableNodes = useMemo(() => {
    if (!remixModel) return [];
    return remixModel.nodes.filter((n) => {
      const st = n.states[remixModel.activeStateIndex] ?? n.states[0];
      return st && !st.folder;
    });
  }, [remixModel]);

  const activeSpriteId = selectedSpriteId ?? drawableNodes[0]?.sprite_id ?? null;
  const activeParam = parameters.find((p) => p.id === activeBindParamId) ?? parameters[0];

  // Find current keypose if any at activeParam.value
  const currentPoses =
    (activeSpriteId != null && activeParam
      ? rigBindings[activeSpriteId]?.[activeParam.id]
      : undefined) ?? [];
  const nearestPose = currentPoses.find(
    (kp) => activeParam && Math.abs(kp.keyValue - activeParam.value) < 0.05
  );

  const setParamValue = (paramId: string, value: number) => {
    if (!manualParamMode) onManualParamModeChange(true);
    onParametersChange(
      parameters.map((p) => (p.id === paramId ? { ...p, value } : p))
    );
  };

  const handleCreateParam = () => {
    const clean = newParamName.trim();
    if (!clean) return;
    const id = 'Param' + clean.replace(/[^a-zA-Z0-9]/g, '');
    if (parameters.some((p) => p.id === id)) return;
    onParametersChange([
      ...parameters,
      { id, name: clean, min: -1, max: 1, defaultValue: 0, value: 0 },
    ]);
    setNewParamName('');
  };

  const handleSaveExpression = () => {
    const name = newExprName.trim() || `Expresión ${expressions.length + 1}`;
    const overrides: Record<string, number> = {};
    for (const p of parameters) {
      if (Math.abs(p.value - p.defaultValue) > 0.02) {
        overrides[p.id] = Number(p.value.toFixed(3));
      }
    }
    const preset: Live2DExpressionPreset = {
      id: `exp-${Date.now()}`,
      name,
      hotkey: String(expressions.length + 1),
      rigStateIndex: remixModel?.activeStateIndex ?? 0,
      paramOverrides: overrides,
    };
    onExpressionsChange([...expressions, preset]);
    setNewExprName('');
  };

  const selectedOverride = activeSpriteId != null ? variant.layerOverrides[activeSpriteId] : undefined;

  return (
    <div className="space-y-3">
      {/* Top Sub-Navigation Pills */}
      <div className="grid grid-cols-4 gap-1 rounded-xl border border-white/10 bg-zinc-900/80 p-1">
        {(
          [
            { id: 'deformer', label: 'Deformer', icon: <Grid className="h-3.5 w-3.5" /> },
            { id: 'params', label: 'Parámetros', icon: <Sliders className="h-3.5 w-3.5" /> },
            { id: 'expr', label: 'Expresiones', icon: <Sparkles className="h-3.5 w-3.5" /> },
            { id: 'physics', label: 'Físicas', icon: <Wind className="h-3.5 w-3.5" /> },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`flex flex-col items-center gap-1 rounded-lg py-1.5 text-[10px] font-semibold transition ${
              subTab === tab.id
                ? 'bg-violet-600 text-white shadow'
                : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-200'
            }`}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      {/* 1. WARP & ROTATION DEFORMER EDITOR */}
      {subTab === 'deformer' && (
        <div className="space-y-3">
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <Move3d className="h-4 w-4 text-cyan-400" />
                Warp & Rotation Deformer
              </div>
              {activeSpriteId != null && (
                <button
                  type="button"
                  onClick={() => onResetSpriteDeformer(activeSpriteId)}
                  className="flex items-center gap-1 rounded-lg bg-white/5 px-2 py-1 text-[10px] text-zinc-300 hover:bg-white/10"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset Malla
                </button>
              )}
            </div>

            <div>
              <label className="mb-1 block text-[11px] text-zinc-400">
                 Pieza / ArtMesh seleccionada
              </label>
              <select
                value={activeSpriteId ?? ''}
                onChange={(e) => onSelectedSpriteIdChange(Number(e.target.value))}
                className="w-full rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 outline-none focus:border-cyan-500"
              >
                {drawableNodes.map((n) => (
                  <option key={n.sprite_id} value={n.sprite_id}>
                    {n.sprite_name} {n.sprite_type === 'WiggleApp' ? '(WiggleApp Cinta)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => {
                if (!deformerEditActive && activeSpriteId != null) {
                  onSelectedSpriteIdChange(activeSpriteId);
                }
                onDeformerEditActiveChange(!deformerEditActive);
              }}
              className={`flex w-full items-center justify-center gap-2 rounded-xl py-2 text-xs font-semibold transition ${
                deformerEditActive
                  ? 'bg-cyan-500 text-zinc-950 shadow-lg shadow-cyan-500/25'
                  : 'border border-cyan-500/40 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20'
              }`}
            >
              <Grid className="h-4 w-4" />
              {deformerEditActive
                ? 'Editando Malla en Escenario (Arrastra puntos)'
                : 'Activar Malla Warp 4×4 en Escenario'}
            </button>
            <p className="text-[11px] text-zinc-400">
              Al activar la malla, arrastra los vértices rojos/cian directamente sobre el personaje para deformar la pieza como en Live2D Cubism.
            </p>
          </div>

          {/* Keyframe Binding to Parameter */}
          {activeSpriteId != null && activeParam && (
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-zinc-200">Vincular a Parámetro (Keyframes)</span>
                <button
                  type="button"
                  onClick={() => {
                    onManualParamModeChange(true);
                    onInitThreeKeyframes(activeSpriteId, activeParam.id);
                  }}
                  className="rounded-lg bg-emerald-500/20 px-2 py-1 text-[10px] font-semibold text-emerald-300 hover:bg-emerald-500/30"
                >
                  + Crear 3 Puntos (-/0/+)
                </button>
              </div>

              <select
                value={activeParam.id}
                onChange={(e) => onActiveBindParamIdChange(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200 outline-none"
              >
                {parameters.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.id})
                  </option>
                ))}
              </select>

              {/* Quick Keyframe Dots */}
              <div className="flex items-center justify-between gap-1.5 pt-1">
                {[activeParam.min, activeParam.defaultValue, activeParam.max].map((kv, idx) => {
                  const hasKey = currentPoses.some((kp) => Math.abs(kp.keyValue - kv) < 0.05);
                  const isAtKey = Math.abs(activeParam.value - kv) < 0.05;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setParamValue(activeParam.id, kv)}
                      className={`flex-1 rounded-lg border py-1 text-[11px] font-mono transition ${
                        isAtKey
                          ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200 font-bold'
                          : hasKey
                          ? 'border-violet-500/40 bg-violet-500/10 text-violet-200'
                          : 'border-white/10 bg-zinc-900 text-zinc-400'
                      }`}
                    >
                      {kv} {hasKey ? '●' : '○'}
                    </button>
                  );
                })}
              </div>

              {/* Rotation / Transform Deformer Sliders for current Keypose */}
              <div className="space-y-2 border-t border-white/10 pt-2.5">
                <div className="flex justify-between text-[11px] text-zinc-400">
                  <span>Desplazar X / Y en Keyframe</span>
                  <span>
                    {Math.round(nearestPose?.posOffset.x ?? 0)},{' '}
                    {Math.round(nearestPose?.posOffset.y ?? 0)} px
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="range"
                    min={-120}
                    max={120}
                    value={nearestPose?.posOffset.x ?? 0}
                    onChange={(e) =>
                      onUpsertPoseBinding(activeSpriteId, activeParam.id, activeParam.value, {
                        posOffset: {
                          x: Number(e.target.value),
                          y: nearestPose?.posOffset.y ?? 0,
                        },
                      })
                    }
                    className="w-full accent-cyan-400"
                  />
                  <input
                    type="range"
                    min={-120}
                    max={120}
                    value={nearestPose?.posOffset.y ?? 0}
                    onChange={(e) =>
                      onUpsertPoseBinding(activeSpriteId, activeParam.id, activeParam.value, {
                        posOffset: {
                          x: nearestPose?.posOffset.x ?? 0,
                          y: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full accent-cyan-400"
                  />
                </div>

                <div className="flex justify-between text-[11px] text-zinc-400">
                  <span>Rotation Deformer (°)</span>
                  <span>{Math.round(nearestPose?.rotOffset ?? 0)}°</span>
                </div>
                <input
                  type="range"
                  min={-90}
                  max={90}
                  value={nearestPose?.rotOffset ?? 0}
                  onChange={(e) =>
                    onUpsertPoseBinding(activeSpriteId, activeParam.id, activeParam.value, {
                      rotOffset: Number(e.target.value),
                    })
                  }
                  className="w-full accent-rose-400"
                />
              </div>
            </div>
          )}

          {/* Layer Blend Mode & Opacity Effects */}
          {activeSpriteId != null && (
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-2.5 text-xs">
              <div className="font-semibold text-zinc-200">Efectos de Capa (Blend & Opacidad)</div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] text-zinc-400">Modo de fusión</label>
                  <select
                    value={selectedOverride?.blendMode ?? 'source-over'}
                    onChange={(e) =>
                      onVariantChange({
                        ...variant,
                        layerOverrides: {
                          ...variant.layerOverrides,
                          [activeSpriteId]: {
                            ...selectedOverride,
                            blendMode: e.target.value as GlobalCompositeOperation,
                          },
                        },
                      })
                    }
                    className="w-full rounded-lg border border-white/10 bg-zinc-900 px-2 py-1.5 text-xs text-zinc-200 outline-none"
                  >
                    <option value="source-over">Normal</option>
                    <option value="multiply">Multiply (Multiplicar)</option>
                    <option value="screen">Screen (Pantalla)</option>
                    <option value="lighter">Add / Glow (Brillo)</option>
                    <option value="overlay">Overlay</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-zinc-400">
                    Opacidad ({Math.round((selectedOverride?.opacity ?? 1) * 100)}%)
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round((selectedOverride?.opacity ?? 1) * 100)}
                    onChange={(e) =>
                      onVariantChange({
                        ...variant,
                        layerOverrides: {
                          ...variant.layerOverrides,
                          [activeSpriteId]: {
                            ...selectedOverride,
                            opacity: Number(e.target.value) / 100,
                          },
                        },
                      })
                    }
                    className="mt-1.5 w-full accent-violet-500"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. LIVE2D PARAMETERS PANEL */}
      {subTab === 'params' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <div>
              <div className="text-xs font-semibold text-white">Modo de Parámetros</div>
              <div className="text-[10px] text-zinc-400">
                {manualParamMode
                  ? 'Manual: mueve sliders para probar y riggear'
                  : 'Automático: controlado por ratón, voz y física'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onManualParamModeChange(!manualParamMode)}
              className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                manualParamMode
                  ? 'bg-amber-400 text-zinc-950'
                  : 'bg-emerald-500/20 text-emerald-300'
              }`}
            >
              {manualParamMode ? 'Manual' : 'Auto Live'}
            </button>
          </div>

          <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-3">
            {parameters.map((p) => (
              <div key={p.id} className="space-y-1 border-b border-white/5 pb-2 last:border-none">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-zinc-200">{p.name}</span>
                  <div className="flex items-center gap-1 font-mono text-[10px]">
                    <button
                      type="button"
                      onClick={() => setParamValue(p.id, p.min)}
                      className="rounded bg-rose-500/20 px-1 text-rose-300 hover:bg-rose-500/40"
                      title="Ir al mínimo"
                    >
                      {p.min}
                    </button>
                    <button
                      type="button"
                      onClick={() => setParamValue(p.id, p.defaultValue)}
                      className="rounded bg-emerald-500/20 px-1.5 text-emerald-300 hover:bg-emerald-500/40"
                      title="Reset valor base"
                    >
                      {p.value.toFixed(2)}
                    </button>
                    <button
                      type="button"
                      onClick={() => setParamValue(p.id, p.max)}
                      className="rounded bg-rose-500/20 px-1 text-rose-300 hover:bg-rose-500/40"
                      title="Ir al máximo"
                    >
                      {p.max}
                    </button>
                  </div>
                </div>
                <input
                  type="range"
                  min={p.min}
                  max={p.max}
                  step={(p.max - p.min) / 100}
                  value={p.value}
                  onChange={(e) => setParamValue(p.id, Number(e.target.value))}
                  className="w-full accent-violet-500"
                />
              </div>
            ))}

            {/* Create custom parameter */}
            <div className="flex gap-1.5 pt-2">
              <input
                type="text"
                value={newParamName}
                onChange={(e) => setNewParamName(e.target.value)}
                placeholder="Nuevo parámetro (ej. Rubor, Orejas)…"
                className="flex-1 rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-1.5 text-xs text-white outline-none"
              />
              <button
                type="button"
                onClick={handleCreateParam}
                className="flex items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-violet-500"
              >
                <Plus className="h-3.5 w-3.5" />
                Crear
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. EXPRESSIONS PANEL (.exp3.json) */}
      {subTab === 'expr' && (
        <div className="space-y-3">
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-2.5">
            <h3 className="text-xs font-semibold text-white">
              Conjuntos de Expresiones (.exp3.json)
            </h3>
            <p className="text-[11px] text-zinc-400">
              Ajusta los sliders en Parámetros como quieras y guarda la pose facial/corporal como expresión reutilizable o expórtala al estándar de Live2D.
            </p>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={newExprName}
                onChange={(e) => setNewExprName(e.target.value)}
                placeholder="Nombre (ej. Sonrisa Tímida)…"
                className="flex-1 rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-1.5 text-xs text-white outline-none"
              />
              <button
                type="button"
                onClick={handleSaveExpression}
                className="rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-500"
              >
                Guardar Pose
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {expressions.map((exp) => (
              <div
                key={exp.id}
                className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] p-3"
              >
                <button
                  type="button"
                  onClick={() => onApplyExpressionPreset(exp)}
                  className="flex-1 text-left"
                >
                  <div className="text-xs font-semibold text-white">{exp.name}</div>
                  <div className="text-[10px] text-zinc-400">
                    {Object.keys(exp.paramOverrides).length} parámetros · Estado{' '}
                    {(exp.rigStateIndex ?? 0) + 1}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => exportLive2DExp3Json(exp, parameters)}
                  title="Exportar .exp3.json (estándar Live2D)"
                  className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-[11px] text-zinc-200 hover:bg-white/20"
                >
                  <Download className="h-3 w-3 text-violet-400" />
                  .exp3
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. PENDULUM & WIGGLEAPP PHYSICS (.physics3.json) */}
      {subTab === 'physics' && (
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-semibold text-white">Física WiggleApp & Péndulo</h3>
              <p className="text-[11px] text-zinc-400">
                Deformación por segmentos para colas (`tail-1/2/3`) y accesorios.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onPhysicsChange({ ...physics, enabled: !physics.enabled })}
              className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                physics.enabled ? 'bg-emerald-500 text-zinc-950' : 'bg-white/10 text-zinc-400'
              }`}
            >
              {physics.enabled ? 'Activa' : 'Pausada'}
            </button>
          </div>

          <div>
            <div className="mb-1 flex justify-between text-zinc-400">
              <span>Amplitud de ondulación (Colas)</span>
              <span>{Math.round(physics.tailWagAmp * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={250}
              value={Math.round(physics.tailWagAmp * 100)}
              onChange={(e) =>
                onPhysicsChange({ ...physics, tailWagAmp: Number(e.target.value) / 100 })
              }
              className="w-full accent-violet-500"
            />
          </div>

          <div>
            <div className="mb-1 flex justify-between text-zinc-400">
              <span>Velocidad de onda</span>
              <span>{Math.round(physics.tailWagSpeed * 100)}%</span>
            </div>
            <input
              type="range"
              min={10}
              max={250}
              value={Math.round(physics.tailWagSpeed * 100)}
              onChange={(e) =>
                onPhysicsChange({ ...physics, tailWagSpeed: Number(e.target.value) / 100 })
              }
              className="w-full accent-violet-500"
            />
          </div>

          <div>
            <div className="mb-1 flex justify-between text-zinc-400">
              <span>Rigidez de resorte (Stiffness)</span>
              <span>{physics.stiffness.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={25}
              max={200}
              value={Math.round(physics.stiffness * 100)}
              onChange={(e) =>
                onPhysicsChange({ ...physics, stiffness: Number(e.target.value) / 100 })
              }
              className="w-full accent-cyan-400"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="mb-1 flex justify-between text-zinc-400">
                <span>Viento X</span>
                <span>{physics.windX}</span>
              </div>
              <input
                type="range"
                min={-20}
                max={20}
                value={physics.windX}
                onChange={(e) =>
                  onPhysicsChange({ ...physics, windX: Number(e.target.value) })
                }
                className="w-full accent-emerald-400"
              />
            </div>
            <div>
              <div className="mb-1 flex justify-between text-zinc-400">
                <span>Gravedad Y</span>
                <span>{physics.gravityY}</span>
              </div>
              <input
                type="range"
                min={-20}
                max={20}
                value={physics.gravityY}
                onChange={(e) =>
                  onPhysicsChange({ ...physics, gravityY: Number(e.target.value) })
                }
                className="w-full accent-amber-400"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => exportLive2DPhysics3Json(physics, variant.name)}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
          >
            <Download className="h-3.5 w-3.5 text-cyan-400" />
            Exportar .physics3.json (Estándar Live2D)
          </button>
        </div>
      )}
    </div>
  );
};

export { createZeroWarpOffsets };
