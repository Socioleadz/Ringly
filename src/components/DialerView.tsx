import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Phone,
  PhoneOff,
  Mic,
  MicOff,
  Delete,
  SkipForward,
  ShieldAlert,
  FileText,
  Pause,
  Play,
  Square,
  PhoneIncoming,
  Clock,
  Check,
  X,
  Search,
  Grid3x3,
  PauseCircle,
  Edit3,
  Save,
  Volume2,
  User as UserIcon,
  CircleDot,
  Layers,
} from 'lucide-react';
import { toast } from 'sonner';
import { useCalls } from '../hooks/useCalls';
import { useScripts } from '../hooks/useScripts';
import { useContacts } from '../hooks/useContacts';
import { formatDuration, formatLocalTime, OUTCOME_LABELS, playDtmfTone } from '../lib/dtmf';
import { BootstrapPayload, CallOutcome, CallRecord, Contact } from '../lib/types';
import { AudioPlayerModal, RecordingGrant, UserAvatar } from './AudioPlayerModal';
import { DateTimePicker } from './DateTimePicker';
import { LiveWaveform } from './LiveWaveform';

interface DialerViewProps {
  data: BootstrapPayload;
  selectedContact: Contact | null;
  onSelectContact: (contact: Contact | null) => void;
  onRefresh: () => void;
  onOpenScripts: () => void;
  onCallActiveChange?: (active: boolean) => void;
}

type DialPhase = 'idle' | 'authorizing' | 'reserved' | 'active' | 'outcome';

const KEYPAD_BUTTONS = [
  { key: '1', sub: '' },
  { key: '2', sub: 'ABC' },
  { key: '3', sub: 'DEF' },
  { key: '4', sub: 'GHI' },
  { key: '5', sub: 'JKL' },
  { key: '6', sub: 'MNO' },
  { key: '7', sub: 'PQRS' },
  { key: '8', sub: 'TUV' },
  { key: '9', sub: 'WXYZ' },
  { key: '*', sub: '' },
  { key: '0', sub: '+' },
  { key: '#', sub: '' },
];

const OUTCOMES: CallOutcome[] = [
  'meeting_booked',
  'callback',
  'talked_no_booking',
  'gatekeeper',
  'voicemail',
  'no_answer',
  'not_interested',
  'no_fit',
  'wrong_number',
  'asked_not_to_call',
];

function pickSupportedAudioMime(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/mp4',
  ];
  for (const m of candidates) {
    if (MediaRecorder.isTypeSupported(m)) return m;
  }
  return '';
}

export const DialerView: React.FC<DialerViewProps> = ({
  data,
  selectedContact,
  onSelectContact,
  onRefresh,
  onOpenScripts,
  onCallActiveChange,
}) => {
  const {
    authorizeCall,
    initiateCall,
    completeCall,
    cancelReservation,
    simulateIncoming,
    controlRecording,
    uploadRecordingSegment,
    requestRecordingAccess,
  } = useCalls();
  const { updateScript } = useScripts();
  const { updateContact } = useContacts();
  const userTz = data.user.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const availableCallerIds = data.callerIds;
  const [selectedCallerIdId, setSelectedCallerIdId] = useState<string>(
    data.user.defaultCallerIdId || availableCallerIds[0]?.id || ''
  );
  const [dialInput, setDialInput] = useState<string>(selectedContact?.phoneE164 || '');
  const [queueTab, setQueueTab] = useState<'queue' | 'recents' | 'lines'>('queue');
  const [queueSearch, setQueueSearch] = useState('');
  const [rightTab, setRightTab] = useState<'script' | 'contact' | 'history'>('script');

  const [runActive, setRunActive] = useState(false);
  const [runIndex, setRunIndex] = useState(0);

  const [phase, setPhase] = useState<DialPhase>('idle');
  const [muted, setMuted] = useState(false);
  const [onHold, setOnHold] = useState(false);
  const [inCallKeypad, setInCallKeypad] = useState(false);
  const [inCallScriptOpen, setInCallScriptOpen] = useState(false);
  const [callSeconds, setCallSeconds] = useState(0);
  const [authError, setAuthError] = useState<string | null>(null);
  const [recentWarning, setRecentWarning] = useState<string | null>(null);
  const [reservationId, setReservationId] = useState<string | null>(null);
  const [reservationExpiresAt, setReservationExpiresAt] = useState<string | null>(null);
  const [heldUsd, setHeldUsd] = useState<number>(0);
  const [recordingPolicy, setRecordingPolicy] = useState<{
    enabled: boolean;
    method: string;
    jurisdiction: string;
    version: number;
    announcementText: string;
  } | null>(null);
  const [activeCall, setActiveCall] = useState<CallRecord | null>(null);
  const [notes, setNotes] = useState('');
  const [callbackDate, setCallbackDate] = useState('');
  const [micState, setMicState] = useState<'unknown' | 'granted' | 'denied'>('unknown');
  const [micError, setMicError] = useState<string | null>(null);
  const [simulateLostResp, setSimulateLostResp] = useState(false);

  // Live microphone & multi-segment MediaRecorder state
  const [liveStream, setLiveStream] = useState<MediaStream | null>(null);
  const liveStreamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const segStartRef = useRef<string | null>(null);
  const segStartMsRef = useRef<number>(0);
  const activeCallRef = useRef<CallRecord | null>(null);
  const [savedSegmentsCount, setSavedSegmentsCount] = useState(0);
  const [uploadingSegment, setUploadingSegment] = useState(false);

  // Personal Script picker & quick inline edit
  const [selectedScriptId, setSelectedScriptId] = useState<string>(data.scripts[0]?.id || '');
  const [editingScript, setEditingScript] = useState(false);
  const [scriptDraftOpening, setScriptDraftOpening] = useState('');
  const [scriptDraftClosing, setScriptDraftClosing] = useState('');

  // Shared note composer
  const [sharedNoteInput, setSharedNoteInput] = useState('');

  // Recording player modal
  const [playbackGrant, setPlaybackGrant] = useState<RecordingGrant | null>(null);

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  useEffect(() => {
    onCallActiveChange?.(phase === 'active');
    return () => {
      onCallActiveChange?.(false);
    };
  }, [phase, onCallActiveChange]);

  const activeCallerId = availableCallerIds.find((c) => c.id === selectedCallerIdId) || availableCallerIds[0];
  const activeCapability = data.capabilities.find((c) => c.providerId === activeCallerId?.providerId);

  const matchedContact = useMemo(() => {
    if (selectedContact && selectedContact.phoneE164 === dialInput) return selectedContact;
    if (!dialInput.trim()) return null;
    const digits = dialInput.replace(/\D/g, '');
    if (digits.length < 7) return null;
    return data.contacts.find((c) => c.phoneE164.replace(/\D/g, '').endsWith(digits.slice(-10))) || null;
  }, [data.contacts, dialInput, selectedContact]);

  const activeScript = useMemo(() => {
    return (
      data.scripts.find((s) => s.id === selectedScriptId) ||
      data.scripts.find((s) => s.categoryId && matchedContact?.categoryId === s.categoryId) ||
      data.scripts[0] ||
      null
    );
  }, [data.scripts, matchedContact?.categoryId, selectedScriptId]);

  useEffect(() => {
    if (activeScript && !data.scripts.some((s) => s.id === selectedScriptId)) {
      setSelectedScriptId(activeScript.id);
    }
  }, [activeScript, data.scripts, selectedScriptId]);

  useEffect(() => {
    if (selectedContact && phase === 'idle') {
      setDialInput(selectedContact.phoneE164);
      setAuthError(null);
    }
  }, [selectedContact, phase]);

  useEffect(() => {
    if (phase !== 'active') return;
    const t = setInterval(() => setCallSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [phase]);

  // Helper: upload a captured MediaRecorder Blob segment directly to backend independently of Log Outcome
  const uploadSegmentBlob = useCallback(
    async (callId: string, blob: Blob, durationSec: number, startedAt: string, finalize: boolean) => {
      if (!blob || blob.size < 16) return;
      setUploadingSegment(true);
      try {
        const mimeType = (blob.type || 'audio/webm').split(';')[0];
        const json = await uploadRecordingSegment(callId, blob, {
          durationSeconds: Math.max(1, Math.round(durationSec)),
          startedAt,
          endedAt: new Date().toISOString(),
          mimeType,
          finalize,
        });
        setSavedSegmentsCount((c) => c + 1);
        if (json.recording) {
          setActiveCall((prev) => (prev && prev.id === callId ? { ...prev, recording: json.recording! } : prev));
        }
      } catch {
        // Keep silent retry safety
      } finally {
        setUploadingSegment(false);
      }
    },
    [uploadRecordingSegment]
  );

  // Stop & flush active MediaRecorder segment and wait for upload
  const flushCurrentSegment = useCallback(
    async (finalize: boolean): Promise<void> => {
      const rec = recorderRef.current;
      const call = activeCallRef.current;
      if (!rec || rec.state === 'inactive') return;
      const startedAt = segStartRef.current || new Date().toISOString();
      const elapsedSec = Math.max(1, Math.round((Date.now() - segStartMsRef.current) / 1000));
      const mimeType = rec.mimeType || 'audio/webm';

      await new Promise<void>((resolve) => {
        rec.onstop = async () => {
          const blob = new Blob(chunksRef.current, { type: mimeType });
          chunksRef.current = [];
          recorderRef.current = null;
          if (call && blob.size >= 16) {
            await uploadSegmentBlob(call.id, blob, elapsedSec, startedAt, finalize);
          }
          resolve();
        };
        try {
          rec.stop();
        } catch {
          recorderRef.current = null;
          resolve();
        }
      });
    },
    [uploadSegmentBlob]
  );

  const acquireMicStream = useCallback(async (): Promise<MediaStream | null> => {
    if (liveStreamRef.current && liveStreamRef.current.active) {
      return liveStreamRef.current;
    }
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setMicState('denied');
        setMicError('Microphone API unavailable in this browser.');
        return null;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          sampleRate: 48000,
        },
      });
      liveStreamRef.current = stream;
      setLiveStream(stream);
      setMicState('granted');
      setMicError(null);
      return stream;
    } catch {
      setMicState('denied');
      setMicError('Microphone permission denied — call controls active');
      return null;
    }
  }, []);

  const releaseMicStream = useCallback(() => {
    if (liveStreamRef.current) {
      liveStreamRef.current.getTracks().forEach((tr) => tr.stop());
      liveStreamRef.current = null;
    }
    setLiveStream(null);
  }, []);

  const startLocalRecorderSegment = useCallback(
    (stream: MediaStream) => {
      if (typeof MediaRecorder === 'undefined') return;
      if (recorderRef.current && recorderRef.current.state === 'recording') return;
      try {
        const mime = pickSupportedAudioMime();
        const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
        chunksRef.current = [];
        segStartRef.current = new Date().toISOString();
        segStartMsRef.current = Date.now();
        rec.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            chunksRef.current.push(ev.data);
          }
        };
        rec.start(1000);
        recorderRef.current = rec;
      } catch {
        // Browser unsupported recorder fallback
      }
    },
    []
  );

  // Sync mute state to actual MediaStream audio track
  useEffect(() => {
    if (liveStreamRef.current) {
      const enabled = !muted && !onHold;
      liveStreamRef.current.getAudioTracks().forEach((tr) => {
        tr.enabled = enabled;
      });
    }
  }, [muted, onHold]);

  // Cleanup mic + flush recording segment if component unmounts unexpectedly
  useEffect(() => {
    const onBeforeUnload = () => {
      if (recorderRef.current && recorderRef.current.state === 'recording' && activeCallRef.current) {
        try {
          recorderRef.current.requestData();
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      void flushCurrentSegment(true).finally(() => releaseMicStream());
    };
  }, [flushCurrentSegment, releaseMicStream]);

  // Daily progress badge inside dialer
  const todaysCalls = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return data.calls.filter((c) => c.userId === data.user.id && new Date(c.startedAt).getTime() >= start.getTime()).length;
  }, [data.calls, data.user.id]);
  const myGoal = data.targets.find((t) => t.scope === 'user' && t.userId === data.user.id)?.callTarget ?? data.user.dailyTarget ?? 30;

  const filteredQueue = useMemo(() => {
    const q = queueSearch.toLowerCase();
    if (!q) return data.contacts;
    return data.contacts.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.company.toLowerCase().includes(q) ||
        c.phoneE164.includes(q)
    );
  }, [data.contacts, queueSearch]);

  const viewerPastCalls = useMemo(() => {
    const phone = matchedContact?.phoneE164 || dialInput;
    if (!phone) return [];
    return data.calls.filter((c) => c.destinationE164 === phone).slice(0, 6);
  }, [data.calls, dialInput, matchedContact?.phoneE164]);

  // Keyboard DTMF & shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

      if (/^[0-9*#]$/.test(e.key)) {
        playDtmfTone(e.key);
        if (phase === 'idle') setDialInput((prev) => prev + e.key);
      } else if (e.key === 'Backspace' && phase === 'idle') {
        setDialInput((prev) => prev.slice(0, -1));
      } else if (e.key === 'Escape' && phase === 'active' && inCallScriptOpen) {
        setInCallScriptOpen(false);
      } else if (e.key === 'Escape' && runActive && phase === 'idle') {
        setRunActive(false);
        toast.info('Calling run stopped.');
      } else if ((e.key === 's' || e.key === 'S') && runActive && phase === 'idle') {
        handleSkip();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const checkMicrophone = async () => {
    const stream = await acquireMicStream();
    if (stream) {
      toast.success('Microphone ready with noise suppression & echo cancellation.');
      releaseMicStream();
    } else {
      toast.error('Microphone permission denied or unavailable.');
    }
  };

  const handleAuthorize = async () => {
    if (!activeCallerId) {
      setAuthError('No caller ID available. Ask your Admin to assign a line.');
      return;
    }
    if (!dialInput.trim()) {
      setAuthError('Enter a destination phone number or select a contact from the queue.');
      return;
    }
    setAuthError(null);
    setRecentWarning(null);
    setPhase('authorizing');

    try {
      const res = await authorizeCall({
        callerIdId: activeCallerId.id,
        destination: dialInput,
        contactId: matchedContact?.id ?? null,
      });
      setReservationId(res.reservation.id);
      setReservationExpiresAt(res.reservation.expiresAt);
      setHeldUsd(res.reservation.heldAmountUsd);
      setRecordingPolicy(res.recordingPolicy);
      if (res.recentlyContactedWarning && res.recentlyContactedAt) {
        setRecentWarning(`Recently dialed on ${new Date(res.recentlyContactedAt).toLocaleString()}.`);
      }
      setPhase('reserved');
      onRefresh();
    } catch (err) {
      setPhase('idle');
      const msg = err instanceof Error ? err.message : 'Outbound call blocked by policy.';
      setAuthError(msg);
      toast.error(msg);
    }
  };

  const handleInitiate = async (consentDecision: 'granted' | 'refused' | 'pending') => {
    if (!reservationId) return;
    try {
      const res = await initiateCall({
        reservationId,
        recordingRequested: Boolean(recordingPolicy?.enabled && consentDecision !== 'refused'),
        consentDecision,
        dtmfDigit: consentDecision === 'granted' && recordingPolicy?.method === 'dtmf_keypress' ? '1' : consentDecision === 'refused' ? '2' : undefined,
        simulateLostProviderResponse: simulateLostResp,
      });
      setActiveCall(res.call);
      activeCallRef.current = res.call;
      setCallSeconds(0);
      setMuted(false);
      setOnHold(false);
      setInCallKeypad(false);
      setInCallScriptOpen(false);
      setSavedSegmentsCount(0);
      onRefresh();

      if (res.reservation.state === 'uncertain') {
        setPhase('idle');
        setReservationId(null);
        setAuthError('Lost provider response simulated: reservation held in UNCERTAIN state pending Admin release.');
        toast.warning('Reservation held in UNCERTAIN state.');
        return;
      }
      if (res.call.status === 'failed') {
        setPhase('idle');
        setReservationId(null);
        setAuthError('Provider rejected origination. Reservation released.');
        return;
      }

      setPhase('active');
      const stream = await acquireMicStream();
      if (stream && res.call.recording?.status === 'recording') {
        startLocalRecorderSegment(stream);
      }
    } catch (err) {
      setPhase('idle');
      setReservationId(null);
      const msg = err instanceof Error ? err.message : 'Failed to initiate call.';
      setAuthError(msg);
      toast.error(msg);
    }
  };

  const handleCancelReservation = async () => {
    if (!reservationId) return;
    try {
      await cancelReservation(reservationId);
    } catch {
      // ignore if expired
    }
    setReservationId(null);
    setPhase('idle');
    onRefresh();
    toast.info('Reservation released.');
  };

  const handleRecordingAction = async (action: 'start' | 'pause' | 'resume' | 'stop' | 'consent_grant' | 'consent_refuse') => {
    if (!activeCall) return;
    try {
      if (action === 'pause' || action === 'stop' || action === 'consent_refuse') {
        await flushCurrentSegment(action === 'stop');
      }
      const res = await controlRecording(activeCall.id, {
        action,
        dtmfDigit: action === 'consent_grant' ? '1' : action === 'consent_refuse' ? '2' : undefined,
      });
      setActiveCall(res.call);
      if (action === 'start' || action === 'resume' || action === 'consent_grant') {
        const stream = await acquireMicStream();
        if (stream && res.call.recording?.status === 'recording') {
          startLocalRecorderSegment(stream);
        }
      }
      if (action === 'pause') {
        toast.info('Recording paused — audio segment saved.');
      } else if (action === 'resume') {
        toast.success('Recording resumed — new segment started.');
      } else if (action === 'stop') {
        toast.success('Recording stopped & persisted to Call History.');
      } else {
        toast.success(`Recording: ${res.call.recording?.status}`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Recording action failed.');
    }
  };

  const handleEndCall = async () => {
    // Persist any active audio segment BEFORE moving to Log Outcome (works even if user never logs outcome!)
    await flushCurrentSegment(true);
    releaseMicStream();
    setInCallScriptOpen(false);
    setPhase('outcome');
    onRefresh();
  };

  const handleLogOutcome = async (outcome: CallOutcome) => {
    if (!activeCall) return;
    try {
      const res = await completeCall(activeCall.id, {
        outcome,
        privateNotes: notes,
        durationSeconds: callSeconds,
        callbackDueAt: callbackDate || undefined,
      });
      if (res.suppressed) {
        toast.warning('Number added to suppression list immediately.');
      } else if (res.followUp) {
        toast.success(`Logged. Follow-up created: ${res.followUp.title}`);
      } else {
        toast.success('Call outcome saved.');
      }
      setActiveCall(null);
      setReservationId(null);
      setNotes('');
      setCallbackDate('');
      setCallSeconds(0);
      setSavedSegmentsCount(0);
      setPhase('idle');
      onRefresh();

      if (runActive && data.contacts.length > 0) {
        const nextIdx = (runIndex + 1) % data.contacts.length;
        setRunIndex(nextIdx);
        onSelectContact(data.contacts[nextIdx]);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save outcome.');
    }
  };

  const handleSkip = () => {
    if (data.contacts.length === 0) return;
    const nextIdx = (runIndex + 1) % data.contacts.length;
    setRunIndex(nextIdx);
    onSelectContact(data.contacts[nextIdx]);
    setAuthError(null);
  };

  const handleSimulateIncoming = async () => {
    if (!activeCallerId) return;
    const fromNumber = matchedContact?.phoneE164 || '+15125550114';
    try {
      const res = await simulateIncoming({
        from: fromNumber,
        toCallerIdE164: activeCallerId.phoneE164,
        providerId: activeCallerId.providerId,
      });
      toast.info(`Callback routed to ${res.routedUserName}: ${res.routingReason}`);
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Incoming routing test failed.');
    }
  };

  const handlePlayRecording = async (call: CallRecord) => {
    try {
      const res = await requestRecordingAccess(call.id);
      setPlaybackGrant({
        call,
        token: res.signedPlaybackToken,
        streamUrl: res.streamUrl,
        downloadUrl: res.downloadUrl,
        hasRealAudio: res.hasRealAudio,
        segments: res.segments,
        events: res.events,
        note: res.note,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Recording access denied.');
    }
  };

  const handleSaveInlineScript = async () => {
    if (!activeScript) return;
    try {
      await updateScript(activeScript.id, { opening: scriptDraftOpening, closing: scriptDraftClosing });
      setEditingScript(false);
      onRefresh();
      toast.success('Your personal script was updated.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save script.');
    }
  };

  const handleAddSharedNote = async () => {
    if (!matchedContact || !sharedNoteInput.trim()) return;
    try {
      await updateContact(matchedContact.id, { noteText: sharedNoteInput.trim() });
      setSharedNoteInput('');
      onRefresh();
      toast.success('Shared note saved.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save note.');
    }
  };

  const renderMergedText = (text: string) =>
    text
      .replaceAll('{{name}}', matchedContact?.name?.split(' ')[0] || 'there')
      .replaceAll('{{rep}}', data.user.name.split(' ')[0])
      .replaceAll('{{company}}', matchedContact?.company || 'your company');

  const renderScriptBody = () => (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        {data.scripts.length > 0 ? (
          <select
            value={activeScript?.id || ''}
            onChange={(e) => {
              setSelectedScriptId(e.target.value);
              setEditingScript(false);
            }}
            className="flex-1 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0a0a0a] px-3 py-2 text-xs font-medium text-neutral-900 dark:text-white"
          >
            {data.scripts.map((s) => (
              <option key={s.id} value={s.id}>{s.title}</option>
            ))}
          </select>
        ) : (
          <p className="text-xs text-neutral-500">You have no personal scripts yet.</p>
        )}
        {activeScript && !editingScript && (
          <button
            type="button"
            onClick={() => {
              setScriptDraftOpening(activeScript.opening);
              setScriptDraftClosing(activeScript.closing);
              setEditingScript(true);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 dark:border-neutral-800 px-2.5 py-2 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800 cursor-pointer shrink-0"
          >
            <Edit3 className="w-3.5 h-3.5" /> Quick edit
          </button>
        )}
      </div>

      {activeScript ? (
        editingScript ? (
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                Opening (supports {'{{name}}'}, {'{{company}}'}, {'{{rep}}'})
              </label>
              <textarea
                rows={4}
                value={scriptDraftOpening}
                onChange={(e) => setScriptDraftOpening(e.target.value)}
                className="w-full rounded-xl border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#0a0a0a] p-3 text-sm text-neutral-900 dark:text-neutral-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                Closing
              </label>
              <textarea
                rows={2}
                value={scriptDraftClosing}
                onChange={(e) => setScriptDraftClosing(e.target.value)}
                className="w-full rounded-xl border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#0a0a0a] p-3 text-sm text-neutral-900 dark:text-neutral-100"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingScript(false)}
                className="px-3 py-1.5 text-xs text-neutral-500 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveInlineScript}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-1.5 text-xs font-medium cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" /> Save my script
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-900/50 p-4">
              <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 mb-1">Opening</p>
              <p className="text-sm text-neutral-900 dark:text-neutral-100 leading-relaxed">
                {renderMergedText(activeScript.opening)}
              </p>
            </div>

            {activeScript.sections.map((sec, idx) => (
              <div key={idx} className="space-y-1.5">
                <h3 className="text-xs font-semibold text-neutral-900 dark:text-white">{sec.title}</h3>
                <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">{sec.content}</p>
                {sec.prompts.length > 0 && (
                  <ul className="pl-4 list-disc text-xs text-neutral-700 dark:text-neutral-300 space-y-1 pt-0.5">
                    {sec.prompts.map((p, i) => <li key={i}>{p}</li>)}
                  </ul>
                )}
              </div>
            ))}

            {activeScript.objections.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-neutral-100 dark:border-neutral-800">
                <p className="text-xs font-semibold text-neutral-900 dark:text-white">Objection responses</p>
                {activeScript.objections.map((obj, i) => (
                  <div key={i} className="rounded-lg bg-neutral-50 dark:bg-[#0a0a0a] border border-neutral-200/80 dark:border-neutral-800 p-3">
                    <p className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">“{obj.trigger}”</p>
                    <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">{obj.response}</p>
                  </div>
                ))}
              </div>
            )}

            {activeScript.closing && (
              <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800">
                <p className="text-[11px] font-medium text-neutral-500 mb-1">Closing</p>
                <p className="text-xs text-neutral-800 dark:text-neutral-200 leading-relaxed">{renderMergedText(activeScript.closing)}</p>
              </div>
            )}
          </div>
        )
      ) : (
        <button
          type="button"
          onClick={onOpenScripts}
          className="w-full py-8 rounded-xl border border-dashed border-neutral-300 dark:border-neutral-700 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/20 cursor-pointer"
        >
          Create your first personal call script
        </button>
      )}
    </div>
  );

  // ============================================================================
  // DEDICATED DISTRACTION-FREE FULLSCREEN ACTIVE CALLING INTERFACE
  // ============================================================================
  if (phase === 'active' && activeCall) {
    const recStatus = activeCall.recording?.status ?? 'disabled';
    const isRecActive = recStatus === 'recording';
    const isRecPaused = recStatus === 'paused';
    const canStartRec =
      activeCall.consent?.consentStatus === 'granted' &&
      (recStatus === 'stopped' || recStatus === 'disabled' || recStatus === 'awaiting_consent');

    return (
      <div className="fixed inset-0 z-50 bg-[#f6f6f7] dark:bg-black flex flex-col overflow-hidden">
        {/* Minimal Focused Call Header */}
        <header className="h-14 shrink-0 px-5 sm:px-8 border-b border-neutral-200 dark:border-neutral-900 bg-white/90 dark:bg-[#0a0a0a] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.9)]" />
            <span className="text-xs font-semibold text-neutral-900 dark:text-white truncate">
              {onHold ? 'Call On Hold' : 'Active Call'}
            </span>
            <span className="text-xs font-mono tabular-nums text-emerald-600 dark:text-emerald-400 font-semibold">
              {formatDuration(callSeconds)}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {/* Persistent Recording Status */}
            <span
              className={`hidden sm:inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium border ${
                isRecActive
                  ? 'border-rose-300 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                  : isRecPaused
                  ? 'border-amber-300 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                  : 'border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-neutral-900 text-neutral-600 dark:text-neutral-400'
              }`}
            >
              <CircleDot className={`w-3 h-3 ${isRecActive ? 'animate-pulse' : ''}`} />
              {isRecActive
                ? 'Recording'
                : isRecPaused
                ? 'Paused'
                : recStatus === 'stopped' || recStatus === 'completed'
                ? 'Saved'
                : 'Unrecorded'}
              {savedSegmentsCount > 0 && (
                <span className="ml-1 inline-flex items-center gap-0.5 text-[10px] opacity-80">
                  <Layers className="w-2.5 h-2.5" /> {savedSegmentsCount}
                </span>
              )}
              {uploadingSegment && <span className="ml-1 text-[10px]">saving…</span>}
            </span>

            <button
              type="button"
              onClick={() => setInCallScriptOpen((o) => !o)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold border cursor-pointer transition-colors ${
                inCallScriptOpen
                  ? 'bg-emerald-600 border-emerald-600 text-white'
                  : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141414] text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              {inCallScriptOpen ? 'Hide Script' : 'Script'}
            </button>
          </div>
        </header>

        {/* Focused Body: Center Handset + Optional Side-by-Side Script Panel */}
        <div className="flex-1 flex overflow-hidden">
          {/* Main Call Canvas */}
          <main className="flex-1 flex flex-col items-center justify-center p-5 sm:p-8 overflow-y-auto">
            <div className="w-full max-w-md space-y-6">
              {/* Contact Identity */}
              <div className="text-center space-y-2.5">
                <div className="relative w-20 h-20 mx-auto flex items-center justify-center">
                  {!onHold && <span className="absolute inset-0 rounded-full bg-emerald-500/20 animate-ping" />}
                  <UserAvatar name={matchedContact?.name || activeCall.destinationE164} size="lg" tone="emerald" />
                </div>
                <div>
                  <h1 className="text-2xl font-semibold tracking-tight text-neutral-900 dark:text-white">
                    {matchedContact?.name || activeCall.contactName}
                  </h1>
                  {(matchedContact?.company || activeCall.companyName) && (
                    <p className="text-sm text-neutral-500 dark:text-neutral-400">
                      {matchedContact?.company || activeCall.companyName}
                    </p>
                  )}
                  <p className="mt-1 text-xs font-mono text-neutral-500 dark:text-neutral-400">
                    {activeCall.destinationE164} · From {activeCall.callerIdE164} ({activeCall.providerId})
                  </p>
                </div>
                <p className="text-4xl font-mono tabular-nums font-semibold tracking-tight text-neutral-900 dark:text-white">
                  {formatDuration(callSeconds)}
                </p>
              </div>

              {/* REAL-TIME GREEN WEB AUDIO WAVEFORM */}
              <LiveWaveform
                stream={liveStream}
                muted={muted}
                onHold={onHold}
                micError={micError}
                height={80}
              />

              {/* Keypad OR Primary Call Controls */}
              {inCallKeypad ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-3 gap-3 max-w-[260px] mx-auto">
                    {KEYPAD_BUTTONS.map(({ key, sub }) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => playDtmfTone(key)}
                        className="h-14 w-14 mx-auto rounded-full bg-white dark:bg-[#141414] border border-neutral-200 dark:border-neutral-800 hover:border-emerald-500/60 text-neutral-900 dark:text-white flex flex-col items-center justify-center cursor-pointer active:scale-95 transition-transform"
                      >
                        <span className="text-lg font-mono leading-none font-medium">{key}</span>
                        {sub && <span className="text-[8px] tracking-widest text-neutral-400 mt-0.5">{sub}</span>}
                      </button>
                    ))}
                  </div>
                  <div className="text-center">
                    <button
                      type="button"
                      onClick={() => setInCallKeypad(false)}
                      className="text-xs font-medium text-neutral-500 hover:text-neutral-900 dark:hover:text-white cursor-pointer"
                    >
                      Back to controls
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Call Controls */}
                  <div className="grid grid-cols-4 gap-3">
                    <button
                      type="button"
                      onClick={() => setMuted((m) => !m)}
                      className="flex flex-col items-center gap-1.5 cursor-pointer group"
                    >
                      <span
                        className={`w-14 h-14 rounded-2xl flex items-center justify-center border transition-colors ${
                          muted
                            ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-400 dark:border-amber-700 text-amber-600 dark:text-amber-400'
                            : 'bg-white dark:bg-[#141414] border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-200 group-hover:border-emerald-500/50'
                        }`}
                      >
                        {muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                      </span>
                      <span className="text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
                        {muted ? 'Unmute' : 'Mute'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setOnHold((h) => !h)}
                      className="flex flex-col items-center gap-1.5 cursor-pointer group"
                    >
                      <span
                        className={`w-14 h-14 rounded-2xl flex items-center justify-center border transition-colors ${
                          onHold
                            ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-400 dark:border-amber-700 text-amber-600 dark:text-amber-400'
                            : 'bg-white dark:bg-[#141414] border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-200 group-hover:border-emerald-500/50'
                        }`}
                      >
                        <PauseCircle className="w-5 h-5" />
                      </span>
                      <span className="text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
                        {onHold ? 'Resume' : 'Hold'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setInCallKeypad(true)}
                      className="flex flex-col items-center gap-1.5 cursor-pointer group"
                    >
                      <span className="w-14 h-14 rounded-2xl flex items-center justify-center bg-white dark:bg-[#141414] border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-200 group-hover:border-emerald-500/50">
                        <Grid3x3 className="w-5 h-5" />
                      </span>
                      <span className="text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
                        Keypad
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setInCallScriptOpen((o) => !o)}
                      className="flex flex-col items-center gap-1.5 cursor-pointer group"
                    >
                      <span
                        className={`w-14 h-14 rounded-2xl flex items-center justify-center border transition-colors ${
                          inCallScriptOpen
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'bg-white dark:bg-[#141414] border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-200 group-hover:border-emerald-500/50'
                        }`}
                      >
                        <FileText className="w-5 h-5" />
                      </span>
                      <span className="text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
                        Script
                      </span>
                    </button>
                  </div>

                  {/* Dedicated Persistent Recording Control Strip */}
                  <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] px-4 py-3 flex items-center justify-between gap-2 flex-wrap">
                    <div className="text-xs">
                      <p className="font-semibold text-neutral-900 dark:text-white">
                        Call Recording
                      </p>
                      <p className="text-[11px] text-neutral-500">
                        {isRecActive
                          ? 'Capturing audio segment…'
                          : isRecPaused
                          ? `Paused (${savedSegmentsCount} segment${savedSegmentsCount === 1 ? '' : 's'} saved)`
                          : savedSegmentsCount > 0
                          ? `Saved (${savedSegmentsCount} segment${savedSegmentsCount === 1 ? '' : 's'})`
                          : 'Saved independently of outcome'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {canStartRec && (
                        <button
                          type="button"
                          onClick={() => handleRecordingAction('start')}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 text-xs font-semibold cursor-pointer"
                        >
                          <CircleDot className="w-3.5 h-3.5" /> Start
                        </button>
                      )}
                      {isRecActive && (
                        <button
                          type="button"
                          onClick={() => handleRecordingAction('pause')}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 px-3 py-1.5 text-xs font-semibold cursor-pointer"
                        >
                          <Pause className="w-3.5 h-3.5" /> Pause
                        </button>
                      )}
                      {isRecPaused && (
                        <button
                          type="button"
                          onClick={() => handleRecordingAction('resume')}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 text-xs font-semibold cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5" /> Resume
                        </button>
                      )}
                      {(isRecActive || isRecPaused) && (
                        <button
                          type="button"
                          onClick={() => handleRecordingAction('stop')}
                          className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 px-3 py-1.5 text-xs font-semibold cursor-pointer"
                        >
                          <Square className="w-3 h-3" /> Stop
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {activeCapability && !activeCapability.supportsRecordPause && isRecActive && (
                <p className="text-center text-[11px] text-amber-600 dark:text-amber-400">
                  {activeCapability.displayName} supports local segment pause + server Stop.
                </p>
              )}

              {/* End Call Trigger */}
              <div className="flex flex-col items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={handleEndCall}
                  aria-label="End call"
                  className="w-16 h-16 rounded-full bg-rose-600 hover:bg-rose-500 active:scale-95 text-white shadow-xl shadow-rose-600/30 flex items-center justify-center transition-all cursor-pointer"
                >
                  <PhoneOff className="w-6 h-6" />
                </button>
                <span className="text-[11px] text-neutral-400">End call & save recording</span>
              </div>
            </div>
          </main>

          {/* Dedicated Script Drawer / Side Panel — ALWAYS VISIBLE ON TOGGLE (Desktop & Mobile!) */}
          {inCallScriptOpen && (
            <aside className="fixed inset-0 sm:static sm:inset-auto z-50 sm:z-auto w-full sm:w-[400px] lg:w-[440px] shrink-0 border-l border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0c0c0c] flex flex-col">
              <div className="h-14 px-5 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-emerald-500" />
                  <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">My Calling Script</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setInCallScriptOpen(false)}
                  aria-label="Close script panel"
                  className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-5">{renderScriptBody()}</div>
            </aside>
          )}
        </div>
      </div>
    );
  }

  // ============================================================================
  // NORMAL 3-COLUMN SOFTPHONE WORKSPACE (IDLE / AUTHORIZING / RESERVED / OUTCOME)
  // ============================================================================
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="text-xl font-semibold tracking-tight text-neutral-900 dark:text-white">
            Phone
          </h1>
          <span className="text-xs text-neutral-500 dark:text-neutral-400 font-mono tabular-nums">
            Today: {todaysCalls}/{myGoal} calls
          </span>
          <span className="text-xs text-neutral-300 dark:text-neutral-700">·</span>
          <span className="text-xs text-neutral-500 dark:text-neutral-400">
            {activeCallerId ? activeCallerId.providerId.toUpperCase() : 'Ready'}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={checkMicrophone}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] hover:bg-neutral-50 dark:hover:bg-neutral-900 px-3 py-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-200 cursor-pointer"
          >
            <Mic className={`w-3.5 h-3.5 ${micState === 'granted' ? 'text-emerald-500' : micState === 'denied' ? 'text-rose-500' : 'text-neutral-400'}`} />
            {micState === 'granted' ? 'Mic ready' : micState === 'denied' ? 'Mic blocked' : 'Test mic'}
          </button>
          <button
            type="button"
            onClick={handleSimulateIncoming}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] hover:bg-neutral-50 dark:hover:bg-neutral-900 px-3 py-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-200 cursor-pointer"
          >
            <PhoneIncoming className="w-3.5 h-3.5 text-neutral-400" />
            Test inbound
          </button>
          <button
            type="button"
            onClick={() => {
              if (!runActive && data.contacts.length > 0) {
                setRunActive(true);
                setRunIndex(0);
                onSelectContact(data.contacts[0]);
              } else {
                setRunActive(false);
              }
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
              runActive
                ? 'bg-neutral-900 dark:bg-white text-white dark:text-neutral-900'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white'
            }`}
          >
            {runActive ? 'Stop sequential run' : 'Start call queue'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch min-h-[660px]">
        {/* COLUMN 1: Queue / Recents / Lines */}
        <section className="lg:col-span-3 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] flex flex-col overflow-hidden">
          <div className="p-3 border-b border-neutral-100 dark:border-neutral-800 space-y-2.5">
            <div className="grid grid-cols-3 p-0.5 rounded-lg bg-neutral-100 dark:bg-black text-xs font-medium">
              {(['queue', 'recents', 'lines'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setQueueTab(t)}
                  className={`py-1.5 rounded-md capitalize cursor-pointer transition-colors ${
                    queueTab === t
                      ? 'bg-white dark:bg-[#1a1a1a] text-neutral-900 dark:text-white shadow-xs'
                      : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
            {queueTab === 'queue' && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={queueSearch}
                  onChange={(e) => setQueueSearch(e.target.value)}
                  placeholder="Filter contacts…"
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-neutral-50 dark:bg-black border border-neutral-200 dark:border-neutral-800 text-xs text-neutral-900 dark:text-neutral-100"
                />
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800/70 max-h-[580px]">
            {queueTab === 'queue' &&
              (filteredQueue.length === 0 ? (
                <p className="p-5 text-xs text-neutral-500 text-center">No contacts found.</p>
              ) : (
                filteredQueue.map((c) => {
                  const selected = matchedContact?.id === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      disabled={phase !== 'idle'}
                      onClick={() => {
                        onSelectContact(c);
                        setDialInput(c.phoneE164);
                        setAuthError(null);
                      }}
                      className={`w-full px-3.5 py-3 text-left flex items-center gap-3 transition-colors cursor-pointer disabled:opacity-60 ${
                        selected
                          ? 'bg-emerald-50/70 dark:bg-emerald-950/30'
                          : 'hover:bg-neutral-50 dark:hover:bg-[#151515]'
                      }`}
                    >
                      <UserAvatar name={c.name} size="sm" tone={selected ? 'emerald' : 'slate'} />
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-medium text-neutral-900 dark:text-neutral-100 truncate">
                          {c.name}
                        </p>
                        <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                          {c.company} · {c.country}
                        </p>
                        <p className="text-[11px] font-mono tabular-nums text-neutral-400 dark:text-neutral-500 mt-0.5">
                          {c.phoneE164}
                        </p>
                      </div>
                    </button>
                  );
                })
              ))}

            {queueTab === 'recents' &&
              data.calls.slice(0, 18).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  disabled={phase !== 'idle'}
                  onClick={() => {
                    setDialInput(c.destinationE164);
                    const match = data.contacts.find((x) => x.phoneE164 === c.destinationE164) || null;
                    onSelectContact(match);
                  }}
                  className="w-full px-3.5 py-3 text-left hover:bg-neutral-50 dark:hover:bg-[#151515] transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[13px] font-medium text-neutral-900 dark:text-neutral-100 truncate">
                      {c.contactNameSnapshot || c.contactName}
                    </p>
                    <span className="text-[11px] font-mono tabular-nums text-neutral-400 shrink-0">
                      {formatDuration(c.durationSeconds)}
                    </span>
                  </div>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                    {c.direction} · {c.outcome ? OUTCOME_LABELS[c.outcome] : c.status} · {new Date(c.startedAt).toLocaleDateString()}
                  </p>
                </button>
              ))}

            {queueTab === 'lines' &&
              availableCallerIds.map((line) => {
                const isActive = line.id === activeCallerId?.id;
                return (
                  <button
                    key={line.id}
                    type="button"
                    disabled={phase !== 'idle'}
                    onClick={() => setSelectedCallerIdId(line.id)}
                    className={`w-full px-3.5 py-3 text-left transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/30'
                        : 'hover:bg-neutral-50 dark:hover:bg-[#151515]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-neutral-900 dark:text-white">
                        {line.phoneE164}
                      </span>
                      <span
                        className={`text-[11px] font-medium ${
                          line.availability === 'AVAILABLE'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : line.availability === 'BUSY'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {line.availability}
                      </span>
                    </div>
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5 capitalize">
                      {line.label} · {line.providerId}
                    </p>
                    <p className="text-[11px] text-neutral-400 mt-0.5 font-mono">
                      Geo: {line.permittedCountries.join(', ')}
                    </p>
                  </button>
                );
              })}
          </div>
        </section>

        {/* COLUMN 2: Softphone Handset / Consent Gate / Log Outcome */}
        <section className="lg:col-span-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b border-neutral-100 dark:border-neutral-800 bg-neutral-50/80 dark:bg-[#080808] flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-medium text-neutral-500 dark:text-neutral-400">Calling from</p>
              <select
                disabled={phase !== 'idle'}
                value={selectedCallerIdId}
                onChange={(e) => setSelectedCallerIdId(e.target.value)}
                className="w-full bg-transparent text-xs font-mono font-semibold text-neutral-900 dark:text-white focus:outline-none cursor-pointer truncate"
              >
                {availableCallerIds.map((c) => (
                  <option key={c.id} value={c.id} className="bg-white dark:bg-[#0f0f0f]">
                    {c.phoneE164} · {c.providerId} ({c.availability})
                  </option>
                ))}
              </select>
            </div>
            {activeCallerId && (
              <span
                className={`text-[11px] font-semibold shrink-0 ${
                  activeCallerId.availability === 'AVAILABLE'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : activeCallerId.availability === 'BUSY'
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {activeCallerId.availability === 'AVAILABLE' ? 'Ready' : activeCallerId.availability === 'BUSY' ? 'In use' : 'Off'}
              </span>
            )}
          </div>

          <div className="flex-1 p-6 flex flex-col justify-between gap-5">
            {(phase === 'idle' || phase === 'authorizing') && (
              <>
                <div className="text-center space-y-1.5 pt-1">
                  {matchedContact ? (
                    <div className="flex flex-col items-center gap-1.5 mb-2">
                      <UserAvatar name={matchedContact.name} size="md" tone="emerald" />
                      <p className="text-sm font-semibold text-neutral-900 dark:text-white">{matchedContact.name}</p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">
                        {matchedContact.company} · Local {formatLocalTime(matchedContact.timezone)}
                      </p>
                    </div>
                  ) : (
                    <div className="h-14 flex items-center justify-center">
                      <p className="text-xs text-neutral-400 dark:text-neutral-500">
                        {dialInput ? 'Direct E.164 dial' : 'Enter number or pick a contact'}
                      </p>
                    </div>
                  )}

                  <div className="flex items-center justify-center gap-1.5 px-2.5 py-2.5 rounded-xl bg-neutral-50 dark:bg-black border border-neutral-200 dark:border-neutral-800">
                    <input
                      disabled={phase !== 'idle'}
                      value={dialInput}
                      onChange={(e) => {
                        setDialInput(e.target.value);
                        setAuthError(null);
                      }}
                      placeholder="+1 (415) 555-0188"
                      aria-label="Phone number"
                      className="flex-1 min-w-0 bg-transparent text-center text-2xl font-mono tabular-nums font-medium tracking-tight text-neutral-900 dark:text-white placeholder:text-neutral-300 dark:placeholder:text-neutral-700 focus:outline-none"
                    />
                    {dialInput && (
                      <button
                        type="button"
                        onClick={() => setDialInput((d) => d.slice(0, -1))}
                        aria-label="Delete digit"
                        className="p-2 rounded-lg text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-200/60 dark:hover:bg-neutral-800 cursor-pointer shrink-0"
                      >
                        <Delete className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Sculpted Circular Keypad */}
                <div className="grid grid-cols-3 gap-x-5 gap-y-3 max-w-[268px] w-full mx-auto">
                  {KEYPAD_BUTTONS.map(({ key, sub }) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        playDtmfTone(key);
                        setDialInput((prev) => prev + key);
                      }}
                      className="h-16 w-16 mx-auto rounded-full bg-neutral-100 dark:bg-[#171717] hover:bg-neutral-200/90 dark:hover:bg-[#222222] active:scale-95 transition-all flex flex-col items-center justify-center cursor-pointer select-none border border-neutral-200/70 dark:border-neutral-800"
                    >
                      <span className="text-[22px] leading-none font-medium text-neutral-900 dark:text-white font-mono tabular-nums">
                        {key}
                      </span>
                      {sub ? (
                        <span className="mt-1 text-[9px] font-semibold tracking-[0.16em] text-neutral-500 dark:text-neutral-400">
                          {sub}
                        </span>
                      ) : (
                        <span className="mt-1 h-[10px]" />
                      )}
                    </button>
                  ))}
                </div>

                <div className="space-y-3 pt-1">
                  <div className="flex items-center justify-center gap-5">
                    {runActive && (
                      <button
                        type="button"
                        onClick={handleSkip}
                        title="Skip to next contact"
                        className="w-11 h-11 rounded-full border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#171717] hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-300 flex items-center justify-center cursor-pointer"
                      >
                        <SkipForward className="w-4 h-4" />
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={phase === 'authorizing'}
                      onClick={handleAuthorize}
                      aria-label="Place call"
                      className="w-16 h-16 rounded-full bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white shadow-lg shadow-emerald-600/25 flex items-center justify-center transition-all cursor-pointer disabled:opacity-60"
                    >
                      <Phone className="w-6 h-6" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setDialInput((d) => (d.startsWith('+') ? d : `+${d}`))}
                      title="Insert + country prefix"
                      className="w-11 h-11 rounded-full border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#171717] hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-300 font-mono text-base font-medium flex items-center justify-center cursor-pointer"
                    >
                      +
                    </button>
                  </div>

                  {phase === 'authorizing' && (
                    <p className="text-center text-xs text-neutral-500">Verifying compliance, DNC & spending cap…</p>
                  )}

                  {authError && (
                    <div className="rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{authError}</span>
                    </div>
                  )}

                  {recentWarning && (
                    <p className="text-center text-xs text-amber-700 dark:text-amber-400">{recentWarning}</p>
                  )}

                  <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-between text-[11px] text-neutral-400">
                    <span>Test: +18005550199 · 911</span>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={simulateLostResp}
                        onChange={(e) => setSimulateLostResp(e.target.checked)}
                        className="rounded border-neutral-300 accent-emerald-600"
                      />
                      Hold test
                    </label>
                  </div>
                </div>
              </>
            )}

            {phase === 'reserved' && recordingPolicy && (
              <div className="flex-1 flex flex-col justify-between py-2 space-y-5">
                <div className="text-center space-y-2">
                  <div className="w-14 h-14 mx-auto rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                    <Volume2 className="w-6 h-6" />
                  </div>
                  <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    Line locked · Hold ${heldUsd.toFixed(2)} USD
                  </p>
                  <h2 className="text-lg font-semibold text-neutral-900 dark:text-white">
                    {matchedContact?.name || dialInput}
                  </h2>
                  <p className="text-xs text-neutral-500 font-mono">
                    {recordingPolicy.jurisdiction} · Policy v{recordingPolicy.version}
                    {reservationExpiresAt ? ` · Exp ${new Date(reservationExpiresAt).toLocaleTimeString()}` : ''}
                  </p>
                </div>

                {recordingPolicy.announcementText && (
                  <div className="rounded-xl bg-neutral-50 dark:bg-black border border-neutral-200 dark:border-neutral-800 p-4 text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed">
                    “{recordingPolicy.announcementText}”
                  </div>
                )}

                <div className="space-y-2.5">
                  {recordingPolicy.enabled ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleInitiate('granted')}
                        className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white py-3 text-sm font-semibold cursor-pointer"
                      >
                        <Check className="w-4 h-4" />
                        Dial & record (consent granted)
                      </button>
                      <button
                        type="button"
                        onClick={() => handleInitiate('refused')}
                        className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#171717] hover:bg-neutral-50 dark:hover:bg-neutral-800 text-neutral-800 dark:text-neutral-200 py-2.5 text-sm font-medium cursor-pointer"
                      >
                        Dial unrecorded
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleInitiate('refused')}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white py-3 text-sm font-semibold cursor-pointer"
                    >
                      <Phone className="w-4 h-4" />
                      Dial unrecorded (policy required)
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleCancelReservation}
                    className="w-full py-2 text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-200 cursor-pointer"
                  >
                    Cancel & release line
                  </button>
                </div>
              </div>
            )}

            {/* WRAP-UP / LOG OUTCOME WITH CUSTOM CALENDAR DATE-TIME PICKER */}
            {phase === 'outcome' && activeCall && (
              <div className="flex-1 flex flex-col justify-between space-y-4">
                <div>
                  <p className="text-xs text-neutral-500 font-mono tabular-nums">
                    Call ended · {formatDuration(callSeconds)} · {activeCall.destinationE164}
                  </p>
                  <h2 className="mt-1 text-lg font-semibold text-neutral-900 dark:text-white">
                    Log outcome
                  </h2>
                  {savedSegmentsCount > 0 && (
                    <p className="mt-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                      {savedSegmentsCount} recording segment{savedSegmentsCount === 1 ? '' : 's'} already saved safely to Call History.
                    </p>
                  )}
                </div>

                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={3}
                  placeholder="Private call notes (only visible to you and Admin)…"
                  className="w-full rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-black px-3.5 py-2.5 text-sm text-neutral-900 dark:text-neutral-100"
                />

                <DateTimePicker
                  label="Schedule callback (optional)"
                  placeholder="Click to pick callback date & time"
                  value={callbackDate}
                  onChange={setCallbackDate}
                  timezone={userTz}
                />

                <div className="grid grid-cols-2 gap-2">
                  {OUTCOMES.map((o) => (
                    <button
                      key={o}
                      type="button"
                      onClick={() => handleLogOutcome(o)}
                      className={`px-3 py-2 rounded-lg border text-xs font-medium text-left transition-colors cursor-pointer ${
                        o === 'meeting_booked'
                          ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/60'
                          : o === 'asked_not_to_call'
                          ? 'border-rose-300 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/60'
                          : 'border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900 text-neutral-800 dark:text-neutral-200'
                      }`}
                    >
                      {OUTCOME_LABELS[o]}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* COLUMN 3: Personal Script, Contact Details & Past Calls */}
        <section className="lg:col-span-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0f0f0f] flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b border-neutral-100 dark:border-neutral-800 flex items-center justify-between gap-3 flex-wrap">
            <div className="inline-flex p-0.5 rounded-lg bg-neutral-100 dark:bg-black text-xs font-medium">
              <button
                type="button"
                onClick={() => setRightTab('script')}
                className={`px-3 py-1.5 rounded-md cursor-pointer ${rightTab === 'script' ? 'bg-white dark:bg-[#1a1a1a] text-neutral-900 dark:text-white shadow-xs' : 'text-neutral-500'}`}
              >
                My Script
              </button>
              <button
                type="button"
                onClick={() => setRightTab('contact')}
                className={`px-3 py-1.5 rounded-md cursor-pointer ${rightTab === 'contact' ? 'bg-white dark:bg-[#1a1a1a] text-neutral-900 dark:text-white shadow-xs' : 'text-neutral-500'}`}
              >
                Contact
              </button>
              <button
                type="button"
                onClick={() => setRightTab('history')}
                className={`px-3 py-1.5 rounded-md cursor-pointer ${rightTab === 'history' ? 'bg-white dark:bg-[#1a1a1a] text-neutral-900 dark:text-white shadow-xs' : 'text-neutral-500'}`}
              >
                Past Calls ({viewerPastCalls.length})
              </button>
            </div>

            {rightTab === 'script' && (
              <button
                type="button"
                onClick={onOpenScripts}
                className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                Manage my scripts
              </button>
            )}
          </div>

          <div className="flex-1 p-5 overflow-y-auto space-y-4 max-h-[600px]">
            {rightTab === 'script' && renderScriptBody()}

            {rightTab === 'contact' &&
              (matchedContact ? (
                <div className="space-y-5">
                  <div className="flex items-start gap-3">
                    <UserAvatar name={matchedContact.name} size="md" tone="emerald" />
                    <div className="min-w-0">
                      <h3 className="text-base font-semibold text-neutral-900 dark:text-white">{matchedContact.name}</h3>
                      <p className="text-xs text-neutral-500">{matchedContact.jobTitle} · {matchedContact.company}</p>
                      <p className="mt-1 text-xs font-mono text-neutral-600 dark:text-neutral-400 inline-flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5" />
                        {formatLocalTime(matchedContact.timezone)} ({matchedContact.timezone})
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs border-y border-neutral-100 dark:border-neutral-800 py-3.5">
                    <div>
                      <p className="text-neutral-400">Phone</p>
                      <p className="font-mono text-neutral-800 dark:text-neutral-200 mt-0.5">{matchedContact.phoneE164}</p>
                    </div>
                    <div>
                      <p className="text-neutral-400">Stage</p>
                      <p className="font-medium text-neutral-800 dark:text-neutral-200 mt-0.5">{matchedContact.stage}</p>
                    </div>
                    <div>
                      <p className="text-neutral-400">Email</p>
                      <p className="text-neutral-800 dark:text-neutral-200 mt-0.5 truncate">{matchedContact.email || '—'}</p>
                    </div>
                    <div>
                      <p className="text-neutral-400">Location</p>
                      <p className="text-neutral-800 dark:text-neutral-200 mt-0.5">{matchedContact.city}, {matchedContact.state} ({matchedContact.country})</p>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <p className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">Shared contact notes</p>
                    <div className="flex gap-2">
                      <input
                        value={sharedNoteInput}
                        onChange={(e) => setSharedNoteInput(e.target.value)}
                        placeholder="Add a shared team note…"
                        className="flex-1 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-black px-3 py-2 text-xs text-neutral-900 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={handleAddSharedNote}
                        className="rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-2 text-xs font-medium cursor-pointer"
                      >
                        Add
                      </button>
                    </div>
                    <div className="space-y-2">
                      {matchedContact.sharedNotes.length === 0 ? (
                        <p className="text-xs text-neutral-400">No shared notes yet.</p>
                      ) : (
                        matchedContact.sharedNotes.map((n) => (
                          <div key={n.id} className="rounded-lg bg-neutral-50 dark:bg-black border border-neutral-200/80 dark:border-neutral-800 p-3 text-xs">
                            <p className="text-neutral-800 dark:text-neutral-200">{n.text}</p>
                            <p className="mt-1 text-[11px] text-neutral-400">{n.authorName} · {new Date(n.createdAt).toLocaleString()}</p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="py-12 text-center text-xs text-neutral-500 space-y-2">
                  <UserIcon className="w-6 h-6 mx-auto text-neutral-300 dark:text-neutral-700" />
                  <p>Select a contact from the Queue to view profile details and shared notes.</p>
                </div>
              ))}

            {rightTab === 'history' && (
              <div className="space-y-3">
                <p className="text-xs text-neutral-500">
                  {data.user.role === 'ADMIN'
                    ? 'All company calls matching this number (Admin)'
                    : 'Your private calls matching this number'}
                </p>
                {viewerPastCalls.length === 0 ? (
                  <p className="py-10 text-center text-xs text-neutral-400">No permitted past calls for this number.</p>
                ) : (
                  viewerPastCalls.map((c) => (
                    <div key={c.id} className="rounded-xl border border-neutral-200/80 dark:border-neutral-800 bg-neutral-50/70 dark:bg-black p-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-neutral-900 dark:text-white">
                          {c.outcome ? OUTCOME_LABELS[c.outcome] : c.status} · {formatDuration(c.durationSeconds)}
                        </span>
                        {c.recording && (c.recording.status === 'completed' || c.recording.hasRealAudio) && (
                          <button
                            type="button"
                            onClick={() => handlePlayRecording(c)}
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 py-1 text-[11px] font-medium cursor-pointer"
                          >
                            <Play className="w-3 h-3" /> Play
                          </button>
                        )}
                      </div>
                      <p className="text-[11px] text-neutral-500">
                        {c.userNameSnapshot || c.userName} · {c.providerId} · {new Date(c.startedAt).toLocaleString()}
                      </p>
                      {c.privateNotes && (
                        <p className="text-xs text-neutral-600 dark:text-neutral-400">{c.privateNotes}</p>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </section>
      </div>

      {playbackGrant && <AudioPlayerModal grant={playbackGrant} onClose={() => setPlaybackGrant(null)} />}
    </div>
  );
};
