/**
 * components/VideoPlayer.tsx
 * ----------------------------
 * Component "dumb" (không chứa logic nghiệp vụ) — chỉ nhận vào 1 ref
 * và render thẻ <video>. Việc gán srcObject = MediaStream được thực hiện
 * ở hook (useCall) thông qua ref, KHÔNG qua props/state, vì MediaStream
 * là một đối tượng "sống" (thay đổi track bên trong) mà React không cần
 * và không nên theo dõi để re-render.
 */

import { forwardRef } from "react";

interface VideoPlayerProps {
  label: string;
  /** Video của chính mình cần muted để tránh vọng âm (nghe lại tiếng mình) */
  muted?: boolean;
  isCameraOff?: boolean;
}

export const VideoPlayer = forwardRef<HTMLVideoElement, VideoPlayerProps>(
  ({ label, muted = false, isCameraOff = false }, ref) => {
    return (
      <div className="video-tile">
        <video
          ref={ref}
          autoPlay
          playsInline
          muted={muted}
          className={`video-tile__video ${isCameraOff ? "video-tile__video--hidden" : ""}`}
        />
        {isCameraOff && (
          <div className="video-tile__placeholder">Camera đang tắt</div>
        )}
        <span className="video-tile__label">{label}</span>
      </div>
    );
  },
);

VideoPlayer.displayName = "VideoPlayer";
