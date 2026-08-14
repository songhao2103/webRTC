/**
 * hooks/useCall.ts
 * -----------------
 * Đây là "bộ não" điều phối cuộc gọi:
 *  - Lắng nghe sự kiện từ SignalRService (tín hiệu từ đối phương)
 *  - Gọi WebRTCService để xử lý phần WebRTC tương ứng
 *  - Gửi tín hiệu ngược lại qua SignalRService khi cần
 *  - Cập nhật Zustand store để UI phản ánh đúng trạng thái
 *
 * Tách hết logic này ra khỏi App.tsx / components giúp:
 *  - Component chỉ lo hiển thị (dumb UI), dễ test, dễ đọc.
 *  - Logic nghiệp vụ cuộc gọi nằm 1 chỗ, dễ maintain.
 */

import { useCallback, useEffect, useRef } from "react";
import { signalRService } from "../services/SignalRService";
import { WebRTCService } from "../services/WebRTCService";
import { useCallStore } from "../store/useCallStore";
import { callLogger } from "../utils/callLogger";
import type {
  IceCandidateModel,
  SignalPayload,
  UserId,
} from "../types/signaling";
import environment from "../configs/environment";

interface UseCallOptions {
  hubUrl: string;
  currentUserId: UserId;
}

const url = environment.signalRUrl;

export function useCall({ hubUrl, currentUserId }: UseCallOptions) {
  const {
    status,
    remoteUserId,
    isMicEnabled,
    isCameraEnabled,
    errorMessage,
    setStatus,
    setRemoteUserId,
    setMicEnabled,
    setCameraEnabled,
    setError,
    reset,
  } = useCallStore();

  console.log(url);
  // WebRTCService không cần re-create mỗi lần render -> giữ trong ref.
  const webrtcServiceRef = useRef<WebRTCService>(new WebRTCService());

  // Video element refs để gắn MediaStream trực tiếp (không qua state,
  // vì gán srcObject = stream là thao tác DOM, không cần React re-render).
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);

  // Hàng đợi ICE candidate đến TRƯỚC khi setRemoteDescription() hoàn tất.
  // Lý do cần queue: xem giải thích chi tiết trong WebRTCService.addRemoteIceCandidate().
  const pendingIceCandidatesRef = useRef<IceCandidateModel[]>([]);
  const isRemoteDescriptionSetRef = useRef(false);

  /** Lấy camera/mic + tạo PeerConnection mới, gắn track local vào */
  const setupLocalMediaAndPeerConnection = useCallback(async () => {
    callLogger.info("Call", "Bắt đầu chuẩn bị local media và PeerConnection.");
    const webrtc = webrtcServiceRef.current;
    const localStream = await webrtc.initLocalStream();
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = localStream;
    }

    webrtc.createPeerConnection();
    webrtc.addLocalTracksToConnection();
    callLogger.info("Call", "Đã sẵn sàng local media và PeerConnection.");
  }, []);

  /** Xả hết candidate đang xếp hàng đợi sau khi remote description đã set xong */
  const flushPendingIceCandidates = useCallback(async () => {
    const webrtc = webrtcServiceRef.current;
    const queued = pendingIceCandidatesRef.current;
    pendingIceCandidatesRef.current = [];
    callLogger.info("ICE", "Đang xử lý ICE candidate trong hàng đợi.", {
      count: queued.length,
    });
    for (const candidate of queued) {
      await webrtc.addRemoteIceCandidate(candidate);
    }
    callLogger.info("ICE", "Đã xử lý xong ICE candidate trong hàng đợi.");
  }, []);

  /** Dọn dẹp toàn bộ state + tài nguyên WebRTC khi cuộc gọi kết thúc */
  const cleanupCall = useCallback(() => {
    callLogger.info("Cleanup", "Bắt đầu dọn dẹp cuộc gọi.");
    webrtcServiceRef.current.cleanup();
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    isRemoteDescriptionSetRef.current = false;
    pendingIceCandidatesRef.current = [];
    reset();
    callLogger.info("Cleanup", "Đã reset trạng thái cuộc gọi về idle.");
  }, [reset]);

  // ---------------------------------------------------------------------
  // Đăng ký các callback của WebRTCService: nối sự kiện WebRTC -> SignalR
  // ---------------------------------------------------------------------
  useEffect(() => {
    const webrtc = webrtcServiceRef.current;

    webrtc.setCallbacks({
      // Mỗi khi tìm được 1 ICE candidate mới, gửi ngay cho đối phương
      // qua SignalR (Trickle ICE) — không đợi gather xong hết.
      onLocalIceCandidate: (candidate) => {
        const target = useCallStore.getState().remoteUserId;
        if (!target) {
          callLogger.warn(
            "ICE",
            "Bỏ qua local ICE candidate vì chưa có người nhận.",
          );
          return;
        }
        const payload: IceCandidateModel = {
          candidate: candidate.candidate,
          sdpMid: candidate.sdpMid,
          sdpMLineIndex: candidate.sdpMLineIndex,
          fromUserId: target,
        };
        void signalRService.sendIceCandidate(payload);
      },

      // Khi nhận track media từ đối phương, gắn vào thẻ <video> Remote.
      onRemoteStream: (stream) => {
        callLogger.info("Media", "Gắn remote stream vào video element.", {
          trackCount: stream.getTracks().length,
        });
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = stream;
        }
      },

      // Theo dõi trạng thái P2P: khi "connected" -> chính thức vào "in-call".
      // Khi "failed"/"closed"/"disconnected" -> coi như cuộc gọi kết thúc.
      onConnectionStateChange: (state) => {
        if (state === "connected") {
          callLogger.info("Call", "Kết nối P2P thành công, cuộc gọi bắt đầu.");
          setStatus("in-call");
        } else if (
          state === "failed" ||
          state === "closed" ||
          state === "disconnected"
        ) {
          if (useCallStore.getState().status !== "idle") {
            callLogger.warn(
              "Call",
              "Kết nối P2P đã đóng/lỗi, kết thúc cuộc gọi.",
              { state },
            );
            cleanupCall();
          }
        }
      },
    });
  }, [cleanupCall, setStatus]);

  // ---------------------------------------------------------------------
  // Đăng ký callback SignalR: nối sự kiện signaling -> hành động WebRTC
  // ---------------------------------------------------------------------
  useEffect(() => {
    signalRService.setCallbacks({
      // Có người gọi đến -> chuyển UI sang "ringing" để hiện Accept/Reject
      onIncomingCall: (callerId) => {
        if (useCallStore.getState().status !== "idle") {
          callLogger.warn(
            "Call",
            "Từ chối cuộc gọi đến vì đang có cuộc gọi khác.",
            { fromUserId: callerId.fromUserId },
          );
          // Đang bận cuộc gọi khác -> tự động từ chối
          void signalRService.rejectCall(callerId.fromUserId.toString());
          return;
        }

        setupLocalMediaAndPeerConnection();
        setRemoteUserId(callerId.fromUserId.toString());
        setStatus("ringing");
        callLogger.info("Call", "Đang đổ chuông cuộc gọi đến.", {
          fromUserId: callerId.fromUserId,
        });
      },

      // Đối phương đã Accept lời gọi của mình -> bắt đầu tạo Offer (Caller flow)
      onCallAccepted: async (remoteId) => {
        try {
          callLogger.info(
            "Call",
            "Đối tác đã chấp nhận, bắt đầu luồng caller.",
            { remoteUserId: remoteId.fromUserId },
          );
          setStatus("connecting");
          await setupLocalMediaAndPeerConnection();
          const offer: SignalPayload =
            await webrtcServiceRef.current.createOffer();

          await signalRService.sendOffer(remoteId.fromUserId.toString(), offer);
          callLogger.info(
            "Call",
            "Đã gửi offer, chờ SDP answer và ICE kết nối.",
          );
        } catch (err) {
          callLogger.error("Call", "Luồng caller thất bại.", err);
          setError(getErrorMessage(err));
          cleanupCall();
        }
      },

      // Đối phương từ chối -> quay về idle
      onCallRejected: () => {
        callLogger.info("Call", "Đối tác đã từ chối cuộc gọi.");
        setError("Đối phương đã từ chối cuộc gọi.");
        cleanupCall();
      },

      // Nhận Offer (Callee flow): lấy media, tạo PeerConnection, tạo Answer
      onReceiveOffer: async (payload) => {
        try {
          callLogger.info("Call", "Nhận offer, bắt đầu luồng callee.", {
            fromUserId: payload.fromUserId.toString(),
          });
          setStatus("connecting");
          await setupLocalMediaAndPeerConnection();
          const answer = await webrtcServiceRef.current.createAnswer({
            sdp: payload.sdp,
            type: "offer",
          });
          isRemoteDescriptionSetRef.current = true;
          await flushPendingIceCandidates();
          await signalRService.sendAnswer(
            payload.fromUserId.toString(),
            answer,
          );
          callLogger.info("Call", "Đã gửi answer, chờ ICE hoàn tất kết nối.");
        } catch (err) {
          callLogger.error("Call", "Luồng callee thất bại.", err);
          setError(getErrorMessage(err));
          cleanupCall();
        }
      },

      // Nhận Answer (Caller flow): áp dụng vào PeerConnection
      onReceiveAnswer: async (answer) => {
        try {
          callLogger.info("Call", "Nhận answer, áp dụng remote description.");
          await webrtcServiceRef.current.applyRemoteAnswer({
            sdp: answer.sdp,
            type: "answer",
          });
          isRemoteDescriptionSetRef.current = true;
          await flushPendingIceCandidates();
        } catch (err) {
          callLogger.error("Call", "Không thể áp dụng SDP answer.", err);
          setError(getErrorMessage(err));
          cleanupCall();
        }
      },

      // Nhận ICE candidate của đối phương: add ngay nếu remote description
      // đã sẵn sàng, ngược lại xếp hàng đợi (xem giải thích ở trên).
      onReceiveIceCandidate: async (_fromUserId, candidate) => {
        if (isRemoteDescriptionSetRef.current) {
          try {
            await webrtcServiceRef.current.addRemoteIceCandidate(candidate);
          } catch (err) {
            // Không fatal: 1 candidate lỗi không nhất thiết làm hỏng cả
            // kết nối vì thường có nhiều candidate khác thay thế được.
            callLogger.warn(
              "ICE",
              "Không thể thêm remote ICE candidate; tiếp tục thử candidate khác.",
            );
            callLogger.error(
              "ICE",
              "Chi tiết lỗi add remote ICE candidate.",
              err,
            );
          }
        } else {
          pendingIceCandidatesRef.current.push(candidate);
          callLogger.info(
            "ICE",
            "Remote description chưa sẵn sàng, đã xếp ICE candidate vào hàng đợi.",
            { queueLength: pendingIceCandidatesRef.current.length },
          );
        }
      },

      // Đối phương kết thúc cuộc gọi -> dọn dẹp phía mình
      onCallEnded: () => {
        callLogger.info("Call", "Đối tác đã kết thúc cuộc gọi.");
        cleanupCall();
      },

      onConnectionStateChanged: (state) => {
        // Có thể mở rộng để hiển thị banner "Mất kết nối signaling..."
        callLogger.info("SignalR", "Trạng thái kết nối signaling thay đổi.", {
          state,
        });
      },
    });
  }, [
    cleanupCall,
    flushPendingIceCandidates,
    setError,
    setRemoteUserId,
    setStatus,
    setupLocalMediaAndPeerConnection,
  ]);

  // ---------------------------------------------------------------------
  // Kết nối SignalR khi hook được mount lần đầu
  // ---------------------------------------------------------------------
  useEffect(() => {
    callLogger.info("Call", "Khởi tạo phiên gọi cho người dùng.", {
      currentUserId,
      hubUrl,
    });

    signalRService.connect(url, currentUserId).catch((err) => {
      callLogger.error(
        "Call",
        "Không thể khởi tạo SignalR cho phiên gọi.",
        err,
      );
      setError(getErrorMessage(err));
    });

    return () => {
      callLogger.info("Call", "Hủy phiên gọi, ngắt SignalR.");
      void signalRService.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hubUrl, currentUserId]);

  // ---------------------------------------------------------------------
  // Các hành động (actions) UI sẽ gọi
  // ---------------------------------------------------------------------

  /** Người dùng bấm nút Call: chỉ cần báo Hub biết "tôi muốn gọi X" */
  const startCall = useCallback(
    async (targetUserId: UserId) => {
      try {
        callLogger.info("Call", "Người dùng bắt đầu gọi.", { targetUserId });
        setError(null);
        setRemoteUserId(targetUserId);
        setStatus("calling");
        // Chưa tạo Offer ở đây! Phải đợi đối phương Accept trước
        // (xem onCallAccepted ở trên) để tránh lãng phí xin quyền
        // camera/mic nếu đối phương từ chối ngay.
        await signalRService.callUser(targetUserId);
        callLogger.info("Call", "Yêu cầu gọi đã gửi, chờ đối tác phản hồi.", {
          targetUserId,
        });
      } catch (err) {
        callLogger.error("Call", "Không thể bắt đầu cuộc gọi.", err);
        setError(getErrorMessage(err));
        setStatus("idle");
      }
    },
    [setError, setRemoteUserId, setStatus],
  );

  /** Người dùng bấm Accept khi đang "ringing" */
  const acceptCall = useCallback(async () => {
    if (!remoteUserId) return;
    try {
      callLogger.info("Call", "Người dùng chấp nhận cuộc gọi đến.", {
        remoteUserId,
      });
      await signalRService.acceptCall(remoteUserId);
      // Sau khi Accept, chờ bên Caller gửi Offer sang (onReceiveOffer).
      setStatus("connecting");
      callLogger.info("Call", "Đã chấp nhận, chờ SDP offer từ caller.");
    } catch (err) {
      callLogger.error("Call", "Không thể chấp nhận cuộc gọi.", err);
      setError(getErrorMessage(err));
    }
  }, [remoteUserId, setError, setStatus]);

  /** Người dùng bấm Reject khi đang "ringing" */
  const rejectCall = useCallback(async () => {
    if (!remoteUserId) return;
    callLogger.info("Call", "Người dùng từ chối cuộc gọi đến.", {
      remoteUserId,
    });
    await signalRService.rejectCall(remoteUserId);
    cleanupCall();
  }, [remoteUserId, cleanupCall]);

  /** Người dùng bấm End Call ở bất kỳ trạng thái nào đang có remoteUserId */
  const endCall = useCallback(async () => {
    callLogger.info("Call", "Người dùng kết thúc cuộc gọi.", { remoteUserId });
    if (remoteUserId) {
      await signalRService.endCall(remoteUserId);
    }
    cleanupCall();
  }, [remoteUserId, cleanupCall]);

  const toggleMicrophone = useCallback(() => {
    const next = !isMicEnabled;
    webrtcServiceRef.current.toggleMicrophone(next);
    setMicEnabled(next);
  }, [isMicEnabled, setMicEnabled]);

  const toggleCamera = useCallback(() => {
    const next = !isCameraEnabled;
    webrtcServiceRef.current.toggleCamera(next);
    setCameraEnabled(next);
  }, [isCameraEnabled, setCameraEnabled]);

  return {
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
  };
}

function getErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return "Đã xảy ra lỗi không xác định.";
}
