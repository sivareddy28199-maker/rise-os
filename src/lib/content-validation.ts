import { z } from "zod";
export const CONTENT_LIMITS = { affairs: 8, questions: 5, notes: 1, calls: 3 } as const;
export const questionContentSchema = z.array(z.object({
  topic_id: z.string().uuid(), question: z.string().trim().min(10).max(600),
  option_a: z.string().trim().min(1).max(200), option_b: z.string().trim().min(1).max(200),
  option_c: z.string().trim().min(1).max(200), option_d: z.string().trim().min(1).max(200),
  correct_answer: z.enum(["A", "B", "C", "D"]), difficulty: z.enum(["easy", "medium", "hard"]), explanation: z.string().trim().min(5).max(800),
})).min(1).max(CONTENT_LIMITS.questions);
export const affairsContentSchema = z.array(z.object({ title: z.string().trim().min(5).max(200), category: z.string().min(1), content: z.string().trim().min(10).max(1200), ssc_relevance: z.string().max(300) })).min(1).max(CONTENT_LIMITS.affairs);
export const notesContentSchema = z.object({ concept: z.string().min(10).max(1000), example: z.string().max(1000), formulas: z.array(z.string().max(200)).max(8), mistakes: z.array(z.string().max(200)).max(6), revision: z.array(z.string().max(200)).max(8), shortcuts: z.array(z.string().max(200)).max(6) });
export function pauseUntil(reason: string, now = Date.now()): string | null {
  if (reason.includes("rate_limited")) return new Date(now + 24 * 3600_000).toISOString();
  // A provider "busy" reply is rejected before generation starts, so retry at the next hourly run.
  // A gateway timeout saves nothing for that stage, so the next hourly run can safely try once more.
  if (reason === "provider_failure_503" || reason === "provider_failure_502") return new Date(now + 3600_000).toISOString();
  return null;
}
export function isRefused(reason?: string): boolean {
  return !!reason && !["STOP", "MAX_TOKENS"].includes(reason);
}
