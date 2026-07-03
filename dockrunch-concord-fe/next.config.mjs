/** @type {import('next').NextConfig} */
// const isDev = process.env.NODE_ENV === "development";

const nextConfig = {
    images: {
        remotePatterns: [
            {
                protocol: 'https',
                hostname: 'res.cloudinary.com',
                port: '',
                pathname: '/**',
            },
            {
                protocol: 'http',
                hostname: 'localhost',
                port: '3000',
                pathname: '/**',
            },
            {
                protocol: 'https',
                hostname: 'randomuser.me',
                port: '',
                pathname: '/**',
            },
        ],
    },
    async redirects() {
        return [
            {
                source: '/document-vault',
                destination: '/loan-queue',
                permanent: true, // Use false for temporary redirect (307), true for permanent (308)
            },
        ]
    },
  //   reactStrictMode: true,
  // experimental: {},
  // webpack(config) {
  //   if (isDev) {
  //     config.devtool = "eval-source-map";
  //   }
  //   return config;
  // },
  // async headers() {
  //   return [
  //     {
  //       source: "/(.*)",
  //       headers: [
  //         {
  //           key: "Content-Security-Policy",
  //           value: isDev
  //             ? "script-src 'self' 'unsafe-eval'; object-src 'none';"
  //             : "script-src 'self'; object-src 'none';",
  //         },
  //       ],
  //     },
  //   ];
  // },
};

export default nextConfig;
