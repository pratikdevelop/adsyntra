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
  durationSeconds?: 10 | 15 | 20;
  includeBackgroundMusic?: boolean;
  showTextOverlay?: boolean;
  audioContext?: AudioContext;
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

function chooseMimeType(includeAudio: boolean): string | undefined {
  const candidates = includeAudio
    ? [
        "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
        "video/mp4",
        "video/webm;codecs=vp9,opus",
        "video/webm;codecs=vp8,opus",
        "video/webm",
      ]
    : [
        "video/mp4;codecs=avc1.42E01E",
        "video/mp4",
        "video/webm;codecs=vp9",
        "video/webm;codecs=vp8",
        "video/webm",
      ];
  return candidates.find((candidate) => MediaRecorder.isTypeSupported(candidate));
}

/** Create a soft, original ambient instrumental track with Web Audio. */
function scheduleAmbientSoundtrack(audioContext: AudioContext, destination: MediaStreamAudioDestinationNode, durationSeconds: number): void {
  const startAt = audioContext.currentTime + 0.08;
  const endAt = startAt + durationSeconds;
  const master = audioContext.createGain();
  master.gain.setValueAtTime(0.0001, startAt);
  master.gain.linearRampToValueAtTime(0.55, startAt + 0.8);
  master.gain.setValueAtTime(0.55, Math.max(startAt + 0.9, endAt - 0.8));
  master.gain.linearRampToValueAtTime(0.0001, endAt);
  master.connect(destination);
  const progression = [
    [130.81, 164.81, 196.0],
    [110.0, 130.81, 164.81],
    [87.31, 110.0, 130.81],
    [98.0, 123.47, 146.83],
  ];
  const padLevels = [0.12, 0.095, 0.075];
  progression[0].forEach((frequency, voiceIndex) => {
    const oscillator = audioContext.createOscillator();
    const voiceGain = audioContext.createGain();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(frequency, startAt);
    for (let chordIndex = 1; chordIndex < progression.length; chordIndex += 1) {
      const chordAt = startAt + (durationSeconds / progression.length) * chordIndex;
      oscillator.frequency.setTargetAtTime(progression[chordIndex][voiceIndex], chordAt, 0.4);
    }
    voiceGain.gain.setValueAtTime(padLevels[voiceIndex], startAt);
    oscillator.connect(voiceGain);
    voiceGain.connect(master);
    oscillator.start(startAt);
    oscillator.stop(endAt + 0.05);
  });
  const melody = [523.25, 659.25, 783.99, 659.25, 493.88, 587.33, 698.46, 587.33];
  const beatSeconds = 0.46;
  for (let noteIndex = 0; ; noteIndex += 1) {
    const noteAt = startAt + noteIndex * beatSeconds;
    if (noteAt + 0.34 >= endAt) break;
    const note = audioContext.createOscillator();
    const envelope = audioContext.createGain();
    note.type = "triangle";
    note.frequency.setValueAtTime(melody[noteIndex % melody.length], noteAt);
    envelope.gain.setValueAtTime(0.0001, noteAt);
    envelope.gain.linearRampToValueAtTime(0.15, noteAt + 0.025);
    envelope.gain.exponentialRampToValueAtTime(0.0001, noteAt + 0.34);
    note.connect(envelope);
    envelope.connect(master);
    note.start(noteAt);
    note.stop(noteAt + 0.36);
  }
}

function drawMotionFrame(
  context: CanvasRenderingContext2D,
  image: HTMLImageElement,
  width: number,
  height: number,
  progress: number,
  headline: string,
  callToAction: string,
  showTextOverlay: boolean,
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
  if (typeof window === "undefined" || typeof MediaRecorder === "undefined") throw new Error("This browser does not support in-browser video rendering. Try the latest Chrome, Edge, or Safari.");
  const canvas = document.createElement("canvas");
  const width = options.aspectRatio === "9:16" ? 720 : 1280;
  const height = options.aspectRatio === "9:16" ? 1280 : 720;
  canvas.width = width;
  canvas.height = height;
  if (typeof canvas.captureStream !== "function") throw new Error("This browser cannot record canvas video. Try the latest Chrome, Edge, or Safari.");
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("Unable to initialize the motion-video canvas.");
  const image = await loadImage(options.imageUrl);
  const durationSeconds = options.durationSeconds ?? 10;
  const canvasStream = canvas.captureStream(30);
  const includeAudio = options.includeBackgroundMusic !== false;
  let audioContext: AudioContext | null = null;
  let ownsAudioContext = false;
  let audioDestination: MediaStreamAudioDestinationNode | null = null;
  let recordingStream: MediaStream | null = null;
  let recorder: MediaRecorder | null = null;
  try {
    if (includeAudio) {
      if (typeof AudioContext === "undefined") throw new Error("This browser does not support the Web Audio API required for video background audio.");
      audioContext = options.audioContext ?? new AudioContext();
      ownsAudioContext = !options.audioContext;
      await audioContext.resume();
      if (audioContext.state !== "running") throw new Error("The browser did not allow the soundtrack to start. Retry the video render or choose No audio.");
      audioDestination = audioContext.createMediaStreamDestination();
      scheduleAmbientSoundtrack(audioContext, audioDestination, durationSeconds);
    }
    recordingStream = new MediaStream([
      ...canvasStream.getVideoTracks(),
      ...(audioDestination?.stream.getAudioTracks() ?? []),
    ]);
    const mimeType = chooseMimeType(includeAudio);
    const recorderOptions: MediaRecorderOptions = {
      videoBitsPerSecond: options.aspectRatio === "9:16" ? 3_500_000 : 4_500_000,
      ...(includeAudio ? { audioBitsPerSecond: 128_000 } : {}),
      ...(mimeType ? { mimeType } : {}),
    };
    recorder = new MediaRecorder(recordingStream, recorderOptions);
    const chunks: BlobPart[] = [];
    const stopped = new Promise<Blob>((resolve, reject) => {
      recorder?.addEventListener("dataavailable", (event) => { if (event.data.size > 0) chunks.push(event.data); });
      recorder?.addEventListener("error", () => reject(new Error("The browser stopped recording the motion video unexpectedly.")), { once: true });
      recorder?.addEventListener("stop", () => {
        const blob = new Blob(chunks, { type: recorder?.mimeType || mimeType || "video/webm" });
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
          drawMotionFrame(context, image, width, height, progress, options.headline, options.callToAction, options.showTextOverlay !== false);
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
    const resolvedMimeType = blob.type.split(";")[0] || "video/webm";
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
    recordingStream?.getTracks().forEach((track) => track.stop());
    canvasStream.getTracks().forEach((track) => track.stop());
    audioDestination?.stream.getTracks().forEach((track) => track.stop());
    if (ownsAudioContext && audioContext && audioContext.state !== "closed") await audioContext.close().catch(() => undefined);
  }
}
