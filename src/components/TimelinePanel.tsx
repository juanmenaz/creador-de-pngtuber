import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Download,
  Film,
  Key,
  Pause,
  Play,
  Plus,
  Repeat,
  Video,
} from 'lucide-react';
import type { Live2DMotionClip, Live2DParameter } from '../types/live2d';
import { exportLive2DMotion3Json } from '../utils/live2dExporters';

interface TimelinePanelProps {
  clips: Live2DMotionClip[];
  activeClipId: string;
  onSelectClip: (id: string) => void;
  onUpdateClips: (next: Live2DMotionClip[]) => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  currentTime: number;
  onSeek: (time: number) => void;
  parameters: Live2DParameter[];
  onRecordWebM: (durationSec: number) => void;
  recordingWebM: boolean;
}

export const TimelinePanel: React.FC<TimelinePanelProps> = ({
  clips,
  activeClipId,
  onSelectClip,
  onUpdateClips,
  isPlaying,
  onTogglePlay,
  currentTime,
  onSeek,
  parameters,
  onRecordWebM,
  recordingWebM,
}) => {
  const [expanded, setExpanded] = useState(false);
  const activeClip = clips.find((c) => c.id === activeClipId) ?? clips[0];

  const handleRecordKeyframeAtPlayhead = () => {
    if (!activeClip) return;
    const t = Number(currentTime.toFixed(2));
    const nextTracks = { ...activeClip.tracks };

    for (const p of parameters) {
      // Record parameters that differ from default or already have a track
      if (Math.abs(p.value - p.defaultValue) > 0.01 || nextTracks[p.id]) {
        const list = [...(nextTracks[p.id] ?? [])];
        const existingIdx = list.findIndex((pt) => Math.abs(pt.time - t) < 0.04);
        if (existingIdx >= 0) {
          list[existingIdx] = { time: t, value: Number(p.value.toFixed(3)) };
        } else {
          list.push({ time: t, value: Number(p.value.toFixed(3)) });
          list.sort((a, b) => a.time - b.time);
        }
        nextTracks[p.id] = list;
      }
    }

    onUpdateClips(
      clips.map((c) => (c.id === activeClip.id ? { ...c, tracks: nextTracks } : c))
    );
  };

  const handleNewClip = () => {
    const id = `clip-${Date.now()}`;
    const created: Live2DMotionClip = {
      id,
      name: `Animación ${clips.length + 1}`,
      duration: 3.0,
      fps: 60,
      loop: true,
      tracks: {
        ParamAngleZ: [
          { time: 0, value: 0 },
          { time: 1.5, value: 10 },
          { time: 3.0, value: 0 },
        ],
      },
    };
    onUpdateClips([...clips, created]);
    onSelectClip(id);
  };

  const toggleLoop = () => {
    if (!activeClip) return;
    onUpdateClips(
      clips.map((c) => (c.id === activeClip.id ? { ...c, loop: !c.loop } : c))
    );
  };

  if (!expanded) {
    return (
      <button
        type="button"
        onClick={() => setExpanded(true)}
        className="pointer-events-auto absolute right-4 top-16 z-30 flex items-center gap-2 rounded-xl border border-white/10 bg-zinc-950/80 px-3 py-1.5 text-xs font-semibold text-zinc-200 shadow-xl backdrop-blur-xl hover:border-violet-500/50"
      >
        <Film className="h-4 w-4 text-fuchsia-400" />
        Línea de Tiempo Live2D
        <ChevronUp className="h-3.5 w-3.5 text-zinc-400" />
      </button>
    );
  }

  return (
    <div className="pointer-events-auto absolute bottom-0 left-0 right-0 z-40 border-t border-white/15 bg-zinc-950/95 p-3 shadow-2xl backdrop-blur-2xl">
      {/* Header Toolbar */}
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onTogglePlay}
            className={`flex h-8 w-8 items-center justify-center rounded-xl transition ${
              isPlaying ? 'bg-amber-400 text-zinc-950' : 'bg-violet-600 text-white'
            }`}
            title={isPlaying ? 'Pausar' : 'Reproducir animación'}
          >
            {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>

          <select
            value={activeClip?.id ?? ''}
            onChange={(e) => onSelectClip(e.target.value)}
            className="rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-white outline-none"
          >
            {clips.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.duration}s)
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleNewClip}
            className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/15"
          >
            <Plus className="h-3.5 w-3.5" />
            Nuevo Clip
          </button>

          <button
            type="button"
            onClick={toggleLoop}
            className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs transition ${
              activeClip?.loop
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'bg-white/5 text-zinc-400'
            }`}
          >
            <Repeat className="h-3.5 w-3.5" />
            Loop
          </button>

          <button
            type="button"
            onClick={handleRecordKeyframeAtPlayhead}
            className="flex items-center gap-1.5 rounded-lg bg-rose-500/20 px-2.5 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/30"
          >
            <Key className="h-3.5 w-3.5 text-rose-400" />
            Insertar Keyframe ({currentTime.toFixed(2)}s)
          </button>
        </div>

        <div className="flex items-center gap-2">
          {activeClip && (
            <>
              <button
                type="button"
                onClick={() => exportLive2DMotion3Json(activeClip)}
                className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800"
              >
                <Download className="h-3.5 w-3.5 text-violet-400" />
                .motion3.json
              </button>
              <button
                type="button"
                disabled={recordingWebM}
                onClick={() => onRecordWebM(activeClip.duration)}
                className="flex items-center gap-1.5 rounded-lg bg-fuchsia-600/25 px-2.5 py-1.5 text-xs font-medium text-fuchsia-200 hover:bg-fuchsia-600/40 disabled:opacity-50"
              >
                <Video className="h-3.5 w-3.5" />
                {recordingWebM ? 'Grabando…' : 'Exportar WebM'}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setExpanded(false)}
            className="rounded-lg bg-white/5 p-1.5 text-zinc-400 hover:text-white"
            title="Minimizar línea de tiempo"
          >
            <ChevronDown className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Scrubber */}
      {activeClip && (
        <div className="space-y-2">
          <div className="flex items-center gap-3">
            <span className="w-28 font-mono text-[11px] text-zinc-400">
              {currentTime.toFixed(2)}s / {activeClip.duration.toFixed(2)}s
            </span>
            <input
              type="range"
              min={0}
              max={activeClip.duration}
              step={0.02}
              value={Math.min(activeClip.duration, currentTime)}
              onChange={(e) => onSeek(Number(e.target.value))}
              className="flex-1 accent-fuchsia-500"
            />
          </div>

          {/* Keyframe Tracks Preview */}
          <div className="max-h-28 space-y-1 overflow-y-auto rounded-xl border border-white/5 bg-zinc-900/70 p-2">
            {Object.entries(activeClip.tracks).map(([paramId, pts]) => {
              const pName = parameters.find((p) => p.id === paramId)?.name ?? paramId;
              return (
                <div key={paramId} className="flex items-center gap-3 text-[11px]">
                  <span className="w-28 truncate text-zinc-300">{pName}</span>
                  <div className="relative h-4 flex-1 rounded bg-zinc-950">
                    {pts.map((pt, i) => {
                      const pct = Math.min(100, Math.max(0, (pt.time / activeClip.duration) * 100));
                      return (
                        <button
                          key={i}
                          type="button"
                          onClick={() => onSeek(pt.time)}
                          style={{ left: `${pct}%` }}
                          title={`${pt.time}s: ${pt.value}`}
                          className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 h-2.5 w-2.5 rotate-45 bg-cyan-400 hover:bg-rose-400"
                        />
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
