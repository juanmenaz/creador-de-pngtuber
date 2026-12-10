# Integración del Formato `.rig2d` en NoxCast Studio (`StreamForge.PngTuber`)

> [!IMPORTANT]
> **Instrucciones para el Agente de NoxCast Studio (`StreamForge.slnx`):**
> Copia e integra los siguientes 3 archivos C# dentro del proyecto `src/StreamForge.PngTuber` (target `net11.0-windows`). El formato `.rig2d` es un contenedor ZIP estándar (`STORE`/`DEFLATE` UTF-8) que usa únicamente APIs nativas de .NET 11 (`System.IO.Compression.ZipArchive`, `System.Text.Json` y `System.Drawing.Common` / `Vortice.Direct3D11`), manteniendo **cero dependencias externas** y **cero alocaciones por frame** en el bucle de renderizado.

---

## 1. Estructura Interna de un Archivo `.rig2d`

Un archivo `*.rig2d` contiene todo el modelo autocontenido en un único archivo portátil:

```text
mi-avatar.rig2d (Contenedor ZIP estándar)
├── rig2d.json                  # Manifiesto completo (jerarquía, mallas 4x4, parámetros, físicas y clips)
└── textures/
    ├── 01_Torso.png            # Texturas PNG RGBA de 8 bits ya recortadas
    ├── 02_Head.png
    ├── 03_Iris-L.png
    └── ...
```

---

## 2. Modelos de Dominio (`src/StreamForge.PngTuber/Rig2D/Rig2DDocument.cs`)

```csharp
using System.Collections.Generic;
using System.Text.Json.Serialization;

namespace StreamForge.PngTuber.Rig2D;

public sealed class Rig2DDocument
{
    public string Format { get; set; } = "NoxCast.Rig2D";
    public int SchemaVersion { get; set; } = 1;
    public string Name { get; set; } = "Avatar";
    public string BodyType { get; set; } = "female";
    public int CanvasWidth { get; set; } = 922;
    public int CanvasHeight { get; set; } = 1823;
    public float TalkThreshold { get; set; } = 0.12f;
    public int TalkReleaseMs { get; set; } = 140;
    public float BlinkIntervalSeconds { get; set; } = 3.2f;
    public int BlinkDurationMs { get; set; } = 140;
    public bool MouseTrackingEnabled { get; set; } = true;

    public List<Rig2DNode> Nodes { get; set; } = [];
    public List<Rig2DParameterDef> Parameters { get; set; } = [];
    public Dictionary<string, Rig2DWarpDeformer> BaseWarpDeformers { get; set; } = [];
    public Dictionary<string, Dictionary<string, List<Rig2DKeyPose>>> ParameterBindings { get; set; } = [];
    public Rig2DPhysics Physics { get; set; } = new();
    public List<Rig2DExpression> Expressions { get; set; } = [];
    public List<Rig2DMotionClip> MotionClips { get; set; } = [];
}

public readonly record struct Rig2DVec2(float X, float Y);

public sealed class Rig2DNode
{
    public string Id { get; set; } = "";
    public string? ParentId { get; set; }
    public string Name { get; set; } = "";
    /// <summary>"Sprite2D" | "WiggleApp" | "Group"</summary>
    public string NodeType { get; set; } = "Sprite2D";
    public string? TexturePath { get; set; }
    public bool Visible { get; set; } = true;
    public List<int> VisibleInStates { get; set; } = [0];
    public float ZIndex { get; set; }
    public Rig2DVec2 Position { get; set; }
    public Rig2DVec2 Offset { get; set; }
    public Rig2DVec2 Scale { get; set; } = new(1f, 1f);
    public float RotationDeg { get; set; }
    public bool FlipH { get; set; }
    public bool FlipV { get; set; }
    public float Opacity { get; set; } = 1f;
    public string TintHex { get; set; } = "#FFFFFF";
    /// <summary>"Normal" | "Multiply" | "Add" | "Screen" | "Overlay"</summary>
    public string BlendMode { get; set; } = "Normal";
    public bool ClipToParent { get; set; }
    /// <summary>"Always" | "OnlyWhenSilent" | "OnlyWhenTalking"</summary>
    public string TalkMode { get; set; } = "Always";
    /// <summary>"Always" | "OnlyWhenEyesOpen" | "OnlyWhenBlinking"</summary>
    public string BlinkMode { get; set; } = "Always";
    public int SheetColumns { get; set; } = 1;
    public int SheetRows { get; set; } = 1;
    public float AnimationFps { get; set; } = 6f;
    public Rig2DWiggleApp? WiggleApp { get; set; }
    public Rig2DIdleMotion IdleMotion { get; set; } = new();
}

public sealed class Rig2DWiggleApp
{
    public int Segments { get; set; } = 8;
    public float SegmentLength { get; set; } = 80f;
    public float AppendageAngleDeg { get; set; }
    public bool AutoWag { get; set; } = true;
    public float WagSpeed { get; set; } = 0.8f;
    public float WagFreq { get; set; } = 3f;
    public float MaxAngleDeg { get; set; } = 20f;
    public float GravityX { get; set; }
    public float GravityY { get; set; }
}

public sealed class Rig2DIdleMotion
{
    public float AmpX { get; set; }
    public float FrqX { get; set; }
    public float AmpY { get; set; }
    public float FrqY { get; set; }
    public float WiggleAmp { get; set; }
    public float WiggleFreq { get; set; }
    public bool IgnoreBounce { get; set; }
}

public sealed class Rig2DParameterDef
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public float Min { get; set; }
    public float Max { get; set; }
    public float DefaultValue { get; set; }
}

public sealed class Rig2DWarpDeformer
{
    public int GridCols { get; set; } = 3;
    public int GridRows { get; set; } = 3;
    public List<Rig2DVec2> WarpOffsets { get; set; } = [];
}

public sealed class Rig2DKeyPose
{
    public float KeyValue { get; set; }
    public Rig2DVec2 PosOffset { get; set; }
    public float RotOffsetDeg { get; set; }
    public Rig2DVec2 ScaleOffset { get; set; }
    public float Opacity { get; set; } = 1f;
    public int GridCols { get; set; } = 3;
    public int GridRows { get; set; } = 3;
    public List<Rig2DVec2> WarpOffsets { get; set; } = [];
}

public sealed class Rig2DPhysics
{
    public bool Enabled { get; set; } = true;
    public float TailWagAmp { get; set; } = 1f;
    public float TailWagSpeed { get; set; } = 1f;
    public float Stiffness { get; set; } = 1f;
    public float Damping { get; set; } = 0.85f;
    public float WindX { get; set; }
    public float GravityY { get; set; }
}

public sealed class Rig2DExpression
{
    public int Index { get; set; }
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string Hotkey { get; set; } = "1";
    public int RigStateIndex { get; set; }
    public Dictionary<string, float> ParamOverrides { get; set; } = [];
}

public sealed class Rig2DMotionClip
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public float Duration { get; set; } = 3f;
    public float Fps { get; set; } = 60f;
    public bool Loop { get; set; } = true;
    public Dictionary<string, List<Rig2DTrackPoint>> Tracks { get; set; } = [];
}

public readonly record struct Rig2DTrackPoint(float Time, float Value);
```

---

## 3. Importador en Memoria sin Extraer a Disco (`src/StreamForge.PngTuber/Rig2D/Rig2DImporter.cs`)

Lee el `.rig2d` directamente desde un `FileStream` usando `ZipArchive` y carga los `Bitmap` en memoria listos para `PngTuberEngine` o `Vortice.Direct3D11`:

```csharp
using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Text.Json;

namespace StreamForge.PngTuber.Rig2D;

public sealed class LoadedRig2DPackage : IDisposable
{
    public required Rig2DDocument Document { get; init; }
    public required Dictionary<string, Bitmap> Textures { get; init; }

    public void Dispose()
    {
        foreach (var bmp in Textures.Values)
            bmp.Dispose();
        Textures.Clear();
    }
}

public static class Rig2DImporter
{
    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNameCaseInsensitive = true
    };

    public static LoadedRig2DPackage LoadFromFile(string rig2dFilePath)
    {
        using var fs = File.OpenRead(rig2dFilePath);
        return LoadFromStream(fs);
    }

    public static LoadedRig2DPackage LoadFromStream(Stream stream)
    {
        using var zip = new ZipArchive(stream, ZipArchiveMode.Read, leaveOpen: true);

        var manifestEntry = zip.GetEntry("rig2d.json")
            ?? throw new InvalidDataException("El archivo .rig2d no contiene rig2d.json.");

        Rig2DDocument doc;
        using (var manifestStream = manifestEntry.Open())
        {
            doc = JsonSerializer.Deserialize<Rig2DDocument>(manifestStream, JsonOpts)
                ?? throw new InvalidDataException("No se pudo deserializar rig2d.json.");
        }

        if (!string.Equals(doc.Format, "NoxCast.Rig2D", StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException($"Formato no soportado: {doc.Format}");

        var textures = new Dictionary<string, Bitmap>(StringComparer.OrdinalIgnoreCase);
        foreach (var entry in zip.Entries)
        {
            if (!entry.FullName.StartsWith("textures/", StringComparison.OrdinalIgnoreCase) || entry.Length == 0)
                continue;

            using var entryStream = entry.Open();
            using var ms = new MemoryStream((int)entry.Length);
            entryStream.CopyTo(ms);
            ms.Position = 0;

            // Clonamos a 32bppPArgb para composición rápida sin bloqueo de stream en GDI+/Direct3D11
            using var temp = new Bitmap(ms);
            var fastBmp = new Bitmap(temp.Width, temp.Height, System.Drawing.Imaging.PixelFormat.Format32bppPArgb);
            using (var g = Graphics.FromImage(fastBmp))
            {
                g.DrawImage(temp, 0, 0, temp.Width, temp.Height);
            }
            textures[entry.FullName] = fastBmp;
        }

        return new LoadedRig2DPackage
        {
            Document = doc,
            Textures = textures
        };
    }
}
```

---

## 4. Evaluador de Parámetros, Timeline, Warp Mesh 4×4 y `WiggleApp` (`src/StreamForge.PngTuber/Rig2D/Rig2DEvaluator.cs`)

Diseñado con **buffers pre-alocados** (cero presión al Garbage Collector a 60 FPS) para llamarse dentro de `PngTuberEngine.Step(dtSeconds, micPeak)`:

```csharp
using System;
using System.Collections.Generic;
using System.Numerics;

namespace StreamForge.PngTuber.Rig2D;

public sealed class Rig2DEvaluator
{
    private readonly Rig2DDocument _doc;
    private readonly Dictionary<string, float> _paramValues = new(StringComparer.Ordinal);
    private readonly Dictionary<string, Vector2[]> _deformedGridBuffer = new(StringComparer.Ordinal);

    public int ActiveStateIndex { get; set; }
    public string? ActiveClipId { get; set; }
    public float ClipTimeSeconds { get; private set; }
    public bool IsClipPlaying { get; set; }

    public Rig2DEvaluator(Rig2DDocument doc)
    {
        _doc = doc;
        foreach (var p in doc.Parameters)
            _paramValues[p.Id] = p.DefaultValue;

        foreach (var node in doc.Nodes)
            _deformedGridBuffer[node.Id] = new Vector2[16]; // 4x4 vertices (GridCols=3, GridRows=3)
    }

    public float GetParam(string id, float fallback = 0f) =>
        _paramValues.TryGetValue(id, out var v) ? v : fallback;

    public void SetParam(string id, float value) => _paramValues[id] = value;

    public void ApplyExpression(int expressionIndex)
    {
        var exp = _doc.Expressions.Find(e => e.Index == expressionIndex);
        if (exp is null) return;

        ActiveStateIndex = exp.RigStateIndex;
        foreach (var p in _doc.Parameters)
            _paramValues[p.Id] = p.DefaultValue;

        foreach (var (paramId, val) in exp.ParamOverrides)
            _paramValues[paramId] = val;
    }

    public void Step(float dtSeconds, float totalTimeSeconds, float smoothedMic, bool isBlinking, Vector2 mouseNorm)
    {
        if (IsClipPlaying && ActiveClipId is not null)
        {
            var clip = _doc.MotionClips.Find(c => c.Id == ActiveClipId);
            if (clip is not null)
            {
                ClipTimeSeconds += dtSeconds;
                if (ClipTimeSeconds >= clip.Duration)
                {
                    if (clip.Loop) ClipTimeSeconds %= clip.Duration;
                    else { ClipTimeSeconds = clip.Duration; IsClipPlaying = false; }
                }
                SampleMotionClip(clip, ClipTimeSeconds);
                return;
            }
        }

        // Modo reactivo en vivo (Tracking + Micrófono + Respiración)
        SetParam("ParamAngleX", mouseNorm.X * 16f);
        SetParam("ParamAngleY", -mouseNorm.Y * 12f);
        SetParam("ParamEyeBallX", mouseNorm.X * 0.7f);
        SetParam("ParamEyeBallY", -mouseNorm.Y * 0.6f);
        SetParam("ParamEyeOpen", isBlinking ? 0f : 1f);
        SetParam("ParamMouthOpenY", smoothedMic >= _doc.TalkThreshold ? Math.Clamp(smoothedMic * 1.4f, 0.35f, 1f) : 0f);
        SetParam("ParamBreath", MathF.Sin(totalTimeSeconds * 2.1f) * 0.5f + 0.5f);
    }

    private void SampleMotionClip(Rig2DMotionClip clip, float t)
    {
        foreach (var (paramId, pts) in clip.Tracks)
        {
            if (pts.Count == 0) continue;
            if (t <= pts[0].Time) { _paramValues[paramId] = pts[0].Value; continue; }
            if (t >= pts[^1].Time) { _paramValues[paramId] = pts[^1].Value; continue; }

            for (int i = 0; i < pts.Count - 1; i++)
            {
                var a = pts[i];
                var b = pts[i + 1];
                if (t >= a.Time && t <= b.Time)
                {
                    float raw = (t - a.Time) / MathF.Max(0.0001f, b.Time - a.Time);
                    float smooth = raw * raw * (3f - 2f * raw); // Smoothstep
                    _paramValues[paramId] = a.Value + (b.Value - a.Value) * smooth;
                    break;
                }
            }
        }
    }

    /// <summary>
    /// Evalúa offsets aditivos (Posición, Rotación, Escala, Opacidad y Malla Warp 4x4) de un nodo sin alocar memoria.
    /// </summary>
    public bool EvaluateNodeDeform(
        string nodeId,
        out Vector2 posDelta,
        out float rotDeltaDeg,
        out Vector2 scaleDelta,
        out float opacityMult,
        out ReadOnlySpan<Vector2> warpOffsetsOut)
    {
        posDelta = Vector2.Zero;
        rotDeltaDeg = 0f;
        scaleDelta = Vector2.Zero;
        opacityMult = 1f;
        bool hasWarp = false;

        var buf = _deformedGridBuffer[nodeId];
        Array.Clear(buf, 0, buf.Length);

        if (_doc.BaseWarpDeformers.TryGetValue(nodeId, out var baseDef))
        {
            for (int i = 0; i < Math.Min(buf.Length, baseDef.WarpOffsets.Count); i++)
            {
                var w = baseDef.WarpOffsets[i];
                if (MathF.Abs(w.X) > 0.05f || MathF.Abs(w.Y) > 0.05f) hasWarp = true;
                buf[i] = new Vector2(w.X, w.Y);
            }
        }

        if (_doc.ParameterBindings.TryGetValue(nodeId, out var paramDict))
        {
            foreach (var (paramId, poses) in paramDict)
            {
                if (poses.Count == 0 || !_paramValues.TryGetValue(paramId, out float val)) continue;

                Rig2DKeyPose? low = null, high = null;
                foreach (var kp in poses)
                {
                    if (kp.KeyValue <= val && (low is null || kp.KeyValue > low.KeyValue)) low = kp;
                    if (kp.KeyValue >= val && (high is null || kp.KeyValue < high.KeyValue)) high = kp;
                }

                low ??= poses[0];
                high ??= poses[^1];
                float t = MathF.Abs(high.KeyValue - low.KeyValue) < 0.0001f
                    ? 0f
                    : Math.Clamp((val - low.KeyValue) / (high.KeyValue - low.KeyValue), 0f, 1f);

                posDelta.X += low.PosOffset.X * (1f - t) + high.PosOffset.X * t;
                posDelta.Y += low.PosOffset.Y * (1f - t) + high.PosOffset.Y * t;
                rotDeltaDeg += low.RotOffsetDeg * (1f - t) + high.RotOffsetDeg * t;
                scaleDelta.X += low.ScaleOffset.X * (1f - t) + high.ScaleOffset.X * t;
                scaleDelta.Y += low.ScaleOffset.Y * (1f - t) + high.ScaleOffset.Y * t;
                opacityMult *= low.Opacity * (1f - t) + high.Opacity * t;

                int count = Math.Min(buf.Length, Math.Min(low.WarpOffsets.Count, high.WarpOffsets.Count));
                for (int k = 0; k < count; k++)
                {
                    float wx = low.WarpOffsets[k].X * (1f - t) + high.WarpOffsets[k].X * t;
                    float wy = low.WarpOffsets[k].Y * (1f - t) + high.WarpOffsets[k].Y * t;
                    if (MathF.Abs(wx) > 0.05f || MathF.Abs(wy) > 0.05f) hasWarp = true;
                    buf[k].X += wx;
                    buf[k].Y += wy;
                }
            }
        }

        warpOffsetsOut = buf;
        return hasWarp;
    }

    /// <summary>
    /// Calcula los 16 segmentos de cinta para nodos NodeType == "WiggleApp" (colas flexibles).
    /// </summary>
    public void ComputeWiggleRibbon(
        Rig2DWiggleApp wig,
        float texWidth,
        float timeSec,
        float mouseNormX,
        Span<(Vector2 Pos, float AngleRad)> outStrips16)
    {
        int strips = outStrips16.Length;
        float segLen = texWidth / strips;
        var phys = _doc.Physics;

        float wagFreq = wig.WagFreq * (phys.Enabled ? phys.TailWagSpeed : 0f);
        float baseBend = (wig.AppendageAngleDeg * MathF.PI / 180f) / (strips / MathF.Max(3f, wig.Segments)) * 0.35f;
        float wagAmpRad = (Math.Clamp(wig.MaxAngleDeg, 10f, 35f) * MathF.PI / 180f) * 0.16f * (phys.Enabled ? phys.TailWagAmp : 0f);
        float tailWagParam = GetParam("ParamTailWag");

        Vector2 cur = Vector2.Zero;
        float angle = 0f;

        for (int i = 0; i < strips; i++)
        {
            float p = (float)i / strips;
            float wave = (wig.AutoWag && phys.Enabled)
                ? MathF.Sin(timeSec * wagFreq * 1.6f * wig.WagSpeed - p * 3.1f) * wagAmpRad * (0.35f + p * 0.9f)
                : 0f;
            float manual = (tailWagParam * 0.09f + mouseNormX * 0.04f) * (0.4f + p * 0.8f);
            float wind = phys.Enabled
                ? ((phys.WindX * 0.004f + phys.GravityY * 0.003f) * p) / MathF.Max(0.25f, phys.Stiffness)
                : 0f;

            angle += baseBend + wave + manual + wind;
            outStrips16[i] = (cur, angle);
            cur.X += MathF.Cos(angle) * segLen;
            cur.Y += MathF.Sin(angle) * segLen;
        }
    }
}
```

---

## 5. Puntos Exactos de Conexión en `StreamForge.PngTuber`

1. **En el selector de archivos de NoxCast Studio (`MainWindow` / `PngTuberViewModel`):**
   - Agrega `*.rig2d` al filtro junto a `*.pngRemix;*.psd;*.sfavatar.json`:
     `"Modelos PNGTuber (*.rig2d;*.sfavatar.json;*.pngRemix;*.psd)|*.rig2d;*.sfavatar.json;*.pngRemix;*.psd"`
2. **Regla de Jerarquía Padre → Hijo (crítica para alineación idéntica):**
   - Igual que en `PngRemixImporter.cs`, los hijos heredan la matriz del centro visual del padre (`Position + Offset`). Es decir:
     - Primero traslada por `Position + posDelta`, rota por `RotationDeg + rotDeltaDeg`, escala por `Scale + scaleDelta`.
     - Si `NodeType != "WiggleApp"`, traslada además por `Offset` y pasa esa matriz `childBaseMatrix` a todos los hijos (`ParentId == node.Id`).
3. **Renderizado de Mallas Warp (`hasWarp == true`):**
   - Si usas `Vortice.Direct3D11` en `StreamForge.Capture`, dibuja los `18` triángulos (`3×3` celdas × 2 triángulos) en un `DynamicVertexBuffer` reutilizable: cuesta casi `0%` de CPU y corre en GPU.
   - Si renderizas en el fallback `System.Drawing.Common` (`Graphics`), divide cada celda en 2 triángulos con `GraphicsPath` + `SetClip` y aplica la matriz afín `Matrix` de 3 puntos (`DrawImage(bmp, destPoints3, srcRect, GraphicsUnit.Pixel)`), que `GDI+` soporta de forma nativa para paralelogramos/triángulos.
