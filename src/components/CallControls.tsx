/**
 * components/CallControls.tsx
 * -----------------------------
 * Component "dumb": chỉ nhận state hiện tại + các hàm callback qua props,
 * và quyết định NÚT NÀO nên hiển thị dựa trên CallStatus.
 * Toàn bộ logic xử lý khi bấm nút nằm ở hook useCall (Single Responsibility).
 */

import type { CallStatus } from "../types/call";

interface CallControlsProps {
  status: CallStatus;
  isMicEnabled: boolean;
  isCameraEnabled: boolean;
  onCall: () => void;
  onAccept: () => void;
  onReject: () => void;
  onEndCall: () => void;
  onToggleMic: () => void;
  onToggleCamera: () => void;
}

export function CallControls({
  status,
  isMicEnabled,
  isCameraEnabled,
  onCall,
  onAccept,
  onReject,
  onEndCall,
  onToggleMic,
  onToggleCamera,
}: CallControlsProps) {
  const isIdle = status === "idle";
  const isRinging = status === "ringing";
  const isActiveCall =
    status === "calling" || status === "connecting" || status === "in-call";

  return (
    <div className="call-controls">
      {isIdle && (
        <button className="btn btn--primary" onClick={onCall}>
          📞 Call
        </button>
      )}

      {isRinging && (
        <>
          <button className="btn btn--success" onClick={onAccept}>
            ✅ Accept
          </button>
          <button className="btn btn--danger" onClick={onReject}>
            ❌ Reject
          </button>
        </>
      )}

      {isActiveCall && (
        <>
          <button
            className={`btn ${isMicEnabled ? "btn--secondary" : "btn--muted"}`}
            onClick={onToggleMic}
            title="Bật/tắt Microphone"
          >
            {isMicEnabled ? "🎙️ Mic On" : "🔇 Mic Off"}
          </button>
          <button
            className={`btn ${isCameraEnabled ? "btn--secondary" : "btn--muted"}`}
            onClick={onToggleCamera}
            title="Bật/tắt Camera"
          >
            {isCameraEnabled ? "📷 Cam On" : "🚫 Cam Off"}
          </button>
          <button className="btn btn--danger" onClick={onEndCall}>
            📵 End Call
          </button>
        </>
      )}
    </div>
  );
}
