// Daily AI content generation (current affairs, practice questions, topic notes).
// Runs from the scheduled cron route /api/public/jobs/daily-content using the
// workspace's own Gemini API key through the Lovable connector gateway.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database } from "@/integrations/supabase/types";

const GEMINI_BASE = "https://connector-gateway.lovable.dev/udc_google_ai_studio_gemini/v1beta";
const GEMINI_MODEL = "gemini-flash-latest";

const istToday = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

const CATEGORIES = ["National", "International", "Economy", "Banking", "Science & Technology", "Sports", "Awards", "Government Schemes", "Appointments", "Important Days"];

type GeminiOut = { ok: boolean; status?: number; text?: string };

async function geminiGenerate(prompt: string, grounded: boolean, maxOutputTokens = 4096): Promise<GeminiOut> {
  const gatewayKey = process.env["LOVABLE_API_KEY"];
  const connKey = process.env["UDC_GOOGLE_AI_STUDIO_GEMINI_API_KEY"];
  if (!gatewayKey || !connKey) return { ok: false, text: "gemini_key_missing" };
  const body: Record<string, unknown> = {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: { temperature: 0.5, maxOutputTokens },
  };
  if (grounded) body["tools"] = [{ google_search: {} }];
  try {
    const res = await fetch(`${GEMINI_BASE}/models/${GEMINI_MODEL}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${gatewayKey}`, "X-Connection-Api-Key": connKey },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const err = await res.text();
      console.error(`[content] Gemini request failed [${res.status}]: ${err.slice(0, 500)}`);
      return { ok: false, status: res.status };
    }
    const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    return { ok: true, text };
  } catch (e) {
    console.error("[content] Gemini request error", e);
    return { ok: false, status: 0 };
  }
}

function extractJson<T>(text: string | undefined, kind: "object" | "array"): T | null {
  if (!text) return null;
  const cleaned = text.replace(/```json|```/g, "").trim();
  const start = cleaned.indexOf(kind === "array" ? "[" : "{");
  const end = cleaned.lastIndexOf(kind === "array" ? "]" : "}");
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}

type AffairsOut = { title?: string; category?: string; content?: string; ssc_relevance?: string }[];

async function generateAffairs(date: string, db: typeof supabaseAdmin): Promise<{ added: number; error?: string }> {
  const prompt = `Generate 8 current affairs items for SSC CGL exam preparation for ${date} (India time). Use Google Search to find real, verifiable recent news from roughly the last 10 days — never invent facts. Spread them across these categories: ${CATEGORIES.join(", ")}.
For each item give:
- title: short headline (max 90 chars)
- category: exactly one of the listed categories
- content: 2-3 clear sentences with the key facts (dates, names, numbers)
- ssc_relevance: one short line on why/what SSC CGL might ask about it
Reply with ONLY a JSON array of 8 objects with keys title, category, content, ssc_relevance.`;
  const out = await geminiGenerate(prompt, true);
  if (!out.ok) return { added: 0, error: out.status === 429 ? "rate_limited" : "gemini_failed" };
  const items = extractJson<AffairsOut>(out.text, "array");
  if (!items?.length) return { added: 0, error: "bad_json" };
  const rows = items
    .filter((it) => it.title && it.content)
    .slice(0, 8)
    .map((it) => ({
      title: String(it.title).slice(0, 200),
      category: CATEGORIES.includes(String(it.category)) ? String(it.category) : "National",
      content: String(it.content).slice(0, 1200),
      ssc_relevance: it.ssc_relevance ? String(it.ssc_relevance).slice(0, 300) : "",
      date,
      source: "Gemini + Google Search",
    }));
  if (!rows.length) return { added: 0, error: "no_valid_items" };
  const { error } = await db.from("current_affairs").insert(rows);
  if (error) { console.error("[content] affairs insert failed", error); return { added: 0, error: "insert_failed" }; }
  return { added: rows.length };
}

type QuestionsOut = { subject?: string; topic?: string; question?: string; option_a?: string; option_b?: string; option_c?: string; option_d?: string; correct_answer?: string; difficulty?: string; explanation?: string }[];

async function generateQuestions(date: string, db: typeof supabaseAdmin): Promise<{ added: number; error?: string }> {
  const { data: topics } = await db.from("topics").select("id, name, subjects(short_name)").order("name");
  if (!topics?.length) return { added: 0, error: "no_topics" };
  const list = topics.map((t) => {
    const s = Array.isArray(t.subjects) ? t.subjects[0] : t.subjects;
    return `- ${s?.short_name ?? s?.name ?? "?"} | ${t.name}`;
  }).join("\n");
  const prompt = `Create 5 new multiple-choice practice questions for SSC CGL aspirants (India). Use Google Search to verify any factual (General Awareness) content — never invent facts. Quant/Reasoning/English questions must be original and solvable from the question alone, with fully worked explanations.
Pick 5 DIFFERENT topics from this list (one question per topic):
${list}
Rules:
- correct_answer must be exactly one of A, B, C, D.
- difficulty: easy, medium or hard. Make at least two medium/hard.
- Option lengths should be similar; no "All of the above".
- explanation: 1-3 sentences showing how to reach the answer.
Reply with ONLY a JSON array of 5 objects with keys subject (short name), topic (exactly as listed), question, option_a, option_b, option_c, option_d, correct_answer, difficulty, explanation.`;
  const out = await geminiGenerate(prompt, true);
  if (!out.ok) return { added: 0, error: out.status === 429 ? "rate_limited" : "gemini_failed" };
  const items = extractJson<QuestionsOut>(out.text, "array");
  if (!items?.length) return { added: 0, error: "bad_json" };
  const { data: subjects } = await db.from("subjects").select("id, short_name, name");
  const findSubject = (name?: string) => subjects?.find((s) => s.short_name?.toLowerCase() === name?.trim().toLowerCase() || s.name.toLowerCase() === name?.trim().toLowerCase());
  const findTopic = (name?: string) => topics.find((t) => t.name.toLowerCase() === name?.trim().toLowerCase());
  const rows: Database["public"]["Tables"]["questions"]["Insert"][] = [];
  for (const it of items.slice(0, 5)) {
    const subject = findSubject(it.subject);
    const topic = findTopic(it.topic);
    const letter = String(it.correct_answer ?? "").trim().toUpperCase();
    if (!subject || !topic || !it.question || !it.option_a || !it.option_b || !it.option_c || !it.option_d) continue;
    if (!["A", "B", "C", "D"].includes(letter)) continue;
    const difficulty = ["easy", "medium", "hard"].includes(String(it.difficulty)) ? String(it.difficulty) : "medium";
    const { data: dup } = await db.from("questions").select("id").ilike("question", String(it.question).trim()).limit(1);
    if (dup?.length) continue;
    rows.push({
      subject_id: subject.id,
      topic_id: topic.id,
      question: String(it.question).trim().slice(0, 600),
      option_a: String(it.option_a).trim().slice(0, 200),
      option_b: String(it.option_b).trim().slice(0, 200),
      option_c: String(it.option_c).trim().slice(0, 200),
      option_d: String(it.option_d).trim().slice(0, 200),
      correct_answer: letter,
      difficulty,
      explanation: it.explanation ? String(it.explanation).slice(0, 800) : "",
      source: `Gemini (daily) ${date}`,
    });
  }
  if (!rows.length) return { added: 0, error: "no_valid_questions" };
  const { error } = await db.from("questions").insert(rows);
  if (error) { console.error("[content] questions insert failed", error); return { added: 0, error: "insert_failed" }; }
  return { added: rows.length };
}

type NotesOut = { concept?: string; example?: string; formulas?: string[]; mistakes?: string[]; revision?: string[]; shortcuts?: string[] };

async function generateTopicNotes(db: typeof supabaseAdmin): Promise<{ topic: string | null; error?: string }> {
  const { data: candidates } = await db.from("topics").select("id, name, subjects(short_name, name)").is("notes", null).limit(40);
  if (!candidates?.length) return { topic: null };
  const pick = candidates[Math.floor(Math.random() * candidates.length)]!;
  const s = Array.isArray(pick.subjects) ? pick.subjects[0] : pick.subjects;
  const prompt = `Write concise, exam-focused revision notes for the SSC CGL topic "${pick.name}" (subject: ${s?.name ?? "?"}).
Give:
- concept: 2-3 sentences explaining the idea simply
- example: one short worked example
- formulas: array of 3-6 key formulas or facts (plain text, one per item)
- mistakes: array of 2-4 common mistakes students make
- revision: array of 3-5 one-line points for quick revision
- shortcuts: array of 2-4 shortcuts or memory tricks
If the topic is factual (polity, history, GK), the facts must be accurate and verifiable. Reply with ONLY one JSON object with keys concept, example, formulas, mistakes, revision, shortcuts (all arrays of strings except concept/example).`;
  const out = await geminiGenerate(prompt, false, 3072);
  if (!out.ok) return { topic: null, error: out.status === 429 ? "rate_limited" : "gemini_failed" };
  const notes = extractJson<NotesOut>(out.text, "object");
  if (!notes || !notes.concept) return { topic: null, error: "bad_json" };
  const clean = {
    concept: String(notes.concept).slice(0, 1000),
    example: notes.example ? String(notes.example).slice(0, 1000) : "",
    formulas: (notes.formulas ?? []).filter((f) => typeof f === "string" && f.trim()).slice(0, 8).map((f) => String(f).slice(0, 200)),
    mistakes: (notes.mistakes ?? []).filter((f) => typeof f === "string" && f.trim()).slice(0, 6).map((f) => String(f).slice(0, 200)),
    revision: (notes.revision ?? []).filter((f) => typeof f === "string" && f.trim()).slice(0, 8).map((f) => String(f).slice(0, 200)),
    shortcuts: (notes.shortcuts ?? []).filter((f) => typeof f === "string" && f.trim()).slice(0, 6).map((f) => String(f).slice(0, 200)),
  };
  const { error } = await db.from("topics").update({ notes: clean }).eq("id", pick.id);
  if (error) { console.error("[content] notes update failed", error); return { topic: null, error: "insert_failed" }; }
  return { topic: pick.name };
}

export async function generateDailyContent(): Promise<{ ok: boolean; date: string; affairs_added: number; questions_added: number; notes_topic: string | null; error?: string | undefined }> {
  const date = istToday();
  const result = { ok: true, date, affairs_added: 0, questions_added: 0, notes_topic: null as string | null, error: undefined as string | undefined };

  // Idempotency: skip today's affairs if they already exist.
  const { count: affairsToday } = await supabaseAdmin.from("current_affairs").select("id", { count: "exact", head: true }).eq("date", date);
  if ((affairsToday ?? 0) > 0) {
    result.affairs_added = -1; // already generated today
  } else {
    const affairs = await generateAffairs(date, supabaseAdmin);
    result.affairs_added = affairs.added;
    if (affairs.error) {
      result.error = `affairs: ${affairs.error}`;
      if (affairs.error === "rate_limited" || affairs.error === "gemini_failed" || affairs.error === "gemini_key_missing") return { ...result, ok: false };
    }
  }

  // Guard questions stage by what already ran today.
  const { count: aiToday } = await supabaseAdmin.from("questions").select("id", { count: "exact", head: true }).ilike("source", `Gemini (daily) ${date}%`);
  if ((aiToday ?? 0) === 0) {
    const questions = await generateQuestions(date, supabaseAdmin);
    result.questions_added = questions.added;
    if (questions.error && !result.error) {
      result.error = `questions: ${questions.error}`;
      if (questions.error === "rate_limited" || questions.error === "gemini_failed" || questions.error === "gemini_key_missing") return { ...result, ok: false };
    }
  }

  const notes = await generateTopicNotes(supabaseAdmin);
  result.notes_topic = notes.topic;
  if (notes.error && !result.error) {
    result.error = `notes: ${notes.error}`;
    if (notes.error === "rate_limited" || notes.error === "gemini_failed" || notes.error === "gemini_key_missing") return { ...result, ok: false };
  }

  return result;
}
