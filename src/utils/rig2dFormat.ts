import { DEFAULT_CUSTOM_SLOT_LAYOUT, PART_CATALOG } from '../data/remixCatalog';
import type {
  BaseWarpDeformer,
  DeformerKeyPose,
  Live2DExpressionPreset,
  Live2DMotionClip,
  Live2DParameter,
  Live2DPhysicsConfig,
  RigParameterBindings,
} from '../types/live2d';
import type {
  PngRemixImage,
  PngRemixModel,
  PngRemixNode,
  PngRemixNodeState,
  Vec2,
} from '../types/pngremix';
import type { RemixVariant } from '../types/pngtuber';

// =========================================================
// Zero-dependency ZIP Reader & Writer (STORE / DEFLATE)
// =========================================================
const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = crcTable[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZipContainer(files: { name: string; data: Uint8Array }[]): Blob {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const f of files) {
    const nameBytes = encoder.encode(f.name);
    const crc = crc32(f.data);
    const size = f.data.length;

    const lh = new ArrayBuffer(30 + nameBytes.length);
    const lv = new DataView(lh);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8
    lv.setUint16(8, 0, true); // STORE (0) — fast zero-overhead mmap/stream read in .NET ZipArchive
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    new Uint8Array(lh, 30).set(nameBytes);

    const lhBytes = new Uint8Array(lh);
    localParts.push(lhBytes, f.data);

    const ch = new ArrayBuffer(46 + nameBytes.length);
    const cv = new DataView(ch);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    new Uint8Array(ch, 46).set(nameBytes);

    centralParts.push(new Uint8Array(ch));
    offset += lhBytes.length + size;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new ArrayBuffer(22);
  const ev = new DataView(eocd);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const blobParts: BlobPart[] = [
    ...localParts.map((u) => u.slice().buffer),
    ...centralParts.map((u) => u.slice().buffer),
    eocd,
  ];
  return new Blob(blobParts, { type: 'application/octet-stream' });
}

async function readZipContainer(buffer: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder('utf-8');
  const out = new Map<string, Uint8Array>();

  // Locate End of Central Directory (EOCD) from the end
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) throw new Error('Archivo .rig2d inválido (no se encontró cabecera ZIP)');

  const entryCount = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);

  for (let i = 0; i < entryCount; i++) {
    if (view.getUint32(cdOffset, true) !== 0x02014b50) break;
    const method = view.getUint16(cdOffset + 10, true);
    const compSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);

    const name = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    cdOffset += 46 + nameLen + extraLen + commentLen;

    const lNameLen = view.getUint16(localHeaderOffset + 26, true);
    const lExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
    const rawSlice = bytes.subarray(dataStart, dataStart + compSize);

    if (method === 0) {
      out.set(name, rawSlice.slice());
    } else if (method === 8 && typeof DecompressionStream !== 'undefined') {
      const ds = new DecompressionStream('deflate-raw');
      const writer = ds.writable.getWriter();
      writer.write(rawSlice.slice());
      writer.close();
      const resp = new Response(ds.readable);
      out.set(name, new Uint8Array(await resp.arrayBuffer()));
    }
  }

  return out;
}

async function fetchUrlAsPngBytes(url: string): Promise<Uint8Array> {
  const res = await fetch(url);
  const blob = await res.blob();
  if (blob.type.includes('svg') || url.endsWith('.svg')) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth || 512;
        c.height = img.naturalHeight || 512;
        const ctx = c.getContext('2d');
        ctx?.drawImage(img, 0, 0, c.width, c.height);
        c.toBlob(async (pngBlob) => {
          if (!pngBlob) return reject(new Error('SVG rasterize failed'));
          resolve(new Uint8Array(await pngBlob.arrayBuffer()));
        }, 'image/png');
      };
      img.onerror = () => reject(new Error('No se pudo rasterizar SVG'));
      img.src = url;
    });
  }
  return new Uint8Array(await blob.arrayBuffer());
}

function mapBlendToRig2D(mode?: GlobalCompositeOperation, raw?: string): string {
  if (mode === 'lighter') return 'Add';
  if (mode === 'multiply') return 'Multiply';
  if (mode === 'screen') return 'Screen';
  if (mode === 'overlay') return 'Overlay';
  if (raw && raw !== 'Normal') return raw;
  return 'Normal';
}

const SKIN_NODE_NAMES = new Set([
  'torso',
  'head',
  'skin',
  'duplicateskin',
  'nose',
  'arm-r',
  'arm-l',
  'forearm',
  'hand',
  'fingers',
  'pinky',
  'thumb',
  'thumb-r',
  'thumb-l',
  'arm-draw-r',
  'arm-game-r',
  'arm-game-l',
  'chest-l',
  'chest-r',
  'thigh-l',
  'thigh-r',
  'calf-l',
  'calf-r',
  'foot-l',
  'foot-r',
  'booty-fangs',
]);

// =========================================================
// .rig2d Exporter (Single-file container for NoxCast Studio)
// =========================================================
export async function exportRig2DFile(params: {
  model: PngRemixModel;
  variant: RemixVariant;
  parameters: Live2DParameter[];
  rigBindings: RigParameterBindings;
  baseDeformers: Record<number, BaseWarpDeformer>;
  physics: Live2DPhysicsConfig;
  expressions: Live2DExpressionPreset[];
  clips: Live2DMotionClip[];
}) {
  const {
    model,
    variant,
    parameters,
    rigBindings,
    baseDeformers,
    physics,
    expressions,
    clips,
  } = params;

  const zipFiles: { name: string; data: Uint8Array }[] = [];
  const exportedAssets = new Map<string, string>();
  let assetCounter = 0;

  const registerTexture = async (url: string, hint: string): Promise<string> => {
    const existing = exportedAssets.get(url);
    if (existing) return existing;
    const safeHint = hint.replace(/[^a-zA-Z0-9_-]/g, '_');
    const relPath = `textures/${String(++assetCounter).padStart(2, '0')}_${safeHint}.png`;
    const bytes = await fetchUrlAsPngBytes(url);
    zipFiles.push({ name: relPath, data: bytes });
    exportedAssets.set(url, relPath);
    return relPath;
  };

  const nodesJson: Record<string, unknown>[] = [];
  let headId: string | null = null;
  let torsoId: string | null = null;

  for (const node of model.nodes) {
    const st = node.states[model.activeStateIndex] ?? node.states[0];
    if (!st) continue;

    const lower = node.sprite_name.toLowerCase();
    const ov = variant.layerOverrides[node.sprite_id];
    const idStr = String(node.sprite_id);
    if (lower === 'head') headId = idStr;
    if (lower === 'torso') torsoId = idStr;

    let visible = st.visible;
    if (variant.bodyType === 'male' && (lower === 'chest-l' || lower === 'chest-r')) {
      visible = false;
    }
    if (lower === 'ears') visible = variant.earsVisible;
    if (lower === 'tail-1' || lower === 'tail-2' || lower === 'tail-3') {
      visible = variant.tailMode === 'all' || variant.tailMode === lower;
    }
    if (ov?.visible !== undefined) visible = ov.visible;

    let texturePath: string | null = null;
    if (!st.folder) {
      const src = ov?.customUrl ?? model.images[node.image_id]?.url;
      if (src) {
        texturePath = await registerTexture(src, node.sprite_name);
      }
    }

    const visibleInStates: number[] = [];
    node.states.forEach((s, idx) => {
      if (s.visible) visibleInStates.push(idx);
    });

    const talkMode = st.should_talk
      ? st.open_mouth
        ? 'OnlyWhenTalking'
        : 'OnlyWhenSilent'
      : 'Always';
    const blinkMode = st.should_blink
      ? st.open_eyes
        ? 'OnlyWhenEyesOpen'
        : 'OnlyWhenBlinking'
      : 'Always';

    let tintHex = ov?.tintHex ?? '#FFFFFF';
    if (!ov?.tintHex) {
      if (lower === 'iris-l' || lower === 'iris-r') tintHex = variant.irisColor;
      else if (lower === 'ears') tintHex = variant.earsColor;
      else if (lower.startsWith('tail-')) tintHex = variant.tailColor;
      else if (SKIN_NODE_NAMES.has(lower)) tintHex = variant.skinTone;
    }

    const isWiggle = node.sprite_type === 'WiggleApp';

    nodesJson.push({
      Id: idStr,
      ParentId: node.parent_id ? String(node.parent_id) : null,
      Name: node.sprite_name,
      NodeType: st.folder ? 'Group' : isWiggle ? 'WiggleApp' : 'Sprite2D',
      TexturePath: texturePath,
      Visible: visible,
      VisibleInStates: visibleInStates,
      ZIndex: st.z_index,
      Position: { X: st.position.x, Y: st.position.y },
      Offset: { X: st.offset.x, Y: st.offset.y },
      Scale: {
        X: st.scale.x * (lower === 'torso' && variant.bodyType === 'male' ? 1.07 : 1),
        Y: st.scale.y,
      },
      RotationDeg: Number(((st.rotation * 180) / Math.PI).toFixed(3)),
      FlipH: st.flip_sprite_h || node.flipped_h,
      FlipV: st.flip_sprite_v || node.flipped_v,
      Opacity: ov?.opacity ?? 1.0,
      TintHex: tintHex,
      BlendMode: mapBlendToRig2D(ov?.blendMode, st.blend_mode),
      ClipToParent: st.clip === 2 || Boolean(ov?.clipToParent),
      TalkMode: talkMode,
      BlinkMode: blinkMode,
      SheetColumns: Math.max(1, st.hframes || 1),
      SheetRows: Math.max(1, st.vframes || 1),
      AnimationFps: Math.max(1, st.animation_speed || 6),
      WiggleApp: isWiggle
        ? {
            Segments: st.wiggle_segm || 8,
            SegmentLength: st.segm_length || 80,
            AppendageAngleDeg: st.appendage_angle || 0,
            AutoWag: st.auto_wag,
            WagSpeed: st.wag_speed || 0.8,
            WagFreq: st.wag_freq || 3,
            MaxAngleDeg: st.wiggle_max_angle || 20,
            GravityX: st.wiggle_gravity?.x ?? 0,
            GravityY: st.wiggle_gravity?.y ?? 0,
          }
        : null,
      IdleMotion: {
        AmpX: st.xAmp,
        FrqX: st.xFrq,
        AmpY: st.yAmp,
        FrqY: st.yFrq,
        WiggleAmp: st.wiggle_amp,
        WiggleFreq: st.wiggle_freq,
        IgnoreBounce: st.ignore_bounce,
      },
    });
  }

  // Male torso overlay if active
  if (variant.bodyType === 'male' && torsoId) {
    try {
      const maleTex = await registerTexture('/assets/parts/male-torso.png', 'male_torso');
      nodesJson.push({
        Id: '990001',
        ParentId: torsoId,
        Name: 'MaleTorsoOverlay',
        NodeType: 'Sprite2D',
        TexturePath: maleTex,
        Visible: true,
        VisibleInStates: [0, 1, 2],
        ZIndex: 0,
        Position: { X: 0, Y: -42 },
        Offset: { X: 0, Y: 0 },
        Scale: { X: 390 / 709, Y: 450 / 824 },
        RotationDeg: 0,
        FlipH: false,
        FlipV: false,
        Opacity: 1.0,
        TintHex: variant.skinTone,
        BlendMode: 'Normal',
        ClipToParent: false,
        TalkMode: 'Always',
        BlinkMode: 'Always',
        SheetColumns: 1,
        SheetRows: 1,
        AnimationFps: 1,
        WiggleApp: null,
        IdleMotion: { AmpX: 0, FrqX: 0, AmpY: 0, FrqY: 0, WiggleAmp: 0, WiggleFreq: 0, IgnoreBounce: false },
      });
    } catch {
      // ignore if optional male asset missing
    }
  }

  // Attached custom/AI parts
  const slots = [
    { key: 'wings' as const, numId: '990010', id: variant.wingsId, color: variant.wingsColor },
    { key: 'outfit' as const, numId: '990011', id: variant.outfitId, color: variant.outfitColor },
    { key: 'hair' as const, numId: '990012', id: variant.hairId, color: variant.hairColor },
    { key: 'accessory' as const, numId: '990013', id: variant.accessoryId, color: variant.accessoryColor },
  ];

  for (const s of slots) {
    if (s.id === 'none') continue;
    const isCustom = s.id === 'custom';
    const partDef = !isCustom ? PART_CATALOG.find((p) => p.id === s.id) : undefined;
    const url = isCustom ? variant.customParts[s.key] : partDef?.url;
    if (!url) continue;

    const layout = partDef ?? DEFAULT_CUSTOM_SLOT_LAYOUT[s.key];
    const parentId = layout.anchorNode === 'Head' ? headId : torsoId;
    const texPath = await registerTexture(url, `${s.key}_${s.id}`);

    nodesJson.push({
      Id: s.numId,
      ParentId: parentId,
      Name: partDef?.label ?? `Custom_${s.key}`,
      NodeType: 'Sprite2D',
      TexturePath: texPath,
      Visible: true,
      VisibleInStates: [0, 1, 2],
      ZIndex: layout.zOffset,
      Position: { X: layout.offsetX, Y: layout.offsetY },
      Offset: { X: 0, Y: 0 },
      Scale: { X: 1, Y: 1 },
      RotationDeg: 0,
      FlipH: false,
      FlipV: false,
      Opacity: 1.0,
      TintHex: s.color,
      BlendMode: 'Normal',
      ClipToParent: false,
      TalkMode: 'Always',
      BlinkMode: 'Always',
      SheetColumns: 1,
      SheetRows: 1,
      AnimationFps: 1,
      WiggleApp: null,
      IdleMotion: { AmpX: 0, FrqX: 0, AmpY: 0, FrqY: 0, WiggleAmp: 0, WiggleFreq: 0, IgnoreBounce: false },
    });
  }

  // Format BaseWarpDeformers & ParameterBindings with PascalCase keys for clean System.Text.Json deserialization in C#
  const formattedBaseDeformers: Record<string, unknown> = {};
  for (const [spId, def] of Object.entries(baseDeformers)) {
    formattedBaseDeformers[spId] = {
      GridCols: def.gridCols,
      GridRows: def.gridRows,
      WarpOffsets: def.warpOffsets.map((v) => ({ X: Number(v.x.toFixed(2)), Y: Number(v.y.toFixed(2)) })),
    };
  }

  const formattedBindings: Record<string, Record<string, unknown[]>> = {};
  for (const [spId, paramDict] of Object.entries(rigBindings)) {
    formattedBindings[spId] = {};
    for (const [paramId, poses] of Object.entries(paramDict)) {
      formattedBindings[spId][paramId] = poses.map((kp) => ({
        KeyValue: kp.keyValue,
        PosOffset: { X: kp.posOffset.x, Y: kp.posOffset.y },
        RotOffsetDeg: kp.rotOffset,
        ScaleOffset: { X: kp.scaleOffset.x, Y: kp.scaleOffset.y },
        Opacity: kp.opacity,
        GridCols: kp.gridCols,
        GridRows: kp.gridRows,
        WarpOffsets: kp.warpOffsets.map((v) => ({ X: Number(v.x.toFixed(2)), Y: Number(v.y.toFixed(2)) })),
      }));
    }
  }

  const rig2dManifest = {
    Format: 'NoxCast.Rig2D',
    SchemaVersion: 1,
    Name: variant.name,
    BodyType: variant.bodyType,
    CanvasWidth: 922,
    CanvasHeight: 1823,
    TalkThreshold: 0.12,
    TalkReleaseMs: 140,
    BlinkIntervalSeconds: 3.2,
    BlinkDurationMs: 140,
    MouseTrackingEnabled: true,
    Nodes: nodesJson,
    Parameters: parameters.map((p) => ({
      Id: p.id,
      Name: p.name,
      Min: p.min,
      Max: p.max,
      DefaultValue: p.defaultValue,
    })),
    BaseWarpDeformers: formattedBaseDeformers,
    ParameterBindings: formattedBindings,
    Physics: {
      Enabled: physics.enabled,
      TailWagAmp: physics.tailWagAmp,
      TailWagSpeed: physics.tailWagSpeed,
      Stiffness: physics.stiffness,
      Damping: physics.damping,
      WindX: physics.windX,
      GravityY: physics.gravityY,
    },
    Expressions: expressions.map((e, idx) => ({
      Index: idx,
      Id: e.id,
      Name: e.name,
      Hotkey: e.hotkey,
      RigStateIndex: e.rigStateIndex ?? 0,
      ParamOverrides: e.paramOverrides,
    })),
    MotionClips: clips.map((c) => ({
      Id: c.id,
      Name: c.name,
      Duration: c.duration,
      Fps: c.fps,
      Loop: c.loop,
      Tracks: Object.fromEntries(
        Object.entries(c.tracks).map(([pid, pts]) => [
          pid,
          pts.map((pt) => ({ Time: pt.time, Value: pt.value })),
        ])
      ),
    })),
    EditorVariantSnapshot: variant,
  };

  const encoder = new TextEncoder();
  zipFiles.push({
    name: 'rig2d.json',
    data: encoder.encode(JSON.stringify(rig2dManifest, null, 2)),
  });

  const rigBlob = buildZipContainer(zipFiles);
  const slug = variant.name.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-|-$/g, '') || 'avatar';
  const dlUrl = URL.createObjectURL(rigBlob);
  const a = document.createElement('a');
  a.href = dlUrl;
  a.download = `${slug}.rig2d`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(dlUrl), 1500);
}

// =========================================================
// .rig2d Importer (Re-opens a .rig2d archive in this editor)
// =========================================================
export async function importRig2DFile(file: File): Promise<{
  model: PngRemixModel;
  variant?: RemixVariant;
  parameters: Live2DParameter[];
  baseDeformers: Record<number, BaseWarpDeformer>;
  rigBindings: RigParameterBindings;
  physics: Live2DPhysicsConfig;
  expressions: Live2DExpressionPreset[];
  clips: Live2DMotionClip[];
}> {
  const buf = await file.arrayBuffer();
  const entries = await readZipContainer(buf);
  const manifestBytes = entries.get('rig2d.json');
  if (!manifestBytes) {
    throw new Error('El archivo .rig2d no contiene rig2d.json');
  }

  const raw = JSON.parse(new TextDecoder('utf-8').decode(manifestBytes));
  if (raw.Format !== 'NoxCast.Rig2D') {
    throw new Error('Formato .rig2d desconocido');
  }

  const images: Record<number, PngRemixImage> = {};
  let imgIdSeq = 1000;
  const pathToImgId = new Map<string, number>();

  for (const [entryPath, bytes] of entries.entries()) {
    if (!entryPath.startsWith('textures/')) continue;
    const id = ++imgIdSeq;
    const blob = new Blob([bytes.slice().buffer], { type: 'image/png' });
    const url = URL.createObjectURL(blob);
    images[id] = {
      id,
      image_name: entryPath.replace('textures/', '').replace(/\.png$/i, ''),
      url,
      trimmed: false,
      offset: { x: 0, y: 0 },
    };
    pathToImgId.set(entryPath, id);
  }

  const defaultCol = { r: 1, g: 1, b: 1, a: 1 };
  const maxState = 3;

  const nodes: PngRemixNode[] = (raw.Nodes ?? [])
    .filter((n: Record<string, unknown>) => !String(n.Id).startsWith('9900'))
    .map((n: Record<string, unknown>) => {
      const spId = Number(n.Id);
      const texPath = n.TexturePath ? String(n.TexturePath) : '';
      const imageId = texPath ? (pathToImgId.get(texPath) ?? 0) : 0;
      const pos = (n.Position as { X: number; Y: number }) ?? { X: 0, Y: 0 };
      const off = (n.Offset as { X: number; Y: number }) ?? { X: 0, Y: 0 };
      const scl = (n.Scale as { X: number; Y: number }) ?? { X: 1, Y: 1 };
      const visStates = (n.VisibleInStates as number[]) ?? [0, 1, 2];
      const wig = n.WiggleApp as Record<string, unknown> | null;
      const idle = (n.IdleMotion as Record<string, unknown>) ?? {};
      const talkMode = String(n.TalkMode ?? 'Always');
      const blinkMode = String(n.BlinkMode ?? 'Always');

      const states: PngRemixNodeState[] = Array.from({ length: maxState }, (_, sIdx) => ({
        visible: visStates.includes(sIdx) && n.Visible !== false,
        folder: n.NodeType === 'Group',
        position: { x: Number(pos.X ?? 0), y: Number(pos.Y ?? 0) },
        offset: { x: Number(off.X ?? 0), y: Number(off.Y ?? 0) },
        scale: { x: Number(scl.X ?? 1), y: Number(scl.Y ?? 1) },
        rotation: (Number(n.RotationDeg ?? 0) * Math.PI) / 180,
        z_index: Number(n.ZIndex ?? 0),
        should_talk: talkMode !== 'Always',
        open_mouth: talkMode === 'OnlyWhenTalking',
        should_blink: blinkMode !== 'Always',
        open_eyes: blinkMode !== 'OnlyWhenBlinking',
        hframes: Number(n.SheetColumns ?? 1),
        vframes: Number(n.SheetRows ?? 1),
        animation_speed: Number(n.AnimationFps ?? 6),
        frame: 0,
        tint: defaultCol,
        colored: defaultCol,
        blend_mode: String(n.BlendMode ?? 'Normal'),
        clip: n.ClipToParent ? 2 : 0,
        xAmp: Number(idle.AmpX ?? 0),
        xFrq: Number(idle.FrqX ?? 0),
        yAmp: Number(idle.AmpY ?? 0),
        yFrq: Number(idle.FrqY ?? 0),
        wiggle: Boolean(idle.WiggleAmp),
        wiggle_amp: Number(idle.WiggleAmp ?? 0),
        wiggle_freq: Number(idle.WiggleFreq ?? 0),
        wiggle_segm: Number(wig?.Segments ?? 8),
        segm_length: Number(wig?.SegmentLength ?? 80),
        appendage_angle: Number(wig?.AppendageAngleDeg ?? 0),
        auto_wag: wig ? wig.AutoWag !== false : false,
        wag_speed: Number(wig?.WagSpeed ?? 0.8),
        wag_freq: Number(wig?.WagFreq ?? 3),
        wiggle_max_angle: Number(wig?.MaxAngleDeg ?? 20),
        wiggle_gravity: {
          x: Number(wig?.GravityX ?? 0),
          y: Number(wig?.GravityY ?? 0),
        },
        flip_sprite_h: Boolean(n.FlipH),
        flip_sprite_v: Boolean(n.FlipV),
        ignore_bounce: Boolean(idle.IgnoreBounce),
      }));

      return {
        sprite_id: spId,
        parent_id: n.ParentId ? Number(n.ParentId) : 0,
        sprite_name: String(n.Name ?? 'Capa'),
        sprite_type: String(n.NodeType ?? 'Sprite2D'),
        image_id: imageId,
        layer_color: defaultCol,
        flipped_h: Boolean(n.FlipH),
        flipped_v: Boolean(n.FlipV),
        states,
      };
    });

  const parameters: Live2DParameter[] = (raw.Parameters ?? []).map((p: Record<string, unknown>) => ({
    id: String(p.Id),
    name: String(p.Name),
    min: Number(p.Min),
    max: Number(p.Max),
    defaultValue: Number(p.DefaultValue),
    value: Number(p.DefaultValue),
  }));

  const baseDeformers: Record<number, BaseWarpDeformer> = {};
  for (const [spId, d] of Object.entries((raw.BaseWarpDeformers ?? {}) as Record<string, Record<string, unknown>>)) {
    const offs = ((d.WarpOffsets as { X: number; Y: number }[]) ?? []).map((v) => ({
      x: Number(v.X),
      y: Number(v.Y),
    }));
    baseDeformers[Number(spId)] = {
      gridCols: Number(d.GridCols ?? 3),
      gridRows: Number(d.GridRows ?? 3),
      warpOffsets: offs,
      rotPivotOffset: { x: 0, y: 0 },
    };
  }

  const rigBindings: RigParameterBindings = {};
  for (const [spId, pDict] of Object.entries(
    (raw.ParameterBindings ?? {}) as Record<string, Record<string, Record<string, unknown>[]>>
  )) {
    const numId = Number(spId);
    rigBindings[numId] = {};
    for (const [paramId, kpArr] of Object.entries(pDict)) {
      rigBindings[numId][paramId] = kpArr.map(
        (kp): DeformerKeyPose => ({
          keyValue: Number(kp.KeyValue),
          posOffset: {
            x: Number((kp.PosOffset as { X: number })?.X ?? 0),
            y: Number((kp.PosOffset as { Y: number })?.Y ?? 0),
          },
          rotOffset: Number(kp.RotOffsetDeg ?? 0),
          scaleOffset: {
            x: Number((kp.ScaleOffset as { X: number })?.X ?? 0),
            y: Number((kp.ScaleOffset as { Y: number })?.Y ?? 0),
          },
          opacity: Number(kp.Opacity ?? 1),
          gridCols: Number(kp.GridCols ?? 3),
          gridRows: Number(kp.GridRows ?? 3),
          warpOffsets: ((kp.WarpOffsets as { X: number; Y: number }[]) ?? []).map(
            (v): Vec2 => ({ x: Number(v.X), y: Number(v.Y) })
          ),
        })
      );
    }
  }

  const physRaw = (raw.Physics ?? {}) as Record<string, unknown>;
  const physics: Live2DPhysicsConfig = {
    enabled: physRaw.Enabled !== false,
    tailWagAmp: Number(physRaw.TailWagAmp ?? 1),
    tailWagSpeed: Number(physRaw.TailWagSpeed ?? 1),
    stiffness: Number(physRaw.Stiffness ?? 1),
    damping: Number(physRaw.Damping ?? 0.85),
    windX: Number(physRaw.WindX ?? 0),
    gravityY: Number(physRaw.GravityY ?? 0),
  };

  const expressions: Live2DExpressionPreset[] = (raw.Expressions ?? []).map(
    (e: Record<string, unknown>) => ({
      id: String(e.Id ?? `exp-${e.Index}`),
      name: String(e.Name),
      hotkey: String(e.Hotkey ?? '1'),
      rigStateIndex: Number(e.RigStateIndex ?? 0),
      paramOverrides: (e.ParamOverrides as Record<string, number>) ?? {},
    })
  );

  const clips: Live2DMotionClip[] = (raw.MotionClips ?? []).map((c: Record<string, unknown>) => {
    const rawTracks = (c.Tracks ?? {}) as Record<string, { Time: number; Value: number }[]>;
    const tracks: Record<string, { time: number; value: number }[]> = {};
    for (const [pid, pts] of Object.entries(rawTracks)) {
      tracks[pid] = pts.map((pt) => ({ time: Number(pt.Time), value: Number(pt.Value) }));
    }
    return {
      id: String(c.Id),
      name: String(c.Name),
      duration: Number(c.Duration ?? 3),
      fps: Number(c.Fps ?? 60),
      loop: c.Loop !== false,
      tracks,
    };
  });

  return {
    model: {
      id: `rig2d-${Date.now()}`,
      name: String(raw.Name ?? file.name.replace(/\.rig2d$/i, '')),
      version: '1.0',
      stateCount: maxState,
      activeStateIndex: 0,
      nodes,
      images,
      overrides: {},
    },
    variant: raw.EditorVariantSnapshot as RemixVariant | undefined,
    parameters,
    baseDeformers,
    rigBindings,
    physics,
    expressions,
    clips,
  };
}
