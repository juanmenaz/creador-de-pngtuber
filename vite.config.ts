import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function readEnvLocalKey(): string {
  try {
    const envPath = path.resolve(process.cwd(), '.env.local');
    if (!fs.existsSync(envPath)) return '';
    const content = fs.readFileSync(envPath, 'utf8');
    const match = content.match(/^GOOGLE_AI_KEY=(.+)$/m);
    return match ? match[1].trim() : '';
  } catch {
    return '';
  }
}

function googleAiBridgePlugin(): Plugin {
  return {
    name: 'google-ai-bridge',
    configureServer(server) {
      server.middlewares.use('/api/ai-status', (_req, res) => {
        const key = process.env.GOOGLE_AI_KEY || readEnvLocalKey();
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ configured: Boolean(key) }));
      });

      server.middlewares.use('/api/generate-part', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'Method not allowed' }));
          return;
        }

        try {
          const chunks: Buffer[] = [];
          for await (const chunk of req) chunks.push(Buffer.from(chunk));
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));

          const apiKey = (body.apiKey && String(body.apiKey).trim()) || process.env.GOOGLE_AI_KEY || readEnvLocalKey();
          if (!apiKey) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'No hay API Key configurada en .env.local ni en el cliente.' }));
            return;
          }

          const model = String(body.model || 'gemini-2.5-flash-image');
          const prompt = String(body.prompt || '');
          const referenceBase64 = body.referenceBase64 ? String(body.referenceBase64) : '';

          const parts: Record<string, unknown>[] = [{ text: prompt }];
          if (referenceBase64) {
            parts.push({
              inlineData: {
                mimeType: 'image/png',
                data: referenceBase64,
              },
            });
          }

          const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
            model
          )}:generateContent?key=${encodeURIComponent(apiKey)}`;

          const apiRes = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ role: 'user', parts }],
              generationConfig: {
                responseModalities: ['TEXT', 'IMAGE'],
              },
            }),
          });

          const rawText = await apiRes.text();
          if (!apiRes.ok) {
            res.statusCode = apiRes.status;
            res.setHeader('Content-Type', 'application/json');
            res.end(rawText);
            return;
          }

          const json = JSON.parse(rawText);
          const candidates = json?.candidates ?? [];
          for (const cand of candidates) {
            for (const p of cand?.content?.parts ?? []) {
              const inline = p.inlineData ?? p.inline_data;
              if (inline?.data) {
                const mime = inline.mimeType ?? inline.mime_type ?? 'image/png';
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ dataUrl: `data:${mime};base64,${inline.data}` }));
                return;
              }
            }
          }

          res.statusCode = 502;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'Gemini no devolvió ninguna imagen en la respuesta.' }));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : 'Error interno en el puente IA',
            })
          );
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), googleAiBridgePlugin()],
});
