import { CheckServiceAreaInput, buildSuccess } from '@repo/core';
import { createServiceClient } from '@repo/db';
import { withVoiceTool } from '@/lib/voice-tool-handler';

export const POST = withVoiceTool(
  'check_service_area',
  CheckServiceAreaInput,
  async (args, ctx) => {
    const db = createServiceClient();

    const { data: area } = await db
      .from('service_areas')
      .select('id')
      .eq('tenant_id', ctx.tenantId)
      .eq('zip_code', args.zip)
      .maybeSingle();

    if (area !== null && area !== undefined) {
      return buildSuccess(
        { eligible: true, zip: args.zip },
        'Great news — we service your area. Let me continue gathering your information.',
        'continue_intake',
      );
    }

    // Out of service area — fetch referral message from tenant_settings if configured
    const { data: settings } = await db
      .from('tenant_settings')
      .select('referral_message')
      .eq('tenant_id', ctx.tenantId)
      .maybeSingle();

    const referralMessage = (settings?.referral_message as string | null | undefined) ?? null;

    return {
      status: 'not_eligible' as const,
      next_action: 'decline_politely' as const,
      instructions: referralMessage
        ? `Unfortunately we don't service ZIP code ${args.zip}. Please refer the caller to: "${referralMessage}".`
        : `Unfortunately we don't service ZIP code ${args.zip}. Politely let the caller know and end the call.`,
      data: { eligible: false, zip: args.zip, referral_message: referralMessage },
    };
  },
);
