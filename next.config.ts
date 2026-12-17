import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  // Keep the dev-mode badge off the sidebar's bottom link.
  devIndicators: { position: "bottom-right" },
}

export default nextConfig
