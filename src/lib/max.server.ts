import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

type DB = SupabaseClient<Database>;
export type MaxLink = { mode: "daily" | "mock" | "practice"; topic?: string; subject?: string; difficulty?: string; count?: number };
export type MaxAction = { title: string; detail: string; link?: MaxLink };
export type MaxReply = { reply: string; actions: MaxAction[]; error?: string };

// Gemini via the Lovable connector gateway (user's own Gemini API key).
// Credentials are injected server-side only; never expose them to the browser.
const GEMINI_BASE = "https://connector-gateway.lovable.dev/udc_google_ai_studio_gemini/v1beta";
const GEMINI_MODELS = ["gemini-3.6-flash", "gemini-3.8-flash", "gemini-flash-latest", "gemini-3.5-flash"] as const;

// ---- date helpers (India time, matches the database) ----
const istToday = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const addDays = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export function resolveDate(input: string | null | undefined, today = istToday()): string | null {
  const v = (input ?? "").trim().toLowerCase();
  if (!v || v === "today") return today;
  if (v === "tomorrow") return addDays(today, 1);
  if (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))) return v;
  return null;
}
export const validTime = (s: string | null | undefined) => (s && /^([01]\d|2[0-3]):[0-5]\d$/.test(s) ? s : null);
const like = (s: string) => `%${s.trim().replace(/[%_,()]/g, " ")}%`;

const fail = (message: string) => ({ ok: false, message });

type ToolArgs = Record<string, unknown>;
type ToolSpec = {
  name: string;
  description: string;
  parameters: { type: "OBJECT"; properties: Record<string, unknown>; required?: string[] };
  execute: (args: ToolArgs) => Promise<unknown>;
};

const str = (a: ToolArgs, k: string): string | undefined => {
  const v = a[k];
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
};
const num = (a: ToolArgs, k: string): number | undefined =>
  typeof a[k] === "number" && Number.isFinite(a[k] as number) ? (a[k] as number) : undefined;

function buildTools(db: DB, actions: MaxAction[]): ToolSpec[] {
  const today = istToday();
  const dashboard = async () => {
    const { data, error } = await db.rpc("get_dashboard");
    if (error) throw error;
    return data as Record<string, unknown>;
  };
  const emptyParams = { type: "OBJECT" as const, properties: {} };
  const noArgs = async (fn: () => Promise<unknown>) => fn();

  return [
    {
      name: "create_task",
      description: "Create a task for the user. date is 'today', 'tomorrow' or YYYY-MM-DD. Times are 24h HH:MM. If the user gave no time use 09:00.",
      parameters: {
        type: "OBJECT",
        properties: {
          title: { type: "STRING" },
          date: { type: "STRING" },
          start_time: { type: "STRING" },
          end_time: { type: "STRING" },
          category: { type: "STRING", enum: ["study", "personal", "other"] },
        },
        required: ["title"],
      },
      execute: async (a) => {
        const title = (str(a, "title") ?? "").slice(0, 200);
        const date = resolveDate(str(a, "date"), today);
        if (!title) return fail("Title is required.");
        if (!date) return fail("Could not understand the date.");
        const start = validTime(str(a, "start_time")) ?? "09:00";
        let end = validTime(str(a, "end_time"));
        if (end && end <= start) end = null;
        const { data: dup } = await db.from("tasks").select("id").eq("scheduled_date", date).eq("status", "pending").ilike("title", title).limit(1);
        if (dup?.length) return { ok: true, duplicate: true, message: "A matching task already exists; nothing was added." };
        const { error } = await db.from("tasks").insert({ title, scheduled_date: date, start_time: start, end_time: end, category: (str(a, "category") as "study" | "personal" | "other" | undefined) ?? "study", source: "ai" });
        if (error) { console.error(error); return fail("Could not save the task."); }
        const when = date === today ? "Today" : date === addDays(today, 1) ? "Tomorrow" : date;
        actions.push({ title: `Added task: ${title}`, detail: `${when}, ${start}${end ? `–${end}` : ""}` });
        return { ok: true, date, start_time: start };
      },
    },
    {
      name: "complete_task",
      description: "Mark the user's pending task as completed by (part of) its title.",
      parameters: { type: "OBJECT", properties: { title: { type: "STRING" } }, required: ["title"] },
      execute: async (a) => {
        const title = str(a, "title");
        if (!title) return fail("Title is required.");
        const { data } = await db.from("tasks").select("id, title").eq("status", "pending").ilike("title", like(title)).order("scheduled_date").limit(1);
        const t = data?.[0];
        if (!t) return fail("No pending task matches that title.");
        const { error } = await db.from("tasks").update({ status: "completed" }).eq("id", t.id);
        if (error) return fail("Could not update the task.");
        actions.push({ title: `Completed: ${t.title}`, detail: "Marked as done" });
        return { ok: true };
      },
    },
    {
      name: "create_habit",
      description: "Create a new daily habit.",
      parameters: { type: "OBJECT", properties: { name: { type: "STRING" } }, required: ["name"] },
      execute: async (a) => {
        const n = (str(a, "name") ?? "").slice(0, 120);
        if (!n) return fail("Name is required.");
        const { data: dup } = await db.from("habits").select("id").eq("active", true).ilike("name", n).limit(1);
        if (dup?.length) return { ok: true, duplicate: true, message: "This habit already exists." };
        const { error } = await db.from("habits").insert({ name: n });
        if (error) return fail("Could not save the habit.");
        actions.push({ title: `Added habit: ${n}`, detail: "Daily" });
        return { ok: true };
      },
    },
    {
      name: "complete_habit",
      description: "Mark one of the user's habits as done for today.",
      parameters: { type: "OBJECT", properties: { name: { type: "STRING" } }, required: ["name"] },
      execute: async (a) => {
        const name = str(a, "name");
        if (!name) return fail("Name is required.");
        const { data } = await db.from("habits").select("id, name").eq("active", true).ilike("name", like(name)).limit(1);
        const h = data?.[0];
        if (!h) return fail("No habit matches that name.");
        const { error } = await db.from("habit_logs").upsert({ habit_id: h.id, log_date: today, completed: true }, { onConflict: "habit_id,log_date" });
        if (error) return fail("Could not update the habit.");
        actions.push({ title: `Done today: ${h.name}`, detail: "Habit completed" });
        return { ok: true };
      },
    },
    {
      name: "create_goal",
      description: "Create a goal. target_value defaults to 100 (percent) when not given. deadline is YYYY-MM-DD or null.",
      parameters: {
        type: "OBJECT",
        properties: { title: { type: "STRING" }, target_value: { type: "NUMBER" }, unit: { type: "STRING" }, deadline: { type: "STRING" } },
        required: ["title"],
      },
      execute: async (a) => {
        const title = (str(a, "title") ?? "").slice(0, 200);
        const target = num(a, "target_value") && (num(a, "target_value") as number) > 0 ? (num(a, "target_value") as number) : 100;
        if (!title) return fail("Title is required.");
        const deadline = str(a, "deadline") ? resolveDate(str(a, "deadline"), today) : null;
        const { error } = await db.from("goals").insert({ title, target_value: target, unit: str(a, "unit") || (num(a, "target_value") ? null : "%"), deadline });
        if (error) return fail("Could not save the goal.");
        actions.push({ title: `Added goal: ${title}`, detail: `Target ${target}${str(a, "unit") ? ` ${str(a, "unit")}` : ""}${deadline ? ` by ${deadline}` : ""}` });
        return { ok: true };
      },
    },
    {
      name: "update_goal",
      description: "Set the current progress value of one of the user's goals.",
      parameters: { type: "OBJECT", properties: { title: { type: "STRING" }, current_value: { type: "NUMBER" } }, required: ["title", "current_value"] },
      execute: async (a) => {
        const title = str(a, "title");
        const current_value = num(a, "current_value");
        if (!title || current_value === undefined) return fail("Title and value are required.");
        const { data } = await db.from("goals").select("id, title, target_value").neq("status", "archived").ilike("title", like(title)).limit(1);
        const g = data?.[0];
        if (!g || current_value < 0) return fail("No goal matches that title.");
        const { error } = await db.from("goals").update({ current_value, status: current_value >= Number(g.target_value) ? "completed" : "active" }).eq("id", g.id);
        if (error) return fail("Could not update the goal.");
        actions.push({ title: `Updated goal: ${g.title}`, detail: `${current_value} / ${g.target_value}` });
        return { ok: true };
      },
    },
    {
      name: "start_study_session",
      description: "Start a study timer for the user.",
      parameters: emptyParams,
      execute: () => noArgs(async () => {
        const { data: open } = await db.from("study_sessions").select("id").is("ended_at", null).limit(1);
        if (open?.length) return { ok: true, message: "A study session is already running." };
        const { error } = await db.from("study_sessions").insert({ session_type: "study" });
        if (error) return fail("Could not start the session.");
        actions.push({ title: "Study session started", detail: "Stop it from Home when you're done" });
        return { ok: true };
      }),
    },
    {
      name: "end_study_session",
      description: "Stop the user's running study timer.",
      parameters: emptyParams,
      execute: () => noArgs(async () => {
        const { data: open } = await db.from("study_sessions").select("id").is("ended_at", null).limit(1);
        const session = open?.[0];
        if (!session) return fail("No study session is running.");
        const { data, error } = await db.from("study_sessions").update({ ended_at: new Date().toISOString() }).eq("id", session.id).select("duration_seconds").single();
        if (error) return fail("Could not stop the session.");
        actions.push({ title: "Study session saved", detail: `${Math.round((data?.duration_seconds ?? 0) / 60)} minutes` });
        return { ok: true, minutes: Math.round((data?.duration_seconds ?? 0) / 60) };
      }),
    },
    {
      name: "get_today_plan",
      description: "Read today's tasks, overdue tasks, upcoming tasks, habits, goals and the data-based recommendation. Use before planning the day.",
      parameters: emptyParams,
      execute: () => noArgs(async () => {
        const d = await dashboard();
        return { today: d["today"], tasks_today: d["tasks_today"], tasks_overdue: d["tasks_overdue"], tasks_upcoming: d["tasks_upcoming"], habits: d["habits"], goals: d["goals"], recommendation: d["recommendation"], study_today_seconds: d["study_today_seconds"] };
      }),
    },
    {
      name: "get_progress",
      description: "Read the user's progress: study time, streaks, task/habit/goal completion, practice accuracy and recent tests.",
      parameters: emptyParams,
      execute: () => noArgs(async () => {
        const d = await dashboard();
        const keys = ["study_week_seconds", "weekly", "streak", "longest_streak", "tasks_week", "habits_week", "goals_summary", "practice", "recent_tests"];
        return Object.fromEntries(keys.map((k) => [k, d[k]]));
      }),
    },
    {
      name: "get_weak_topics",
      description: "Read the user's weakest topics (lowest accuracy, at least 3 attempts) and the recommendation.",
      parameters: emptyParams,
      execute: () => noArgs(async () => {
        const d = await dashboard();
        return { weak_topics: d["weak_topics"], recommendation: d["recommendation"] };
      }),
    },
    {
      name: "generate_practice",
      description: "Prepare a practice set from the question bank. topic and subject are names or null; difficulty easy|medium|hard or null; count 1-50.",
      parameters: {
        type: "OBJECT",
        properties: { topic: { type: "STRING" }, subject: { type: "STRING" }, difficulty: { type: "STRING", enum: ["easy", "medium", "hard"] }, count: { type: "NUMBER" } },
      },
      execute: async (a) => {
        const count = Math.max(1, Math.min(50, Math.round(num(a, "count") ?? 10)));
        const difficulty = str(a, "difficulty");
        const diff = difficulty && ["easy", "medium", "hard"].includes(difficulty) ? difficulty : undefined;
        let topic: { id: string; name: string } | undefined;
        let subject: { id: string; name: string } | undefined;
        const topicName = str(a, "topic");
        const subjectName = str(a, "subject");
        if (topicName) topic = (await db.from("topics").select("id, name").ilike("name", like(topicName)).limit(1)).data?.[0];
        if (!topic && subjectName) subject = (await db.from("subjects").select("id, name").or(`name.ilike.${like(subjectName)},short_name.ilike.${like(subjectName)}`).limit(1)).data?.[0];
        if (topicName && !topic) return fail(`There is no topic called "${topicName}" in the question bank.`);
        let q = db.from("questions").select("id", { count: "exact", head: true });
        if (topic) q = q.eq("topic_id", topic.id);
        if (subject) q = q.eq("subject_id", subject.id);
        if (diff) q = q.eq("difficulty", diff);
        const { count: available } = await q;
        if (!available) return fail("No questions match that selection yet.");
        const n = Math.min(count, available);
        const name = topic?.name ?? subject?.name ?? "Mixed";
        actions.push({
          title: `Practice ready: ${name}`, detail: `${n} questions${diff ? ` • ${diff}` : ""}`,
          link: { mode: "practice", count: n, ...(topic ? { topic: topic.id } : {}), ...(subject ? { subject: subject.id } : {}), ...(diff ? { difficulty: diff } : {}) },
        });
        return { ok: true, questions: n, available, note: available < count ? `Only ${available} questions are available.` : undefined };
      },
    },
    {
      name: "generate_quiz",
      description: "Offer the user today's Daily Quiz or the full mock test.",
      parameters: { type: "OBJECT", properties: { kind: { type: "STRING", enum: ["daily", "mock"] } }, required: ["kind"] },
      execute: async (a) => {
        const kind = str(a, "kind") === "mock" ? "mock" : "daily";
        actions.push({ title: kind === "mock" ? "Full Mock Test" : "Today's Daily Quiz", detail: "Timed • +2 correct, −0.5 wrong", link: { mode: kind } });
        return { ok: true };
      },
    },
  ];
}

async function geminiFetch(body: unknown): Promise<Response> {
  const gatewayKey = process.env["LOVABLE_API_KEY"];
  const connKey = process.env["UDC_GOOGLE_AI_STUDIO_GEMINI_API_KEY"];
  let res: Response | undefined;
  // Only a 503 busy reply is retried on another model: generation did not start.
  for (const model of GEMINI_MODELS) {
    res = await fetch(`${GEMINI_BASE}/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${gatewayKey}`, "X-Connection-Api-Key": connKey ?? "" },
      body: JSON.stringify(body),
    });
    if (res.status !== 503) return res;
  }
  return res!;
}

type GeminiPart = { text?: string; thought?: boolean; thoughtSignature?: string; functionCall?: { name: string; args?: ToolArgs }; functionResponse?: { name: string; response: { result: unknown } } };
type GeminiResponse = { promptFeedback?: { blockReason?: string }; candidates?: { content?: { parts?: GeminiPart[] }; finishReason?: string }[] };

export async function runMax(db: DB, name: string, messages: { role: "user" | "assistant"; content: string }[]): Promise<MaxReply> {
  if (!process.env["LOVABLE_API_KEY"] || !process.env["UDC_GOOGLE_AI_STUDIO_GEMINI_API_KEY"]) {
    return { reply: "", actions: [], error: "Max isn't connected yet — the Gemini API key isn't available." };
  }
  const actions: MaxAction[] = [];
  const today = istToday();
  const instructions = `You are Max, the assistant inside RK Study, a study and productivity app for SSC CGL aspirants.
The student's name is ${name || "the student"}. Today is ${today} (${new Date(`${today}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" })}, India time).
Rules:
- To change anything (tasks, habits, goals, study timer) you MUST call a tool. Never claim something was saved unless the tool returned ok: true. If a tool fails, say so plainly.
- Before recommending what to study, planning the day or describing progress, read the real data with get_today_plan, get_progress or get_weak_topics. Never invent numbers.
- When asked to plan the day: read get_today_plan first, then reply with three short sections "Morning", "Afternoon", "Evening". Each has 2-4 timed lines covering study, revision, practice, exercise and breaks, built around the existing tasks and the weakest topic. Keep it realistic (no more than ~6 hours of study). Do not create tasks unless asked.
- For practice questions use generate_practice (it uses the verified question bank); for quizzes use generate_quiz.
- You can explain SSC CGL topics (Quant, Reasoning, English, General Awareness) directly with short worked examples.
- Be concise and practical. Plain text with short bullet lines; no markdown headings or tables.`;

  const contents: { role: "user" | "model"; parts: GeminiPart[] }[] = messages.map((m) => ({
    role: m.role === "user" ? "user" : "model",
    parts: [{ text: m.content }],
  }));
  const tools = buildTools(db, actions);
  const body = {
    systemInstruction: { parts: [{ text: instructions }] },
    contents,
    tools: [{ functionDeclarations: tools.map(({ name, description, parameters }) => ({ name, description, parameters })) }],
    generationConfig: { maxOutputTokens: 12288, thinkingConfig: { thinkingLevel: "low" } },
  };

  try {
    let lastText = "";
    for (let step = 0; step < 8; step++) {
      const res = await geminiFetch(body);
      if (!res.ok) {
        const errBody = await res.text();
        console.error(`[max] Gemini request failed [${res.status}]: ${errBody.slice(0, 500)}`);
        const error =
          res.status === 429 ? "Gemini is rate limited right now. Please wait a minute and try again."
          : res.status === 401 || res.status === 403 ? "Max can't reach Gemini (access denied). Check the Gemini API key connection."
          : res.status === 402 ? "Gemini requires billing or additional quota before Max can answer."
          : `Max couldn't answer right now (service status ${res.status}). Please try again later.`;
        return { reply: "", actions, error };
      }
      const data = (await res.json()) as GeminiResponse;
      const candidate = data.candidates?.[0];
      if (data.promptFeedback?.blockReason || (candidate?.finishReason && !["STOP", "MAX_TOKENS"].includes(candidate.finishReason))) {
        return { reply: "Max cannot answer this request.", actions };
      }
      const parts = candidate?.content?.parts ?? [];
      const text = parts.filter((p) => p.text && !p.thought).map((p) => p.text ?? "").join("");
      const calls = parts.filter((p) => p.functionCall).map((p) => p.functionCall as { name: string; args?: ToolArgs });
      if (text) lastText = text;
      if (!calls.length) {
        const blocked = data.candidates?.[0]?.finishReason && data.candidates[0].finishReason !== "STOP" && !lastText;
        return {
          reply: blocked ? "Max couldn't answer that one. Please try rephrasing." : (lastText.trim() || (actions.length ? "Done." : "I couldn't come up with an answer. Please try rephrasing.")),
          actions,
        };
      }
      if (calls.length > 8) return { reply: "Please ask for fewer actions at a time.", actions };
      body.contents.push({ role: "model", parts });
      const responseParts: { functionResponse: { name: string; response: { result: unknown } } }[] = [];
      for (const c of calls) {
        const spec = tools.find((t) => t.name === c.name);
        let result: unknown;
        try {
          result = spec ? await spec.execute(c.args ?? {}) : fail("Unknown tool.");
        } catch (e) {
          console.error(`[max] tool ${c.name} failed`, e);
          result = fail("That action failed.");
        }
        responseParts.push({ functionResponse: { name: c.name, response: { result: result ?? null } } });
      }
      body.contents.push({ role: "user", parts: responseParts });
      if (lastText && step >= 7) break;
    }
    return { reply: lastText.trim() || (actions.length ? "Done." : "I couldn't come up with an answer. Please try rephrasing."), actions };
  } catch (e) {
    console.error("[max] AI call failed", e);
    return { reply: "", actions, error: "Max couldn't reach the AI service right now. Please try again." };
  }
}
