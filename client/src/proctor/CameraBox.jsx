import { VideoOff } from 'lucide-react';
import { useEffect } from 'react';

/** The student's own view of the camera, mirrored like a mirror. `videoRef` is also what the checks read. */
export function CameraBox({ stream, videoRef, label, ok = true }) {
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !stream) return;
    video.srcObject = stream;
    video.play().catch(() => {}); // muted video is allowed to play by itself
  }, [stream, videoRef]);

  return (
    <div className={`pr-cam${stream ? '' : ' off'}`}>
      {stream
        ? <video ref={videoRef} muted playsInline autoPlay aria-label="Your camera" />
        : <VideoOff aria-hidden="true" />}
      {label && <em className={ok ? '' : 'no'} role="status"><i aria-hidden="true" />{label}</em>}
    </div>
  );
}
