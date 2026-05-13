import type { ToolResponse, NextAction } from '../types/voice-tool';

export function buildSuccess<T>(
  data: T,
  instructions: string,
  next_action: NextAction = 'confirm',
): ToolResponse<T> {
  return { status: 'success', next_action, instructions, data };
}

export function buildFail(
  instructions: string,
  next_action: NextAction = 'escalate',
): ToolResponse<null> {
  return { status: 'fail', next_action, instructions, data: null };
}

export function buildConflict<T>(
  data: T,
  instructions: string,
  next_action: NextAction = 'offer_slots',
): ToolResponse<T> {
  return { status: 'conflict', next_action, instructions, data };
}

export function buildNotEligible(
  instructions: string,
  next_action: NextAction = 'decline_politely',
): ToolResponse<null> {
  return { status: 'not_eligible', next_action, instructions, data: null };
}
