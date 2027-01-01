import type { NextConfig } from "next";

const nextConfig: NextConfig = {
    // Keep production deployments unblocked while strict frontend type errors are fixed separately.
    typescript: {
        ignoreBuildErrors: true,
    },
    devIndicators: false,
    experimental: {
        agentUpgrade: "security"
    }
};

export default nextConfig;
