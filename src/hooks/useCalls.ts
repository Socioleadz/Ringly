import { useCallback, useState } from 'react';
import { callService } from '../services/call.service';
import { recordingService } from '../services/recording.service';

export function useCalls() {
  const [loading, setLoading] = useState(false);

  const authorizeCall = useCallback(
    async (payload: Parameters<typeof callService.authorize>[0]) => {
      setLoading(true);
      try {
        return await callService.authorize(payload);
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const initiateCall = useCallback(
    async (payload: Parameters<typeof callService.initiate>[0]) => {
      setLoading(true);
      try {
        return await callService.initiate(payload);
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const completeCall = useCallback(
    async (callId: string, payload: Parameters<typeof callService.complete>[1]) => {
      setLoading(true);
      try {
        return await callService.complete(callId, payload);
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const cancelReservation = useCallback(
    (reservationId: string) => callService.cancelReservation(reservationId),
    []
  );

  const manualReleaseReservation = useCallback(
    (reservationId: string, reason: string) => callService.manualReleaseReservation(reservationId, reason),
    []
  );

  const simulateIncoming = useCallback(
    (payload: Parameters<typeof callService.simulateIncoming>[0]) => callService.simulateIncoming(payload),
    []
  );

  const controlRecording = useCallback(
    (callId: string, payload: Parameters<typeof recordingService.control>[1]) =>
      recordingService.control(callId, payload),
    []
  );

  const uploadRecordingSegment = useCallback(
    (callId: string, blob: Blob, params: Parameters<typeof recordingService.uploadSegment>[2]) =>
      recordingService.uploadSegment(callId, blob, params),
    []
  );

  const requestRecordingAccess = useCallback(
    (callId: string) => recordingService.requestAccess(callId),
    []
  );

  return {
    loading,
    authorizeCall,
    initiateCall,
    completeCall,
    cancelReservation,
    manualReleaseReservation,
    simulateIncoming,
    controlRecording,
    uploadRecordingSegment,
    requestRecordingAccess,
  };
}
