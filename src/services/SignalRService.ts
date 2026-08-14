/**
 * services/SignalRService.ts
 * ---------------------------
 * VAI TRÒ: Đây là "kênh vận chuyển" (transport) cho phần SIGNALING.
 *
 * WebRTC cần 2 loại thông tin để 2 peer thiết lập kết nối P2P:
 *   1. SDP (Offer/Answer) — mô tả codec, media line.
 *   2. ICE Candidate — mô tả đường đi mạng khả dĩ.
 *
 * Cả 2 loại này đều là dữ liệu TEXT/JSON nhỏ gọn, và chúng phải được
 * chuyển từ trình duyệt A sang trình duyệt B thông qua MỘT SERVER TRUNG
 * GIAN mà cả 2 cùng kết nối tới — vì lúc này 2 peer CHƯA có đường P2P nào.
 * Đó chính là lý do ta cần SignalR (WebSocket) ở giữa.
 *
 * Lưu ý: SignalR KHÔNG truyền Audio/Video. Nó chỉ làm nhiệm vụ "đưa thư"
 * (signaling) để giúp 2 peer thoả thuận xong, sau đó Audio/Video sẽ đi
 * thẳng qua đường P2P do WebRTC tự thiết lập (hoặc qua TURN nếu cần).
 *
 * Thiết kế: class này expose các method invoke (gửi lên Hub) và các
 * callback đăng ký (nhận từ Hub), không chứa bất kỳ logic WebRTC nào.
 * => Tách biệt rõ ràng "vận chuyển tín hiệu" và "xử lý tín hiệu".
 */

import * as signalR from "@microsoft/signalr";
import {
  HubEvents,
  HubMethods,
  type IceCandidateModel,
  type SdpMessageNotification,
  type SignalPayload,
  type UserId,
} from "../types/signaling";
import type { CallActionResponse } from "../types/call";
import { callLogger } from "../utils/callLogger";

/** Tập hợp các callback mà tầng trên (hook) sẽ đăng ký để xử lý sự kiện */
export interface SignalRCallbacks {
  onIncomingCall?: (callerId: CallActionResponse) => void;
  onCallAccepted?: (remoteUserId: CallActionResponse) => void;
  onCallRejected?: (remoteUserId: UserId) => void;
  onReceiveOffer?: (payload: SdpMessageNotification) => void;
  onReceiveAnswer?: (payload: SdpMessageNotification) => void;
  onReceiveIceCandidate?: (
    fromUserId: UserId,
    candidate: IceCandidateModel,
  ) => void;
  onCallEnded?: (fromUserId: UserId) => void;
  /** Bắn ra khi kết nối SignalR bị rớt/kết nối lại, để UI phản ánh trạng thái */
  onConnectionStateChanged?: (state: signalR.HubConnectionState) => void;
}

export class SignalRService {
  private connection: signalR.HubConnection | null = null;
  private callbacks: SignalRCallbacks = {};

  /**
   * Khởi tạo và mở kết nối tới Hub.
   * withAutomaticReconnect(): SignalR sẽ tự thử kết nối lại theo backoff
   * mặc định (0s, 2s, 10s, 30s) nếu mạng chập chờn — quan trọng cho demo
   * thực tế vì kết nối WebSocket có thể rớt bất cứ lúc nào.
   */
  public async connect(hubUrl: string, userId: UserId): Promise<void> {
    callLogger.info("SignalR", "Đang kết nối SignalR Hub.", { hubUrl, userId });
    // queryString gắn userId để Backend biết "connection này là của ai"
    // (vì đề bài không cần Authentication, ta dùng userId đơn giản làm định danh)

    this.connection = new signalR.HubConnectionBuilder()
      .withUrl(`${hubUrl}?userId=${encodeURIComponent(userId)}`, {
        withCredentials: false,
      })
      .withAutomaticReconnect()
      .configureLogging(signalR.LogLevel.Information)
      .build();

    this.registerHubEventListeners();

    this.connection.onreconnecting(() =>
      this.callbacks.onConnectionStateChanged?.(
        signalR.HubConnectionState.Reconnecting,
      ),
    );
    this.connection.onreconnected(() =>
      this.callbacks.onConnectionStateChanged?.(
        signalR.HubConnectionState.Connected,
      ),
    );
    this.connection.onclose(() =>
      this.callbacks.onConnectionStateChanged?.(
        signalR.HubConnectionState.Disconnected,
      ),
    );

    try {
      await this.connection.start();
    } catch (error) {
      callLogger.error("SignalR", "Kết nối SignalR Hub thất bại.", error);
      throw error;
    }
    callLogger.info("SignalR", "Đã kết nối SignalR Hub.", { userId });
    this.callbacks.onConnectionStateChanged?.(
      signalR.HubConnectionState.Connected,
    );
  }

  /** Đăng ký các callback xử lý sự kiện từ hook bên ngoài */
  public setCallbacks(callbacks: SignalRCallbacks): void {
    this.callbacks = callbacks;
  }

  /**
   * Lắng nghe các sự kiện mà Hub (Backend) gửi VỀ client thông qua .On().
   * Mỗi khi Backend gọi Clients.Caller/Client(...).SendAsync("TênEvent", ...)
   * thì callback tương ứng ở đây sẽ được kích hoạt.
   */
  private registerHubEventListeners(): void {
    if (!this.connection) return;

    this.connection.on(
      HubEvents.IncomingCall,
      (callerId: CallActionResponse) => {
        callLogger.info("SignalR", "Nhận IncomingCall.", {
          fromUserId: callerId.fromUserId,
        });
        this.callbacks.onIncomingCall?.(callerId);
      },
    );

    this.connection.on(
      HubEvents.CallAccepted,
      (remoteUserId: CallActionResponse) => {
        callLogger.info("SignalR", "Nhận CallAccepted.", {
          fromUserId: remoteUserId.fromUserId,
        });
        this.callbacks.onCallAccepted?.(remoteUserId);
      },
    );

    this.connection.on(HubEvents.CallRejected, (remoteUserId: UserId) => {
      callLogger.info("SignalR", "Nhận CallRejected.", {
        fromUserId: remoteUserId,
      });
      this.callbacks.onCallRejected?.(remoteUserId);
    });

    this.connection.on(
      HubEvents.ReceiveOffer,
      (payload: SdpMessageNotification) => {
        callLogger.info("SignalR", "Nhận SDP offer.", {
          fromUserId: payload.fromUserId.toString(),
          sdpLength: payload.sdp.length,
        });
        this.callbacks.onReceiveOffer?.(payload);
      },
    );

    this.connection.on(
      HubEvents.ReceiveAnswer,
      (answer: SdpMessageNotification) => {
        console.log(answer);
        callLogger.info("SignalR", "Nhận SDP answer.", {
          fromUserId: answer.fromUserId,
          sdpLength: answer.sdp.length,
        });
        this.callbacks.onReceiveAnswer?.(answer);
      },
    );

    this.connection.on(
      HubEvents.ReceiveIceCandidate,
      (candidate: IceCandidateModel) => {
        callLogger.info("SignalR", "Nhận ICE candidate.", {
          fromUserId: candidate.fromUserId.toString(),
          sdpMid: candidate.sdpMid,
        });
        this.callbacks.onReceiveIceCandidate?.(candidate.fromUserId, candidate);
      },
    );

    this.connection.on(HubEvents.CallEnded, (fromUserId: UserId) => {
      callLogger.info("SignalR", "Nhận CallEnded từ đối tác.", { fromUserId });
      this.callbacks.onCallEnded?.(fromUserId);
    });
  }

  // ---- Các method GỬI tín hiệu LÊN Hub (invoke) ----
  // "invoke" đợi Backend xử lý xong (có thể trả về giá trị/ném lỗi),
  // khác với "send" là bắn đi không cần đợi phản hồi.

  public async callUser(targetUserId: UserId): Promise<void> {
    await this.ensureConnected();
    callLogger.info("SignalR", "Gửi CallUser.", { targetUserId });
    await this.connection!.invoke(HubMethods.CallUser, {
      TargetUserId: Number(targetUserId),
    });
    callLogger.info("SignalR", "Hub đã xác nhận CallUser.", { targetUserId });
  }

  public async acceptCall(callerId: UserId): Promise<void> {
    await this.ensureConnected();
    callLogger.info("SignalR", "Gửi AcceptCall.", { callerId });
    await this.connection!.invoke(HubMethods.AcceptCall, {
      TargetUserId: Number(callerId),
    });
    callLogger.info("SignalR", "Hub đã xác nhận AcceptCall.", { callerId });
  }

  public async rejectCall(callerId: UserId): Promise<void> {
    await this.ensureConnected();
    callLogger.info("SignalR", "Gửi RejectCall.", { callerId });
    await this.connection!.invoke(HubMethods.RejectCall, {
      TargetUserId: Number(callerId),
    });
    callLogger.info("SignalR", "Hub đã xác nhận RejectCall.", { callerId });
  }

  public async sendOffer(
    targetUserId: UserId,
    offer: SignalPayload,
  ): Promise<void> {
    await this.ensureConnected();
    callLogger.info("SignalR", "Gửi SDP offer.", {
      targetUserId,
      sdpLength: offer.sdp.length,
    });
    await this.connection!.invoke(HubMethods.SendOffer, {
      TargetUserId: Number(targetUserId),
      Sdp: offer.sdp,
    });
    callLogger.info("SignalR", "Hub đã xác nhận SDP offer.", { targetUserId });
  }

  public async sendAnswer(
    targetUserId: UserId,
    answer: SignalPayload,
  ): Promise<void> {
    await this.ensureConnected();
    callLogger.info("SignalR", "Gửi SDP answer.", {
      targetUserId,
      sdpLength: answer.sdp.length,
    });
    await this.connection!.invoke(HubMethods.SendAnswer, {
      TargetUserId: Number(targetUserId),
      Sdp: answer.sdp,
    });
    callLogger.info("SignalR", "Hub đã xác nhận SDP answer.", { targetUserId });
  }

  public async sendIceCandidate(candidate: IceCandidateModel): Promise<void> {
    await this.ensureConnected();
    callLogger.info("SignalR", "Gửi ICE candidate.", {
      targetUserId: candidate.fromUserId,
      sdpMid: candidate.sdpMid,
    });
    await this.connection!.invoke(HubMethods.SendIceCandidate, {
      TargetUserId: Number(candidate.fromUserId),
      Candidate: candidate.candidate,
      SdpMid: candidate.sdpMid,
      SdpMLineIndex: candidate.sdpMLineIndex,
    });
  }

  public async endCall(targetUserId: UserId): Promise<void> {
    await this.ensureConnected();
    callLogger.info("SignalR", "Gửi EndCall.", { targetUserId });
    await this.connection!.invoke(HubMethods.EndCall, {
      TargetUserId: Number(targetUserId),
    });
    callLogger.info("SignalR", "Hub đã xác nhận EndCall.", { targetUserId });
  }

  public async disconnect(): Promise<void> {
    callLogger.info("SignalR", "Đang ngắt kết nối SignalR Hub.");
    await this.connection?.stop();
    this.connection = null;
    callLogger.info("SignalR", "Đã ngắt kết nối SignalR Hub.");
  }

  public getConnectionState(): signalR.HubConnectionState {
    return this.connection?.state ?? signalR.HubConnectionState.Disconnected;
  }

  private async ensureConnected(): Promise<void> {
    if (
      !this.connection ||
      this.connection.state !== signalR.HubConnectionState.Connected
    ) {
      throw new Error("SignalR chưa kết nối tới Hub. Hãy gọi connect() trước.");
    }
  }
}

/**
 * Export 1 instance dùng chung (singleton) cho toàn app.
 * Vì demo chỉ có 1 kết nối SignalR duy nhất trong suốt vòng đời app,
 * không cần tạo nhiều instance.
 */
export const signalRService = new SignalRService();
