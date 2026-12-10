import React, { useRef, useState } from 'react';
import {
  Image as ImageIcon,
  Mic,
  MicOff,
  RotateCcw,
  Sliders,
  Sparkles,
  Upload,
  User,
  Users,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { EXPRESSIONS, SCENES } from '../data/remixCatalog';
import type { MicDevice } from '../hooks/useMicrophone';
import type {
  ExpressionId,
  FramingMode,
  MicSettings,
  MotionSettings,
  SceneId,
} from '../types/pngtuber';

interface StageOverlaysProps {
  // Mic
  mic: MicSettings;
  onMicChange: (next: MicSettings) => void;
  micLevel: number;
  micDevices: MicDevice[];
  micError: string | null;
  calibrating: boolean;
  onAutoCalibrate: () => void;
  // Motion
  motion: MotionSettings;
  onMotionChange: (next: MotionSettings) => void;
  // Stage
  framing: FramingMode;
  onFramingChange: (next: FramingMode) => void;
  zoom: number;
  onZoomChange: (next: number) => void;
  scene: SceneId;
  onSceneChange: (next: SceneId) => void;
  sceneBlur: boolean;
  onSceneBlurChange: (next: boolean) => void;
  onUploadBg: (url: string) => void;
  // Expressions & Reactions
  expression: ExpressionId;
  onExpressionChange: (next: ExpressionId) => void;
  onTriggerReaction: (type: 'bounce' | 'shake') => void;
}

export const StageOverlays: React.FC<StageOverlaysProps> = ({
  mic,
  onMicChange,
  micLevel,
  micDevices,
  micError,
  calibrating,
  onAutoCalibrate,
  motion,
  onMotionChange,
  framing,
  onFramingChange,
  zoom,
  onZoomChange,
  scene,
  onSceneChange,
  sceneBlur,
  onSceneBlurChange,
  onUploadBg,
  expression,
  onExpressionChange,
  onTriggerReaction,
}) => {
  const [showVoicePopover, setShowVoicePopover] = useState(false);
  const [showMotionPopover, setShowMotionPopover] = useState(false);
  const [showSceneMenu, setShowSceneMenu] = useState(false);
  const meterRef = useRef<HTMLDivElement | null>(null);
  const bgInputRef = useRef<HTMLInputElement | null>(null);

  const handleMeterDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = meterRef.current;
    if (!el) return;
    const updateFromClientY = (clientY: number) => {
      const rect = el.getBoundingClientRect();
      const pct = Math.round(((rect.bottom - clientY) / rect.height) * 100);
      onMicChange({ ...mic, threshold: Math.min(95, Math.max(5, pct)) });
    };
    updateFromClientY(e.clientY);
    const onMove = (ev: PointerEvent) => updateFromClientY(ev.clientY);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const activeSceneLabel = SCENES.find((s) => s.id === scene)?.label ?? 'Personalizado';

  return (
    <>
      {/* TOP-RIGHT STAGE TOOLBAR */}
      <div className="pointer-events-auto absolute right-4 top-4 z-30 flex flex-wrap items-center gap-2">
        {/* Framing Toggle */}
        <div className="flex items-center rounded-xl border border-white/10 bg-zinc-950/75 p-1 backdrop-blur-md">
          <button
            onClick={() => onFramingChange('bust')}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
              framing === 'bust'
                ? 'bg-violet-600 text-white shadow-sm'
                : 'text-zinc-300 hover:bg-white/5'
            }`}
          >
            <User className="h-3.5 w-3.5" />
            Busto
          </button>
          <button
            onClick={() => onFramingChange('full')}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
              framing === 'full'
                ? 'bg-violet-600 text-white shadow-sm'
                : 'text-zinc-300 hover:bg-white/5'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            Cuerpo entero
          </button>
        </div>

        {/* Zoom */}
        <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-zinc-950/75 p-1 backdrop-blur-md">
          <button
            onClick={() => onZoomChange(Math.max(0.5, Number((zoom - 0.15).toFixed(2))))}
            title="Alejar"
            className="rounded-lg p-1.5 text-zinc-300 hover:bg-white/10"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <span className="min-w-[44px] text-center text-xs font-medium text-zinc-300">
            {Math.round(zoom * 100)}%
          </span>
          <button
            onClick={() => onZoomChange(Math.min(2.2, Number((zoom + 0.15).toFixed(2))))}
            title="Acercar"
            className="rounded-lg p-1.5 text-zinc-300 hover:bg-white/10"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
        </div>

        {/* Scene Selector */}
        <div className="relative">
          <button
            onClick={() => setShowSceneMenu((v) => !v)}
            className="flex items-center gap-2 rounded-xl border border-white/10 bg-zinc-950/75 px-3 py-2 text-xs font-medium text-zinc-200 backdrop-blur-md transition hover:border-violet-500/40"
          >
            <ImageIcon className="h-3.5 w-3.5 text-violet-400" />
            <span>Escena: {activeSceneLabel}</span>
          </button>

          {showSceneMenu && (
            <div className="absolute right-0 mt-2 w-60 rounded-2xl border border-white/10 bg-zinc-950/95 p-2 shadow-2xl backdrop-blur-xl">
              <div className="mb-2 flex items-center justify-between px-2 py-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Escenas
                </span>
                <button
                  onClick={() => onSceneBlurChange(!sceneBlur)}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                    sceneBlur ? 'bg-violet-600 text-white' : 'bg-white/5 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Desenfoque: {sceneBlur ? 'sí' : 'no'}
                </button>
              </div>
              <div className="space-y-1">
                {SCENES.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => {
                      onSceneChange(s.id);
                      setShowSceneMenu(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                      scene === s.id
                        ? 'bg-violet-600/25 text-violet-200 font-semibold'
                        : 'text-zinc-300 hover:bg-white/5'
                    }`}
                  >
                    <span>{s.label}</span>
                    {scene === s.id && <span className="h-1.5 w-1.5 rounded-full bg-violet-400" />}
                  </button>
                ))}
              </div>
              <div className="mt-2 border-t border-white/10 pt-2">
                <button
                  onClick={() => bgInputRef.current?.click()}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-white/5"
                >
                  <Upload className="h-3.5 w-3.5 text-violet-400" />
                  Subir fondo personalizado…
                </button>
                <input
                  ref={bgInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      if (typeof reader.result === 'string') {
                        onUploadBg(reader.result);
                        onSceneChange('custom');
                        setShowSceneMenu(false);
                      }
                    };
                    reader.readAsDataURL(file);
                  }}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* LEFT-OF-STAGE FLOATING VERTICAL MIC WIDGET */}
      <div className="pointer-events-auto absolute left-4 top-1/2 z-30 -translate-y-1/2 flex flex-col items-center gap-2.5 rounded-2xl border border-white/10 bg-zinc-950/75 p-2.5 backdrop-blur-xl shadow-xl">
        <button
          onClick={() => onMicChange({ ...mic, enabled: !mic.enabled })}
          title={mic.enabled ? 'Silenciar micrófono' : 'Usar micrófono'}
          className={`flex h-9 w-9 items-center justify-center rounded-xl transition ${
            mic.enabled
              ? 'bg-emerald-500 text-zinc-950 shadow-lg shadow-emerald-500/25'
              : 'bg-white/10 text-zinc-300 hover:bg-white/15'
          }`}
        >
          {mic.enabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
        </button>

        {/* Vertical Audio Meter + Draggable Threshold */}
        <div
          ref={meterRef}
          onPointerDown={handleMeterDrag}
          title={`Umbral: ${mic.threshold}% (arrastra para ajustar)`}
          className="relative h-36 w-3 cursor-ns-resize overflow-hidden rounded-full bg-zinc-800/90"
        >
          <div
            className={`absolute bottom-0 left-0 right-0 rounded-full transition-all duration-75 ${
              micLevel >= mic.threshold ? 'bg-emerald-400' : 'bg-emerald-600/60'
            }`}
            style={{ height: `${Math.min(100, micLevel)}%` }}
          />
          {/* Threshold Handle */}
          <div
            className="absolute left-0 right-0 h-0.5 bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.9)]"
            style={{ bottom: `${mic.threshold}%` }}
          />
        </div>

        <button
          onClick={() => setShowVoicePopover((v) => !v)}
          title="Ajustes de micrófono y movimiento"
          className={`flex h-9 w-9 items-center justify-center rounded-xl transition ${
            showVoicePopover
              ? 'bg-violet-600 text-white'
              : 'bg-white/5 text-zinc-300 hover:bg-white/10'
          }`}
        >
          <Sliders className="h-4 w-4" />
        </button>

        {/* Voice & Motion Popover */}
        {showVoicePopover && (
          <div className="absolute left-16 top-0 w-72 rounded-2xl border border-white/10 bg-zinc-950/95 p-4 shadow-2xl backdrop-blur-xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
                Voz y Micrófono
              </h3>
              <button
                onClick={onAutoCalibrate}
                disabled={!mic.enabled || calibrating}
                className="rounded-lg bg-violet-600/25 px-2.5 py-1 text-[11px] font-medium text-violet-300 hover:bg-violet-600/40 disabled:opacity-40"
              >
                {calibrating ? 'Calibrando…' : 'Auto-Calibrar'}
              </button>
            </div>

            {micError && (
              <p className="mb-2 rounded-lg bg-rose-500/15 px-2.5 py-1.5 text-[11px] text-rose-300">
                {micError}
              </p>
            )}

            <div className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block text-zinc-400">Dispositivo de entrada</label>
                <select
                  value={mic.deviceId}
                  onChange={(e) => onMicChange({ ...mic, deviceId: e.target.value })}
                  className="w-full rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200 outline-none"
                >
                  <option value="">Predeterminado del sistema</option>
                  {micDevices.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="mb-1 flex justify-between text-zinc-400">
                  <span>Umbral de activación</span>
                  <span className="text-amber-400">{mic.threshold}%</span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={95}
                  value={mic.threshold}
                  onChange={(e) => onMicChange({ ...mic, threshold: Number(e.target.value) })}
                  className="w-full accent-amber-400"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between text-zinc-400">
                  <span>Sensibilidad de voz</span>
                  <span className="text-emerald-400">{mic.sensitivity}%</span>
                </div>
                <input
                  type="range"
                  min={30}
                  max={200}
                  value={mic.sensitivity}
                  onChange={(e) => onMicChange({ ...mic, sensitivity: Number(e.target.value) })}
                  className="w-full accent-emerald-400"
                />
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-zinc-300">Probar boca (simulación)</span>
                <button
                  onClick={() => onMicChange({ ...mic, testMouth: !mic.testMouth })}
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                    mic.testMouth ? 'bg-emerald-500 text-zinc-950' : 'bg-white/10 text-zinc-400'
                  }`}
                >
                  {mic.testMouth ? 'Activado' : 'Apagado'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* BOTTOM-RIGHT EXPRESSION & 2.5D MOTION BAR */}
      <div className="pointer-events-auto absolute bottom-4 right-4 z-30 flex flex-wrap items-center gap-1.5 rounded-2xl border border-white/10 bg-zinc-950/75 p-1.5 backdrop-blur-xl shadow-xl">
        {EXPRESSIONS.map((exp) => (
          <button
            key={exp.id}
            onClick={() => onExpressionChange(exp.id)}
            className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition ${
              expression === exp.id
                ? 'bg-violet-600 text-white shadow-sm'
                : 'text-zinc-300 hover:bg-white/10'
            }`}
          >
            <span className="rounded bg-black/30 px-1.5 py-0.5 text-[10px] font-mono text-zinc-400">
              {exp.key}
            </span>
            <span>{exp.label}</span>
          </button>
        ))}

        <div className="mx-1 h-5 w-px bg-white/10" />

        <button
          onClick={() => onTriggerReaction('bounce')}
          title="Rebotar (Bounce)"
          className="rounded-xl bg-white/5 px-2.5 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20 transition"
        >
          Rebotar
        </button>
        <button
          onClick={() => onTriggerReaction('shake')}
          title="Sacudir (Shake)"
          className="rounded-xl bg-white/5 px-2.5 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-500/20 transition"
        >
          Sacudir
        </button>

        <div className="mx-1 h-5 w-px bg-white/10" />

        <div className="relative">
          <button
            onClick={() => setShowMotionPopover((v) => !v)}
            className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
              showMotionPopover
                ? 'bg-violet-600 text-white'
                : 'bg-white/5 text-zinc-200 hover:bg-white/10'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 text-violet-400" />
            Movimiento 2.5D
          </button>

          {showMotionPopover && (
            <div className="absolute bottom-12 right-0 w-72 rounded-2xl border border-white/10 bg-zinc-950/95 p-4 shadow-2xl backdrop-blur-xl">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
                  Ajuste del movimiento
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() =>
                      onMotionChange({
                        enabled: true,
                        headSway: 100,
                        breathing: 100,
                        mouthSensitivity: 100,
                        mouseFollow: true,
                        squish: true,
                        dimWhenSilent: false,
                        rainbowEffect: false,
                      })
                    }
                    title="Restablecer"
                    className="rounded-lg bg-white/5 p-1 text-zinc-400 hover:text-zinc-200"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => onMotionChange({ ...motion, enabled: !motion.enabled })}
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      motion.enabled ? 'bg-violet-600 text-white' : 'bg-white/10 text-zinc-400'
                    }`}
                  >
                    {motion.enabled ? 'Activado' : 'Pausado'}
                  </button>
                </div>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <div className="mb-1 flex justify-between text-zinc-400">
                    <span>Balanceo e inclinación</span>
                    <span>{motion.headSway}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={200}
                    value={motion.headSway}
                    onChange={(e) => onMotionChange({ ...motion, headSway: Number(e.target.value) })}
                    className="w-full accent-violet-500"
                  />
                </div>
                <div>
                  <div className="mb-1 flex justify-between text-zinc-400">
                    <span>Profundidad de respiración</span>
                    <span>{motion.breathing}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={200}
                    value={motion.breathing}
                    onChange={(e) => onMotionChange({ ...motion, breathing: Number(e.target.value) })}
                    className="w-full accent-violet-500"
                  />
                </div>
                <div>
                  <div className="mb-1 flex justify-between text-zinc-400">
                    <span>Apertura de boca</span>
                    <span>{motion.mouthSensitivity}%</span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={200}
                    value={motion.mouthSensitivity}
                    onChange={(e) =>
                      onMotionChange({ ...motion, mouthSensitivity: Number(e.target.value) })
                    }
                    className="w-full accent-violet-500"
                  />
                </div>

                <div className="border-t border-white/10 pt-2.5 space-y-2">
                  {(
                    [
                      { key: 'mouseFollow', label: 'Seguimiento de ratón' },
                      { key: 'squish', label: 'Squish al hablar' },
                      { key: 'dimWhenSilent', label: 'Atenuar al callar' },
                      { key: 'rainbowEffect', label: 'Efecto Arcoíris' },
                    ] as const
                  ).map((item) => (
                    <div key={item.key} className="flex items-center justify-between">
                      <span className="text-zinc-300">{item.label}</span>
                      <button
                        onClick={() =>
                          onMotionChange({ ...motion, [item.key]: !motion[item.key] })
                        }
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition ${
                          motion[item.key]
                            ? 'bg-violet-600 text-white'
                            : 'bg-white/10 text-zinc-400'
                        }`}
                      >
                        {motion[item.key] ? 'Sí' : 'No'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
};
