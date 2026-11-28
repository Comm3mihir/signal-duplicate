const { PHASE_DEVELOPMENT_SERVER } = require("next/constants");

module.exports = (phase) => {
  const backend = (process.env.SIGNAL_BACKEND_URL || process.env.NEXT_PUBLIC_API_URL ||
    (phase === PHASE_DEVELOPMENT_SERVER ? "http://127.0.0.1:8000" : "https://signal-intelligence-engine.onrender.com"))
    .trim().replace(/\/+$/, "");

  return {
    reactStrictMode: true,
    skipTrailingSlashRedirect: true,
    async rewrites() {
      return [
        { source: "/backend-health", destination: `${backend}/` },
        {
          source: "/api/:resource(intelligence|signals|risks|organisations|chat)/",
          destination: `${backend}/api/:resource/`,
        },
        { source: "/api/:path*", destination: `${backend}/api/:path*` },
      ];
    },
  };
};
