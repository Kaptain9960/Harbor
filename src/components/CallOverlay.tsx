import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  MonitorUp,
  Phone,
  PhoneOff,
  SwitchCamera,
  Video,
  VideoOff,
  Wifi,
} from 'lucide-react';
import { apiFetch, formatDuration } from '../lib/api.ts';
import { harborSocket } from '../lib/ws.ts';
import type { ActiveCallSession } from '../types/app.ts';
import { Avatar } from './ui/Primitives.tsx';

export function CallOverlay({
  session,
  onClose,
}: {
  session: ActiveCallSession;
  onClose: () => void;
}) {
  const [status, setStatus] = useState<'ringing' | 'connecting' | 'connected' | 'ended'>(
    session.direction === 'incoming' ? 'ringing' : 'connecting',
  );
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(session.callType === 'video');
  const [screenSharing, setScreenSharing] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [fullscreen, setFullscreen] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [quality, setQuality] = useState<'Good' | 'Fair' | 'Checking'>('Checking');
  const [error, setError] = useState('');

  const containerRef = useRef<HTMLDivElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);

  const stopMedia = () => {
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    pcRef.current?.close();
    pcRef.current = null;
  };

  const buildPeerConnection = async () => {
    const rtcCfg = await apiFetch<{ iceServers: RTCIceServer[] }>('/api/rtc/config').catch(() => ({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    }));

    const pc = new RTCPeerConnection({ iceServers: rtcCfg.iceServers });
    pcRef.current = pc;

    pc.onicecandidate = (evt) => {
      if (evt.candidate) {
        harborSocket.send('rtc:ice', {
          callId: session.callId,
          targetUserId: session.remoteUser.id,
          candidate: evt.candidate.toJSON(),
        });
      }
    };

    pc.ontrack = (evt) => {
      if (remoteVideoRef.current && evt.streams[0]) {
        remoteVideoRef.current.srcObject = evt.streams[0];
      }
      setStatus('connected');
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        setStatus('connected');
        setQuality('Good');
      } else if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
        setQuality('Fair');
      }
    };

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: session.callType === 'video' ? { facingMode } : false,
      });
      localStreamRef.current = stream;
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;
      stream.getTracks().forEach((t) => pc.addTrack(t, stream));
    } catch {
      setError('Could not access microphone or camera. Check browser permissions.');
    }

    return pc;
  };

  const endCall = async (reason: 'ended' | 'rejected' = 'ended') => {
    harborSocket.send(reason === 'rejected' ? 'call:reject' : 'call:end', {
      callId: session.callId,
      targetUserId: session.remoteUser.id,
    });
    await apiFetch(`/api/calls/${session.callId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: reason }),
    }).catch(() => {});
    stopMedia();
    setStatus('ended');
    onClose();
  };

  const acceptIncoming = async () => {
    setStatus('connecting');
    harborSocket.send('call:accept', {
      callId: session.callId,
      targetUserId: session.remoteUser.id,
    });
    await apiFetch(`/api/calls/${session.callId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'active' }),
    }).catch(() => {});
  };

  useEffect(() => {
    const offAccept = harborSocket.on('call:accept', async (raw) => {
      const data = raw as { callId?: number };
      if (data.callId !== session.callId) return;
      const pc = pcRef.current ?? (await buildPeerConnection());
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      harborSocket.send('rtc:offer', {
        callId: session.callId,
        targetUserId: session.remoteUser.id,
        sdp: offer,
      });
      setStatus('connecting');
    });

    const offOffer = harborSocket.on('rtc:offer', async (raw) => {
      const data = raw as { callId?: number; sdp?: RTCSessionDescriptionInit };
      if (data.callId !== session.callId || !data.sdp) return;
      const pc = pcRef.current ?? (await buildPeerConnection());
      await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
      for (const c of pendingIceRef.current) {
        await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
      }
      pendingIceRef.current = [];
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      harborSocket.send('rtc:answer', {
        callId: session.callId,
        targetUserId: session.remoteUser.id,
        sdp: answer,
      });
      setStatus('connected');
    });

    const offAnswer = harborSocket.on('rtc:answer', async (raw) => {
      const data = raw as { callId?: number; sdp?: RTCSessionDescriptionInit };
      if (data.callId !== session.callId || !data.sdp || !pcRef.current) return;
      await pcRef.current.setRemoteDescription(new RTCSessionDescription(data.sdp));
      for (const c of pendingIceRef.current) {
        await pcRef.current.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
      }
      pendingIceRef.current = [];
      setStatus('connected');
    });

    const offIce = harborSocket.on('rtc:ice', async (raw) => {
      const data = raw as { callId?: number; candidate?: RTCIceCandidateInit };
      if (data.callId !== session.callId || !data.candidate) return;
      if (pcRef.current && pcRef.current.remoteDescription) {
        await pcRef.current.addIceCandidate(new RTCIceCandidate(data.candidate)).catch(() => {});
      } else {
        pendingIceRef.current.push(data.candidate);
      }
    });

    const offEnd = harborSocket.on('call:end', (raw) => {
      const data = raw as { callId?: number };
      if (data.callId !== session.callId) return;
      stopMedia();
      onClose();
    });

    const offReject = harborSocket.on('call:reject', (raw) => {
      const data = raw as { callId?: number };
      if (data.callId !== session.callId) return;
      stopMedia();
      onClose();
    });

    if (session.direction === 'outgoing') {
      buildPeerConnection();
    }

    return () => {
      offAccept();
      offOffer();
      offAnswer();
      offIce();
      offEnd();
      offReject();
      stopMedia();
    };
  }, [session.callId]);

  useEffect(() => {
    if (status !== 'connected') return;
    const t = window.setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => window.clearInterval(t);
  }, [status]);

  const toggleMic = () => {
    const tracks = localStreamRef.current?.getAudioTracks() ?? [];
    tracks.forEach((t) => (t.enabled = !micOn));
    setMicOn((v) => !v);
  };

  const toggleCam = () => {
    const tracks = localStreamRef.current?.getVideoTracks() ?? [];
    tracks.forEach((t) => (t.enabled = !camOn));
    setCamOn((v) => !v);
  };

  const flipCamera = async () => {
    const next = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(next);
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: next }, audio: true });
      const newVideoTrack = newStream.getVideoTracks()[0];
      const sender = pcRef.current?.getSenders().find((s) => s.track?.kind === 'video');
      if (sender && newVideoTrack) await sender.replaceTrack(newVideoTrack);
      localStreamRef.current?.getVideoTracks().forEach((t) => t.stop());
      localStreamRef.current = newStream;
      if (localVideoRef.current) localVideoRef.current.srcObject = newStream;
    } catch {
      setError('Camera switch is not available on this device.');
    }
  };

  const toggleScreenShare = async () => {
    if (screenSharing) {
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      const camTrack = localStreamRef.current?.getVideoTracks()[0];
      const sender = pcRef.current?.getSenders().find((s) => s.track?.kind === 'video');
      if (sender && camTrack) await sender.replaceTrack(camTrack);
      setScreenSharing(false);
      return;
    }
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: true });
      screenStreamRef.current = display;
      const track = display.getVideoTracks()[0];
      const sender = pcRef.current?.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) await sender.replaceTrack(track);
      track.onended = () => setScreenSharing(false);
      setScreenSharing(true);
    } catch {
      setError('Screen sharing was cancelled or is unsupported.');
    }
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement && containerRef.current) {
      containerRef.current.requestFullscreen?.().catch(() => {});
      setFullscreen(true);
    } else {
      document.exitFullscreen?.().catch(() => {});
      setFullscreen(false);
    }
  };

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-50 bg-slate-950/95 text-white flex flex-col items-center justify-between p-6"
      role="dialog"
      aria-label={`${session.callType} call with ${session.remoteUser.fullName}`}
    >
      {/* Header */}
      <div className="w-full max-w-4xl flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Avatar name={session.remoteUser.fullName} src={session.remoteUser.avatarUrl} size="sm" />
          <div>
            <div className="font-semibold text-sm">{session.remoteUser.fullName}</div>
            <div className="text-xs text-slate-400 flex items-center gap-2 font-mono tabular-nums">
              <span>
                {status === 'ringing'
                  ? `Incoming ${session.callType} call`
                  : status === 'connecting'
                    ? 'Calling...'
                    : formatDuration(elapsed)}
              </span>
              {status === 'connected' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Wifi className="w-3 h-3 text-emerald-400" />
                    {quality}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={toggleFullscreen}
          aria-label="Toggle fullscreen"
          className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center"
        >
          {fullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
      </div>

      {/* Main media stage */}
      <div className="relative flex-1 w-full max-w-4xl my-6 rounded-2xl overflow-hidden bg-slate-900 border border-white/10 flex items-center justify-center">
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          className={`w-full h-full object-cover ${session.callType === 'video' ? 'block' : 'hidden'}`}
        />
        {(session.callType === 'audio' || status !== 'connected') && (
          <div className="flex flex-col items-center gap-4">
            <Avatar name={session.remoteUser.fullName} src={session.remoteUser.avatarUrl} size="xl" />
            <div className="text-center">
              <p className="font-display text-xl font-semibold">{session.remoteUser.fullName}</p>
              <p className="text-sm text-slate-400 mt-1">
                {status === 'ringing'
                  ? 'Tap accept to join'
                  : status === 'connecting'
                    ? 'Waiting for answer...'
                    : 'Voice call active'}
              </p>
            </div>
          </div>
        )}
        {session.callType === 'video' && (
          <video
            ref={localVideoRef}
            autoPlay
            playsInline
            muted
            className="absolute bottom-4 right-4 w-36 sm:w-44 aspect-video object-cover rounded-xl border border-white/20 bg-slate-800 shadow-xl"
          />
        )}
        {error && (
          <div className="absolute top-4 left-4 right-4 bg-red-600/90 text-white text-xs px-3 py-2 rounded-lg text-center">
            {error}
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="flex items-center gap-3 flex-wrap justify-center">
        {status === 'ringing' ? (
          <>
            <button
              type="button"
              onClick={() => endCall('rejected')}
              className="h-14 px-6 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center gap-2 font-medium text-sm"
            >
              <PhoneOff className="w-5 h-5" />
              Decline
            </button>
            <button
              type="button"
              onClick={acceptIncoming}
              className="h-14 px-6 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-2 font-medium text-sm"
            >
              {session.callType === 'video' ? <Video className="w-5 h-5" /> : <Phone className="w-5 h-5" />}
              Accept
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={toggleMic}
              aria-label={micOn ? 'Mute microphone' : 'Unmute microphone'}
              className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors ${
                micOn ? 'bg-white/15 hover:bg-white/25' : 'bg-red-600'
              }`}
            >
              {micOn ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
            </button>
            {session.callType === 'video' && (
              <>
                <button
                  type="button"
                  onClick={toggleCam}
                  aria-label={camOn ? 'Turn off camera' : 'Turn on camera'}
                  className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors ${
                    camOn ? 'bg-white/15 hover:bg-white/25' : 'bg-red-600'
                  }`}
                >
                  {camOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
                </button>
                <button
                  type="button"
                  onClick={flipCamera}
                  aria-label="Switch camera"
                  className="w-12 h-12 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center"
                >
                  <SwitchCamera className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={toggleScreenShare}
                  aria-label="Share screen"
                  className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors ${
                    screenSharing ? 'bg-violet-600' : 'bg-white/15 hover:bg-white/25'
                  }`}
                >
                  <MonitorUp className="w-5 h-5" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => endCall('ended')}
              aria-label="End call"
              className="h-12 px-6 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center gap-2 text-sm font-medium"
            >
              <PhoneOff className="w-5 h-5" />
              End
            </button>
          </>
        )}
      </div>
    </div>
  );
}
