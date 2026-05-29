/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@repo/core', '@repo/db', '@repo/twilio', '@repo/google-calendar', '@repo/retell'],
};

export default nextConfig;
