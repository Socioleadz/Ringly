import { httpClient } from '../api/httpClient';
import type { CallRecord, RecordingEvent, RecordingSegment } from '../lib/types';

export interface RecordingAccessResponse {
  signedPlaybackToken: string;
  streamUrl: string;
  downloadUrl: string;
  hasRealAudio?: boolean;
  segments?: RecordingSegment[];
  events?: RecordingEvent[];
  note: string;
}

export const recordingService = {
  control: (
    callId: string,
    payload: { action: 'start' | 'pause' | 'resume' | 'stop' | 'consent_grant' | 'consent_refuse'; dtmfDigit?: string }
  ) => httpClient.post<{ call: CallRecord }>(`/calls/${callId}/recording`, payload),

  uploadSegment: (
    callId: string,
    blob: Blob,
    params: { durationSeconds: number; startedAt: string; endedAt: string; finalize?: boolean; mimeType?: string }
  ) => {
    const qs = new URLSearchParams({
      durationSeconds: String(params.durationSeconds),
      startedAt: params.startedAt,
      endedAt: params.endedAt,
      mimeType: params.mimeType || blob.type || 'audio/webm',
    });
    if (params.finalize) qs.set('finalize', '1');
    return httpClient.uploadBinary<{ segment?: RecordingSegment; recording?: CallRecord['recording'] }>(
      `/calls/${encodeURIComponent(callId)}/recording/segments?${qs.toString()}`,
      blob,
      params.mimeType || blob.type || 'audio/webm'
    );
  },

  requestAccess: (callId: string) =>
    httpClient.get<RecordingAccessResponse>(`/calls/${encodeURIComponent(callId)}/recording/access`),
};
