import type {
  PngRemixImage,
  PngRemixModel,
  PngRemixNode,
  PngRemixNodeState,
  RgbaColor,
  Vec2,
} from '../types/pngremix';

/**
 * Browser-side parser for Godot 4 Variant binary `.pngremix` files,
 * including WiggleApp (segmented appendage) and blend/clipping metadata.
 */
export function parsePngRemixBuffer(buffer: ArrayBuffer, fileName = 'Modelo Remix'): PngRemixModel {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder('utf-8');
  let off = 4;

  const readU32 = (): number => {
    const v = view.getUint32(off, true);
    off += 4;
    return v;
  };

  const readStr = (): string => {
    const len = readU32();
    const s = decoder.decode(bytes.subarray(off, off + len));
    off += len;
    const pad = (4 - (len % 4)) % 4;
    off += pad;
    return s;
  };

  const readVar = (): unknown => {
    const rawT = readU32();
    const t = rawT & 0xffff;
    const flags = rawT >>> 16;

    switch (t) {
      case 0:
        return null;
      case 1:
        return readU32() !== 0;
      case 2: {
        if (flags & 1) {
          const lo = view.getUint32(off, true);
          const hi = view.getInt32(off + 4, true);
          off += 8;
          return hi * 4294967296 + lo;
        }
        const v = view.getInt32(off, true);
        off += 4;
        return v;
      }
      case 3: {
        if (flags & 1) {
          const v = view.getFloat64(off, true);
          off += 8;
          return v;
        }
        const v = view.getFloat32(off, true);
        off += 4;
        return v;
      }
      case 4:
      case 21:
        return readStr();
      case 5: {
        const x = view.getFloat32(off, true);
        const y = view.getFloat32(off + 4, true);
        off += 8;
        return { x, y };
      }
      case 20: {
        const r = view.getFloat32(off, true);
        const g = view.getFloat32(off + 4, true);
        const b = view.getFloat32(off + 8, true);
        const a = view.getFloat32(off + 12, true);
        off += 16;
        return { r, g, b, a };
      }
      case 24: {
        const className = readStr();
        const propCount = readU32();
        const obj: Record<string, unknown> = { _class: className };
        for (let i = 0; i < propCount; i++) {
          const k = readStr();
          obj[k] = readVar();
        }
        return obj;
      }
      case 27: {
        const c = readU32() & 0x7fffffff;
        const o: Record<string, unknown> = {};
        for (let i = 0; i < c; i++) {
          const k = String(readVar());
          o[k] = readVar();
        }
        return o;
      }
      case 28: {
        const c = readU32() & 0x7fffffff;
        const a: unknown[] = [];
        for (let i = 0; i < c; i++) {
          a.push(readVar());
        }
        return a;
      }
      case 29: {
        const len = readU32();
        const slice = bytes.slice(off, off + len);
        off += len;
        const pad = (4 - (len % 4)) % 4;
        off += pad;
        return slice;
      }
      default:
        throw new Error(`Tipo de variante Godot no soportado: ${t} en offset ${off}`);
    }
  };

  const root = readVar() as Record<string, unknown>;
  const version = String(root.version ?? '1.0');
  const rawImages = (root.image_manager_data as Record<string, unknown>[]) ?? [];
  const rawSprites = (root.sprites_array as Record<string, unknown>[]) ?? [];
  const settingsDict = (root.settings_dict as Record<string, unknown>) ?? {};
  const globalStates = (settingsDict.states as unknown[]) ?? [];

  const images: Record<number, PngRemixImage> = {};
  for (const item of rawImages) {
    const id = Number(item.id ?? 0);
    const tex = item.runtime_texture as Uint8Array | undefined;
    if (!id || !(tex instanceof Uint8Array)) continue;
    const blob = new Blob([tex.slice().buffer], { type: 'image/png' });
    const url = URL.createObjectURL(blob);
    images[id] = {
      id,
      image_name: String(item.image_name ?? `img-${id}`),
      url,
      trimmed: Boolean(item.trimmed),
      offset: (item.offset as Vec2) ?? { x: 0, y: 0 },
    };
  }

  const defaultColor: RgbaColor = { r: 1, g: 1, b: 1, a: 1 };

  const nodes: PngRemixNode[] = rawSprites.map((s) => {
    const rawStates = (s.states as Record<string, unknown>[]) ?? [];
    const states: PngRemixNodeState[] = rawStates.map((st) => ({
      visible: st.visible !== false,
      folder: Boolean(st.folder),
      position: (st.position as Vec2) ?? { x: 0, y: 0 },
      offset: (st.offset as Vec2) ?? { x: 0, y: 0 },
      scale: (st.scale as Vec2) ?? { x: 1, y: 1 },
      rotation: Number(st.rotation ?? 0),
      z_index: Number(st.z_index ?? 0),
      should_talk: Boolean(st.should_talk),
      open_mouth: Boolean(st.open_mouth),
      should_blink: Boolean(st.should_blink),
      open_eyes: st.open_eyes !== false,
      hframes: Math.max(1, Number(st.hframes ?? 1)),
      vframes: Math.max(1, Number(st.vframes ?? 1)),
      animation_speed: Number(st.animation_speed ?? 6),
      frame: Number(st.frame ?? 0),
      tint: (st.tint as RgbaColor) ?? defaultColor,
      colored: (st.colored as RgbaColor) ?? defaultColor,
      blend_mode: String(st.blend_mode ?? 'Normal'),
      clip: Number(st.clip ?? 0),
      xAmp: Number(st.xAmp ?? 0),
      xFrq: Number(st.xFrq ?? 0),
      yAmp: Number(st.yAmp ?? 0),
      yFrq: Number(st.yFrq ?? 0),
      wiggle: Boolean(st.wiggle),
      wiggle_amp: Number(st.wiggle_amp ?? 0),
      wiggle_freq: Number(st.wiggle_freq ?? 0),
      wiggle_segm: Math.max(3, Number(st.wiggle_segm ?? 8)),
      segm_length: Number(st.segm_length ?? 80),
      appendage_angle: Number(st.appendage_angle ?? 0),
      auto_wag: st.auto_wag !== false,
      wag_speed: Number(st.wag_speed ?? 0.8),
      wag_freq: Number(st.wag_freq ?? 3),
      wiggle_max_angle: Number(st.wiggle_max_angle ?? 20),
      wiggle_gravity: (st.wiggle_gravity as Vec2) ?? { x: 0, y: 0 },
      flip_sprite_h: Boolean(st.flip_sprite_h),
      flip_sprite_v: Boolean(st.flip_sprite_v),
      ignore_bounce: Boolean(st.ignore_bounce),
    }));

    return {
      sprite_id: Number(s.sprite_id),
      parent_id: Number(s.parent_id ?? 0),
      sprite_name: String(s.sprite_name ?? 'Capa'),
      sprite_type: String(s.sprite_type ?? 'Sprite2D'),
      image_id: Number(s.image_id ?? 0),
      layer_color: (s.layer_color as RgbaColor) ?? defaultColor,
      flipped_h: Boolean(s.flipped_h),
      flipped_v: Boolean(s.flipped_v),
      states,
    };
  });

  const maxNodeStates = nodes.reduce((m, n) => Math.max(m, n.states.length), 1);

  return {
    id: `remix-${Date.now()}`,
    name: fileName.replace(/\.(pngremix|pngRemix)$/i, ''),
    version,
    stateCount: Math.max(globalStates.length || 1, maxNodeStates),
    activeStateIndex: 0,
    nodes,
    images,
    overrides: {},
  };
}
