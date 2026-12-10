import { useCallback, useEffect, useRef, useState } from 'react';
import type { MicSettings } from '../types/pngtuber';

export interface MicDevice {
  deviceId: string;
  label: string;
}

export function useMicrophone(settings: MicSettings, onUpdateThreshold?: (threshold: number) => void) {
  const [level, setLevel] = useState(0);
  const [mouthOpen, setMouthOpen] = useState(0);
  const [isTalking, setIsTalking] = useState(false);
  const [devices, setDevices] = useState<MicDevice[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [calibrating, setCalibrating] = useState(false);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const smoothLevelRef = useRef(0);
  const levelRef = useRef(0);
  const settingsRef = useRef(settings);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const inputs = list
        .filter((d) => d.kind === 'audioinput')
        .map((d, i) => ({
          deviceId: d.deviceId,
          label: d.label || `Micrófono ${i + 1}`,
        }));
      setDevices(inputs);
    } catch {
      // Ignore device enumeration failure before permission
    }
  }, []);

  const stopMic = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
    smoothLevelRef.current = 0;
    levelRef.current = 0;
    setLevel(0);
  }, []);

  useEffect(() => {
    if (!settings.enabled) {
      stopMic();
      return;
    }

    let cancelled = false;

    const startMic = async () => {
      try {
        setError(null);
        const constraints: MediaStreamConstraints = {
          audio: settings.deviceId
            ? { deviceId: { exact: settings.deviceId }, echoCancellation: true, noiseSuppression: true }
            : { echoCancellation: true, noiseSuppression: true },
        };
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        await refreshDevices();

        const ctx = new AudioContext();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        analyser.smoothingTimeConstant = 0.45;
        source.connect(analyser);
        analyserRef.current = analyser;

        const data = new Uint8Array(analyser.frequencyBinCount);

        const tick = () => {
          if (cancelled || !analyserRef.current) return;
          analyserRef.current.getByteTimeDomainData(data);

          let sumSq = 0;
          for (let i = 0; i < data.length; i++) {
            const norm = (data[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const rms = Math.sqrt(sumSq / data.length);
          const { sensitivity, threshold } = settingsRef.current;
          const scaled = Math.min(100, rms * 340 * (sensitivity / 100));

          // Fast attack, smooth release
          const prev = smoothLevelRef.current;
          const next = scaled > prev ? prev * 0.45 + scaled * 0.55 : prev * 0.8 + scaled * 0.2;
          smoothLevelRef.current = next;
          levelRef.current = next;
          setLevel(next);

          const talking = next >= threshold;
          setIsTalking(talking);
          if (talking) {
            const openAmt = Math.min(1, (next - threshold) / Math.max(12, 100 - threshold) * 1.45 + 0.25);
            setMouthOpen(openAmt);
          } else {
            setMouthOpen(0);
          }

          rafRef.current = requestAnimationFrame(tick);
        };

        rafRef.current = requestAnimationFrame(tick);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'No se pudo acceder al micrófono');
        }
      }
    };

    startMic();
    return () => {
      cancelled = true;
      stopMic();
    };
  }, [settings.enabled, settings.deviceId, refreshDevices, stopMic]);

  // Simulated test mouth loop when testMouth is on and mic is off or silent
  useEffect(() => {
    if (!settings.testMouth) {
      if (!settings.enabled) {
        setIsTalking(false);
        setMouthOpen(0);
      }
      return;
    }

    let raf = 0;
    const start = performance.now();
    const loop = (now: number) => {
      const t = (now - start) / 1000;
      const syllable = Math.max(0, Math.sin(t * 9.5) * 0.5 + Math.sin(t * 15.2) * 0.35 + 0.25);
      const talking = syllable > 0.22;
      if (!settingsRef.current.enabled || levelRef.current < settingsRef.current.threshold) {
        setIsTalking(talking);
        setMouthOpen(talking ? Math.min(1, syllable) : 0);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [settings.testMouth, settings.enabled]);

  const autoCalibrate = useCallback(() => {
    if (!settings.enabled || !onUpdateThreshold) return;
    setCalibrating(true);
    const samples: number[] = [];
    const interval = setInterval(() => {
      samples.push(levelRef.current);
    }, 60);

    setTimeout(() => {
      clearInterval(interval);
      const avg = samples.length ? samples.reduce((a, b) => a + b, 0) / samples.length : 8;
      const recommended = Math.min(85, Math.max(8, Math.round(avg + 10)));
      onUpdateThreshold(recommended);
      setCalibrating(false);
    }, 1100);
  }, [settings.enabled, onUpdateThreshold]);

  return {
    level,
    mouthOpen,
    isTalking,
    devices,
    error,
    calibrating,
    autoCalibrate,
    refreshDevices,
  };
}
