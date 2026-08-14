/**
 * utils/webrtcConfig.ts
 * ---------------------
 * NGUYÊN LÝ: Vì sao cần STUN server?
 *
 * Hầu hết máy tính/điện thoại ngày nay nằm sau NAT (Network Address
 * Translation) — router nhà bạn dùng 1 IP công cộng chung cho nhiều thiết bị
 * trong mạng LAN. Do đó máy A không thể biết trước địa chỉ IP + port công
 * khai (public) của máy B để kết nối trực tiếp.
 *
 * STUN (Session Traversal Utilities for NAT) là một server cực nhẹ:
 * - Máy A gửi 1 request UDP đến STUN server.
 * - STUN server trả lời: "tao thấy mày gọi đến từ địa chỉ IP:port này".
 * - Máy A dùng chính địa chỉ đó làm 1 ICE Candidate loại "srflx"
 *   (server-reflexive) để gửi cho máy B qua kênh signaling.
 *
 * Nếu cả 2 máy đều lấy được địa chỉ public qua STUN và NAT của họ cho phép
 * (NAT loại Full Cone / Restricted Cone), 2 máy có thể kết nối P2P trực tiếp
 * mà không cần dữ liệu đi qua server trung gian nào — độ trễ thấp nhất.
 *
 * Nếu NAT quá "khó tính" (Symmetric NAT, thường gặp ở mạng doanh nghiệp/di
 * động), STUN sẽ không đủ và cần TURN server (relay trung gian). Theo yêu
 * cầu đề bài, project này CHƯA cần TURN, chỉ dùng STUN public của Google.
 */

export const ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

/**
 * RTCConfiguration được truyền vào constructor của RTCPeerConnection.
 * Đây là nơi khai báo danh sách ICE server mà trình duyệt sẽ dùng để
 * thu thập (gather) ICE Candidate trong bước tạo Offer/Answer.
 */
export const RTC_CONFIGURATION: RTCConfiguration = {
  iceServers: ICE_SERVERS,
  // "all": cho phép dùng cả candidate host (LAN) lẫn STUN/TURN.
  // Nếu chỉ muốn ép dùng relay (TURN) thì đổi thành "relay".
  iceTransportPolicy: "all",
};

/** Ràng buộc thiết bị media mặc định khi gọi getUserMedia */
export const DEFAULT_MEDIA_CONSTRAINTS: MediaStreamConstraints = {
  audio: true,
  video: false,
  // video: {
  //   width: { ideal: 640 },
  //   height: { ideal: 480 },
  //   facingMode: "user",
  // },
};
