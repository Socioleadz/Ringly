import { useCallback, useEffect, useState } from 'react';
import type { BrowserTokenPayload } from '../services/call.service';
import { webrtcManager, type WebRTCStatusEvent } from '../services/webrtc.service';

export function useWebRTC() {
  const [status, setStatus] = useState<WebRTCStatusEvent>({ state: 'idle', providerId: null });

  useEffect(() => {
    const unsubscribe = webrtcManager.onStatus(setStatus);
    return () => {
      unsubscribe();
      webrtcManager.disconnect();
    };
  }, []);

  const connect = useCallback((tokenPayload: BrowserTokenPayload) => webrtcManager.connect(tokenPayload), []);
  const setMuted = useCallback((muted: boolean) => webrtcManager.setMuted(muted), []);
  const sendDtmf = useCallback((digit: string) => webrtcManager.sendDtmf(digit), []);
  const hangup = useCallback(() => webrtcManager.hangup(), []);
  const disconnect = useCallback(() => webrtcManager.disconnect(), []);

  return {
    webrtcStatus: status,
    connectWebRTC: connect,
    setWebRTCMuted: setMuted,
    sendWebRTCDtmf: sendDtmf,
    hangupWebRTC: hangup,
    disconnectWebRTC: disconnect,
  };
}
