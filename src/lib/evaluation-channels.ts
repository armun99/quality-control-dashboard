export const EVALUATION_CHANNELS = ["چت", "تیکت", "تماس"] as const;

export type EvaluationChannel = (typeof EVALUATION_CHANNELS)[number];

export function isEvaluationChannel(value: string): value is EvaluationChannel {
  return (EVALUATION_CHANNELS as readonly string[]).includes(value);
}
