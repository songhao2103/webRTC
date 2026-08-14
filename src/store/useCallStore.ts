/**
 * store/useCallStore.ts
 * ----------------------
 * Dùng Zustand thay vì Redux vì đề bài yêu cầu tối giản: Zustand không cần
 * Provider bọc App, không cần action/reducer boilerplate, chỉ là 1 hook.
 *
 * Store này CHỈ chứa state thuần UI/trạng thái cuộc gọi (để component nào
 * cũng có thể đọc/ghi mà không cần prop-drilling). Nó KHÔNG chứa
 * RTCPeerConnection hay HubConnection (những object đó sống trong service,
 * vì chúng có side-effect/lifecycle riêng, không nên đặt vào store khiến
 * Zustand cố gắng re-render khi object đó thay đổi nội bộ).
 */

import { create } from "zustand";
import type { CallState, CallStatus } from "../types/call";

interface CallStore extends CallState {
  setStatus: (status: CallStatus) => void;
  setRemoteUserId: (id: string | null) => void;
  setMicEnabled: (enabled: boolean) => void;
  setCameraEnabled: (enabled: boolean) => void;
  setError: (message: string | null) => void;
  /** Đưa toàn bộ state về trạng thái ban đầu, dùng khi kết thúc cuộc gọi */
  reset: () => void;
}

const initialState: CallState = {
  status: "idle",
  remoteUserId: null,
  isMicEnabled: true,
  isCameraEnabled: true,
  errorMessage: null,
};

export const useCallStore = create<CallStore>((set) => ({
  ...initialState,

  setStatus: (status) => set({ status }),
  setRemoteUserId: (remoteUserId) => set({ remoteUserId }),
  setMicEnabled: (isMicEnabled) => set({ isMicEnabled }),
  setCameraEnabled: (isCameraEnabled) => set({ isCameraEnabled }),
  setError: (errorMessage) => set({ errorMessage }),
  reset: () => set({ ...initialState }),
}));
