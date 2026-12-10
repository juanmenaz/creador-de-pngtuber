import type { Live2DExpressionPreset } from '../types/live2d';
import type {
  PngRemixImage,
  PngRemixModel,
  PngRemixNode,
  PngRemixNodeState,
  RgbaColor,
} from '../types/pngremix';

interface RawPsdChannelInfo {
  id: number;
  byteLength: number;
}

interface RawPsdLayerRecord {
  index: number;
  rawName: string;
  top: number;
  left: number;
  bottom: number;
  right: number;
  channels: RawPsdChannelInfo[];
  blendKey: string;
  opacity: number; // 0..255
  clipping: number;
  hidden: boolean;
  lsctType: number | null; // 1 | 2 = folder header (top), 3 = folder end marker (bottom)
}

function decodePackBits(
  bytes: Uint8Array,
  startOffset: number,
  maxBytes: number,
  expectedPixels: number
): Uint8Array {
  const out = new Uint8Array(expectedPixels);
  let src = startOffset;
  const end = startOffset + maxBytes;
  let dst = 0;

  while (src < end && dst < expectedPixels) {
    const header = (bytes[src++] << 24) >> 24; // int8
    if (header >= 0) {
      const count = header + 1;
      for (let i = 0; i < count && src < end && dst < expectedPixels; i++) {
        out[dst++] = bytes[src++];
      }
    } else if (header > -128) {
      const count = 1 - header;
      const val = src < end ? bytes[src++] : 0;
      for (let i = 0; i < count && dst < expectedPixels; i++) {
        out[dst++] = val;
      }
    }
  }
  return out;
}

async function rgbaToBlobUrl(
  w: number,
  h: number,
  rCh?: Uint8Array,
  gCh?: Uint8Array,
  bCh?: Uint8Array,
  aCh?: Uint8Array
): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const imgData = ctx.createImageData(w, h);
  const dst = imgData.data;
  const total = w * h;

  for (let i = 0; i < total; i++) {
    const p = i * 4;
    dst[p] = rCh ? rCh[i] : 255;
    dst[p + 1] = gCh ? gCh[i] : 255;
    dst[p + 2] = bCh ? bCh[i] : 255;
    dst[p + 3] = aCh ? aCh[i] : 255;
  }
  ctx.putImageData(imgData, 0, 0);

  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      if (!blob) resolve(canvas.toDataURL('image/png'));
      else resolve(URL.createObjectURL(blob));
    }, 'image/png');
  });
}

function mapPsdBlend(blendKey: string, tagAdd: boolean, tagMultiply: boolean): string {
  if (tagAdd) return 'Add';
  if (tagMultiply) return 'Multiply';
  switch (blendKey.trim()) {
    case 'mul':
      return 'Multiply';
    case 'scrn':
      return 'Screen';
    case 'lddg':
    case 'add':
      return 'Add';
    case 'over':
      return 'Overlay';
    default:
      return 'Normal';
  }
}

function stripTagsAndPrefix(rawName: string): {
  cleanName: string;
  tags: Set<string>;
  expName: string | null;
} {
  const tags = new Set<string>();
  const tagRegex = /\[([a-zA-Z0-9_-]+)\]/g;
  let m: RegExpExecArray | null;
  while ((m = tagRegex.exec(rawName)) !== null) {
    tags.add(m[1].toLowerCase());
  }
  let cleanName = rawName.replace(/\[[^\]]+\]/g, '').trim();

  let expName: string | null = null;
  const expMatch = cleanName.match(/^(?:exp|expresion|expression)[_\s-]+(.+)$/i);
  if (expMatch) {
    expName = expMatch[1].trim();
  }
  return { cleanName, tags, expName };
}

function isHeadPartName(lower: string): boolean {
  const hasEarWord = /(?:^|[-_\s])ears?(?:$|[-_\s])/.test(lower) || lower.includes('oreja');
  return (
    hasEarWord ||
    lower.includes('sclera') ||
    lower.includes('esclerotica') ||
    lower.includes('iris') ||
    lower.includes('pupil') ||
    lower.includes('light-') ||
    lower.includes('light_') ||
    lower.includes('brillo') ||
    lower.includes('eyelash') ||
    lower.includes('pestana') ||
    lower.includes('pestaña') ||
    lower.includes('blink') ||
    lower.includes('parpadeo') ||
    /(?:^|[-_\s])eyes?(?:$|[-_\s])/.test(lower) ||
    lower.startsWith('ojo') ||
    lower.includes('eyebrow') ||
    lower.includes('ceja') ||
    lower.includes('nose') ||
    lower.includes('nariz') ||
    lower.includes('mouth') ||
    lower.includes('boca') ||
    lower.includes('hair') ||
    lower.includes('cabello') ||
    lower.includes('pelo') ||
    lower.includes('bangs') ||
    lower.includes('flequillo') ||
    lower.includes('face') ||
    lower.includes('rostro') ||
    lower.includes('skin') ||
    lower.includes('piel') ||
    lower.includes('blush') ||
    lower.includes('rubor') ||
    lower.includes('glasses') ||
    lower.includes('lentes') ||
    /(?:^|[-_\s])hats?(?:$|[-_\s])/.test(lower) ||
    lower.includes('sombrero') ||
    lower.includes('gorro') ||
    lower.includes('headset') ||
    lower.includes('audifono') ||
    lower.includes('halo') ||
    lower.includes('aureola') ||
    lower.includes('accessor') ||
    lower.includes('accesorio')
  );
}

/**
 * Parses an Adobe `.psd` (8-bit RGB/RGBA, Raw & PackBits RLE, Unicode `luni`, Folders `lsct`)
 * and automatically rigs parent-child hierarchy, blinking, lip-sync, Wiggle physics, and `Exp_` expressions!
 */
export async function importAndAutoRigPsd(
  buffer: ArrayBuffer,
  fileName = 'Modelo PSD'
): Promise<{
  model: PngRemixModel;
  expressions: Live2DExpressionPreset[];
  summary: { layers: number; groups: number; autoExpressions: number };
}> {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const ascii = new TextDecoder('ascii');
  const utf8 = new TextDecoder('utf-8');
  const utf16le = new TextDecoder('utf-16le');

  const sig = ascii.decode(bytes.subarray(0, 4));
  if (sig !== '8BPS') {
    throw new Error('Archivo inválido: no tiene cabecera Adobe PSD (8BPS).');
  }
  const version = view.getUint16(4, false);
  if (version !== 1 && version !== 2) {
    throw new Error(`Versión PSD no soportada: ${version}`);
  }
  const isPsb = version === 2;
  const canvasH = view.getUint32(14, false);
  const canvasW = view.getUint32(18, false);
  const depth = view.getUint16(22, false);
  const colorMode = view.getUint16(24, false);

  if (depth !== 8 || colorMode !== 3) {
    throw new Error(
      `El PSD debe estar en modo Color RGB de 8 bits (actual: modo ${colorMode}, ${depth} bits).`
    );
  }

  let off = 26;
  const colorDataLen = view.getUint32(off, false);
  off += 4 + colorDataLen;

  const resourcesLen = view.getUint32(off, false);
  off += 4 + resourcesLen;

  // Layer and Mask Information Section
  if (isPsb) {
    off += 8; // 8-byte total section length
    off += 8; // 8-byte layer info length
  } else {
    off += 4;
    off += 4;
  }

  const rawLayerCount = view.getInt16(off, false);
  const layerCount = Math.abs(rawLayerCount);
  off += 2;

  const records: RawPsdLayerRecord[] = [];
  for (let i = 0; i < layerCount; i++) {
    const top = view.getInt32(off, false);
    const left = view.getInt32(off + 4, false);
    const bottom = view.getInt32(off + 8, false);
    const right = view.getInt32(off + 12, false);
    off += 16;

    const chCount = view.getUint16(off, false);
    off += 2;
    const channels: RawPsdChannelInfo[] = [];
    for (let c = 0; c < chCount; c++) {
      const chId = view.getInt16(off, false);
      off += 2;
      const byteLength = isPsb
        ? Number(view.getBigUint64(off, false))
        : view.getUint32(off, false);
      off += isPsb ? 8 : 4;
      channels.push({ id: chId, byteLength });
    }

    // Blend mode signature '8BIM' + 4-char blend key
    const blendKey = ascii.decode(bytes.subarray(off + 4, off + 8));
    const opacity = bytes[off + 8];
    const clipping = bytes[off + 9];
    const flags = bytes[off + 10];
    off += 12;

    const extraLen = view.getUint32(off, false);
    off += 4;
    const extraEnd = off + extraLen;

    const maskLen = view.getUint32(off, false);
    off += 4 + maskLen;
    const rangeLen = view.getUint32(off, false);
    off += 4 + rangeLen;

    const nLen = bytes[off];
    let name = utf8.decode(bytes.subarray(off + 1, off + 1 + nLen));
    const pascalPad = (nLen + 1 + 3) & ~3;
    off += pascalPad;

    let lsctType: number | null = null;
    while (off + 12 <= extraEnd) {
      const bSig = ascii.decode(bytes.subarray(off, off + 4));
      if (bSig !== '8BIM' && bSig !== '8B64') break;
      const key = ascii.decode(bytes.subarray(off + 4, off + 8));
      const use8 = isPsb && ['LMsk', 'Lr16', 'Lr32', 'Layr', 'Mt16', 'Mt32', 'Mtrn', 'Alph', 'FMsk', 'lnk2', 'FEid', 'FXid', 'PxSD'].includes(key);
      off += 8;
      const bLen = use8 ? Number(view.getBigUint64(off, false)) : view.getUint32(off, false);
      off += use8 ? 8 : 4;
      const blockStart = off;

      if ((key === 'lsct' || key === 'lsdk') && bLen >= 4) {
        lsctType = view.getUint32(blockStart, false);
      } else if (key === 'luni' && bLen >= 4) {
        const uChars = view.getUint32(blockStart, false);
        const uBytes = new Uint8Array(uChars * 2);
        for (let u = 0; u < uChars && blockStart + 4 + u * 2 + 1 < extraEnd; u++) {
          const code = view.getUint16(blockStart + 4 + u * 2, false);
          uBytes[u * 2] = code & 0xff;
          uBytes[u * 2 + 1] = code >>> 8;
        }
        const decoded = utf16le.decode(uBytes).replace(/\0+$/g, '');
        if (decoded) name = decoded;
      }

      off = blockStart + bLen + (bLen % 2);
    }

    off = extraEnd;
    records.push({
      index: i,
      rawName: name,
      top,
      left,
      bottom,
      right,
      channels,
      blendKey,
      opacity,
      clipping,
      hidden: Boolean(flags & 2),
      lsctType,
    });
  }

  // Decode Channel Image Data for every record
  const images: Record<number, PngRemixImage> = {};
  const recordImgIds = new Map<number, number>();
  let nextImgId = 100;

  for (const rec of records) {
    const w = Math.max(0, rec.right - rec.left);
    const h = Math.max(0, rec.bottom - rec.top);
    const isFolderRecord = rec.lsctType === 1 || rec.lsctType === 2 || rec.lsctType === 3;

    let rCh: Uint8Array | undefined;
    let gCh: Uint8Array | undefined;
    let bCh: Uint8Array | undefined;
    let aCh: Uint8Array | undefined;

    for (const ch of rec.channels) {
      const chStart = off;
      if (ch.byteLength >= 2 && w > 0 && h > 0 && !isFolderRecord) {
        const compression = view.getUint16(chStart, false);
        const pixelCount = w * h;
        let decoded: Uint8Array | undefined;

        if (compression === 0) {
          decoded = bytes.slice(chStart + 2, chStart + 2 + pixelCount);
        } else if (compression === 1) {
          const rowTableBytes = h * (isPsb ? 4 : 2);
          const dataStart = chStart + 2 + rowTableBytes;
          const maxBytes = Math.max(0, ch.byteLength - 2 - rowTableBytes);
          decoded = decodePackBits(bytes, dataStart, maxBytes, pixelCount);
        }

        if (decoded) {
          if (ch.id === 0) rCh = decoded;
          else if (ch.id === 1) gCh = decoded;
          else if (ch.id === 2) bCh = decoded;
          else if (ch.id === -1) aCh = decoded;
        }
      }
      off = chStart + ch.byteLength;
    }

    if (!isFolderRecord && w > 0 && h > 0 && (rCh || gCh || bCh)) {
      const id = ++nextImgId;
      const url = await rgbaToBlobUrl(w, h, rCh, gCh, bCh, aCh);
      images[id] = {
        id,
        image_name: rec.rawName,
        url,
        trimmed: true,
        offset: { x: 0, y: 0 },
      };
      recordImgIds.set(rec.index, id);
    }
  }

  // =========================================================
  // AUTO-RIGGING ENGINE (Folder Tree + Heuristic Parenting + Exp_)
  // =========================================================
  // Note: PSD stores layers bottom-to-top. Iterating top-to-bottom (records.length - 1 down to 0)
  // encounters folder headers (lsct 1 or 2) BEFORE their children and ends at lsct 3!
  interface BuildItem {
    spriteId: number;
    parentId: number;
    cleanName: string;
    tags: Set<string>;
    expName: string | null;
    isGroup: boolean;
    rec: RawPsdLayerRecord;
    centerX: number;
    centerY: number;
    zOrder: number;
  }

  const canvasCenterX = canvasW / 2;
  const canvasCenterY = canvasH / 2;

  const itemsTopDown: BuildItem[] = [];
  const groupStack: { spriteId: number; expName: string | null }[] = [];
  let nextSpriteId = 1000;

  for (let i = records.length - 1; i >= 0; i--) {
    const rec = records[i];
    if (rec.lsctType === 3) {
      groupStack.pop();
      continue;
    }

    const isGroup = rec.lsctType === 1 || rec.lsctType === 2;
    if (!isGroup && !recordImgIds.has(rec.index)) {
      continue; // skip empty raster layers
    }

    const { cleanName, tags, expName } = stripTagsAndPrefix(rec.rawName);
    const parentEntry = groupStack.length > 0 ? groupStack[groupStack.length - 1] : null;
    const inheritedExp = expName ?? parentEntry?.expName ?? null;
    const spriteId = ++nextSpriteId;

    const cx = isGroup ? canvasCenterX : (rec.left + rec.right) / 2;
    const cy = isGroup ? canvasCenterY : (rec.top + rec.bottom) / 2;

    itemsTopDown.push({
      spriteId,
      parentId: parentEntry ? parentEntry.spriteId : 0,
      cleanName: cleanName || 'Capa',
      tags,
      expName: inheritedExp,
      isGroup,
      rec,
      centerX: cx,
      centerY: cy,
      zOrder: i, // bottom-to-top PSD index = natural Z draw order!
    });

    if (isGroup) {
      groupStack.push({ spriteId, expName: inheritedExp });
    }
  }

  // Reverse back to bottom-to-top draw order while keeping parent references intact
  const items = itemsTopDown.reverse();
  const hasExplicitGroups = items.some((it) => it.isGroup);

  // Locate or create virtual Torso & Head anchors for heuristic auto-parenting
  let torsoItem = items.find((it) => {
    const l = it.cleanName.toLowerCase();
    return l === 'torso' || l === 'body' || l === 'cuerpo';
  });
  let headItem = items.find((it) => {
    const l = it.cleanName.toLowerCase();
    return l === 'head' || l === 'cabeza';
  });

  if (!torsoItem) {
    const virtualTorsoId = ++nextSpriteId;
    torsoItem = {
      spriteId: virtualTorsoId,
      parentId: 0,
      cleanName: 'Torso',
      tags: new Set(),
      expName: null,
      isGroup: true,
      rec: {
        index: -1,
        rawName: 'Torso',
        top: 0,
        left: 0,
        bottom: canvasH,
        right: canvasW,
        channels: [],
        blendKey: 'norm',
        opacity: 255,
        clipping: 0,
        hidden: false,
        lsctType: 1,
      },
      centerX: canvasCenterX,
      centerY: canvasCenterY,
      zOrder: 0,
    };
    items.unshift(torsoItem);
  }

  if (headItem && headItem.parentId === 0 && headItem.spriteId !== torsoItem.spriteId) {
    headItem.parentId = torsoItem.spriteId;
  }

  // If flat PSD (or top-level ungrouped layers), auto-parent facial parts to Head and body parts to Torso!
  if (!hasExplicitGroups) {
    if (!headItem) {
      const faceLayer = items.find((it) => {
        const l = it.cleanName.toLowerCase();
        return l === 'face' || l === 'rostro' || l === 'skin';
      });
      if (faceLayer) headItem = faceLayer;
    }

    for (const it of items) {
      if (it.spriteId === torsoItem.spriteId) continue;
      if (headItem && it.spriteId === headItem.spriteId) {
        it.parentId = torsoItem.spriteId;
        continue;
      }
      if (it.parentId === 0) {
        const lower = it.cleanName.toLowerCase();
        if (headItem && isHeadPartName(lower)) {
          it.parentId = headItem.spriteId;
        } else {
          it.parentId = torsoItem.spriteId;
        }
      }
    }
  } else {
    // Even with folders, ensure any top-level non-Torso nodes attach to Torso so the whole body breathes together
    for (const it of items) {
      if (it.spriteId !== torsoItem.spriteId && it.parentId === 0) {
        it.parentId = torsoItem.spriteId;
      }
    }
  }

  // Detect automatic Expressions (Exp_<Name> + suffix patterns -Drawing / -Gaming)
  const expNamesOrdered: string[] = [];
  const registerExp = (name: string) => {
    const norm = name.trim();
    if (!norm) return 0;
    const existingIdx = expNamesOrdered.findIndex(
      (e) => e.toLowerCase() === norm.toLowerCase()
    );
    if (existingIdx >= 0) return existingIdx + 1; // state 1..N (state 0 is Idle)
    expNamesOrdered.push(norm);
    return expNamesOrdered.length;
  };

  const itemExpState = new Map<number, number>();
  for (const it of items) {
    const low = it.cleanName.toLowerCase();
    if (it.expName) {
      itemExpState.set(it.spriteId, registerExp(it.expName));
    } else if (
      low.includes('drawing') ||
      low.includes('dibujo') ||
      low.includes('-draw-') ||
      low === 'pencil' ||
      low === 'tablet'
    ) {
      itemExpState.set(it.spriteId, registerExp('Drawing'));
    } else if (
      low.includes('gaming') ||
      low.includes('-game-') ||
      low === 'controller' ||
      low === 'thumb-r' ||
      low === 'thumb-l'
    ) {
      itemExpState.set(it.spriteId, registerExp('Gaming'));
    } else {
      const suffixMatch = it.cleanName.match(/[-_](happy|feliz|angry|enojado|shy|timido)$/i);
      if (suffixMatch) {
        itemExpState.set(it.spriteId, registerExp(suffixMatch[1]));
      }
    }
  }

  // Check which expression states (>0) define their own replacement arm layers
  const statesWithCustomArms = new Set<number>();
  for (const it of items) {
    const st = itemExpState.get(it.spriteId);
    const low = it.cleanName.toLowerCase();
    if (st !== undefined && (low.includes('arm') || low.includes('brazo'))) {
      statesWithCustomArms.add(st);
    }
  }

  const totalStates = Math.max(1, 1 + expNamesOrdered.length);
  const itemMap = new Map(items.map((it) => [it.spriteId, it]));
  const defaultColor: RgbaColor = { r: 1, g: 1, b: 1, a: 1 };

  const nodes: PngRemixNode[] = items.map((it) => {
    const parent = it.parentId ? itemMap.get(it.parentId) : undefined;
    const relX = parent ? it.centerX - parent.centerX : it.centerX - canvasCenterX;
    const relY = parent ? it.centerY - parent.centerY : it.centerY - canvasCenterY;

    const lower = it.cleanName.toLowerCase();
    const isTalkOpen =
      it.tags.has('talk') ||
      lower.includes('mouth_open') ||
      lower.includes('mouth opened') ||
      lower.includes('boca_abierta') ||
      lower.includes('boca abierta');
    const isTalkClosed =
      it.tags.has('silent') ||
      lower.includes('mouth_closed') ||
      lower.includes('mouth closed') ||
      lower.includes('boca_cerrada') ||
      lower.includes('boca cerrada');

    const isBlinkClosed =
      it.tags.has('blink') ||
      lower === 'blink' ||
      lower.includes('parpadeo') ||
      lower.includes('eyes_closed') ||
      lower.includes('ojos_cerrados');

    const isOpenEyePart =
      !isBlinkClosed &&
      (lower.includes('sclera') ||
        lower.includes('esclerotica') ||
        lower.includes('iris') ||
        lower.includes('pupil') ||
        lower.includes('eyelash') ||
        lower.includes('pestana') ||
        lower.includes('pestaña') ||
        lower.startsWith('light-') ||
        lower.startsWith('light_'));

    const isWiggleTagged =
      it.tags.has('wiggle') ||
      lower.startsWith('tail') ||
      lower.startsWith('cola') ||
      lower.includes('hair_back') ||
      lower.includes('pelo_trasero');

    const isWings = lower.includes('wing') || lower.includes('alas');
    let zIndex = 0;
    if (isWings) zIndex = -10;
    else if (lower.startsWith('tail') || lower.startsWith('cola')) zIndex = -3;

    const dedicatedState = itemExpState.get(it.spriteId);
    const isIdleSuffix = /[-_]idle$/i.test(it.cleanName);
    const isDuplicateOverlay =
      !hasExplicitGroups &&
      (lower === 'skin' || lower === 'duplicateskin' || lower === 'eyelashes');
    const isBaseArmPart =
      dedicatedState === undefined &&
      (lower.startsWith('arm') ||
        lower.startsWith('brazo') ||
        lower === 'forearm' ||
        lower === 'fingers' ||
        lower === 'pinky');

    const states: PngRemixNodeState[] = Array.from({ length: totalStates }, (_, sIdx) => {
      let vis = !it.rec.hidden;
      if (isDuplicateOverlay) {
        vis = false;
      } else if (dedicatedState !== undefined) {
        vis = sIdx === dedicatedState;
      } else if (isIdleSuffix && totalStates > 1) {
        vis = sIdx === 0;
      } else if (isBaseArmPart && statesWithCustomArms.has(sIdx)) {
        vis = false;
      }
      // Always activate reactive mouth/blink layers even if hidden in PSD preview!
      if ((isTalkOpen || isTalkClosed || isBlinkClosed) && dedicatedState === undefined) {
        vis = true;
      }

      return {
        visible: vis,
        folder: it.isGroup,
        position: { x: relX, y: relY },
        offset: { x: 0, y: 0 },
        scale: { x: 1, y: 1 },
        rotation: 0,
        z_index: zIndex,
        should_talk: isTalkOpen || isTalkClosed,
        open_mouth: isTalkOpen,
        should_blink: isBlinkClosed || isOpenEyePart,
        open_eyes: !isBlinkClosed,
        hframes: 1,
        vframes: 1,
        animation_speed: 6,
        frame: 0,
        tint: defaultColor,
        colored: defaultColor,
        blend_mode: mapPsdBlend(
          it.rec.blendKey,
          it.tags.has('add'),
          it.tags.has('multiply')
        ),
        clip: it.rec.clipping === 1 ? 2 : 0,
        xAmp: it.tags.has('mouse') ? 3 : 0,
        xFrq: 1.2,
        yAmp: isWings ? 4 : 0,
        yFrq: 2.2,
        // For PSD layers drawn in-place, `wiggle: true` activates our smooth in-place 4x4 mesh wave!
        wiggle: isWiggleTagged,
        wiggle_amp: isWiggleTagged ? 12 : 0,
        wiggle_freq: isWiggleTagged ? 2.6 : 0,
        wiggle_segm: 8,
        segm_length: 80,
        appendage_angle: 0,
        auto_wag: isWiggleTagged,
        wag_speed: 0.9,
        wag_freq: 2.8,
        wiggle_max_angle: 18,
        wiggle_gravity: { x: 0, y: 0 },
        flip_sprite_h: false,
        flip_sprite_v: false,
        ignore_bounce: false,
      };
    });

    return {
      sprite_id: it.spriteId,
      parent_id: it.parentId,
      sprite_name: it.cleanName,
      sprite_type: 'Sprite2D',
      image_id: recordImgIds.get(it.rec.index) ?? 0,
      layer_color: defaultColor,
      flipped_h: false,
      flipped_v: false,
      states,
    };
  });

  // Sort nodes in clean parent -> child DFS order while preserving relative z_index for drawing!
  nodes.forEach((n, idx) => {
    const item = itemMap.get(n.sprite_id);
    const drawOrderZ = item ? item.zOrder * 0.01 : idx * 0.01;
    n.states.forEach((st) => {
      if (st.z_index === 0) st.z_index = Number(drawOrderZ.toFixed(3));
    });
  });

  const childrenByParent = new Map<number, PngRemixNode[]>();
  for (const n of nodes) {
    const pid = n.parent_id || 0;
    const arr = childrenByParent.get(pid);
    if (arr) arr.push(n);
    else childrenByParent.set(pid, [n]);
  }
  const orderedNodes: PngRemixNode[] = [];
  const visitOrder = (pid: number) => {
    const list = childrenByParent.get(pid);
    if (!list) return;
    for (const child of list) {
      orderedNodes.push(child);
      visitOrder(child.sprite_id);
    }
  };
  visitOrder(0);

  const expressions: Live2DExpressionPreset[] = [
    {
      id: 'exp-psd-idle',
      name: 'Idle Base',
      hotkey: '1',
      rigStateIndex: 0,
      paramOverrides: {},
    },
    ...expNamesOrdered.map((ename, idx) => ({
      id: `exp-psd-${idx + 1}`,
      name: ename,
      hotkey: String(idx + 2),
      rigStateIndex: idx + 1,
      paramOverrides: {},
    })),
  ];

  return {
    model: {
      id: `psd-${Date.now()}`,
      name: fileName.replace(/\.psd$/i, ''),
      version: 'PSD Auto-Rig',
      stateCount: totalStates,
      activeStateIndex: 0,
      nodes: orderedNodes.length > 0 ? orderedNodes : nodes,
      images,
      overrides: {},
    },
    expressions,
    summary: {
      layers: nodes.filter((n) => !n.states[0]?.folder).length,
      groups: nodes.filter((n) => n.states[0]?.folder).length,
      autoExpressions: expNamesOrdered.length,
    },
  };
}
