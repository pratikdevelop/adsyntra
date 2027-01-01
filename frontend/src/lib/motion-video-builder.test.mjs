import assert from "node:assert/strict";
import test from "node:test";
import {
  MOTION_VIDEO_DIMENSIONS,
  chooseMotionVideoMimeType,
  renderMotionVideo,
} from "./motion-video-builder.ts";

function installMockBrowser({
  supportedMimeTypes = ["video/webm"],
  chunkBytes = 12_000,
  videoTracks = 1,
  audioTracks = 0,
} = {}) {
  const createdTracks = [];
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
    restore() {
      URL.createObjectURL = originalCreateObjectURL;
      URL.revokeObjectURL = originalRevokeObjectURL;
      delete globalThis.window;
      delete globalThis.Image;
      delete globalThis.MediaRecorder;
      delete globalThis.document;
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
  const env = installMockBrowser({ supportedMimeTypes: ["video/mp4"] });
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
