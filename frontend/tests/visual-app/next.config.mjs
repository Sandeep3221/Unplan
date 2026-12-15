import { fileURLToPath } from "node:url";

const nextConfig = {
  agentRules: false,
  experimental: { agentUpgrade: false },
  devIndicators: false,
  env: { NEXT_PUBLIC_API_URL: "http://127.0.0.1:3132/api/v1" },
  turbopack: { root: fileURLToPath(new URL("../../", import.meta.url)) },
};

export default nextConfig;
