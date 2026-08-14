/**
 * types/signaling.ts
 * -------------------
 * Định nghĩa các "hình dạng" (shape) dữ liệu được trao đổi qua SignalR Hub.
 *
 * NGUYÊN LÝ QUAN TRỌNG:
 * WebRTC tự nó KHÔNG có cơ chế để 2 trình duyệt tìm thấy nhau.
 * Nó chỉ định nghĩa cách 2 peer truyền Audio/Video/Data SAU KHI đã biết
 * thông tin kết nối của nhau (SDP, ICE Candidate).
 *
 * Việc "biết thông tin của nhau" đó gọi là SIGNALING, và WebRTC cố tình
 * không chuẩn hoá phần này để nhà phát triển tự chọn kênh truyền tải
 * (WebSocket, SignalR, Socket.IO, MQTT...). Ở project này ta dùng SignalR.
 *
 * Vì vậy các type dưới đây phải khớp 1-1 với các DTO mà Backend ASP.NET Core
 * SignalR Hub định nghĩa, vì SignalR sẽ serialize/deserialize JSON qua lại.
 */

/**
 * SDP (Session Description Protocol) là một văn bản mô tả:
 * - Codec âm thanh/video được hỗ trợ (VD: VP8, H264, Opus...)
 * - Địa chỉ mạng tạm thời (candidate) ban đầu
 * - Các thuộc tính bảo mật/mã hoá (DTLS fingerprint)
 * - Số lượng track audio/video
 *
 * "Offer" là SDP do bên GỌI tạo ra để đề xuất cách truyền thông.
 * "Answer" là SDP do bên NHẬN tạo ra để phản hồi, chọn ra tập giao
 * (intersection) giữa khả năng của 2 máy.
 */
export interface SignalPayload {
  /** SDP dạng chuỗi text (Session Description Protocol) */
  sdp: string;
  /** Loại SDP: "offer" hoặc "answer" */
  type: RTCSdpType;
}

export interface SdpMessageNotification {
  /** SignalR JSON giải mã giá trị số này thành JavaScript number, không phải Int16Array. */
  fromUserId: number;
  sdp: string;
}

/**
 * ICE Candidate: một "đường đi mạng" khả dĩ để 2 peer kết nối trực tiếp
 * (Peer-to-Peer). Vì máy tính có thể có nhiều địa chỉ IP (LAN, IP công cộng
 * qua NAT, v.v.) nên trong quá trình thương lượng, mỗi bên có thể sinh ra
 * NHIỀU candidate và gửi dần qua signaling (Trickle ICE).
 */
export interface IceCandidateModel {
  fromUserId: string;
  candidate: string;
  sdpMid: string | null;
  sdpMLineIndex: number | null;
}

/** Định danh người dùng đơn giản (không có Authentication) */
export type UserId = string;

/**
 * Các sự kiện được gửi ĐI hoặc nhận VỀ qua SignalR Hub.
 * Đặt tên trùng với tên method trên Hub C# để dễ đối chiếu:
 *
 *   Hub method (C#)              <->  Client gọi (FE)
 *   ------------------------------------------------
 *   CallUser(targetId)           ->  invoke("CallUser", targetId)
 *   AcceptCall(callerId)         ->  invoke("AcceptCall", callerId)
 *   RejectCall(callerId)         ->  invoke("RejectCall", callerId)
 *   SendOffer(targetId, offer)   ->  invoke("SendOffer", targetId, offer)
 *   SendAnswer(targetId, answer) ->  invoke("SendAnswer", targetId, answer)
 *   SendIceCandidate(...)        ->  invoke("SendIceCandidate", ...)
 *   EndCall(targetId)            ->  invoke("EndCall", targetId)
 *
 *   Hub gửi về client qua .On(...):
 *   "IncomingCall"    -> có người gọi đến
 *   "CallAccepted"    -> đối phương đã Accept
 *   "CallRejected"    -> đối phương đã Reject
 *   "ReceiveOffer"    -> nhận được SDP Offer
 *   "ReceiveAnswer"   -> nhận được SDP Answer
 *   "ReceiveIceCandidate" -> nhận được 1 ICE candidate
 *   "CallEnded"       -> đối phương kết thúc cuộc gọi
 */

export const HubMethods = {
  CallUser: "CallUser",
  AcceptCall: "AcceptCall",
  RejectCall: "RejectCall",
  SendOffer: "SendOffer",
  SendAnswer: "SendAnswer",
  SendIceCandidate: "SendIceCandidate",
  EndCall: "EndCall",
} as const;

export const HubEvents = {
  IncomingCall: "IncomingCall",
  CallAccepted: "CallAccepted",
  CallRejected: "CallRejected",
  ReceiveOffer: "ReceiveOffer",
  ReceiveAnswer: "ReceiveAnswer",
  ReceiveIceCandidate: "ReceiveIceCandidate",
  CallEnded: "CallEnded",
} as const;
