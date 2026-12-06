import { describe, expect, test } from "bun:test";
import { CONTENT_LIMITS, questionContentSchema, affairsContentSchema, pauseUntil, isRefused } from "./content-validation";
const q = { topic_id: "b58e2b0c-6abb-42b8-b8c6-a5d73b4032e9", question: "What is 20 percent of 100?", option_a: "10", option_b: "20", option_c: "30", option_d: "40", correct_answer: "B", difficulty: "easy", explanation: "100 multiplied by 20/100 is 20." };
describe("daily content protection", () => {
  test("question batches never exceed five", () => { expect(questionContentSchema.safeParse(Array(5).fill(q)).success).toBe(true); expect(questionContentSchema.safeParse(Array(6).fill(q)).success).toBe(false); });
  test("correct answers must reference an actual option", () => { expect(questionContentSchema.safeParse([{ ...q, correct_answer: "E" }]).success).toBe(false); });
  test("affairs batches never exceed eight", () => { const item = { title: "A recent headline", category: "National", content: "Facts from a real news source.", ssc_relevance: "General awareness" }; expect(affairsContentSchema.safeParse(Array(8).fill(item)).success).toBe(true); expect(affairsContentSchema.safeParse(Array(9).fill(item)).success).toBe(false); });
  test("each run is limited to three inference calls", () => { expect(CONTENT_LIMITS.calls).toBe(3); });
  test("rate limits defer work by a day", () => { expect(pauseUntil("rate_limited", 0)).toBe("1970-01-02T00:00:00.000Z"); });
  test("access denial and unknown outcomes never auto-resume", () => { expect(pauseUntil("access_denied", 0)).toBeNull(); expect(pauseUntil("provider_failure_500", 0)).toBeNull(); });
  test("a busy provider retries after one hour", () => { expect(pauseUntil("provider_failure_503", 0)).toBe("1970-01-01T01:00:00.000Z"); });
  test("safety refusals are terminal", () => { expect(isRefused("SAFETY")).toBe(true); expect(isRefused("STOP")).toBe(false); });
});
