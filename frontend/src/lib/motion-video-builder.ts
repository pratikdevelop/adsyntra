export type MotionVideoAspectRatio = "16:9" | "9:16";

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
  aspectRatio: MotionVideoAspectRatio;
  headline: string;
  callToAction: string;
  durationSeconds?: number;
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
  const words = text.trim().split(/\\s+/).filter(Boolean);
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
  const renderedWords = lines.join(" ").split(/\\s+/).length;
  if (renderedWords < words.length && lines.length) {
    let last = lines[lines.length - 1];
    while (last.length && context.measureText(`${last}…`).width > maxWidth) {
      last = last.slice(0, -1);
    }
    lines[lines.length - 1] = `${last.trim()}…`;
  }

  return lines;
}

function chooseMimeType(): string | undefined {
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
  image: HTMLImageElement,
  width: number,
  height: number,
  progress: number,
  headline: string,
  callToAction: string,
): void {
  const baseScale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const zoom = 1 + 0.075 * progress;
  const drawWidth = image.naturalWidth * baseScale * zoom;
  const drawHeight = image.naturalHeight * baseScale * zoom;
  const horizontalDrift = (progress - 0.5) * width * 0.035;
  const verticalDrift = (0.5 - progress) * height * 0.018;

  context.clearRect(0, 0, width, height);
  context.drawImage(
    image,
    (width - drawWidth) / 2 + horizontalDrift,
    (height - drawHeight) / 2 + verticalDrift,
    drawWidth,
    drawHeight,
  );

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
  const titleTop = height * (progress < 0.18 ? 0.73 + (0.18 - progress) * 0.18 : 0.70);
  const lineHeight = titleFontSize * 1.18;
  const entrance = Math.min(1, progress / 0.16);
  context.globalAlpha = entrance;
  lines.forEach((line, index) => {
    context.fillText(line, left, titleTop + index * lineHeight, width * 0.84);
  });

  const cta = (callToAction || "Learn More").replaceAll("_", " ").trim();
  context.font = `700 ${Math.round(21 * scale)}px Inter, Arial, sans-serif`;
  const buttonWidth = Math.min(width * 0.82, context.measureText(cta).width + 44 * scale);
  const buttonHeight = 48 * scale;
  const buttonTop = height - buttonHeight - height * 0.065;
  context.shadowBlur = 0;
  context.fillStyle = "rgba(255,255,255,0.96)";
  context.fillRect(left, buttonTop, buttonWidth, buttonHeight);
  context.fillStyle = "#111827";
  context.textBaseline = "middle";
  context.fillText(cta, left + 22 * scale, buttonTop + buttonHeight / 2, buttonWidth - 36 * scale);
  context.restore();

  const fade = Math.min(1, progress * 8, (1 - progress) * 8);
  if (fade < 1) {
    context.fillStyle = `rgba(0,0,0,${1 - Math.max(0, fade)})`;
    context.fillRect(0, 0, width, height);
  }
}

/**
 * Render a real browser-recorded video from a source image. MP4 is selected
 * only when the current browser advertises support; WebM is the compatible
 * fallback and is already accepted by AdSyntra's Asset Library.
 */
export async function renderMotionVideo(options: MotionVideoOptions): Promise<MotionVideoResult> {
  if (typeof window === "undefined" || typeof MediaRecorder === "undefined") {
    throw new Error("This browser does not support in-browser video rendering. Try the latest Chrome, Edge, or Safari.");
  }

  const canvas = document.createElement("canvas");
  const width = options.aspectRatio === "9:16" ? 720 : 1280;
  const height = options.aspectRatio === "9:16" ? 1280 : 720;
  canvas.width = width;
  canvas.height = height;

  if (typeof canvas.captureStream !== "function") {
    throw new Error("This browser cannot record canvas video. Try the latest Chrome, Edge, or Safari.");
  }

  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("Unable to initialize the motion-video canvas.");

  const image = await loadImage(options.imageUrl);
  const durationSeconds = Math.min(8, Math.max(4, options.durationSeconds ?? 6));
  const stream = canvas.captureStream(30);
  const mimeType = chooseMimeType();
  const recorderOptions: MediaRecorderOptions = {
    videoBitsPerSecond: options.aspectRatio === "9:16" ? 3_500_000 : 4_500_000,
    ...(mimeType ? { mimeType } : {}),
  };

  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(stream, recorderOptions);
  } catch {
    stream.getTracks().forEach((track) => track.stop());
    throw new Error("This browser could not start a compatible MP4/WebM recorder.");
  }

  const chunks: BlobPart[] = [];
  const stopped = new Promise<Blob>((resolve, reject) => {
    recorder.addEventListener("dataavailable", (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    });
    recorder.addEventListener("error", () => reject(new Error("The browser stopped recording the motion video unexpectedly.")), { once: true });
    recorder.addEventListener("stop", () => {
      const blob = new Blob(chunks, { type: recorder.mimeType || mimeType || "video/webm" });
      if (blob.size < 8_000) {
        reject(new Error("The browser produced an empty motion video. Please retry."));
      } else {
        resolve(blob);
      }
    }, { once: true });
  });

  try {
    recorder.start(250);
    await new Promise<void>((resolve, reject) => {
      const startedAt = performance.now();
      const durationMs = durationSeconds * 1000;
      const draw = (now: number) => {
        const progress = Math.min(1, (now - startedAt) / durationMs);
        try {
          drawMotionFrame(
            context,
            image,
            width,
            height,
            progress,
            options.headline,
            options.callToAction,
          );
        } catch {
          if (recorder.state !== "inactive") recorder.stop();
          reject(new Error("The motion video could not be rendered."));
          return;
        }

        if (progress >= 1) {
          if (recorder.state !== "inactive") recorder.stop();
          resolve();
        } else {
          requestAnimationFrame(draw);
        }
      };
      requestAnimationFrame(draw);
    });

    const blob = await stopped;
    const resolvedMimeType = blob.type.split(";")[0] || "video/webm";
    const extension = resolvedMimeType === "video/mp4" ? "MP4" : "WebM";
    const url = URL.createObjectURL(blob);
    return {
      type: "VIDEO",
      url,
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
    if (recorder.state !== "inactive") recorder.stop();
    throw error instanceof Error ? error : new Error("Motion-video rendering failed.");
  } finally {
    stream.getTracks().forEach((track) => track.stop());
  }
}
