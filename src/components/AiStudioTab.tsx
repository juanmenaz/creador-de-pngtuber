import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, KeyRound, Loader2, Sparkles, Wand2 } from 'lucide-react';
import type { PartSlot, RemixVariant } from '../types/pngtuber';
import {
  checkAiBridgeStatus,
  generatePartWithGoogleAI,
  type GeminiImageModel,
} from '../utils/geminiImageApi';

interface AiStudioTabProps {
  variant: RemixVariant;
  onVariantChange: (next: RemixVariant) => void;
  getReferenceSnapshot: () => string;
}

interface GeneratedItem {
  id: string;
  slot: PartSlot;
  prompt: string;
  url: string;
}

const API_KEY_STORAGE = 'pngtuber-google-ai-studio-key';

const SLOT_LABELS: Record<PartSlot, string> = {
  hair: 'Cabello',
  outfit: 'Ropa',
  wings: 'Alas',
  accessory: 'Accesorio',
};

const QUICK_PROMPTS: { slot: PartSlot; text: string }[] = [
  { slot: 'hair', text: 'Cabello anime largo ondulado con flequillo elegante' },
  { slot: 'outfit', text: 'Chaqueta techwear futurista con cuello alto y cintas' },
  { slot: 'wings', text: 'Alas de cristal luminosas estilo hada anime' },
  { slot: 'accessory', text: 'Audífonos gamer futuristas con orejas de zorro' },
];

export const AiStudioTab: React.FC<AiStudioTabProps> = ({
  variant,
  onVariantChange,
  getReferenceSnapshot,
}) => {
  const [apiKey, setApiKey] = useState(() => localStorage.getItem(API_KEY_STORAGE) ?? '');
  const [bridgeConfigured, setBridgeConfigured] = useState(false);
  const [model, setModel] = useState<GeminiImageModel>('gemini-2.5-flash-image');

  useEffect(() => {
    checkAiBridgeStatus().then(setBridgeConfigured);
  }, []);
  const [slot, setSlot] = useState<PartSlot>('outfit');
  const [prompt, setPrompt] = useState('');
  const [tintable, setTintable] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gallery, setGallery] = useState<GeneratedItem[]>([]);

  const handleApiKeyChange = (val: string) => {
    setApiKey(val);
    try {
      localStorage.setItem(API_KEY_STORAGE, val);
    } catch {
      // ignore storage errors
    }
  };

  const equipGenerated = (targetSlot: PartSlot, url: string) => {
    const idKey =
      targetSlot === 'hair'
        ? 'hairId'
        : targetSlot === 'outfit'
        ? 'outfitId'
        : targetSlot === 'wings'
        ? 'wingsId'
        : 'accessoryId';

    const colorKey =
      targetSlot === 'hair'
        ? 'hairColor'
        : targetSlot === 'outfit'
        ? 'outfitColor'
        : targetSlot === 'wings'
        ? 'wingsColor'
        : 'accessoryColor';

    onVariantChange({
      ...variant,
      [idKey]: 'custom',
      [colorKey]: tintable ? variant[colorKey] : '#ffffff',
      customParts: {
        ...variant.customParts,
        [targetSlot]: url,
      },
    });
  };

  const handleGenerate = async () => {
    if (!bridgeConfigured && !apiKey.trim()) {
      setError('Ingresa tu API Key de Google AI Studio primero.');
      return;
    }
    if (!prompt.trim()) {
      setError('Escribe qué pieza quieres generar.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const refSnapshot = getReferenceSnapshot();
      const pngUrl = await generatePartWithGoogleAI({
        apiKey,
        model,
        slot,
        userPrompt: prompt.trim(),
        referencePngDataUrl: refSnapshot || undefined,
        grayscaleTintable: tintable,
      });

      const item: GeneratedItem = {
        id: `gen-${Date.now()}`,
        slot,
        prompt: prompt.trim(),
        url: pngUrl,
      };
      setGallery((prev) => [item, ...prev]);
      equipGenerated(slot, pngUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error generando imagen con Google AI Studio');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* API Key & Base Bridge Status */}
      <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
            <KeyRound className="h-3.5 w-3.5 text-amber-400" />
            Google AI Studio (Nano Banana)
          </div>
          {bridgeConfigured ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
              <CheckCircle2 className="h-3 w-3" />
              Puente activo (.env.local)
            </span>
          ) : (
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noreferrer"
              className="text-[11px] text-violet-400 hover:underline"
            >
              Obtener API Key ↗
            </a>
          )}
        </div>
        <p className="text-[11px] text-zinc-400">
          El puente envía únicamente tu <strong>modelo base puro `.pngremix`</strong> (sin prendas prefabricadas) como referencia para generar piezas nuevas a medida.
        </p>
        <input
          type="password"
          value={apiKey}
          onChange={(e) => handleApiKeyChange(e.target.value)}
          placeholder={
            bridgeConfigured
              ? 'Usando clave de .env.local (opcional: pega otra aquí)'
              : 'AIzaSy… / AQ…'
          }
          className="w-full rounded-lg border border-white/10 bg-zinc-900 px-3 py-1.5 text-xs text-white outline-none focus:border-violet-500"
        />

        <div>
          <label className="mb-1 block text-[11px] text-zinc-400">Modelo de imagen</label>
          <select
            value={model}
            onChange={(e) => setModel(e.target.value as GeminiImageModel)}
            className="w-full rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200 outline-none"
          >
            <option value="gemini-2.5-flash-image">Gemini 2.5 Flash Image (Nano Banana · Rápido)</option>
            <option value="gemini-3-pro-image-preview">Gemini 3 Pro Image (Nano Banana Pro · Alta calidad)</option>
          </select>
        </div>
      </div>

      {/* Prompt Builder */}
      <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-3">
        <div>
          <label className="mb-1.5 block text-[11px] font-medium text-zinc-400">
            Ranura del rig donde se acoplará
          </label>
          <div className="grid grid-cols-4 gap-1.5">
            {(['hair', 'outfit', 'wings', 'accessory'] as PartSlot[]).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSlot(s)}
                className={`rounded-lg py-1.5 text-[11px] font-medium transition ${
                  slot === s
                    ? 'bg-violet-600 text-white'
                    : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                }`}
              >
                {SLOT_LABELS[s]}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-medium text-zinc-400">
            Describe la pieza a generar
          </label>
          <textarea
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Ej. Sudadera cyberpunk con capucha de gato y bolsillos amplios…"
            className="w-full resize-none rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-violet-500"
          />
          <div className="mt-1.5 flex flex-wrap gap-1">
            {QUICK_PROMPTS.map((qp, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setSlot(qp.slot);
                  setPrompt(qp.text);
                }}
                className="rounded-md bg-white/5 px-2 py-0.5 text-[10px] text-zinc-400 hover:bg-white/10 hover:text-zinc-200"
              >
                + {SLOT_LABELS[qp.slot]}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs text-zinc-200">Escala de grises teñible</div>
            <div className="text-[10px] text-zinc-400">
              Permite cambiarle el color en vivo igual que el modelo base.
            </div>
          </div>
          <button
            type="button"
            onClick={() => setTintable((v) => !v)}
            className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
              tintable ? 'bg-violet-600 text-white' : 'bg-white/10 text-zinc-400'
            }`}
          >
            {tintable ? 'Sí' : 'Color fijo'}
          </button>
        </div>

        {error && (
          <p className="break-words rounded-lg bg-rose-500/15 px-2.5 py-2 text-[11px] text-rose-300">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={handleGenerate}
          disabled={loading}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 py-2.5 text-xs font-semibold text-white shadow-lg shadow-violet-600/25 hover:brightness-110 disabled:opacity-50"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Generando y recortando fondo…
            </>
          ) : (
            <>
              <Wand2 className="h-4 w-4" />
              Generar pieza y acoplar al rig
            </>
          )}
        </button>
      </div>

      {/* Generated Gallery */}
      {gallery.length > 0 && (
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
            <Sparkles className="h-3.5 w-3.5 text-fuchsia-400" />
            Piezas generadas en esta sesión
          </div>
          <div className="grid grid-cols-2 gap-2">
            {gallery.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-white/10 bg-zinc-900/70 p-2 space-y-1.5"
              >
                <img
                  src={item.url}
                  alt={item.prompt}
                  className="h-24 w-full rounded-lg object-contain checkerboard-bg"
                />
                <div className="truncate text-[11px] text-zinc-300">{item.prompt}</div>
                <div className="flex gap-1">
                  <button
                    onClick={() => equipGenerated(item.slot, item.url)}
                    className="flex-1 rounded-md bg-violet-600/30 py-1 text-[10px] font-medium text-violet-200 hover:bg-violet-600/50"
                  >
                    Equipar
                  </button>
                  <a
                    href={item.url}
                    download={`ia-${item.slot}.png`}
                    className="rounded-md bg-white/10 p-1 text-zinc-300 hover:bg-white/20"
                    title="Descargar PNG"
                  >
                    <Download className="h-3 w-3" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
