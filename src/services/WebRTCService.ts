/**
 * services/WebRTCService.ts
 * --------------------------
 * VAI TRÒ: Bọc toàn bộ logic thuần WebRTC (RTCPeerConnection, getUserMedia).
 * Class này KHÔNG biết gì về SignalR — nó chỉ expose các callback
 * (onLocalIceCandidate, onRemoteStream...) để tầng trên (hook) nối nó với
 * SignalRService. Nhờ vậy 2 service độc lập, dễ test, dễ thay signaling
 * channel khác (VD: đổi sang Socket.IO) mà không đụng vào file này.
 *
 * TỔNG QUAN LUỒNG WEBRTC 1-1 (offer/answer model - giống điện thoại bàn cũ):
 *
 *   Bên A (Caller)                         Bên B (Callee)
 *   ---------------                        ---------------
 *   1. getUserMedia() lấy cam/mic
 *   2. new RTCPeerConnection()
 *   3. addTrack() gắn media vào connection
 *   4. createOffer() tạo SDP đề xuất
 *   5. setLocalDescription(offer)
 *   6. gửi Offer qua signaling ------------> 7. nhận Offer
 *                                            8. getUserMedia() lấy cam/mic
 *                                            9. new RTCPeerConnection()
 *                                           10. addTrack()
 *                                           11. setRemoteDescription(offer)
 *                                           12. createAnswer()
 *                                           13. setLocalDescription(answer)
 *  15. nhận Answer <----------------------- 14. gửi Answer qua signaling
 *  16. setRemoteDescription(answer)
 *
 *  Song song với các bước trên, MỖI khi trình duyệt tìm thấy 1 ICE
 *  candidate mới (sự kiện onicecandidate), nó gửi ngay candidate đó qua
 *  signaling cho bên kia (kỹ thuật này gọi là "Trickle ICE" — gửi dần thay
 *  vì đợi thu thập xong hết mới gửi 1 lần, giúp kết nối nhanh hơn).
 *
 *  Khi cả 2 bên đã có đủ Local Description + Remote Description + đủ
 *  ICE Candidate để tìm ra 1 cặp đường đi khớp nhau, trạng thái
 *  connectionState sẽ chuyển thành "connected" và media bắt đầu chảy
 *  trực tiếp giữa 2 trình duyệt.
 */

import {
  RTC_CONFIGURATION,
  DEFAULT_MEDIA_CONSTRAINTS,
} from "../utils/webrtcConfig";
import type { IceCandidateModel, SignalPayload } from "../types/signaling";
import { callLogger } from "../utils/callLogger";

export interface WebRTCCallbacks {
  /** Gọi mỗi khi tìm được 1 ICE candidate mới -> cần gửi ngay qua signaling */
  onLocalIceCandidate?: (candidate: RTCIceCandidate) => void;
  /** Gọi khi nhận được media track từ đối phương -> để gắn vào thẻ <video> */
  onRemoteStream?: (stream: MediaStream) => void;
  /** Gọi khi trạng thái kết nối P2P thay đổi (connecting/connected/failed/closed...) */
  onConnectionStateChange?: (state: RTCPeerConnectionState) => void;
}

export class WebRTCService {
  private peerConnection: RTCPeerConnection | null = null;
  private localStream: MediaStream | null = null;
  private remoteStream: MediaStream | null = null;
  private callbacks: WebRTCCallbacks = {};

  public setCallbacks(callbacks: WebRTCCallbacks): void {
    this.callbacks = callbacks;
  }

  /**
   * BƯỚC 1: Xin quyền truy cập Camera/Micro của trình duyệt.
   *
   * getUserMedia() là API của MediaDevices, KHÔNG thuộc riêng WebRTC,
   * nhưng là bước bắt buộc trước tiên vì WebRTC cần có ít nhất 1
   * MediaStreamTrack (audio hoặc video) để có gì đó mà truyền đi.
   * Trình duyệt sẽ hiện popup xin phép người dùng — nếu từ chối, Promise
   * sẽ reject.
   */
  public async initLocalStream(
    constraints: MediaStreamConstraints = DEFAULT_MEDIA_CONSTRAINTS,
  ): Promise<MediaStream> {
    callLogger.info("Media", "B1: Đang xin quyền camera/microphone.", {
      audio: constraints.audio,
      video: constraints.video,
    });
    try {
      this.localStream = await navigator.mediaDevices.getUserMedia(constraints);
      callLogger.info("Media", "B1: Đã lấy local media stream.", {
        tracks: this.localStream.getTracks().map((track) => track.kind),
      });
      return this.localStream;
    } catch (error) {
      callLogger.error(
        "Media",
        "B1 thất bại: không thể lấy camera/microphone.",
        error,
      );
      throw error;
    }
  }

  public getLocalStream(): MediaStream | null {
    return this.localStream;
  }

  /**
   * BƯỚC 2: Tạo RTCPeerConnection — đối tượng trung tâm của WebRTC.
   *
   * RTCPeerConnection chịu trách nhiệm:
   * - Thương lượng codec/định dạng media (qua SDP).
   * - Thu thập & trao đổi ICE candidate để tìm đường đi mạng.
   * - Mã hoá (DTLS-SRTP) và truyền tải Audio/Video/Data thực tế.
   *
   * Ta truyền vào RTC_CONFIGURATION chứa danh sách STUN server để
   * PeerConnection biết dùng server nào khi gather candidate loại "srflx".
   */
  public createPeerConnection(): RTCPeerConnection {
    callLogger.info("WebRTC", "B2: Đang tạo RTCPeerConnection.");
    const pc = new RTCPeerConnection(RTC_CONFIGURATION);

    // Sự kiện này bắn ra MỖI KHI trình duyệt tìm được 1 candidate mới
    // trong quá trình ICE gathering. event.candidate === null nghĩa là
    // đã gather xong toàn bộ (ta không cần xử lý case null ở đây vì
    // dùng Trickle ICE - gửi ngay từng candidate một).
    pc.onicecandidate = (event: RTCPeerConnectionIceEvent) => {
      if (event.candidate) {
        callLogger.info(
          "ICE",
          "Đã tìm thấy local ICE candidate, chuẩn bị gửi qua signaling.",
          {
            type: event.candidate.type,
            protocol: event.candidate.protocol,
          },
        );
        this.callbacks.onLocalIceCandidate?.(event.candidate);
      } else {
        callLogger.info("ICE", "Đã thu thập xong local ICE candidates.");
      }
    };

    // Sự kiện này bắn ra khi nhận được track media (audio/video) từ đối
    // phương, SAU KHI kết nối đã thương lượng xong phần media line tương
    // ứng. event.streams[0] là MediaStream chứa (các) track đó — ta gắn
    // thẳng stream này vào thẻ <video> phía Remote.
    pc.ontrack = (event: RTCTrackEvent) => {
      callLogger.info("Media", "Đã nhận remote media track.", {
        kind: event.track.kind,
        id: event.track.id,
      });
      // Dùng chung 1 MediaStream cho mọi track nhận được (audio + video)
      // để thẻ <video> render đồng bộ cả hình lẫn tiếng.
      if (!this.remoteStream) {
        this.remoteStream = new MediaStream();
      }
      this.remoteStream.addTrack(event.track);
      this.callbacks.onRemoteStream?.(this.remoteStream);
    };

    // Theo dõi trạng thái tổng thể của kết nối P2P (gộp cả ICE + DTLS).
    // Hữu ích để UI hiển thị "Đang kết nối...", hoặc tự động EndCall khi
    // "failed"/"disconnected" (VD: mất mạng đột ngột).
    pc.onconnectionstatechange = () => {
      callLogger.info("WebRTC", "Trạng thái kết nối P2P thay đổi.", {
        connectionState: pc.connectionState,
        iceConnectionState: pc.iceConnectionState,
        signalingState: pc.signalingState,
      });
      this.callbacks.onConnectionStateChange?.(pc.connectionState);
    };

    this.peerConnection = pc;
    callLogger.info("WebRTC", "B2: Đã tạo RTCPeerConnection.");
    return pc;
  }

  /**
   * BƯỚC 3: Gắn các track media local (từ getUserMedia) vào PeerConnection.
   *
   * addTrack() báo cho WebRTC biết: "hãy đưa track này vào SDP khi tạo
   * Offer/Answer, và mã hoá + gửi track này sang đối phương một khi kết
   * nối P2P đã sẵn sàng". Phải gọi TRƯỚC khi createOffer()/createAnswer()
   * để track được liệt kê trong SDP ngay từ đầu.
   */
  public addLocalTracksToConnection(): void {
    if (!this.peerConnection || !this.localStream) {
      throw new Error(
        "PeerConnection hoặc LocalStream chưa được khởi tạo trước khi addTrack.",
      );
    }
    this.localStream.getTracks().forEach((track) => {
      this.peerConnection!.addTrack(track, this.localStream!);
      callLogger.info("WebRTC", "B3: Đã gắn local track vào PeerConnection.", {
        kind: track.kind,
        id: track.id,
      });
    });
  }

  /**
   * BƯỚC 4 (chỉ bên CALLER gọi): Tạo SDP Offer.
   *
   * createOffer() sinh ra một bản mô tả (SDP) liệt kê: codec mà máy này hỗ
   * trợ, số lượng/loại track media, các thuộc tính DTLS... Đây mới chỉ là
   * "đề xuất" — chưa áp dụng gì cả.
   *
   * setLocalDescription(offer) mới thực sự áp dụng SDP này làm mô tả cục
   * bộ của chính PeerConnection, đồng thời TRIGGER quá trình ICE gathering
   * bắt đầu chạy ngầm (nên nó phải được gọi thì onicecandidate mới bắn ra).
   */
  public async createOffer(): Promise<SignalPayload> {
    callLogger.info("WebRTC", "B4: Đang tạo SDP offer.");
    if (!this.peerConnection) throw new Error("PeerConnection chưa được tạo.");
    const offer = await this.peerConnection.createOffer();
    await this.peerConnection.setLocalDescription(offer);
    callLogger.info("WebRTC", "B4: Đã tạo và set local SDP offer.", {
      sdpLength: offer.sdp?.length ?? 0,
    });
    return { sdp: offer.sdp ?? "", type: offer.type };
  }

  /**
   * BƯỚC (bên CALLEE gọi khi nhận Offer): Áp dụng Offer nhận được, rồi
   * tạo Answer để phản hồi.
   *
   * setRemoteDescription(offer): báo cho PeerConnection biết "đây là đề
   * xuất của đối phương" — từ đây PeerConnection mới có đủ thông tin để
   * biết cần match track/codec nào.
   *
   * createAnswer(): dựa trên Offer đã set, sinh ra SDP Answer — là tập
   * giao (intersection) giữa khả năng của 2 máy (VD: nếu Offer đề xuất
   * VP8+H264 còn máy này chỉ có VP8, Answer sẽ chỉ chọn VP8).
   *
   * setLocalDescription(answer): áp dụng Answer làm mô tả cục bộ, đồng
   * thời trigger ICE gathering bên phía Callee.
   */
  public async createAnswer(offer: SignalPayload): Promise<SignalPayload> {
    callLogger.info("WebRTC", "B5: Đang set remote offer.", {
      sdpLength: offer.sdp.length,
    });
    if (!this.peerConnection) throw new Error("PeerConnection chưa được tạo.");
    await this.peerConnection.setRemoteDescription(
      new RTCSessionDescription({ sdp: offer.sdp, type: offer.type }),
    );
    callLogger.info("WebRTC", "B5: Đã set remote offer, đang tạo SDP answer.");
    const answer = await this.peerConnection.createAnswer();
    await this.peerConnection.setLocalDescription(answer);
    callLogger.info("WebRTC", "B5: Đã tạo và set local SDP answer.", {
      sdpLength: answer.sdp?.length ?? 0,
    });
    return { sdp: answer.sdp ?? "", type: answer.type };
  }

  /**
   * BƯỚC (bên CALLER gọi khi nhận Answer): Áp dụng Answer của đối phương.
   *
   * Sau bước này, CẢ 2 bên đều đã có Local Description + Remote
   * Description khớp nhau -> quá trình thương lượng SDP hoàn tất.
   * Kết nối thực sự chỉ thành hình khi ICE tìm được cặp candidate hoạt
   * động (xảy ra song song, không phụ thuộc thứ tự hoàn toàn nhờ Trickle ICE).
   */
  public async applyRemoteAnswer(answer: SignalPayload): Promise<void> {
    console.log("+++++++++++++++++++++++++++++++++++", answer);
    callLogger.info("WebRTC", "B6: Đang set remote SDP answer.", {
      sdpLength: answer.sdp.length,
    });
    if (!this.peerConnection) throw new Error("PeerConnection chưa được tạo.");
    await this.peerConnection.setRemoteDescription(
      new RTCSessionDescription({ sdp: answer.sdp, type: answer.type }),
    );
    callLogger.info("WebRTC", "B6: Đã set remote SDP answer.");
  }

  /**
   * Thêm 1 ICE candidate nhận được từ đối phương (qua signaling) vào
   * PeerConnection. addIceCandidate() báo cho WebRTC: "đây là 1 đường đi
   * mạng khả dĩ phía bên kia, hãy thử nó khi tìm cặp kết nối tốt nhất".
   *
   * LƯU Ý QUAN TRỌNG: Nếu candidate đến TRƯỚC khi setRemoteDescription()
   * được gọi (VD: do độ trễ mạng, thứ tự message không đảm bảo), việc gọi
   * addIceCandidate() ngay sẽ ném lỗi vì PeerConnection chưa có Remote
   * Description để gắn candidate vào. Ở hook tầng trên ta sẽ xếp hàng đợi
   * (queue) các candidate đến sớm và chỉ add sau khi remote description
   * đã sẵn sàng.
   */
  public async addRemoteIceCandidate(
    candidate: IceCandidateModel,
  ): Promise<void> {
    if (!this.peerConnection) throw new Error("PeerConnection chưa được tạo.");
    callLogger.info("ICE", "Đang thêm remote ICE candidate.", {
      sdpMid: candidate.sdpMid,
      sdpMLineIndex: candidate.sdpMLineIndex,
    });
    await this.peerConnection.addIceCandidate(
      new RTCIceCandidate({
        candidate: candidate.candidate,
        sdpMid: candidate.sdpMid,
        sdpMLineIndex: candidate.sdpMLineIndex,
      }),
    );
    callLogger.info("ICE", "Đã thêm remote ICE candidate.");
  }

  /** Bật/tắt track audio cục bộ mà KHÔNG gỡ track khỏi connection (giữ SDP ổn định) */
  public toggleMicrophone(enabled: boolean): void {
    callLogger.info("Media", `Microphone đã ${enabled ? "bật" : "tắt"}.`);
    this.localStream?.getAudioTracks().forEach((track) => {
      track.enabled = enabled;
    });
  }

  /** Bật/tắt track video cục bộ. Đối phương sẽ thấy khung hình đứng yên/đen khi tắt */
  public toggleCamera(enabled: boolean): void {
    callLogger.info("Media", `Camera đã ${enabled ? "bật" : "tắt"}.`);
    this.localStream?.getVideoTracks().forEach((track) => {
      track.enabled = enabled;
    });
  }

  /**
   * Dọn dẹp toàn bộ tài nguyên khi kết thúc cuộc gọi:
   * - Dừng từng track (đèn báo camera trên máy tắt hẳn thay vì chỉ mute).
   * - Đóng PeerConnection để giải phóng kết nối mạng & bộ nhớ.
   * Đây là bước RẤT DỄ BỊ QUÊN nhưng quan trọng để tránh leak camera/mic
   * (đèn camera vẫn sáng dù đã "kết thúc cuộc gọi" trên UI).
   */
  public cleanup(): void {
    callLogger.info(
      "Cleanup",
      "Đang đóng PeerConnection và dừng local media tracks.",
    );
    this.peerConnection?.close();
    this.peerConnection = null;

    this.localStream?.getTracks().forEach((track) => track.stop());
    this.localStream = null;

    this.remoteStream = null;
    callLogger.info("Cleanup", "Đã giải phóng tài nguyên cuộc gọi.");
  }
}
