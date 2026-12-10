import React, { useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  Download,
  FolderHeart,
  Layers,
  Move3d,
  Plus,
  Radio,
  RotateCcw,
  Save,
  Shuffle,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import {
  COLOR_SWATCHES,
  DEFAULT_VARIANT,
  PART_CATALOG,
  SKIN_SWATCHES,
  TAIL_MODES,
  randomizeVariant,
  type ColorSwatch,
} from '../data/remixCatalog';
import type {
  BaseWarpDeformer,
  DeformerKeyPose,
  Live2DExpressionPreset,
  Live2DParameter,
  Live2DPhysicsConfig,
  RigParameterBindings,
} from '../types/live2d';
import type { PngRemixModel } from '../types/pngremix';
import type { DockTab, PartSlot, RemixVariant } from '../types/pngtuber';
import { AiStudioTab } from './AiStudioTab';
import { Live2DStudioTab } from './Live2DStudioTab';
import { RemixTab } from './RemixTab';

interface SidebarProps {
  activeTab: DockTab;
  onTabChange: (tab: DockTab) => void;
  remixModel: PngRemixModel | null;
  onRemixModelChange: (model: PngRemixModel) => void;
  variant: RemixVariant;
  onVariantChange: (next: RemixVariant) => void;
  savedVariants: RemixVariant[];
  onSaveVariant: (v: RemixVariant) => void;
  onDeleteVariant: (id: string) => void;
  onExportPng: (label: string, talking: boolean, blinking: boolean) => void;
  onExportRig2D: () => Promise<void>;
  onImportRig2D: (file: File) => Promise<void>;
  getReferenceSnapshot: () => string;
  // Live2D Studio props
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

const AccordionSection: React.FC<{
  title: string;
  subtitle?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}> = ({ title, subtitle, defaultOpen = false, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-3.5 py-2.5 text-left hover:bg-white/[0.03]"
      >
        <div>
          <div className="text-xs font-semibold text-zinc-100">{title}</div>
          {subtitle && <div className="text-[11px] text-zinc-400">{subtitle}</div>}
        </div>
        <ChevronDown
          className={`h-4 w-4 text-zinc-400 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open && <div className="border-t border-white/5 px-3.5 py-3 space-y-3">{children}</div>}
    </div>
  );
};

const SwatchRow: React.FC<{
  label: string;
  swatches: ColorSwatch[];
  value: string;
  onChange: (hex: string) => void;
}> = ({ label, swatches, value, onChange }) => (
  <div>
    <div className="mb-1.5 flex items-center justify-between">
      <span className="text-[11px] font-medium text-zinc-400">{label}</span>
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        title="Color personalizado"
        className="h-5 w-7 cursor-pointer rounded border border-white/15 bg-transparent"
      />
    </div>
    <div className="flex flex-wrap gap-1.5">
      {swatches.map((sw) => {
        const selected = sw.hex.toLowerCase() === value.toLowerCase();
        return (
          <button
            key={sw.id}
            type="button"
            onClick={() => onChange(sw.hex)}
            title={sw.label}
            className={`h-6 w-6 rounded-full border-2 transition ${
              selected ? 'border-violet-400 scale-110 shadow-md' : 'border-white/20 hover:scale-105'
            }`}
            style={{ backgroundColor: sw.hex }}
          />
        );
      })}
    </div>
  </div>
);

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onTabChange,
  remixModel,
  onRemixModelChange,
  variant,
  onVariantChange,
  savedVariants,
  onSaveVariant,
  onDeleteVariant,
  onExportPng,
  onExportRig2D,
  onImportRig2D,
  getReferenceSnapshot,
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
  baseDeformers,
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
  const [copiedObs, setCopiedObs] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [exportingNox, setExportingNox] = useState(false);
  const [importingRig, setImportingRig] = useState(false);
  const [wsStatus, setWsStatus] = useState<'disconnected' | 'connected' | 'error'>('disconnected');
  const wsRef = useRef<WebSocket | null>(null);
  const rig2dInputRef = useRef<HTMLInputElement | null>(null);
  const jsonImportRef = useRef<HTMLInputElement | null>(null);

  const toggleNoxCastWs = () => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.close();
      wsRef.current = null;
      setWsStatus('disconnected');
      return;
    }
    try {
      const ws = new WebSocket('ws://localhost:9321');
      ws.onopen = () => {
        setWsStatus('connected');
        ws.send(JSON.stringify({ event: 'ping' }));
      };
      ws.onerror = () => setWsStatus('error');
      ws.onclose = () => setWsStatus('disconnected');
      wsRef.current = ws;
    } catch {
      setWsStatus('error');
    }
  };

  const sendNoxWs = (payload: Record<string, unknown>) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  };

  const obsUrl = `${window.location.origin}${window.location.pathname}?obs=1&scene=transparent`;
  const obsGreenUrl = `${window.location.origin}${window.location.pathname}?obs=1&scene=green-screen`;

  const copyText = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedObs(true);
    setTimeout(() => setCopiedObs(false), 1800);
  };

  const handleSave = () => {
    const id = variant.id.startsWith('base-remix-') ? `var-${Date.now()}` : variant.id;
    onSaveVariant({ ...variant, id });
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 1600);
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(variant, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${variant.name.toLowerCase().replace(/\s+/g, '-')}.ptm.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleUploadCustomSlot = (slot: PartSlot, file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const idKey =
        slot === 'hair'
          ? 'hairId'
          : slot === 'outfit'
          ? 'outfitId'
          : slot === 'wings'
          ? 'wingsId'
          : 'accessoryId';
      onVariantChange({
        ...variant,
        [idKey]: 'custom',
        customParts: { ...variant.customParts, [slot]: reader.result },
      });
    };
    reader.readAsDataURL(file);
  };

  const renderSlotPicker = (
    slot: PartSlot,
    selectedId: string,
    onSelect: (id: string) => void,
    colorVal: string,
    onColor: (hex: string) => void
  ) => {
    const options = PART_CATALOG.filter((p) => p.slot === slot);
    const hasCustom = Boolean(variant.customParts[slot]);
    return (
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onSelect('none')}
            className={`rounded-lg border px-2.5 py-1.5 text-left text-xs transition ${
              selectedId === 'none'
                ? 'border-violet-500 bg-violet-600/20 text-white font-medium'
                : 'border-white/5 bg-zinc-900/60 text-zinc-300 hover:bg-zinc-900'
            }`}
          >
            Ninguno
          </button>
          {options.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onSelect(opt.id)}
              className={`rounded-lg border px-2.5 py-1.5 text-left text-xs transition ${
                selectedId === opt.id
                  ? 'border-violet-500 bg-violet-600/20 text-white font-medium'
                  : 'border-white/5 bg-zinc-900/60 text-zinc-300 hover:bg-zinc-900'
              }`}
            >
              {opt.label}
            </button>
          ))}
          {hasCustom && (
            <button
              type="button"
              onClick={() => onSelect('custom')}
              className={`rounded-lg border px-2.5 py-1.5 text-left text-xs transition ${
                selectedId === 'custom'
                  ? 'border-emerald-500 bg-emerald-600/20 text-emerald-200 font-medium'
                  : 'border-white/5 bg-zinc-900/60 text-emerald-300'
              }`}
            >
              Pieza IA / Subida
            </button>
          )}
          <label className="flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-dashed border-white/15 bg-zinc-900/40 px-2.5 py-1.5 text-xs text-zinc-300 hover:border-violet-500/50">
            <Upload className="h-3 w-3 text-violet-400" />
            Subir PNG
            <input
              type="file"
              accept="image/png,image/webp,image/svg+xml"
              className="hidden"
              onChange={(e) => handleUploadCustomSlot(slot, e.target.files?.[0])}
            />
          </label>
        </div>
        <SwatchRow label="Color de tinte" swatches={COLOR_SWATCHES} value={colorVal} onChange={onColor} />
      </div>
    );
  };

  const dockItems: { id: DockTab; label: string; icon: React.ReactNode }[] = [
    { id: 'builder', label: 'Creador Base', icon: <Plus className="h-5 w-5" /> },
    { id: 'live2d', label: 'Editor Live2D', icon: <Move3d className="h-5 w-5" /> },
    { id: 'characters', label: 'Mis personajes', icon: <FolderHeart className="h-5 w-5" /> },
    { id: 'ai-studio', label: 'Estudio IA (Nano Banana)', icon: <Wand2 className="h-5 w-5" /> },
    { id: 'layers', label: 'Importar .PSD / Capas', icon: <Layers className="h-5 w-5" /> },
    { id: 'stream', label: 'Transmitir y Exportar', icon: <Radio className="h-5 w-5" /> },
  ];

  return (
    <aside className="relative z-40 flex h-full w-full shrink-0 md:w-[430px] lg:w-[465px]">
      <div className="flex h-full flex-1 flex-col border-r border-white/10 bg-zinc-950/90 backdrop-blur-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500 to-fuchsia-500 text-xs font-bold text-white">
                P
              </span>
              <h1 className="text-sm font-bold tracking-tight text-white">PNGTuber Studio</h1>
            </div>
            <p className="text-[11px] text-zinc-400">Editor Live2D + Rig .pngremix</p>
          </div>
          <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-0.5 text-[11px] font-medium text-cyan-300">
            Live2D 2.5D
          </span>
        </div>

        {/* Mobile Dock Tabs */}
        <div className="flex md:hidden border-b border-white/10 bg-zinc-900/50 px-2 py-1.5 gap-1">
          {dockItems.map((item) => (
            <button
              key={item.id}
              onClick={() => onTabChange(item.id)}
              className={`flex-1 rounded-lg py-1.5 text-[10px] font-medium transition ${
                activeTab === item.id ? 'bg-violet-600 text-white' : 'text-zinc-400'
              }`}
            >
              {item.label.split(' ')[0]}
            </button>
          ))}
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {activeTab === 'builder' && (
            <>
              {/* Name & Body Type */}
              <div className="space-y-2.5 rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-zinc-400">
                    Nombre del modelo
                  </label>
                  <input
                    type="text"
                    value={variant.name}
                    onChange={(e) => onVariantChange({ ...variant, name: e.target.value })}
                    className="w-full rounded-lg border border-white/10 bg-zinc-900 px-3 py-1.5 text-xs text-white outline-none focus:border-violet-500"
                    placeholder="Ej. Mi Avatar Remix"
                  />
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['female', 'male'] as const).map((bt) => (
                    <button
                      key={bt}
                      type="button"
                      onClick={() => onVariantChange({ ...variant, bodyType: bt })}
                      className={`rounded-lg py-1.5 text-xs font-medium transition ${
                        variant.bodyType === bt
                          ? 'bg-violet-600 text-white'
                          : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                      }`}
                    >
                      {bt === 'female' ? 'Base Femenina' : 'Base Masculina'}
                    </button>
                  ))}
                </div>
              </div>

              <AccordionSection title="Tono de piel, ojos y orejas" defaultOpen>
                <SwatchRow
                  label="Tono de piel (cuerpo completo)"
                  swatches={SKIN_SWATCHES}
                  value={variant.skinTone}
                  onChange={(skinTone) =>
                    onVariantChange({ ...variant, skinTone, earsColor: skinTone })
                  }
                />
                <SwatchRow
                  label="Color de iris (ojos)"
                  swatches={COLOR_SWATCHES}
                  value={variant.irisColor}
                  onChange={(irisColor) => onVariantChange({ ...variant, irisColor })}
                />
                <div className="flex items-center justify-between pt-1">
                  <span className="text-xs text-zinc-300">Mostrar orejas</span>
                  <button
                    type="button"
                    onClick={() =>
                      onVariantChange({ ...variant, earsVisible: !variant.earsVisible })
                    }
                    className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                      variant.earsVisible ? 'bg-violet-600 text-white' : 'bg-white/10 text-zinc-400'
                    }`}
                  >
                    {variant.earsVisible ? 'Sí' : 'Ocultas'}
                  </button>
                </div>
              </AccordionSection>

              <AccordionSection
                title="Cabello"
                subtitle={
                  PART_CATALOG.find((p) => p.id === variant.hairId)?.label ??
                  (variant.hairId === 'custom' ? 'Personalizado / IA' : 'Sin cabello')
                }
                defaultOpen
              >
                {renderSlotPicker(
                  'hair',
                  variant.hairId,
                  (hairId) => onVariantChange({ ...variant, hairId }),
                  variant.hairColor,
                  (hairColor) => onVariantChange({ ...variant, hairColor })
                )}
              </AccordionSection>

              <AccordionSection
                title="Ropa"
                subtitle={
                  PART_CATALOG.find((p) => p.id === variant.outfitId)?.label ??
                  (variant.outfitId === 'custom' ? 'Personalizado / IA' : 'Sin ropa')
                }
              >
                {renderSlotPicker(
                  'outfit',
                  variant.outfitId,
                  (outfitId) => onVariantChange({ ...variant, outfitId }),
                  variant.outfitColor,
                  (outfitColor) => onVariantChange({ ...variant, outfitColor })
                )}
              </AccordionSection>

              <AccordionSection
                title="Alas y Colas"
                subtitle={`${
                  PART_CATALOG.find((p) => p.id === variant.wingsId)?.label ?? 'Sin alas'
                } · ${TAIL_MODES.find((t) => t.id === variant.tailMode)?.label}`}
              >
                <div>
                  <div className="mb-1.5 text-[11px] font-medium text-zinc-400">
                    Colas nativas del rig
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 mb-2">
                    {TAIL_MODES.map((tm) => (
                      <button
                        key={tm.id}
                        type="button"
                        onClick={() => onVariantChange({ ...variant, tailMode: tm.id })}
                        className={`rounded-lg border py-1.5 text-xs transition ${
                          variant.tailMode === tm.id
                            ? 'border-violet-500 bg-violet-600/20 text-white font-medium'
                            : 'border-white/5 bg-zinc-900/60 text-zinc-300'
                        }`}
                      >
                        {tm.label}
                      </button>
                    ))}
                  </div>
                  <SwatchRow
                    label="Color de cola"
                    swatches={COLOR_SWATCHES}
                    value={variant.tailColor}
                    onChange={(tailColor) => onVariantChange({ ...variant, tailColor })}
                  />
                </div>
                <div className="border-t border-white/10 pt-3">
                  <div className="mb-1.5 text-[11px] font-medium text-zinc-400">Alas</div>
                  {renderSlotPicker(
                    'wings',
                    variant.wingsId,
                    (wingsId) => onVariantChange({ ...variant, wingsId }),
                    variant.wingsColor,
                    (wingsColor) => onVariantChange({ ...variant, wingsColor })
                  )}
                </div>
              </AccordionSection>

              <AccordionSection
                title="Accesorios"
                subtitle={
                  PART_CATALOG.find((p) => p.id === variant.accessoryId)?.label ??
                  (variant.accessoryId === 'custom' ? 'Personalizado / IA' : 'Ninguno')
                }
              >
                {renderSlotPicker(
                  'accessory',
                  variant.accessoryId,
                  (accessoryId) => onVariantChange({ ...variant, accessoryId }),
                  variant.accessoryColor,
                  (accessoryColor) => onVariantChange({ ...variant, accessoryColor })
                )}
              </AccordionSection>
            </>
          )}

          {activeTab === 'live2d' && (
            <Live2DStudioTab
              remixModel={remixModel}
              variant={variant}
              onVariantChange={onVariantChange}
              parameters={parameters}
              onParametersChange={onParametersChange}
              manualParamMode={manualParamMode}
              onManualParamModeChange={onManualParamModeChange}
              selectedSpriteId={selectedSpriteId}
              onSelectedSpriteIdChange={onSelectedSpriteIdChange}
              deformerEditActive={deformerEditActive}
              onDeformerEditActiveChange={onDeformerEditActiveChange}
              activeBindParamId={activeBindParamId}
              onActiveBindParamIdChange={onActiveBindParamIdChange}
              baseDeformers={baseDeformers}
              onResetSpriteDeformer={onResetSpriteDeformer}
              rigBindings={rigBindings}
              onUpsertPoseBinding={onUpsertPoseBinding}
              onInitThreeKeyframes={onInitThreeKeyframes}
              physics={physics}
              onPhysicsChange={onPhysicsChange}
              expressions={expressions}
              onExpressionsChange={onExpressionsChange}
              onApplyExpressionPreset={onApplyExpressionPreset}
            />
          )}

          {activeTab === 'characters' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
                  Modelos basados en .pngremix
                </h2>
                <button
                  onClick={handleSave}
                  className="flex items-center gap-1.5 rounded-lg bg-violet-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-violet-500"
                >
                  <Save className="h-3.5 w-3.5" />
                  Guardar actual
                </button>
              </div>
              <div className="space-y-2">
                {savedVariants.map((item) => {
                  const active = item.id === variant.id;
                  return (
                    <div
                      key={item.id}
                      className={`flex items-center justify-between rounded-xl border p-3 transition ${
                        active
                          ? 'border-violet-500 bg-violet-600/15'
                          : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]'
                      }`}
                    >
                      <button
                        onClick={() => onVariantChange(item)}
                        className="flex-1 text-left"
                      >
                        <div className="text-xs font-semibold text-white">{item.name}</div>
                        <div className="text-[11px] text-zinc-400">
                          {item.bodyType === 'male' ? 'Base Masculina' : 'Base Femenina'} ·{' '}
                          {PART_CATALOG.find((p) => p.id === item.hairId)?.label ?? 'Sin cabello'}
                        </div>
                      </button>
                      {!item.id.startsWith('base-remix-') && (
                        <button
                          onClick={() => onDeleteVariant(item.id)}
                          className="rounded-lg p-1.5 text-zinc-400 hover:bg-rose-500/15 hover:text-rose-400"
                          title="Eliminar"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'ai-studio' && (
            <AiStudioTab
              variant={variant}
              onVariantChange={onVariantChange}
              getReferenceSnapshot={getReferenceSnapshot}
            />
          )}

          {activeTab === 'layers' && (
            <RemixTab
              remixModel={remixModel}
              onRemixModelChange={onRemixModelChange}
              onAutoRiggedExpressions={onExpressionsChange}
              variant={variant}
              onVariantChange={onVariantChange}
            />
          )}

          {activeTab === 'stream' && (
            <div className="space-y-3">
              {/* Formato Propio Unificado .rig2d para NoxCast Studio */}
              <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-semibold text-cyan-200">
                    Formato Propio Unificado (.rig2d)
                  </h2>
                  <span className="rounded-full bg-cyan-500/20 px-2 py-0.5 text-[10px] font-semibold text-cyan-300">
                    NoxCast Nativo
                  </span>
                </div>
                <p className="text-[11px] text-zinc-300">
                  Guarda <strong>todo en un único archivo `.rig2d`</strong> (texturas PNG, jerarquía padre→hijo, mallas Warp 4×4, parámetros, físicas WiggleApp, expresiones y clips de animación) para cargarlo directo en <strong>NoxCast Studio</strong> sin dejar esta app abierta.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={exportingNox || !remixModel}
                    onClick={async () => {
                      setExportingNox(true);
                      try {
                        await onExportRig2D();
                      } finally {
                        setExportingNox(false);
                      }
                    }}
                    className="flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-600 py-2.5 text-xs font-semibold text-white shadow-lg shadow-cyan-500/20 hover:brightness-110 disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {exportingNox ? 'Guardando…' : 'Exportar .rig2d'}
                  </button>
                  <button
                    type="button"
                    disabled={importingRig}
                    onClick={() => rig2dInputRef.current?.click()}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-cyan-400/30 bg-zinc-900/80 py-2.5 text-xs font-semibold text-cyan-200 hover:bg-zinc-800 disabled:opacity-50"
                  >
                    <Upload className="h-3.5 w-3.5 text-cyan-400" />
                    {importingRig ? 'Abriendo…' : 'Abrir .rig2d'}
                  </button>
                  <input
                    ref={rig2dInputRef}
                    type="file"
                    accept=".rig2d,.zip"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setImportingRig(true);
                      try {
                        await onImportRig2D(file);
                      } finally {
                        setImportingRig(false);
                        e.target.value = '';
                      }
                    }}
                  />
                </div>
              </div>

              {/* NoxCast WebSocket Bridge (:9321) */}
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-semibold text-white">
                    Puente WebSocket NoxCast (:9321)
                  </h2>
                  <button
                    type="button"
                    onClick={toggleNoxCastWs}
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold transition ${
                      wsStatus === 'connected'
                        ? 'bg-emerald-500 text-zinc-950'
                        : wsStatus === 'error'
                        ? 'bg-rose-500/20 text-rose-300'
                        : 'bg-white/10 text-zinc-300 hover:bg-white/15'
                    }`}
                  >
                    {wsStatus === 'connected'
                      ? 'Conectado'
                      : wsStatus === 'error'
                      ? 'Error (abrir NoxCast)'
                      : 'Conectar :9321'}
                  </button>
                </div>
                {wsStatus === 'connected' && (
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => sendNoxWs({ event: 'state', state_id: 1 })}
                      className="rounded-lg bg-white/10 py-1.5 text-[11px] text-zinc-200 hover:bg-white/20"
                    >
                      Estado 1
                    </button>
                    <button
                      type="button"
                      onClick={() => sendNoxWs({ event: 'state', state_id: 2 })}
                      className="rounded-lg bg-white/10 py-1.5 text-[11px] text-zinc-200 hover:bg-white/20"
                    >
                      Estado 2
                    </button>
                    <button
                      type="button"
                      onClick={() => sendNoxWs({ event: 'bounce_sprite', sprite_name: 'Head', height: 22, duration: 0.45 })}
                      className="rounded-lg bg-emerald-500/20 py-1.5 text-[11px] text-emerald-200 hover:bg-emerald-500/30"
                    >
                      Bounce Head
                    </button>
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-2.5">
                <h2 className="text-xs font-semibold text-white">Fuente de Navegador (OBS / TikTok)</h2>
                <p className="text-[11px] text-zinc-400">
                  Agrega esta URL como Browser Source (1000×1000) en OBS Studio para usar tu avatar `.pngremix` con fondo transparente.
                </p>
                <div className="flex items-center gap-1.5">
                  <input
                    readOnly
                    value={obsUrl}
                    className="flex-1 rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-1.5 text-[11px] text-zinc-300 outline-none"
                  />
                  <button
                    onClick={() => copyText(obsUrl)}
                    className="flex items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-violet-500"
                  >
                    {copiedObs ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedObs ? 'Copiado' : 'Copiar'}
                  </button>
                </div>
                <button
                  onClick={() => copyText(obsGreenUrl)}
                  className="text-[11px] text-emerald-400 hover:underline"
                >
                  Copiar enlace con fondo Verde OBS (#00FF00)
                </button>
              </div>

              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-2.5">
                <h2 className="text-xs font-semibold text-white">Exportar Sprites PNG Transparentes</h2>
                <p className="text-[11px] text-zinc-400">
                  Exporta tu modelo `.pngremix` armado (con cabello, ropa, alas y accesorios) en los 4 estados reactivos.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => onExportPng('idle', false, false)}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-zinc-900 py-2 text-xs text-zinc-200 hover:bg-zinc-800"
                  >
                    <Download className="h-3.5 w-3.5 text-violet-400" />
                    Idle.png
                  </button>
                  <button
                    onClick={() => onExportPng('talking', true, false)}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-zinc-900 py-2 text-xs text-zinc-200 hover:bg-zinc-800"
                  >
                    <Download className="h-3.5 w-3.5 text-emerald-400" />
                    Talking.png
                  </button>
                  <button
                    onClick={() => onExportPng('blink', false, true)}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-zinc-900 py-2 text-xs text-zinc-200 hover:bg-zinc-800"
                  >
                    <Download className="h-3.5 w-3.5 text-sky-400" />
                    Blink.png
                  </button>
                  <button
                    onClick={() => onExportPng('talking-blink', true, true)}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-zinc-900 py-2 text-xs text-zinc-200 hover:bg-zinc-800"
                  >
                    <Download className="h-3.5 w-3.5 text-pink-400" />
                    Talk+Blink.png
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-2">
                <h2 className="text-xs font-semibold text-white">Archivo de Variante (.ptm.json)</h2>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={handleExportJson}
                    className="flex items-center justify-center gap-1.5 rounded-lg bg-white/10 py-2 text-xs font-medium text-white hover:bg-white/15"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Exportar JSON
                  </button>
                  <button
                    onClick={() => jsonImportRef.current?.click()}
                    className="flex items-center justify-center gap-1.5 rounded-lg bg-white/10 py-2 text-xs font-medium text-white hover:bg-white/15"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Importar JSON
                  </button>
                  <input
                    ref={jsonImportRef}
                    type="file"
                    accept=".json"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        try {
                          const parsed = JSON.parse(String(reader.result));
                          if (parsed?.skinTone) onVariantChange(parsed);
                        } catch {
                          // ignore invalid json
                        }
                      };
                      reader.readAsText(file);
                    }}
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Action Bar (Builder) */}
        {activeTab === 'builder' && (
          <div className="border-t border-white/10 bg-zinc-950/95 p-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => onVariantChange(DEFAULT_VARIANT)}
              title="Restablecer todo"
              className="flex items-center justify-center rounded-xl border border-white/10 bg-white/5 p-2.5 text-zinc-300 hover:bg-white/10"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onVariantChange(randomizeVariant(variant))}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 py-2.5 text-xs font-medium text-zinc-200 hover:bg-white/10"
            >
              <Shuffle className="h-4 w-4 text-violet-400" />
              Aleatorizar
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 py-2.5 text-xs font-semibold text-white shadow-lg shadow-violet-600/25 hover:brightness-110"
            >
              {savedToast ? <Check className="h-4 w-4" /> : <Save className="h-4 w-4" />}
              {savedToast ? '¡Guardado!' : 'Guardar personaje'}
            </button>
          </div>
        )}
      </div>

      {/* Protruding Studio Quick Actions Dock */}
      <div className="hidden md:flex flex-col gap-2 py-4 pl-2.5 pr-1">
        {dockItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onTabChange(item.id)}
              title={item.label}
              className={`group relative flex h-11 w-11 items-center justify-center rounded-2xl border backdrop-blur-xl transition ${
                active
                  ? 'border-violet-500/60 bg-violet-600 text-white shadow-lg shadow-violet-600/30'
                  : 'border-white/10 bg-zinc-950/75 text-zinc-400 hover:border-white/20 hover:text-white'
              }`}
            >
              {item.icon}
            </button>
          );
        })}
      </div>
    </aside>
  );
};
