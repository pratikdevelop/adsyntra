// Tailwind CSS 4 uses the native Oxide binding by default. Some Linux x64
// environments can terminate the PostCSS worker inside that native binding
// (for example, with SIGILL). Prefer the bundled WASI implementation there.
// Set NAPI_RS_FORCE_WASI=false before starting Next.js to opt back into native.
if (
  process.platform === "linux" &&
  process.arch === "x64" &&
  process.env.NAPI_RS_FORCE_WASI === undefined
) {
  process.env.NAPI_RS_FORCE_WASI = "true";
}

const config = {
  plugins: {
    "@tailwindcss/postcss": {},
  },
};

export default config;
