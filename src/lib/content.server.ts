// Daily AI content generation (current affairs, practice questions, topic notes).
// Runs from the scheduled cron route /api/public/jobs/daily-content using the
// workspace's own Gemini API key through the Lovable connector gateway.
//
// Facts come from a public Google News RSS feed (real headlines), which is
// summarized by Gemini — the free Gemini key does not include live search
// grounding, so generated content is always anchored to fetched headlines.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database } from "@/integrations/supabase/types";

const GEMINI_BASE = "https://connector-gateway.lovable.dev/udc_google_ai_studio_gemini/v1beta";
const GEMINI_MODEL = "gemini-3.6-flash";
const NEWS_FEED = "https://news.google.com/rss?hl=en-IN&gl=IN&ceid=IN:en";
const NEWS_EXTRA = "https://news.google.com/rss/search?q=India+government+schemes+OR+economy+OR+appointments+OR+awards&hl=en-IN&gl=IN&ceid=IN:en";

const istToday = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

const CATEGORIES = ["National", "International", "Economy", "Banking", "Science & Technology", "Sports", "Awards", "Government Schemes", "Appointments", "Important Days"];

// ---- real headlines (public RSS, no key needed) ----
async function fetchHeadlines(): Promise<string> {
  const decode = (s: string) => s.replace(/<!\[CDATA\[|\]\]>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'").replace(/&quot;/g, '"');
  const parse = (xml: string) =>
    [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 15).map((m) => {
      const item = m[1] ?? "";
      const title = decode(item.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? "").trim();
      const date = item.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1]?.trim() ?? "";
      return title && title.length > 15 ? `• ${title} (${date.slice(5, 11)})` : "";
    }).filter(Boolean);
  try {
    const [a, b] = await Promise.all([
      fetch(NEWS_FEED, { signal: AbortSignal.timeout(15000) }).then((r) => (r.ok ? r.text() : "")),
      fetch(NEWS_EXTRA, { signal: AbortSignal.timeout(15000) }).then((r) => (r.ok ? r.text() : "")),
    ]);
    const lines = [...new Set([...parse(a), ...parse(b)])].slice(0, 22);
    return lines.join("\n");
  } catch (e) {
    console.error("[content] news fetch failed", e);
    return "";
  }
}

type GeminiOut = { ok: boolean; status?: number; text?: string };

async function geminiGenerate(prompt: string, maxOutputTokens = 4096): Promise<GeminiOut> {
  const gatewayKey = process.env["LOVABLE_API_KEY"];
  const connKey = process.env["UDC_GOOGLE_AI_STUDIO_GEMINI_API_KEY"];
  if (!gatewayKey || !connKey) return { ok: false, text: "gemini_key_missing" };
  const body: Record<string, unknown> = {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: { temperature: 0.5, maxOutputTokens },
  };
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

const quotaStatus = (status?: number) => (status === 429 ? "rate_limited" : status === 401 || status === 403 ? "access_denied" : "gemini_failed");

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

async function generateAffairs(date: string, headlines: string, db: typeof supabaseAdmin): Promise<{ added: number; error?: string }> {
  if (!headlines) return { added: 0, error: "no_headlines" };
  const prompt = `Today is ${date} (India time). Below are real, recent Indian news headlines from a news feed.

${headlines}

From ONLY these headlines, write 6 current affairs items for SSC CGL exam preparation. Never invent facts, names, dates or numbers that are not in the headlines.
For each item give:
- title: short headline (max 90 chars)
- category: exactly one of: ${CATEGORIES.join(", ")}
- content: 2-3 clear sentences with the key facts from the headline(s)
- ssc_relevance: one short line on what SSC CGL might ask about it
Reply with ONLY a JSON array of objects with keys title, category, content, ssc_relevance. If fewer than 6 headlines are solid exam material, return fewer (minimum 3).`;
  const out = await geminiGenerate(prompt, 3072);
  if (!out.ok) return { added: 0, error: quotaStatus(out.status) };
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
      source: "RK News + Gemini",
    }));
  if (!rows.length) return { added: 0, error: "no_valid_items" };
  const { error } = await db.from("current_affairs").insert(rows);
  if (error) { console.error("[content] affairs insert failed", error); return { added: 0, error: "insert_failed" }; }
  return { added: rows.length };
}

type QuestionsOut = { subject?: string; topic?: string; question?: string; option_a?: string; option_b?: string; option_c?: string; option_d?: string; correct_answer?: string; difficulty?: string; explanation?: string }[];

async function generateQuestions(date: string, headlines: string, db: typeof supabaseAdmin): Promise<{ added: number; error?: string }> {
  const { data: topics } = await db.from("topics").select("id, name, subjects(short_name)").order("name");
  if (!topics?.length) return { added: 0, error: "no_topics" };
  const list = topics.map((t) => {
    const s = Array.isArray(t.subjects) ? t.subjects[0] : t.subjects;
    return `- ${s?.short_name ?? s?.name ?? "?"} | ${t.name}`;
  }).join("\n");
  const prompt = `Create 5 original multiple-choice practice questions for SSC CGL aspirants (India). Today's real headlines (for General Awareness only):
${headlines || "(none)"}

Pick 5 DIFFERENT topics from this list (one question per topic):
${list}
Rules:
- Quantitative Aptitude, Reasoning and English questions must be self-contained and solvable from the question alone, with fully worked explanations.
- General Awareness questions must be based ONLY on the headlines above — never invent facts.
- correct_answer must be exactly one of A, B, C, D.
- difficulty: easy, medium or hard. Make at least two medium/hard.
- explanation: 1-3 sentences showing how to reach the answer.
Reply with ONLY a JSON array of 5 objects with keys subject (short name), topic (exactly as listed), question, option_a, option_b, option_c, option_d, correct_answer, difficulty, explanation.`;
  const out = await geminiGenerate(prompt, 4096);
  if (!out.ok) return { added: 0, error: quotaStatus(out.status) };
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
If the topic is factual (polity, history, GK), state only well-established, verifiable facts — no speculation. Reply with ONLY one JSON object with keys concept, example, formulas, mistakes, revision, shortcuts (all arrays of strings except concept/example).`;
  const out = await geminiGenerate(prompt, 3072);
  if (!out.ok) return { topic: null, error: quotaStatus(out.status) };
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
  const headlines = await fetchHeadlines();

  // Idempotency: skip today's affairs if they already exist.
  const { count: affairsToday } = await supabaseAdmin.from("current_affairs").select("id", { count: "exact", head: true }).eq("date", date);
  if ((affairsToday ?? 0) > 0) {
    result.affairs_added = -1; // already generated today
  } else {
    const affairs = await generateAffairs(date, headlines, supabaseAdmin);
    result.affairs_added = affairs.added;
    if (affairs.error) {
      result.error = `affairs: ${affairs.error}`;
      if (affairs.error === "rate_limited" || affairs.error === "access_denied" || affairs.error === "gemini_key_missing" || affairs.error === "gemini_failed") return { ...result, ok: false };
    }
  }

  // Guard questions stage by what already ran today.
  const { count: aiToday } = await supabaseAdmin.from("questions").select("id", { count: "exact", head: true }).ilike("source", `Gemini (daily) ${date}%`);
  if ((aiToday ?? 0) === 0) {
    const questions = await generateQuestions(date, headlines, supabaseAdmin);
    result.questions_added = questions.added;
    if (questions.error && !result.error) {
      result.error = `questions: ${questions.error}`;
      if (questions.error === "rate_limited" || questions.error === "access_denied" || questions.error === "gemini_key_missing" || questions.error === "gemini_failed") return { ...result, ok: false };
    }
  }

  const notes = await generateTopicNotes(supabaseAdmin);
  result.notes_topic = notes.topic;
  if (notes.error && !result.error) {
    result.error = `notes: ${notes.error}`;
    if (notes.error === "rate_limited" || notes.error === "access_denied" || notes.error === "gemini_key_missing" || notes.error === "gemini_failed") return { ...result, ok: false };
  }

  return result;
}
