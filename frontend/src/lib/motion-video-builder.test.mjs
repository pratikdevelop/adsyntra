import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";

// Node does not load .ts modules directly in the supported project runtime.
// Transpile this dependency-free browser utility with the project's TypeScript
// compiler so the test remains runnable without adding a TS runtime loader.
const require = createRequire(import.meta.url);
const ts = require("typescript");
const motionVideoSource = await readFile(
  new URL("./motion-video-builder.ts", import.meta.url),
  "utf8",
);
const transpiledMotionVideo = ts.transpileModule(motionVideoSource, {
  compilerOptions: {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2022,
  },
  reportDiagnostics: true,
});
const transpileErrors = (transpiledMotionVideo.diagnostics ?? []).filter(
  (diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error,
);
assert.equal(
  transpileErrors.length,
  0,
  transpileErrors
    .map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"))
    .join("\n"),
);

const {
  MOTION_VIDEO_DIMENSIONS,
  chooseMotionVideoMimeType,
  renderMotionVideo,
} = await import(
  `data:text/javascript;base64,${Buffer.from(transpiledMotionVideo.outputText).toString("base64")}`
);

function installMockBrowser({
  supportedMimeTypes = ["video/webm"],
  chunkBytes = 12_000,
  videoTracks = 1,
  audioTracks = 0,
} = {}) {
  const originalGlobals = {
    window: globalThis.window,
    Image: globalThis.Image,
    MediaRecorder: globalThis.MediaRecorder,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    document: globalThis.document,
  };
  const createdTracks = [];
  const recordedAudioTrackCounts = [];
  const revokedUrls = [];
  const createdObjectUrls = [];

  const mockContext = {
    clearRect() {},
    save() {},
    restore() {},
    drawImage() {},
    createLinearGradient() {
      return { addColorStop() {} };
    },
    fillRect() {},
    beginPath() {},
    arc() {},
    fill() {},
    measureText(text) {
      return { width: String(text).length * 10 };
    },
    fillText() {},
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    fillStyle: "#000",
    shadowColor: "",
    shadowBlur: 0,
    font: "",
    textAlign: "left",
    textBaseline: "top",
  };

  class MockImage {
    naturalWidth = 1080;
    naturalHeight = 1080;
    onload = null;
    onerror = null;
    set src(value) {
      this._src = value;
      queueMicrotask(() => {
        if (String(value).includes("broken")) {
          this.onerror?.(new Error("broken"));
        } else {
          this.onload?.();
        }
      });
    }
    get src() {
      return this._src;
    }
  }

  class MockMediaRecorder {
    static isTypeSupported(type) {
      return supportedMimeTypes.includes(type);
    }
    constructor(stream, options = {}) {
      this.stream = stream;
      recordedAudioTrackCounts.push(stream.getAudioTracks().length);
      this.mimeType = options.mimeType || supportedMimeTypes[0] || "";
      this.state = "inactive";
      this.listeners = new Map();
    }
    addEventListener(event, fn) {
      const list = this.listeners.get(event) ?? [];
      list.push(fn);
      this.listeners.set(event, list);
    }
    emit(event, payload) {
      for (const fn of this.listeners.get(event) ?? []) {
        fn(payload);
      }
    }
    start() {
      this.state = "recording";
    }
    stop() {
      this.state = "inactive";
      if (chunkBytes > 0) {
        const data = new Blob([new Uint8Array(chunkBytes)], { type: this.mimeType });
        this.emit("dataavailable", { data });
      }
      this.emit("stop", {});
    }
  }

  let frameCounter = 0;
  globalThis.window = globalThis;
  globalThis.Image = MockImage;
  globalThis.MediaRecorder = MockMediaRecorder;
  globalThis.requestAnimationFrame = (cb) => {
    frameCounter += 1;
    const base = frameCounter === 1 ? 0 : 25_000;
    queueMicrotask(() => cb(performance.now() + base));
    return frameCounter;
  };
  globalThis.document = {
    createElement(tag) {
      if (tag !== "canvas") throw new Error(`Unexpected tag: ${tag}`);
      return {
        width: 0,
        height: 0,
        getContext() {
          return mockContext;
        },
        captureStream() {
          const tracks = [
            ...Array.from({ length: videoTracks }, () => ({
              kind: "video",
              stopped: false,
              stop() {
                this.stopped = true;
              },
            })),
            ...Array.from({ length: audioTracks }, () => ({
              kind: "audio",
              stopped: false,
              stop() {
                this.stopped = true;
              },
            })),
          ];
          createdTracks.push(...tracks);
          return {
            getTracks: () => [...tracks],
            getVideoTracks: () => tracks.filter((t) => t.kind === "video"),
            getAudioTracks: () => tracks.filter((t) => t.kind === "audio"),
            removeTrack(track) {
              const idx = tracks.indexOf(track);
              if (idx >= 0) tracks.splice(idx, 1);
            },
          };
        },
      };
    },
  };
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  URL.createObjectURL = (blob) => {
    const url = `blob:mock-${createdObjectUrls.length + 1}-${blob.size}`;
    createdObjectUrls.push(url);
    return url;
  };
  URL.revokeObjectURL = (url) => {
    revokedUrls.push(url);
  };

  return {
    createdTracks,
    createdObjectUrls,
    revokedUrls,
    recordedAudioTrackCounts,
    restore() {
      URL.createObjectURL = originalCreateObjectURL;
      URL.revokeObjectURL = originalRevokeObjectURL;
      for (const [key, value] of Object.entries(originalGlobals)) {
        if (value === undefined) delete globalThis[key];
        else globalThis[key] = value;
      }
    },
  };
}

test("MOTION_VIDEO_DIMENSIONS covers 16:9, 9:16, 1:1 and 4:5", () => {
  assert.deepEqual(MOTION_VIDEO_DIMENSIONS["16:9"], { width: 1280, height: 720 });
  assert.deepEqual(MOTION_VIDEO_DIMENSIONS["9:16"], { width: 720, height: 1280 });
  assert.deepEqual(MOTION_VIDEO_DIMENSIONS["1:1"], { width: 1080, height: 1080 });
  assert.deepEqual(MOTION_VIDEO_DIMENSIONS["4:5"], { width: 1080, height: 1350 });
});

test("renderMotionVideo produces silent video-only output and cleans up tracks", async () => {
  const env = installMockBrowser({ supportedMimeTypes: ["video/mp4"], audioTracks: 1 });
  try {
    assert.equal(chooseMotionVideoMimeType(), "video/mp4");
    const result = await renderMotionVideo({
      imageUrl: "data:image/png;base64,AAA",
      imageUrls: [
        "data:image/png;base64,AAA",
        "data:image/png;base64,BBB",
        "data:image/png;base64,CCC",
      ],
      aspectRatio: "4:5",
      headline: "Crafted daily",
      callToAction: "SHOP_NOW",
      durationSeconds: 15,
      showTextOverlay: true,
    });
    assert.equal(result.type, "VIDEO");
    assert.equal(result.mimeType, "video/mp4");
    assert.equal(result.width, 1080);
    assert.equal(result.height, 1350);
    assert.equal(result.durationSeconds, 15);
    assert.equal(result.isPlaceholder, false);
    assert.ok(env.createdTracks.every((t) => t.stopped));
    assert.deepEqual(env.recordedAudioTrackCounts, [0], "MediaRecorder must receive no audio tracks");
    assert.equal(env.createdObjectUrls.length, 1);
  } finally {
    env.restore();
  }
});

test("renderMotionVideo rejects empty recordings and missing video tracks", async () => {
  const emptyEnv = installMockBrowser({ chunkBytes: 100 });
  try {
    await assert.rejects(
      () =>
        renderMotionVideo({
          imageUrl: "data:image/png;base64,AAA",
          aspectRatio: "1:1",
          headline: "",
          callToAction: "",
          showTextOverlay: false,
        }),
      /empty motion video/,
    );
  } finally {
    emptyEnv.restore();
  }

  const noTrackEnv = installMockBrowser({ videoTracks: 0 });
  try {
    await assert.rejects(
      () =>
        renderMotionVideo({
          imageUrl: "data:image/png;base64,AAA",
          aspectRatio: "16:9",
          headline: "",
          callToAction: "",
        }),
      /video track/,
    );
  } finally {
    noTrackEnv.restore();
  }
});

test("chooseMotionVideoMimeType falls back to WebM and handles no advertised type", () => {
  const webmEnv = installMockBrowser({ supportedMimeTypes: ["video/webm"] });
  try {
    assert.equal(chooseMotionVideoMimeType(), "video/webm");
  } finally {
    webmEnv.restore();
  }

  const unsupportedEnv = installMockBrowser({ supportedMimeTypes: [] });
  try {
    assert.equal(chooseMotionVideoMimeType(), undefined);
  } finally {
    unsupportedEnv.restore();
  }
});
