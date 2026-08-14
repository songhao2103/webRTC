/**
 * types/call.ts
 * -------------
 * Mô hình hoá cuộc gọi như một State Machine đơn giản.
 * Việc định nghĩa rõ các trạng thái giúp UI luôn biết phải hiển thị
 * nút nào (Call / Accept / Reject / End) tại từng thời điểm, tránh
 * tình trạng bấm nhầm nút khi WebRTC đang ở giữa quá trình thương lượng.
 */

export type CallStatus =
  | "idle" // Chưa gọi ai, chưa ai gọi đến
  | "calling" // Mình vừa bấm Call, đang chờ đối phương Accept/Reject
  | "ringing" // Có người gọi đến, đang chờ mình Accept/Reject
  | "connecting" // Đã Accept, đang trong quá trình trao đổi SDP/ICE
  | "in-call" // Đã kết nối P2P thành công, đang truyền media
  | "ended"; // Cuộc gọi đã kết thúc (tạm thời, sẽ auto reset về idle)

export interface CallState {
  status: CallStatus;
  /** ID của người đang gọi/đang được gọi trong phiên hiện tại */
  remoteUserId: string | null;
  /** Bật/tắt mic của chính mình */
  isMicEnabled: boolean;
  /** Bật/tắt camera của chính mình */
  isCameraEnabled: boolean;
  /** Thông báo lỗi (nếu có) để hiển thị cho người dùng */
  errorMessage: string | null;
}

export interface CallActionResponse {
  fromUserId: number;
}
