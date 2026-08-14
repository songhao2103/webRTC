/**
 * pages/CallPage.tsx
 * -------------------
 * Lắp ráp các component UI + hook useCall lại thành 1 trang hoàn chỉnh.
 * Đây là nơi DUY NHẤT gọi hook useCall — mọi logic thực sự nằm trong hook
 * và các service, page này chỉ "vẽ" UI dựa trên state trả về.
 */

import { useState } from "react";
import { VideoPlayer } from "../components/VideoPlayer";
import { CallControls } from "../components/CallControls";
import { CallStatusBanner } from "../components/CallStatusBanner";
import { useCall } from "../hooks/useCall";

// Trong demo không có Authentication nên URL Hub và User ID được cấu hình
// đơn giản qua biến môi trường / input tay để tiện test 2 tab trình duyệt.
const HUB_URL = import.meta.env.VITE_SIGNALR_HUB_URL as string;

export function CallPage() {
  // Giả lập "đăng nhập": người dùng tự nhập ID của mình để test (VD: "alice", "bob")
  const [currentUserId, setCurrentUserId] = useState("");
  const [targetUserId, setTargetUserId] = useState("");
  const [isJoined, setIsJoined] = useState(false);

  if (!isJoined) {
    return (
      <JoinScreen
        currentUserId={currentUserId}
        onChangeUserId={setCurrentUserId}
        onJoin={() => currentUserId.trim() && setIsJoined(true)}
      />
    );
  }

  return (
    <CallScreen
      hubUrl={HUB_URL}
      currentUserId={currentUserId}
      targetUserId={targetUserId}
      onChangeTargetUserId={setTargetUserId}
    />
  );
}

/** Màn hình nhập User ID trước khi kết nối SignalR (thay thế cho Authentication) */
function JoinScreen({
  currentUserId,
  onChangeUserId,
  onJoin,
}: {
  currentUserId: string;
  onChangeUserId: (value: string) => void;
  onJoin: () => void;
}) {
  return (
    <div className="join-screen">
      <h1>WebRTC + SignalR Demo</h1>
      <p>
        Nhập một User ID bất kỳ để giả lập định danh (không có Authentication
        thật).
      </p>
      <input
        className="input"
        placeholder="VD: alice"
        value={currentUserId}
        onChange={(e) => onChangeUserId(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && onJoin()}
      />
      <button className="btn btn--primary" onClick={onJoin}>
        Vào phòng
      </button>
    </div>
  );
}

/** Màn hình gọi video chính, chỉ hiển thị sau khi đã "join" bằng 1 User ID */
function CallScreen({
  hubUrl,
  currentUserId,
  targetUserId,
  onChangeTargetUserId,
}: {
  hubUrl: string;
  currentUserId: string;
  targetUserId: string;
  onChangeTargetUserId: (value: string) => void;
}) {
  const {
    status,
    remoteUserId,
    isMicEnabled,
    isCameraEnabled,
    errorMessage,
    localVideoRef,
    remoteVideoRef,
    startCall,
    acceptCall,
    rejectCall,
    endCall,
    toggleMicrophone,
    toggleCamera,
  } = useCall({ hubUrl, currentUserId });

  const isIdle = status === "idle";

  return (
    <div className="call-page">
      <header className="call-page__header">
        <h1>WebRTC + SignalR Demo</h1>
        <span className="call-page__user-id">Bạn là: {currentUserId}</span>
      </header>

      <CallStatusBanner
        status={status}
        remoteUserId={remoteUserId}
        errorMessage={errorMessage}
      />

      {isIdle && (
        <div className="call-target-form">
          <input
            className="input"
            placeholder="Nhập User ID muốn gọi (VD: bob)"
            value={targetUserId}
            onChange={(e) => onChangeTargetUserId(e.target.value)}
          />
        </div>
      )}

      <div className="video-grid">
        <VideoPlayer
          ref={localVideoRef}
          label="Local"
          muted
          isCameraOff={!isCameraEnabled}
        />
        <VideoPlayer ref={remoteVideoRef} label="Remote" />
      </div>

      <CallControls
        status={status}
        isMicEnabled={isMicEnabled}
        isCameraEnabled={isCameraEnabled}
        onCall={() => targetUserId.trim() && startCall(targetUserId.trim())}
        onAccept={acceptCall}
        onReject={rejectCall}
        onEndCall={endCall}
        onToggleMic={toggleMicrophone}
        onToggleCamera={toggleCamera}
      />
    </div>
  );
}
