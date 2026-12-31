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

export type MotionAudioResult = {
  type: "AUDIO";
  url: string;
  mimeType: string;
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
  includeBackgroundMusic?: boolean;
  /** Authenticated/private or in-memory audio URL selected by the user. */
  audioTrackUrl?: string;
  /** Instrumental tracks may loop; spoken voiceovers must play only once. */
  loopAudioTrack?: boolean;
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
  // Prefer MP4/H.264 + AAC because Meta and Google accept MP4 for video ads.
  // WebM remains a browser-preview fallback when MP4 recording is unavailable.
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

function chooseAudioMimeType(): string | undefined {
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/ogg;codecs=opus",
    "audio/mp4",
    "audio/webm",
    "audio/ogg",
  ];
  return candidates.find((candidate) => MediaRecorder.isTypeSupported(candidate));
}

/**
 * Record the Studio's original procedural instrumental soundtrack as a
 * standalone audio file. This is not a speech/voice synthesis provider.
 */
export async function generateAmbientAudio(
  durationSeconds: 10 | 15 | 20 = 10,
): Promise<MotionAudioResult> {
  if (typeof window === "undefined" || typeof MediaRecorder === "undefined") {
    throw new Error("This browser does not support standalone audio recording. Try the latest Chrome, Edge or Safari.");
  }
  if (typeof AudioContext === "undefined") {
    throw new Error("This browser does not support the Web Audio API required for audio generation.");
  }

  const audioContext = new AudioContext();
  let destination: MediaStreamAudioDestinationNode | null = null;
  let recorder: MediaRecorder | null = null;
  try {
    await audioContext.resume();
    if (audioContext.state !== "running") {
      throw new Error("The browser did not allow audio generation to start. Retry after interacting with the page.");
    }

    destination = audioContext.createMediaStreamDestination();
    scheduleAmbientSoundtrack(audioContext, destination, durationSeconds);
    if (!destination.stream.getAudioTracks().length) {
      throw new Error("The browser could not create an audio track.");
    }

    const requestedMimeType = chooseAudioMimeType();
    recorder = new MediaRecorder(destination.stream, {
      ...(requestedMimeType ? { mimeType: requestedMimeType } : {}),
      audioBitsPerSecond: 160_000,
    });

    const stopped = new Promise<Blob>((resolve, reject) => {
      const chunks: BlobPart[] = [];
      recorder!.addEventListener("dataavailable", (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      });
      recorder!.addEventListener("error", () => {
        reject(new Error("The browser stopped recording the instrumental track unexpectedly."));
      }, { once: true });
      recorder!.addEventListener("stop", () => {
        const actualMimeType = recorder?.mimeType ||
          chunks.find((chunk) => chunk instanceof Blob && chunk.type)?.type ||
          "";
        if (!actualMimeType) {
          reject(new Error("The browser did not report the generated audio format. No file was saved."));
          return;
        }
        const blob = new Blob(chunks, { type: actualMimeType });
        if (blob.size < 4_000) {
          reject(new Error("The browser produced an empty instrumental track. Please retry."));
          return;
        }
        resolve(blob);
      }, { once: true });
    });

    recorder.start(250);
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, durationSeconds * 1_000 + 220);
    });
    if (recorder.state !== "inactive") recorder.stop();

    const blob = await stopped;
    const actualMimeType = (recorder.mimeType || blob.type).split(";")[0]?.trim().toLowerCase();
    const supportedTypes = new Set(["audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav"]);
    if (!actualMimeType || !supportedTypes.has(actualMimeType)) {
      throw new Error(`The browser generated an unsupported audio format (${actualMimeType || "unknown"}). No audio asset was saved.`);
    }

    const typedBlob = new Blob([blob], { type: actualMimeType });
    return {
      type: "AUDIO",
      url: URL.createObjectURL(typedBlob),
      mimeType: actualMimeType,
      provider: "motion-video-builder",
      fileSizeBytes: typedBlob.size,
      durationSeconds,
      isPlaceholder: false,
    };
  } catch (error) {
    if (recorder && recorder.state !== "inactive") recorder.stop();
    throw error instanceof Error ? error : new Error("Standalone audio generation failed.");
  } finally {
    destination?.stream.getTracks().forEach((track) => track.stop());
    if (audioContext.state !== "closed") {
      await audioContext.close().catch(() => undefined);
    }
  }
}

/**
 * Build a clearly audible, original ambient advertising bed. All audio is
 * synthesised locally and routed into the same MediaStream as the canvas.
 */
function scheduleAmbientSoundtrack(
  audioContext: AudioContext,
  destination: MediaStreamAudioDestinationNode,
  durationSeconds: number,
): void {
  const startAt = audioContext.currentTime + 0.12;
  const endAt = startAt + durationSeconds;
  const compressor = audioContext.createDynamicsCompressor();
  compressor.threshold.setValueAtTime(-18, startAt);
  compressor.knee.setValueAtTime(14, startAt);
  compressor.ratio.setValueAtTime(3.5, startAt);
  compressor.attack.setValueAtTime(0.006, startAt);
  compressor.release.setValueAtTime(0.18, startAt);
  compressor.connect(destination);
  const master = audioContext.createGain();
  master.connect(compressor);
  const padFilter = audioContext.createBiquadFilter();
  padFilter.type = "lowpass";
  padFilter.frequency.setValueAtTime(1_800, startAt);
  padFilter.connect(master);
  const chords = [
    [130.81, 164.81, 196.00],
    [110.00, 130.81, 164.81],
    [87.31, 110.00, 130.81],
    [98.00, 123.47, 146.83],
  ];
  const padLevels = [0.17, 0.14, 0.11];
  for (let voiceIndex = 0; voiceIndex < 3; voiceIndex += 1) {
    const voice = audioContext.createOscillator();
    const voiceGain = audioContext.createGain();
    voice.type = voiceIndex === 0 ? "triangle" : "sine";
    voice.frequency.setValueAtTime(chords[0][voiceIndex], startAt);
    for (let chordIndex = 1; chordIndex < chords.length; chordIndex += 1) {
      const chordAt = startAt + (durationSeconds / chords.length) * chordIndex;
      voice.frequency.setTargetAtTime(chords[chordIndex][voiceIndex], chordAt, 0.28);
    }
    voiceGain.gain.setValueAtTime(padLevels[voiceIndex], startAt);
    voice.connect(voiceGain);
    voiceGain.connect(padFilter);
    voice.start(startAt);
    voice.stop(endAt + 0.08);
  }
  const bassRoots = [65.41, 55.00, 43.65, 49.00];
  for (let beatIndex = 0; ; beatIndex += 1) {
    const beatAt = startAt + beatIndex * (durationSeconds / 4);
    if (beatAt + 0.48 >= endAt) break;
    const bass = audioContext.createOscillator();
    const envelope = audioContext.createGain();
    bass.type = "sine";
    bass.frequency.setValueAtTime(bassRoots[beatIndex % bassRoots.length], beatAt);
    envelope.gain.setValueAtTime(0.0001, beatAt);
    envelope.gain.linearRampToValueAtTime(0.28, beatAt + 0.035);
    envelope.gain.exponentialRampToValueAtTime(0.0001, beatAt + 0.46);
    bass.connect(envelope);
    envelope.connect(master);
    bass.start(beatAt);
    bass.stop(beatAt + 0.48);
  }
  const melody = [523.25, 659.25, 783.99, 659.25, 587.33, 698.46, 880.00, 698.46, 523.25, 659.25, 783.99, 987.77];
  const beatSeconds = 0.38;
  for (let noteIndex = 0; ; noteIndex += 1) {
    const noteAt = startAt + noteIndex * beatSeconds;
    if (noteAt + 0.30 >= endAt) break;
    const fundamental = audioContext.createOscillator();
    const harmonic = audioContext.createOscillator();
    const envelope = audioContext.createGain();
    const tone = audioContext.createGain();
    fundamental.type = "sine";
    harmonic.type = "triangle";
    const frequency = melody[noteIndex % melody.length];
    fundamental.frequency.setValueAtTime(frequency, noteAt);
    harmonic.frequency.setValueAtTime(frequency * 2, noteAt);
    tone.gain.setValueAtTime(0.7, noteAt);
    envelope.gain.setValueAtTime(0.0001, noteAt);
    envelope.gain.linearRampToValueAtTime(0.34, noteAt + 0.018);
    envelope.gain.exponentialRampToValueAtTime(0.0001, noteAt + 0.29);
    fundamental.connect(tone);
    harmonic.connect(tone);
    tone.connect(envelope);
    envelope.connect(master);
    fundamental.start(noteAt);
    harmonic.start(noteAt);
    fundamental.stop(noteAt + 0.31);
    harmonic.stop(noteAt + 0.31);
  }
  master.gain.setValueAtTime(0.0001, startAt);
  master.gain.linearRampToValueAtTime(0.72, startAt + 0.45);
  master.gain.setValueAtTime(0.72, Math.max(startAt + 0.6, endAt - 0.65));
  master.gain.linearRampToValueAtTime(0.0001, endAt);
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
  const eased = sceneProgress * sceneProgress * (3 - 2 * sceneProgress);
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
  const dimensions: Record<MotionVideoAspectRatio, { width: number; height: number }> = {
    "16:9": { width: 1280, height: 720 },
    "9:16": { width: 720, height: 1280 },
    "1:1": { width: 1080, height: 1080 },
    "4:5": { width: 1080, height: 1350 },
  };
  const { width, height } = dimensions[options.aspectRatio];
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
  const canvasStream = canvas.captureStream(30);
  const includeAudio = Boolean(options.audioTrackUrl) || options.includeBackgroundMusic !== false;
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
      if (options.audioTrackUrl) {
        const response = await fetch(options.audioTrackUrl);
        if (!response.ok) throw new Error("The selected audio asset could not be loaded. Choose another audio track and retry.");
        const encodedAudio = await response.arrayBuffer();
        const audioBuffer = await audioContext.decodeAudioData(encodedAudio);
        const source = audioContext.createBufferSource();
        const trackGain = audioContext.createGain();
        source.buffer = audioBuffer;
        source.loop = options.loopAudioTrack !== false && audioBuffer.duration < durationSeconds;
        trackGain.gain.setValueAtTime(0.9, audioContext.currentTime);
        source.connect(trackGain);
        trackGain.connect(audioDestination);
        source.start(audioContext.currentTime + 0.12);
      } else {
        scheduleAmbientSoundtrack(audioContext, audioDestination, durationSeconds);
      }
      const audioTrack = audioDestination.stream.getAudioTracks()[0];
      if (!audioTrack) throw new Error("The browser could not create an audio track for this video.");
      audioTrack.enabled = true;
    }
    recordingStream = new MediaStream([
      ...canvasStream.getVideoTracks(),
      ...(audioDestination?.stream.getAudioTracks() ?? []),
    ]);
    if (includeAudio && recordingStream.getAudioTracks().length === 0) {
      throw new Error("The video recorder did not receive the soundtrack track. Please retry or choose No audio.");
    }
    const mimeType = chooseMimeType(includeAudio);
    const recorderOptions: MediaRecorderOptions = {
      videoBitsPerSecond: options.aspectRatio === "9:16" ? 3_500_000 : 4_500_000,
      ...(includeAudio ? { audioBitsPerSecond: 192_000 } : {}),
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
    recordingStream?.getTracks().forEach((track) => track.stop());
    canvasStream.getTracks().forEach((track) => track.stop());
    audioDestination?.stream.getTracks().forEach((track) => track.stop());
    if (ownsAudioContext && audioContext && audioContext.state !== "closed") await audioContext.close().catch(() => undefined);
  }
}
