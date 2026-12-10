import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  FileImage,
  Layers,
  RotateCcw,
  Search,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { Live2DExpressionPreset } from '../types/live2d';
import type { PngRemixModel } from '../types/pngremix';
import type { RemixVariant } from '../types/pngtuber';
import { parsePngRemixBuffer } from '../utils/pngremixParser';
import { importAndAutoRigPsd } from '../utils/psdAutoRigImporter';

interface RemixTabProps {
  remixModel: PngRemixModel | null;
  onRemixModelChange: (model: PngRemixModel) => void;
  onAutoRiggedExpressions?: (expressions: Live2DExpressionPreset[]) => void;
  variant: RemixVariant;
  onVariantChange: (next: RemixVariant) => void;
}

export const RemixTab: React.FC<RemixTabProps> = ({
  remixModel,
  onRemixModelChange,
  onAutoRiggedExpressions,
  variant,
  onVariantChange,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [autoRigMsg, setAutoRigMsg] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const psdInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = async (file?: File) => {
    if (!file) return;
    setLoading(true);
    setError(null);
    setAutoRigMsg(null);
    try {
      const buf = await file.arrayBuffer();
      const parsed = parsePngRemixBuffer(buf, file.name);
      onRemixModelChange(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al leer el archivo .pngremix');
    } finally {
      setLoading(false);
    }
  };

  const handlePsdBuffer = async (buf: ArrayBuffer, name: string) => {
    const result = await importAndAutoRigPsd(buf, name);
    onVariantChange({ ...variant, name: result.model.name, layerOverrides: {} });
    onRemixModelChange(result.model);
    if (onAutoRiggedExpressions) {
      onAutoRiggedExpressions(result.expressions);
    }
    setAutoRigMsg(
      `Auto-Rig PSD listo: ${result.summary.layers} capas, ${result.summary.groups} grupos y ${result.summary.autoExpressions} expresiones.`
    );
  };

  const handlePsdFileChange = async (file?: File) => {
    if (!file) return;
    setLoading(true);
    setError(null);
    setAutoRigMsg(null);
    try {
      const buf = await file.arrayBuffer();
      await handlePsdBuffer(buf, file.name);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al auto-riggear el archivo .PSD');
    } finally {
      setLoading(false);
    }
  };

  const handleLoadSampleBase = async () => {
    setLoading(true);
    setError(null);
    setAutoRigMsg(null);
    try {
      const res = await fetch('/models/sample.pngremix');
      if (!res.ok) throw new Error('No se encontró sample.pngremix');
      const buf = await res.arrayBuffer();
      const parsed = parsePngRemixBuffer(buf, 'Modelo Base (.pngremix)');
      onVariantChange({ ...variant, name: 'Modelo Base (.pngremix)', layerOverrides: {} });
      onRemixModelChange(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error cargando base .pngremix');
    } finally {
      setLoading(false);
    }
  };

  const nodesWithDepth = useMemo(() => {
    if (!remixModel) return [];
    const byId = new Map(remixModel.nodes.map((n) => [n.sprite_id, n]));
    const getDepth = (id: number, seen = new Set<number>()): number => {
      if (seen.has(id)) return 0;
      seen.add(id);
      const node = byId.get(id);
      if (!node || !node.parent_id) return 0;
      return 1 + getDepth(node.parent_id, seen);
    };
    const q = query.trim().toLowerCase();
    return remixModel.nodes
      .map((n) => ({ node: n, depth: getDepth(n.sprite_id) }))
      .filter(({ node }) => !q || node.sprite_name.toLowerCase().includes(q));
  }, [remixModel, query]);

  const updateOverride = (
    spriteId: number,
    patch: Partial<{ visible: boolean; tintHex: string | undefined; customUrl: string }>
  ) => {
    const prev = variant.layerOverrides[spriteId] ?? {};
    onVariantChange({
      ...variant,
      layerOverrides: {
        ...variant.layerOverrides,
        [spriteId]: { ...prev, ...patch },
      },
    });
  };

  const handleReplaceLayerPng = (spriteId: number, file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateOverride(spriteId, { customUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-3">
      {/* Automatic .PSD Importer & Auto-Rigger Card */}
      <div className="rounded-xl border border-violet-500/30 bg-violet-500/5 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xs font-semibold text-violet-200">
              Importador .PSD con Auto-Rigging
            </h2>
            <p className="text-[11px] text-zinc-400">
              Lee tus carpetas (`Torso`, `Head`, `Eyes`, `Exp_*`) y etiquetas (`[wiggle]`, `[talk]`, `[blink]`) para riggear automáticamente.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => psdInputRef.current?.click()}
            disabled={loading}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 py-2 text-xs font-semibold text-white shadow-lg shadow-violet-600/20 hover:brightness-110 disabled:opacity-50"
          >
            <FileImage className="h-3.5 w-3.5" />
            {loading ? 'Riggeando…' : 'Subir .PSD (Auto-Rig)'}
          </button>
          <button
            type="button"
            onClick={handleLoadSampleBase}
            disabled={loading}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800 disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5 text-fuchsia-400" />
            Restaurar base .pngremix
          </button>
          <input
            ref={psdInputRef}
            type="file"
            accept=".psd"
            className="hidden"
            onChange={(e) => {
              handlePsdFileChange(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>

        {autoRigMsg && (
          <div className="flex items-center gap-1.5 rounded-lg bg-emerald-500/15 px-2.5 py-1.5 text-[11px] text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span>{autoRigMsg}</span>
          </div>
        )}
      </div>

      {/* .pngremix Base Card */}
      <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xs font-semibold text-white">Esqueleto Activo</h2>
            <p className="text-[11px] text-zinc-400">
              {remixModel
                ? `${remixModel.name} · ${remixModel.version} (${remixModel.nodes.length} nodos)`
                : 'Cargando base…'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
          >
            <Upload className="h-3.5 w-3.5 text-violet-400" />
            Subir .pngremix
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pngremix,.pngRemix"
            className="hidden"
            onChange={(e) => handleFileChange(e.target.files?.[0])}
          />
        </div>

        {error && (
          <p className="break-words rounded-lg bg-rose-500/15 px-2.5 py-1.5 text-[11px] text-rose-300">
            {error}
          </p>
        )}

        {remixModel && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {Array.from({ length: remixModel.stateCount }).map((_, idx) => (
              <button
                key={idx}
                onClick={() => onRemixModelChange({ ...remixModel, activeStateIndex: idx })}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  remixModel.activeStateIndex === idx
                    ? 'bg-violet-600 text-white'
                    : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                }`}
              >
                Estado {idx + 1}
              </button>
            ))}
          </div>
        )}
      </div>

      {remixModel && (
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
              <Layers className="h-3.5 w-3.5 text-violet-400" />
              Editor Fino de Capas
            </div>
            <button
              onClick={() => onVariantChange({ ...variant, layerOverrides: {} })}
              className="flex items-center gap-1 rounded-lg bg-white/5 px-2 py-1 text-[11px] text-zinc-300 hover:bg-white/10"
            >
              <RotateCcw className="h-3 w-3" />
              Limpiar ajustes
            </button>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar capa (ej. Iris, Arms, Tail, Head)…"
              className="w-full rounded-lg border border-white/10 bg-zinc-900 pl-8 pr-3 py-1.5 text-xs text-zinc-200 outline-none focus:border-violet-500"
            />
          </div>

          <div className="max-h-[340px] space-y-1 overflow-y-auto pr-1">
            {nodesWithDepth.map(({ node, depth }) => {
              const st = node.states[remixModel.activeStateIndex] ?? node.states[0];
              const ov = variant.layerOverrides[node.sprite_id];
              const visible = ov?.visible ?? st?.visible ?? true;
              const tint = ov?.tintHex ?? '#ffffff';
              const hasCustom = Boolean(ov?.customUrl);

              return (
                <div
                  key={node.sprite_id}
                  style={{ paddingLeft: `${Math.min(depth, 4) * 12 + 8}px` }}
                  className="flex items-center justify-between gap-1.5 rounded-lg border border-white/5 bg-zinc-900/60 py-1.5 pr-2 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    <button
                      onClick={() => updateOverride(node.sprite_id, { visible: !visible })}
                      title={visible ? 'Ocultar capa' : 'Mostrar capa'}
                      className={`rounded p-1 transition ${
                        visible ? 'text-zinc-300 hover:bg-white/10' : 'text-zinc-600 hover:bg-white/5'
                      }`}
                    >
                      {visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                    </button>
                    <span
                      className={`truncate ${
                        visible ? 'text-zinc-200' : 'text-zinc-500 line-through'
                      }`}
                    >
                      {node.sprite_name}
                    </span>
                  </div>

                  {!st?.folder && (
                    <div className="flex shrink-0 items-center gap-1">
                      <input
                        type="color"
                        value={tint}
                        title="Teñir color de esta capa"
                        onChange={(e) => updateOverride(node.sprite_id, { tintHex: e.target.value })}
                        className="h-5 w-5 cursor-pointer rounded border border-white/15 bg-transparent p-0"
                      />
                      <label
                        title="Reemplazar PNG de esta capa"
                        className={`cursor-pointer rounded p-1 transition ${
                          hasCustom
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'text-zinc-400 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        <Upload className="h-3 w-3" />
                        <input
                          type="file"
                          accept="image/png,image/webp"
                          className="hidden"
                          onChange={(e) => handleReplaceLayerPng(node.sprite_id, e.target.files?.[0])}
                        />
                      </label>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
