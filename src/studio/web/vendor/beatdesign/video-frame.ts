// KejiCode modifications 2027-01-02: accept local Blob URLs only, bounded duration/pixels/time, reduced previews. Apache-2.0; see adjacent LICENSE.
export type ExtractedVideoFrame = {
  file: File;
  width: number;
  height: number;
  timeSeconds: number;
  durationSeconds: number;
};

const FRAME_EPSILON_SECONDS = 1 / 30;

export const resolveVideoFrameTimestamp = ({
  durationSeconds,
  position,
}: {
  durationSeconds: number;
  position: 'first' | 'last' | number;
}) => {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    throw new Error('Video duration is unavailable');
  }
  if (position === 'first') return Math.min(0.05, durationSeconds / 2);
  if (position === 'last') {
    return Math.max(0, durationSeconds - FRAME_EPSILON_SECONDS);
  }
  if (!Number.isFinite(position)) throw new Error('Frame time is invalid');
  return Math.max(0, Math.min(durationSeconds - FRAME_EPSILON_SECONDS, position));
};

const waitForVideoEvent = (
  video: HTMLVideoElement,
  eventName: 'loadedmetadata' | 'seeked'
) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => { cleanup(); reject(new Error("媒体解码超时，未保存文件")); }, 12000);
    const cleanup = () => {
      clearTimeout(timer);
      video.removeEventListener(eventName, handleSuccess);
      video.removeEventListener('error', handleError);
    };
    const handleSuccess = () => {
      cleanup();
      resolve();
    };
    const handleError = () => {
      cleanup();
      reject(new Error('Video frame could not be decoded'));
    };
    video.addEventListener(eventName, handleSuccess, { once: true });
    video.addEventListener('error', handleError, { once: true });
  });

const canvasToPngBlob = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Video frame could not be encoded'));
    }, 'image/png');
  });

export async function extractVideoFrame({
  url,
  position = 'last',
  filename = 'video-tail-frame.png',
}: {
  url: string;
  position?: 'first' | 'last' | number;
  filename?: string;
}): Promise<ExtractedVideoFrame> {
  if (!url.startsWith('blob:')) throw new Error('仅支持用户选择的本机素材');
  if (typeof document === 'undefined') {
    throw new Error('Video frame extraction requires the local browser runtime');
  }
  const video = document.createElement('video');
  video.preload = 'auto';
  video.muted = true;
  video.playsInline = true;
  const cleanup = () => {
    video.pause();
    video.removeAttribute('src');
    video.load();
  };

  try {
    const metadataReady = waitForVideoEvent(video, 'loadedmetadata');
    video.src = url;
    video.load();
    await metadataReady;
    if (video.videoWidth <= 0 || video.videoHeight <= 0) {
      throw new Error('Video dimensions are unavailable');
    }
    if (!Number.isFinite(video.duration) || video.duration < 4 || video.duration > 60 || video.videoWidth * video.videoHeight > 16_777_216) throw new Error("素材需为 4–60 秒且不超过 1600 万像素；未采样");
    const timeSeconds = resolveVideoFrameTimestamp({
      durationSeconds: video.duration,
      position,
    });
    const seekReady = waitForVideoEvent(video, 'seeked');
    video.currentTime = timeSeconds;
    await seekReady;

    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.max(1,Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1,Math.round(video.videoHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas rendering is unavailable');
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await canvasToPngBlob(canvas);
    return {
      file: new File([blob], filename, { type: 'image/png' }),
      width: canvas.width,
      height: canvas.height,
      timeSeconds,
      durationSeconds: video.duration,
    };
  } finally {
    cleanup();
  }
}
