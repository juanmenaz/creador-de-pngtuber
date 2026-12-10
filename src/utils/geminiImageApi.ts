import type { PartSlot } from '../types/pngtuber';

export type GeminiImageModel = 'gemini-2.5-flash-image' | 'gemini-3-pro-image-preview';

const SLOT_PROMPTS: Record<PartSlot, string> = {
  hair: 'a front-facing symmetrical 2D anime paper-doll HAIRSTYLE asset (leaving an empty green center space for the face, no face, no head, no skin)',
  outfit: 'a front-facing symmetrical 2D anime paper-doll CLOTHING / OUTFIT asset for the torso (no head, no arms extending wide, no body)',
  wings: 'a symmetrical pair of 2D anime paper-doll WINGS spread out left and right with an empty gap in the center for the torso (no body)',
  accessory: 'a front-facing symmetrical 2D anime paper-doll HEAD ACCESSORY asset (no face, no head)',
};

/**
 * Chroma-keys a solid neon-green (#00FF00) background into clean transparency
 * and crops tightly to the non-transparent bounding box in the browser.
 */
export async function chromaKeyToTransparentPng(
  dataUrl: string,
  grayscaleForTint = false
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return reject(new Error('No se pudo inicializar canvas 2D'));
      ctx.drawImage(img, 0, 0);

      const imgData = ctx.getImageData(0, 0, w, h);
      const data = imgData.data;
      let minX = w;
      let minY = h;
      let maxX = 0;
      let maxY = 0;

      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const greenExcess = g - Math.max(r, b);

          if (greenExcess > 46 && g > 110) {
            data[i + 3] = 0;
          } else {
            let alpha = data[i + 3];
            if (greenExcess > 16) {
              alpha = Math.max(0, Math.min(255, Math.round(255 - (greenExcess - 16) * 8)));
              data[i + 1] = Math.min(g, Math.max(r, b));
            }
            if (grayscaleForTint) {
              const lum = Math.round(0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2]);
              data[i] = lum;
              data[i + 1] = lum;
              data[i + 2] = lum;
            }
            data[i + 3] = alpha;
            if (alpha > 20) {
              if (x < minX) minX = x;
              if (y < minY) minY = y;
              if (x > maxX) maxX = x;
              if (y > maxY) maxY = y;
            }
          }
        }
      }
      ctx.putImageData(imgData, 0, 0);

      if (maxX <= minX || maxY <= minY) {
        resolve(canvas.toDataURL('image/png'));
        return;
      }

      const cw = maxX - minX + 1;
      const ch = maxY - minY + 1;
      const out = document.createElement('canvas');
      out.width = cw;
      out.height = ch;
      const octx = out.getContext('2d');
      octx?.drawImage(canvas, minX, minY, cw, ch, 0, 0, cw, ch);
      resolve(out.toDataURL('image/png'));
    };
    img.onerror = () => reject(new Error('No se pudo procesar la imagen generada'));
    img.src = dataUrl;
  });
}

export async function checkAiBridgeStatus(): Promise<boolean> {
  try {
    const res = await fetch('/api/ai-status');
    if (!res.ok) return false;
    const data = await res.json();
    return Boolean(data?.configured);
  } catch {
    return false;
  }
}

export async function generatePartWithGoogleAI(params: {
  apiKey?: string;
  model: GeminiImageModel;
  slot: PartSlot;
  userPrompt: string;
  referencePngDataUrl?: string;
  grayscaleTintable: boolean;
}): Promise<string> {
  const { apiKey, model, slot, userPrompt, referencePngDataUrl, grayscaleTintable } = params;

  const colorDirective = grayscaleTintable
    ? 'Use pure white and soft light-grey cel shading (grayscale only, no colors) so it can be tinted to any color.'
    : 'Use clean vibrant anime cel-shaded colors.';

  const fullPrompt = [
    `Generate a single isolated ${SLOT_PROMPTS[slot]} matching the exact thin crisp black anime line art style and proportions of the attached pure .pngremix base model.`,
    `Design requested: ${userPrompt}.`,
    colorDirective,
    'Place it centered with generous padding on a completely flat, solid pure neon green (#00FF00) background with zero background shadows, zero gradients, and zero text.',
  ].join(' ');

  const referenceBase64 =
    referencePngDataUrl && referencePngDataUrl.includes(',')
      ? referencePngDataUrl.split(',')[1]
      : '';

  const res = await fetch('/api/generate-part', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      apiKey: apiKey?.trim() || undefined,
      model,
      prompt: fullPrompt,
      referenceBase64,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    let msg = `Error HTTP ${res.status} del puente Google AI`;
    try {
      const parsed = JSON.parse(errText);
      if (parsed?.error?.message) msg = parsed.error.message;
      else if (parsed?.error && typeof parsed.error === 'string') msg = parsed.error;
    } catch {
      // keep fallback
    }
    throw new Error(msg);
  }

  const data = await res.json();
  if (!data?.dataUrl) {
    throw new Error('El puente no recibió ninguna imagen de Gemini.');
  }
  return chromaKeyToTransparentPng(data.dataUrl, grayscaleTintable);
}
