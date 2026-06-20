export type ToolStatus = 'success' | 'fail' | 'conflict' | 'not_eligible';

export type NextAction =
  | 'offer_slots'
  | 'ask_zip'
  | 'escalate'
  | 'confirm'
  | 'continue_intake'
  | 'decline_politely'
  | 'end_call'
  | 'human_followup'
  | 'answer_question';

export interface ToolResponse<T = unknown> {
  status: ToolStatus;
  next_action: NextAction;
  instructions: string;
  data: T;
}

/** Alias kept for compatibility with existing imports. */
export type VoiceToolResponse<T = unknown> = ToolResponse<T>;
