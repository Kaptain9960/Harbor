import React, { useEffect, useRef, useState } from 'react';
import { Download, Mic, Pause, Play, Send, Square, Trash2 } from 'lucide-react';
import { formatDuration } from '../lib/api.ts';

export function VoiceRecorder({
  onSend,
  onCancel,
}: {
  onSend: (blob: Blob, durationSec: number, waveform: number[]) => Promise<void>;
  onCancel: () => void;
}) {
  const [state, setState] = useState<'recording' | 'paused' | 'preview'>('recording');
  const [duration, setDuration] = useState(0);
  const [bars, setBars] = useState<number[]>([]);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const blobRef = useRef<Blob | null>(null);
  const timerRef = useRef<number | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const barsRef = useRef<number[]>([]);

  const cleanupStreams = () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    audioCtxRef.current?.close().catch(() => {});
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;

        const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : MediaRecorder.isTypeSupported('audio/webm')
            ? 'audio/webm'
            : '';
        const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
        recorderRef.current = recorder;
        chunksRef.current = [];

        const audioCtx = new AudioContext();
        audioCtxRef.current = audioCtx;
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 64;
        source.connect(analyser);
        analyserRef.current = analyser;
        const freq = new Uint8Array(analyser.frequencyBinCount);

        let tick = 0;
        const sample = () => {
          if (recorderRef.current?.state === 'recording') {
            tick += 1;
            if (tick % 4 === 0) {
              analyser.getByteFrequencyData(freq);
              const avg = freq.reduce((a, b) => a + b, 0) / Math.max(1, freq.length);
              const level = Math.max(12, Math.min(100, Math.round((avg / 140) * 100)));
              const next = [...barsRef.current.slice(-39), level];
              barsRef.current = next;
              setBars(next);
            }
          }
          rafRef.current = requestAnimationFrame(sample);
        };
        rafRef.current = requestAnimationFrame(sample);

        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) chunksRef.current.push(e.data);
        };
        recorder.onstop = () => {
          const type = recorder.mimeType || 'audio/webm';
          const blob = new Blob(chunksRef.current, { type });
          blobRef.current = blob;
          setPreviewUrl(URL.createObjectURL(blob));
          setState('preview');
          cleanupStreams();
        };

        recorder.start(250);
        timerRef.current = window.setInterval(() => {
          if (recorderRef.current?.state === 'recording') {
            setDuration((d) => d + 1);
          }
        }, 1000);
      } catch {
        setError('Microphone permission is required to record voice notes.');
      }
    })();

    return () => {
      active = false;
      cleanupStreams();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, []);

  const togglePause = () => {
    const rec = recorderRef.current;
    if (!rec) return;
    if (rec.state === 'recording') {
      rec.pause();
      setState('paused');
    } else if (rec.state === 'paused') {
      rec.resume();
      setState('recording');
    }
  };

  const stopRecording = () => {
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    }
  };

  const handleSend = async () => {
    if (!blobRef.current) return;
    setSending(true);
    try {
      const normalized = barsRef.current.length ? barsRef.current : Array(24).fill(35);
      await onSend(blobRef.current, Math.max(1, duration), normalized);
    } finally {
      setSending(false);
    }
  };

  if (error) {
    return (
      <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
        <span>{error}</span>
        <button type="button" onClick={onCancel} className="underline shrink-0">
          Dismiss
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2.5 w-full px-3 py-2 rounded-xl bg-violet-50/70 dark:bg-violet-950/30 border border-violet-200/70 dark:border-violet-900">
      <button
        type="button"
        onClick={() => {
          cleanupStreams();
          onCancel();
        }}
        aria-label="Discard recording"
        className="w-8 h-8 rounded-lg flex items-center justify-center text-red-600 hover:bg-red-100 dark:hover:bg-red-950/50 transition-colors shrink-0"
      >
        <Trash2 className="w-4 h-4" />
      </button>

      {state !== 'preview' ? (
        <>
          <div className="flex items-center gap-2 shrink-0">
            <Mic className={`w-4 h-4 ${state === 'recording' ? 'text-red-600 animate-pulse' : 'text-slate-400'}`} />
            <span className="font-mono text-xs tabular-nums font-medium text-slate-800 dark:text-slate-200 w-10">
              {formatDuration(duration)}
            </span>
          </div>
          <div className="flex-1 flex items-center gap-[2px] h-7 overflow-hidden">
            {bars.map((val, idx) => (
              <span
                key={idx}
                className="flex-1 min-w-[2px] max-w-[4px] rounded-full bg-violet-600 dark:bg-violet-400 transition-all"
                style={{ height: `${Math.max(15, val)}%` }}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={togglePause}
            aria-label={state === 'recording' ? 'Pause recording' : 'Resume recording'}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 shrink-0"
          >
            {state === 'recording' ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={stopRecording}
            aria-label="Stop and preview"
            className="w-8 h-8 rounded-lg flex items-center justify-center bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shrink-0"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
          </button>
        </>
      ) : (
        <>
          <audio src={previewUrl || ''} controls className="flex-1 h-8 max-w-full" />
          <span className="font-mono text-xs tabular-nums text-slate-500 shrink-0">{formatDuration(duration)}</span>
          <button
            type="button"
            disabled={sending}
            onClick={handleSend}
            className="h-8 px-3 rounded-lg bg-violet-700 hover:bg-violet-800 text-white text-xs font-medium flex items-center gap-1.5 shrink-0 disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            {sending ? 'Sending...' : 'Send'}
          </button>
        </>
      )}
    </div>
  );
}

export function VoiceMessagePlayer({
  url,
  durationSeconds,
  waveform,
  fileName,
}: {
  url: string;
  durationSeconds?: number | null;
  waveform?: number[] | null;
  fileName: string;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [speed, setSpeed] = useState<number>(1);
  const [totalDur, setTotalDur] = useState<number>(durationSeconds || 0);

  const bars = waveform && waveform.length ? waveform.slice(0, 32) : [25, 45, 70, 55, 85, 60, 35, 65, 90, 50, 40, 75, 60, 30, 55, 80, 45, 35, 65, 50, 40, 60, 30, 25];

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
    } else {
      el.play().catch(() => {});
    }
  };

  const cycleSpeed = () => {
    const next = speed === 1 ? 1.5 : speed === 1.5 ? 2 : 1;
    setSpeed(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  };

  return (
    <div className="flex items-center gap-2.5 min-w-[220px] max-w-[300px] py-1">
      <audio
        ref={audioRef}
        src={url}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setProgress(0);
          setCurrentTime(0);
        }}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setTotalDur(d);
        }}
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          setCurrentTime(el.currentTime);
          setProgress(el.duration > 0 ? el.currentTime / el.duration : 0);
        }}
      />
      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? 'Pause voice note' : 'Play voice note'}
        className="w-8 h-8 rounded-full bg-violet-700 text-white flex items-center justify-center shrink-0 hover:bg-violet-800 transition-colors"
      >
        {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
      </button>
      <div className="flex-1 min-w-0">
        <div
          className="flex items-center gap-[2px] h-6 cursor-pointer"
          onClick={(e) => {
            const el = audioRef.current;
            if (!el || !el.duration) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            el.currentTime = ratio * el.duration;
          }}
        >
          {bars.map((val, idx) => {
            const filled = idx / bars.length <= progress;
            return (
              <span
                key={idx}
                className={`flex-1 min-w-[2px] rounded-full transition-colors ${
                  filled ? 'bg-violet-600 dark:bg-violet-400' : 'bg-slate-300 dark:bg-slate-600'
                }`}
                style={{ height: `${Math.max(18, val)}%` }}
              />
            );
          })}
        </div>
        <div className="flex items-center justify-between text-[10px] font-mono tabular-nums opacity-75 mt-0.5">
          <span>{playing ? formatDuration(currentTime) : formatDuration(totalDur)}</span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={cycleSpeed} className="font-semibold hover:underline">
              {speed}x
            </button>
            <a
              href={`${url}?download=1`}
              download={fileName}
              aria-label="Download audio"
              className="hover:opacity-100"
            >
              <Download className="w-3 h-3" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
