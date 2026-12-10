import type {
  Live2DExpressionPreset,
  Live2DMotionClip,
  Live2DParameter,
  Live2DPhysicsConfig,
} from '../types/live2d';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Exports a motion clip in official Live2D Cubism `.motion3.json` format (Version 3).
 */
export function exportLive2DMotion3Json(clip: Live2DMotionClip) {
  const curves: { Target: string; Id: string; Segments: number[] }[] = [];
  let totalSegments = 0;
  let totalPoints = 0;

  for (const [paramId, pts] of Object.entries(clip.tracks)) {
    if (!pts || pts.length === 0) continue;
    const sorted = [...pts].sort((a, b) => a.time - b.time);
    const segments: number[] = [sorted[0].time, sorted[0].value];
    totalPoints += 1;

    for (let i = 1; i < sorted.length; i++) {
      // Segment type 0 = Linear (time, value)
      segments.push(0, sorted[i].time, sorted[i].value);
      totalSegments += 1;
      totalPoints += 1;
    }

    curves.push({
      Target: 'Parameter',
      Id: paramId,
      Segments: segments,
    });
  }

  const payload = {
    Version: 3,
    Meta: {
      Duration: clip.duration,
      Fps: clip.fps,
      Loop: clip.loop,
      AreBeziersRestricted: true,
      CurveCount: curves.length,
      TotalSegmentCount: totalSegments,
      TotalPointCount: totalPoints,
      UserDataCount: 0,
      TotalUserDataSize: 0,
    },
    Curves: curves,
  };

  const slug = clip.name.toLowerCase().replace(/\s+/g, '-');
  triggerDownload(
    new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
    `${slug}.motion3.json`
  );
}

/**
 * Exports an expression preset in official Live2D Cubism `.exp3.json` format.
 */
export function exportLive2DExp3Json(
  preset: Live2DExpressionPreset,
  parameters: Live2DParameter[]
) {
  const paramMap = new Map(parameters.map((p) => [p.id, p]));
  const expParams = Object.entries(preset.paramOverrides).map(([id, val]) => {
    const def = paramMap.get(id)?.defaultValue ?? 0;
    return {
      Id: id,
      Value: Number((val - def).toFixed(4)),
      Blend: 'Add',
    };
  });

  const payload = {
    Type: 'Live2D Expression',
    FadeInTime: 0.25,
    FadeOutTime: 0.25,
    Parameters: expParams,
  };

  const slug = preset.name.toLowerCase().replace(/\s+/g, '-');
  triggerDownload(
    new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
    `${slug}.exp3.json`
  );
}

/**
 * Exports physics settings in official Live2D Cubism `.physics3.json` format.
 */
export function exportLive2DPhysics3Json(physics: Live2DPhysicsConfig, modelName = 'avatar') {
  const payload = {
    Version: 3,
    Meta: {
      PhysicsSettingCount: 1,
      TotalInputCount: 2,
      TotalOutputCount: 1,
      VertexCount: 4,
      EffectiveForces: {
        Gravity: { X: physics.windX, Y: physics.gravityY || -1 },
        Wind: { X: physics.windX, Y: 0 },
      },
      PhysicsDictionary: [{ Id: 'PhysicsSetting1', Name: 'Tail & Hair Pendulum' }],
    },
    PhysicsSettings: [
      {
        Id: 'PhysicsSetting1',
        Input: [
          {
            Source: { Target: 'Parameter', Id: 'ParamAngleX' },
            Weight: 60,
            Type: 'X',
            Reflect: false,
          },
          {
            Source: { Target: 'Parameter', Id: 'ParamBodyAngleX' },
            Weight: 80,
            Type: 'Angle',
            Reflect: false,
          },
        ],
        Output: [
          {
            Destination: { Target: 'Parameter', Id: 'ParamTailWag' },
            VertexIndex: 3,
            Scale: Number((physics.tailWagAmp * 1.2).toFixed(3)),
            Weight: 100,
            Type: 'Angle',
            Reflect: false,
          },
        ],
        Vertices: [
          { Position: { X: 0, Y: 0 }, Mobility: 1, Delay: 1, Acceleration: 1, Radius: 0 },
          {
            Position: { X: 0, Y: 10 },
            Mobility: Number((0.95 * physics.damping).toFixed(3)),
            Delay: 0.8,
            Acceleration: Number((1.2 * physics.stiffness).toFixed(3)),
            Radius: 10,
          },
          {
            Position: { X: 0, Y: 22 },
            Mobility: Number((0.92 * physics.damping).toFixed(3)),
            Delay: 0.85,
            Acceleration: Number((1.1 * physics.stiffness).toFixed(3)),
            Radius: 12,
          },
          {
            Position: { X: 0, Y: 36 },
            Mobility: Number((0.9 * physics.damping).toFixed(3)),
            Delay: 0.9,
            Acceleration: Number((1.0 * physics.stiffness).toFixed(3)),
            Radius: 14,
          },
        ],
        Normalization: {
          Position: { Minimum: -10, Default: 0, Maximum: 10 },
          Angle: { Minimum: -10, Default: 0, Maximum: 10 },
        },
      },
    ],
  };

  const slug = modelName.toLowerCase().replace(/\s+/g, '-');
  triggerDownload(
    new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
    `${slug}.physics3.json`
  );
}

/**
 * Records the live HTML5 `<canvas>` into a `.webm` animation video!
 */
export function recordCanvasToWebM(
  canvas: HTMLCanvasElement,
  durationSeconds: number,
  filename = 'animacion-live2d.webm'
): Promise<void> {
  return new Promise((resolve, reject) => {
    try {
      const stream = canvas.captureStream(60);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
      const recorder = new MediaRecorder(stream, { mimeType });
      const chunks: BlobPart[] = [];

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: mimeType });
        triggerDownload(blob, filename);
        resolve();
      };
      recorder.onerror = () => reject(new Error('Error durante la grabación WebM'));

      recorder.start();
      setTimeout(() => {
        if (recorder.state !== 'inactive') recorder.stop();
      }, Math.max(500, durationSeconds * 1000));
    } catch (err) {
      reject(err instanceof Error ? err : new Error('MediaRecorder no disponible'));
    }
  });
}
