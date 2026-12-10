# PNGTuber Studio — Creador y Reproductor 2.5D

Aplicación web interactiva para crear, personalizar, riggear y reproducir avatares PNGTuber 2.5D en tiempo real, con soporte para micrófono, físicas, deformación de mallas 4×4, importación PSD Auto-Rig, generación de piezas con IA (Gemini) y exportación al formato portátil `.rig2d` para **NoxCast Studio**.

## Características principales

- **Creador y Remix de Avatares (`RemixTab`, `AvatarStage`)**: Personalización por capas, encuadres (`bust`, etc.), escenas y fondos personalizados.
- **Live2D / Rigging 2D (`Live2DStudioTab`, `TimelinePanel`, `meshDeformer.ts`)**: Deformadores Warp, parámetros vinculados (*parameter bindings*), expresiones, físicas configurables y clips de animación en línea de tiempo.
- **Importación y Compatibilidad**:
  - Soporte para modelos `.pngremix` (`pngremixParser.ts`, `pngremixRenderer.ts`).
  - Importador **PSD Auto-Rig** (`psdAutoRigImporter.ts`).
  - Exportación e importación en formato autocontenido **`.rig2d`** (`rig2dFormat.ts`).
- **Estudio de IA (`AiStudioTab`, `geminiImageApi.ts`)**: Generación de piezas mediante la API de imágenes de Gemini a través del middleware local de Vite (`/api/generate-part`).
- **Reactividad de Audio y Modo OBS**: Detección de micrófono (`useMicrophone.ts`) para *lip-sync* / estados de habla y modo limpio para OBS mediante parámetros URL (`?obs=1&scene=transparent`).
- **Exportación**: Captura de estados en PNG y grabación del lienzo en WebM (`live2dExporters.ts`).

## Stack tecnológico

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4, `lucide-react`
- **Calidad de código**: Oxlint (`oxlint`)

## Requisitos e instalación

1. Instala las dependencias:
   ```bash
   npm install
   ```

2. *(Opcional)* Para usar la generación de piezas con IA en **AI Studio**, crea un archivo `.env.local` en la raíz del proyecto con tu clave de Google AI:
   ```env
   GOOGLE_AI_KEY=tu_api_key_aqui
   ```
   > **Nota:** Los archivos `*.local` están excluidos del control de versiones en `.gitignore`.

3. Inicia el servidor de desarrollo:
   ```bash
   npm run dev
   ```

## Scripts disponibles

- `npm run dev` — Inicia el servidor de desarrollo Vite.
- `npm run build` — Compila TypeScript (`tsc -b`) y genera el bundle de producción con Vite.
- `npm run lint` — Ejecuta el linter `oxlint`.
- `npm run preview` — Previsualiza la compilación de producción localmente.

## Documentación adicional

- [`NOXCAST_RIG2D_INTEGRATION.md`](./NOXCAST_RIG2D_INTEGRATION.md): Especificación técnica e integración del formato `.rig2d` en **NoxCast Studio** (`StreamForge.PngTuber`).
- [`GUIA_PSD_AUTO_RIG_PNGTUBER.docx`](./GUIA_PSD_AUTO_RIG_PNGTUBER.docx): Guía para preparar archivos PSD compatibles con el flujo de Auto-Rig.
