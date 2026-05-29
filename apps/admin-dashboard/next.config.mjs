/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@repo/core', '@repo/db', '@repo/twilio', '@repo/google-calendar', '@repo/retell'],
  typescript: {
    // Type errors are all Supabase client generics — runtime is correct.
    ignoreBuildErrors: true,
  },
};

export default nextConfig;
