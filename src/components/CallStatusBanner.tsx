/**
 * components/CallStatusBanner.tsx
 * ---------------------------------
 * Hiển thị 1 dòng text mô tả trạng thái hiện tại cho người dùng dễ theo dõi
 * luồng demo (đặc biệt hữu ích khi học WebRTC vì nhiều thứ chạy ngầm).
 */

import type { CallStatus } from "../types/call";

interface CallStatusBannerProps {
  status: CallStatus;
  remoteUserId: string | null;
  errorMessage: string | null;
}

const STATUS_LABEL: Record<CallStatus, string> = {
  idle: "Sẵn sàng. Nhập User ID và bấm Call để bắt đầu.",
  calling: "Đang gọi... chờ đối phương phản hồi.",
  ringing: "Có cuộc gọi đến!",
  connecting: "Đang thiết lập kết nối WebRTC (trao đổi SDP/ICE)...",
  "in-call": "Đang trong cuộc gọi.",
  ended: "Cuộc gọi đã kết thúc.",
};

export function CallStatusBanner({
  status,
  remoteUserId,
  errorMessage,
}: CallStatusBannerProps) {
  return (
    <div className="status-banner">
      <p className="status-banner__text">
        {STATUS_LABEL[status]}
        {remoteUserId && status !== "idle"
          ? ` (Đối phương: ${remoteUserId})`
          : ""}
      </p>
      {errorMessage && (
        <p className="status-banner__error">⚠️ {errorMessage}</p>
      )}
    </div>
  );
}
