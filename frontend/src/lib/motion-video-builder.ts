export type MotionVideoAspectRatio = "16:9" | "9:16" | "1:1" | "4:5";

export type MotionVideoResult = {
  type: "VIDEO";
  url: string;
  mimeType: string;
  width: number;
  height: number;
  aspectRatio: MotionVideoAspectRatio;
  provider: "motion-video-builder";
  fileSizeBytes: number;
  durationSeconds: number;
  isPlaceholder: false;
};


type MotionVideoOptions = {
  imageUrl: string;
  /** Ordered storyboard frames; imageUrl remains the backward-compatible fallback. */
  imageUrls?: string[];
  aspectRatio: MotionVideoAspectRatio;
  headline: string;
  callToAction: string;
  durationSeconds?: 10 | 15 | 20;
  showTextOverlay?: boolean;
};

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("The motion source image could not be loaded."));
    image.src = src;
  });
}

function wrapText(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";

  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && context.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = word;
      if (lines.length === maxLines) break;
    } else {
      line = candidate;
    }
  }

  if (lines.length < maxLines && line) lines.push(line);
  const renderedWords = lines.join(" ").split(/\s+/).length;
  if (renderedWords < words.length && lines.length) {
    let last = lines[lines.length - 1];
    while (last.length && context.measureText(`${last}…`).width > maxWidth) {
      last = last.slice(0, -1);
    }
    lines[lines.length - 1] = `${last.trim()}…`;
  }

  return lines;
}

export const MOTION_VIDEO_DIMENSIONS: Record<MotionVideoAspectRatio, { width: number; height: number }> = {
  "16:9": { width: 1280, height: 720 },
  "9:16": { width: 720, height: 1280 },
  "1:1": { width: 1080, height: 1080 },
  "4:5": { width: 1080, height: 1350 },
};

export function chooseMotionVideoMimeType(): string | undefined {
  // First-release motion renders are video-only and contain no audio track.
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return undefined;
  }
  const candidates = [
    "video/mp4;codecs=avc1.42E01E",
    "video/mp4",
    "video/webm;codecs=vp9",
    "video/webm;codecs=vp8",
    "video/webm",
  ];
  return candidates.find((candidate) => MediaRecorder.isTypeSupported(candidate));
}


function drawMotionFrame(
  context: CanvasRenderingContext2D,
  images: HTMLImageElement[],
  width: number,
  height: number,
  progress: number,
  headline: string,
  callToAction: string,
  showTextOverlay: boolean,
): void {
  const sceneCount = Math.max(1, images.length);
  const timeline = Math.min(sceneCount - 0.000001, progress * sceneCount);
  const sceneIndex = Math.max(0, Math.floor(timeline));
  const sceneProgress = timeline - sceneIndex;
  const shots = [
    { from: 1.08, to: 1.28, xFrom: -0.045, xTo: 0.025, yFrom: 0.015, yTo: -0.020 },
    { from: 1.12, to: 1.32, xFrom: 0.035, xTo: -0.030, yFrom: -0.015, yTo: 0.020 },
    { from: 1.06, to: 1.22, xFrom: -0.020, xTo: 0.030, yFrom: 0.020, yTo: -0.012 },
  ];

  const drawScene = (
    index: number,
    localProgress: number,
    opacity: number,
  ) => {
    const image = images[index];
    if (!image) return;
    const shot = shots[index % shots.length];
    const localEase = localProgress * localProgress * (3 - 2 * localProgress);
    const breathing = Math.sin(localProgress * Math.PI) * 0.012;
    const zoom = shot.from + (shot.to - shot.from) * localEase + breathing;
    const horizontalDrift = (shot.xFrom + (shot.xTo - shot.xFrom) * localEase) * width;
    const verticalDrift = (shot.yFrom + (shot.yTo - shot.yFrom) * localEase) * height;
    const baseScale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
    const drawWidth = image.naturalWidth * baseScale * zoom;
    const drawHeight = image.naturalHeight * baseScale * zoom;
    const drawX = (width - drawWidth) / 2 + horizontalDrift;
    const drawY = (height - drawHeight) / 2 + verticalDrift;
    context.save();
    context.globalAlpha = opacity;
    context.drawImage(image, drawX, drawY, drawWidth, drawHeight);
    context.restore();
  };

  context.clearRect(0, 0, width, height);
  drawScene(sceneIndex, sceneProgress, 1);

  // Crossfade into the next distinct storyboard frame instead of repeatedly
  // zooming the same still for the entire video.
  const nextSceneIndex = sceneIndex + 1;
  const transitionProgress = Math.max(0, Math.min(1, (sceneProgress - 0.82) / 0.18));
  if (nextSceneIndex < sceneCount && transitionProgress > 0) {
    drawScene(nextSceneIndex, transitionProgress * 0.22, transitionProgress);
  }

  context.save();
  context.globalCompositeOperation = "screen";
  const sweepX = -width * 0.65 + progress * width * 2.3;
  const sweep = context.createLinearGradient(sweepX - width * 0.20, 0, sweepX + width * 0.20, height);
  sweep.addColorStop(0, "rgba(255,255,255,0)");
  sweep.addColorStop(0.48, "rgba(210,230,255,0.10)");
  sweep.addColorStop(1, "rgba(255,255,255,0)");
  context.fillStyle = sweep;
  context.fillRect(0, 0, width, height);
  for (let particle = 0; particle < 20; particle += 1) {
    const seedX = (particle * 167.7 + 41) % width;
    const seedY = (particle * 91.3 + 23) % height;
    const x = (seedX + progress * width * (particle % 2 ? 0.12 : -0.08) + width) % width;
    const y = (seedY - progress * height * (0.08 + (particle % 5) * 0.018) + height) % height;
    const shimmer = 0.03 + (0.5 + 0.5 * Math.sin(progress * 8 + particle)) * 0.06;
    context.globalAlpha = shimmer;
    context.fillStyle = "#ffffff";
    context.beginPath();
    context.arc(x, y, 1.5 + (particle % 3), 0, Math.PI * 2);
    context.fill();
  }
  context.restore();

  if (!showTextOverlay) return;

  const shade = context.createLinearGradient(0, height * 0.42, 0, height);
  shade.addColorStop(0, "rgba(6, 10, 20, 0)");
  shade.addColorStop(0.56, "rgba(6, 10, 20, 0.38)");
  shade.addColorStop(1, "rgba(6, 10, 20, 0.82)");
  context.fillStyle = shade;
  context.fillRect(0, 0, width, height);

  const scale = width <= 720 ? 1 : width / 1280;
  const left = width * 0.075;
  const titleFontSize = Math.round(48 * scale);
  context.save();
  context.textAlign = "left";
  context.textBaseline = "top";
  context.fillStyle = "#ffffff";
  context.shadowColor = "rgba(0,0,0,0.35)";
  context.shadowBlur = 16 * scale;
  context.font = `700 ${titleFontSize}px Inter, Arial, sans-serif`;
  const lines = wrapText(context, headline || "Discover the collection", width * 0.82, 2);
  const titleEntrance = Math.max(0, Math.min(1, (progress - 0.08) / 0.18));
  const titleEase = 1 - Math.pow(1 - titleEntrance, 3);
  const titleTop = height * 0.69 + (1 - titleEase) * height * 0.09;
  const lineHeight = titleFontSize * 1.18;
  context.globalAlpha = titleEase;
  lines.forEach((line, index) => {
    context.fillText(line, left, titleTop + index * lineHeight, width * 0.84);
  });

  const cta = (callToAction || "Learn More").replaceAll("_", " ").trim();
  context.font = `700 ${Math.round(21 * scale)}px Inter, Arial, sans-serif`;
  const buttonWidth = Math.min(width * 0.82, context.measureText(cta).width + 44 * scale);
  const buttonHeight = 48 * scale;
  const ctaEntrance = Math.max(0, Math.min(1, (progress - 0.58) / 0.18));
  const ctaEase = 1 - Math.pow(1 - ctaEntrance, 3);
  const buttonTop = height - buttonHeight - height * 0.065 + (1 - ctaEase) * 24 * scale;
  context.globalAlpha = ctaEase;
  context.shadowBlur = 0;
  context.fillStyle = "rgba(255,255,255,0.96)";
  context.fillRect(left, buttonTop, buttonWidth, buttonHeight);
  context.fillStyle = "#111827";
  context.textBaseline = "middle";
  context.fillText(cta, left + 22 * scale, buttonTop + buttonHeight / 2, buttonWidth - 36 * scale);
  context.restore();

  context.fillStyle = "rgba(255,255,255,0.38)";
  context.fillRect(0, height - 5 * scale, width, 5 * scale);
  context.fillStyle = "rgba(255,255,255,0.95)";
  context.fillRect(0, height - 5 * scale, width * progress, 5 * scale);

  const fade = Math.min(1, progress * 8, (1 - progress) * 8);
  if (fade < 1) {
    context.fillStyle = `rgba(0,0,0,${1 - Math.max(0, fade)})`;
    context.fillRect(0, 0, width, height);
  }
}

/**
 * Render a browser-recorded video from ordered storyboard images. MP4 is selected
 * only when the current browser advertises support; WebM is the compatible
 * fallback and is already accepted by AdSyntra's Asset Library.
 */
export async function renderMotionVideo(options: MotionVideoOptions): Promise<MotionVideoResult> {
  if (typeof window === "undefined" || typeof MediaRecorder === "undefined") throw new Error("This browser does not support in-browser video rendering. Try the latest Chrome, Edge, or Safari.");
  const canvas = document.createElement("canvas");
  const { width, height } = MOTION_VIDEO_DIMENSIONS[options.aspectRatio];
  canvas.width = width;
  canvas.height = height;
  if (typeof canvas.captureStream !== "function") throw new Error("This browser cannot record canvas video. Try the latest Chrome, Edge, or Safari.");
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("Unable to initialize the motion-video canvas.");
  const requestedImageUrls = (options.imageUrls?.length ? options.imageUrls : [options.imageUrl])
    .filter((url) => typeof url === "string" && url.trim())
    .slice(0, 3);
  if (requestedImageUrls.length === 0) throw new Error("At least one storyboard image is required to render the video.");
  const images = await Promise.all(requestedImageUrls.map(loadImage));
  const durationSeconds = options.durationSeconds ?? 10;
  const recordingStream = canvas.captureStream(30);
  if (recordingStream.getVideoTracks().length === 0) {
    recordingStream.getTracks().forEach((track) => track.stop());
    throw new Error("The browser could not create a video track for motion rendering.");
  }
  // Ensure first-release motion renders remain strictly video-only and silent.
  recordingStream.getAudioTracks().forEach((track) => {
    track.stop();
    recordingStream.removeTrack(track);
  });
  let recorder: MediaRecorder | null = null;
  try {
    const mimeType = chooseMotionVideoMimeType();
    const recorderOptions: MediaRecorderOptions = {
      videoBitsPerSecond: options.aspectRatio === "9:16" ? 3_500_000 : 4_500_000,
      ...(mimeType ? { mimeType } : {}),
    };
    recorder = new MediaRecorder(recordingStream, recorderOptions);
    const chunks: BlobPart[] = [];

    let observedChunkMimeType = "";
    const stopped = new Promise<Blob>((resolve, reject) => {
      recorder?.addEventListener("dataavailable", (event) => {
        if (event.data.size > 0) {
          chunks.push(event.data);
          if (!observedChunkMimeType && event.data.type) observedChunkMimeType = event.data.type;
        }
      });
      recorder?.addEventListener("error", () => reject(new Error("The browser stopped recording the motion video unexpectedly.")), { once: true });
      recorder?.addEventListener("stop", () => {
        const actualMimeType = recorder?.mimeType || observedChunkMimeType;
        const normalizedMimeType = actualMimeType.split(";")[0]?.trim().toLowerCase();
        if (!normalizedMimeType || !["video/mp4", "video/webm"].includes(normalizedMimeType)) {
          reject(new Error("The browser did not report a supported MP4 or WebM recording format. No video was saved."));
          return;
        }
        const blob = new Blob(chunks, { type: normalizedMimeType });
        if (blob.size < 8_000) reject(new Error("The browser produced an empty motion video. Please retry."));
        else resolve(blob);
      }, { once: true });
    });
    recorder.start(250);
    await new Promise<void>((resolve, reject) => {
      const startedAt = performance.now();
      const durationMs = durationSeconds * 1000;
      const draw = (now: number) => {
        const progress = Math.min(1, (now - startedAt) / durationMs);
        try {
          drawMotionFrame(context, images, width, height, progress, options.headline, options.callToAction, options.showTextOverlay !== false);
        } catch {
          if (recorder && recorder.state !== "inactive") recorder.stop();
          reject(new Error("The motion video could not be rendered."));
          return;
        }
        if (progress >= 1) {
          if (recorder && recorder.state !== "inactive") recorder.stop();
          resolve();
        } else requestAnimationFrame(draw);
      };
      requestAnimationFrame(draw);
    });
    const blob = await stopped;
    const resolvedMimeType = blob.type.split(";")[0]?.trim().toLowerCase();
    if (!resolvedMimeType || !["video/mp4", "video/webm"].includes(resolvedMimeType)) {
      throw new Error("The rendered video has an unsupported or unknown MIME type.");
    }
    return {
      type: "VIDEO",
      url: URL.createObjectURL(blob),
      mimeType: resolvedMimeType,
      width,
      height,
      aspectRatio: options.aspectRatio,
      provider: "motion-video-builder",
      fileSizeBytes: blob.size,
      durationSeconds,
      isPlaceholder: false,
    };
  } catch (error) {
    if (recorder && recorder.state !== "inactive") recorder.stop();
    throw error instanceof Error ? error : new Error("Motion-video rendering failed.");
  } finally {
    recordingStream.getTracks().forEach((track) => track.stop());
  }
}
