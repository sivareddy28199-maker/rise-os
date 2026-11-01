import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Flag, Timer, Grid3x3, CheckCircle2, XCircle, MinusCircle, Trophy, Loader2 } from "lucide-react";
import { quizApi, type QuizPayload, type QuizMode } from "@/services/learn";
import { Card, IconTile, PrimaryButton, SecondaryButton, ProgressBar, ProgressRing, LoadingState, ErrorState } from "@/components/rise/ui";
import { cn } from "@/lib/utils";
import { fmtTime } from "@/lib/data";
import { friendlyError } from "@/lib/format";

const Search = z.object({
  mode: z.enum(["daily", "mock", "practice"]).catch("daily"),
  subject: z.string().uuid().optional().catch(undefined),
  topic: z.string().uuid().optional().catch(undefined),
  difficulty: z.enum(["easy", "medium", "hard"]).optional().catch(undefined),
  count: z.number().int().min(1).max(50).optional().catch(undefined),
  attempt: z.string().uuid().optional().catch(undefined),
});

export const Route = createFileRoute("/_authenticated/quiz")({
  validateSearch: Search,
  head: () => ({ meta: [{ title: "Quiz & Mock Test — Rise OS" }, { name: "description", content: "Timed daily quiz, practice and full mock test with server-verified scoring." }, { property: "og:title", content: "Quiz & Mock Test — Rise OS" }, { property: "og:description", content: "Timed daily quiz and full mock test." }] }),
  component: QuizPage,
});

const INFO: Record<string, { title: string; text: string }> = {
  daily: { title: "Daily Quiz", text: "A short balanced quiz across all four subjects, weighted toward your weak topics." },
  mock: { title: "Full Mock Test", text: "SSC CGL Tier-I style: 4 sections, 60 minutes." },
  practice: { title: "Practice", text: "Questions from your chosen subject, topic and difficulty." },
};

function QuizPage() {
  const s = Route.useSearch();
  const [attemptId, setAttemptId] = useState<string | null>(s.attempt ?? null);
  useEffect(() => setAttemptId(s.attempt ?? null), [s.attempt]);
  if (attemptId) return <Results id={attemptId} />;
  return <Runner key={JSON.stringify(s)} search={s} onDone={setAttemptId} />;
}

function Runner({ search, onDone }: { search: z.infer<typeof Search>; onDone: (id: string) => void }) {
  const mode: QuizMode = search.mode === "daily" ? "daily_quiz" : search.mode;
  const info = INFO[search.mode]!;
  const qc = useQueryClient();
  const [quiz, setQuiz] = useState<QuizPayload | null>(null);
  const [offset, setOffset] = useState(0);
  const [starting, setStarting] = useState(false);
  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState<(number | null)[]>([]);
  const [marked, setMarked] = useState<Set<number>>(new Set());
  const [now, setNow] = useState(Date.now());
  const [palette, setPalette] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const sent = useRef(false);
  const store = quiz ? `rise-quiz:${quiz.session_id}` : "";

  const start = async () => {
    setStarting(true);
    try {
      const q = await quizApi.start({ mode, subject: search.subject, topic: search.topic, difficulty: search.difficulty, count: search.count });
      setOffset(new Date(q.server_now).getTime() - Date.now());
      let saved: { a: (number | null)[]; m: number[] } | null = null;
      try { saved = JSON.parse(sessionStorage.getItem(`rise-quiz:${q.session_id}`) ?? "null"); } catch { saved = null; }
      setAnswers(saved?.a?.length === q.questions.length ? saved.a : q.questions.map(() => null));
      setMarked(new Set(saved?.m ?? []));
      setQuiz(q);
    } catch (e) {
      toast.error(friendlyError(e));
    } finally { setStarting(false); }
  };

  useEffect(() => { if (store) sessionStorage.setItem(store, JSON.stringify({ a: answers, m: [...marked] })); }, [store, answers, marked]);
  useEffect(() => {
    if (!quiz) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [quiz]);

  const submit = useCallback(async () => {
    if (!quiz || sent.current) return;
    sent.current = true;
    setSubmitting(true);
    try {
      const id = await quizApi.submit({
        session: quiz.session_id,
        answers: quiz.questions.flatMap((q, k) => (answers[k] == null ? [] : [{ question_id: q.id, selected: "ABCD"[answers[k]!]! }])),
      });
      sessionStorage.removeItem(store);
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["progress"] });
      onDone(id);
    } catch (e) {
      sent.current = false;
      if (e instanceof Error && e.message === "expired") { toast.error("Time ran out before this attempt reached the server, so it wasn't scored."); setQuiz(null); }
      else toast.error(friendlyError(e));
    } finally { setSubmitting(false); setConfirm(false); }
  }, [quiz, answers, store, qc, onDone]);

  const left = quiz ? Math.max(0, Math.floor((new Date(quiz.expires_at).getTime() - (now + offset)) / 1000)) : 0;
  useEffect(() => { if (quiz && left <= 0 && !sent.current) { toast("Time's up — submitting your answers"); void submit(); } }, [quiz, left, submit]);

  if (!quiz)
    return (
      <div className="space-y-4">
        <h1 className="text-[26px] font-extrabold tracking-tight">{info.title}</h1>
        <Card className="space-y-3">
          <p className="text-sm text-muted-foreground">{info.text}</p>
          {[["Correct", "+2"], ["Wrong", "−0.5"], ["Skipped", "0"]].map(([k, v]) => (
            <div key={k} className="flex justify-between text-sm"><span className="text-muted-foreground">{k}</span><span className="font-semibold">{v}</span></div>
          ))}
        </Card>
        <p className="text-xs text-muted-foreground">The timer runs on the server and starts when you begin. Answers are checked on the server and the test submits automatically when time runs out.</p>
        <PrimaryButton className="w-full" disabled={starting} onClick={start}>{starting ? <Loader2 className="size-4 animate-spin" /> : null}Start {info.title}</PrimaryButton>
      </div>
    );

  const q = quiz.questions[i]!;
  const answered = answers.filter((a) => a != null).length;
  const toggleMark = () => setMarked((m) => { const n = new Set(m); if (n.has(i)) n.delete(i); else n.add(i); return n; });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0"><p className="truncate text-xs text-muted-foreground">{quiz.title}</p><p className="text-sm font-bold">Question {i + 1} of {quiz.questions.length}</p></div>
        <span className={cn("inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1.5 text-sm font-bold tabular-nums", left < 60 && "border-destructive text-destructive")} aria-live="polite"><Timer className="size-4" aria-hidden />{fmtTime(left)}</span>
      </div>
      <ProgressBar value={(answered / quiz.questions.length) * 100} label="Answered" />

      <Card>
        <p className="text-xs font-semibold text-primary">{q.subject} • {q.topic}</p>
        <p className="mt-1.5 text-[15px] font-semibold leading-relaxed">{q.question}</p>
        <div className="mt-4 space-y-2" role="radiogroup">
          {q.options.map((o, k) => {
            const sel = answers[i] === k;
            return (
              <button key={k} type="button" role="radio" aria-checked={sel} onClick={() => setAnswers((a) => a.map((x, j) => (j === i ? (x === k ? null : k) : x)))}
                className={cn("flex w-full items-center gap-3 rounded-xl border px-3.5 py-3 text-left text-sm transition", sel ? "border-primary bg-secondary font-semibold" : "hover:bg-muted")}>
                <span className={cn("grid size-6 shrink-0 place-items-center rounded-full border text-xs font-bold", sel && "border-primary bg-primary text-primary-foreground")}>{"ABCD"[k]}</span>{o}
              </button>
            );
          })}
        </div>
      </Card>

      <div className="grid grid-cols-[auto_auto_1fr_auto] gap-2">
        <SecondaryButton aria-label="Previous" disabled={i === 0} onClick={() => setI(i - 1)} className="px-3"><ChevronLeft className="size-4" /></SecondaryButton>
        <SecondaryButton aria-label="Question palette" onClick={() => setPalette((p) => !p)} className="px-3"><Grid3x3 className="size-4" /></SecondaryButton>
        <SecondaryButton onClick={toggleMark} className={cn(marked.has(i) && "border-tone-violet text-tone-violet")}><Flag className="size-4" />{marked.has(i) ? "Marked" : "Mark"}</SecondaryButton>
        {i < quiz.questions.length - 1 ? <PrimaryButton aria-label="Next" onClick={() => setI(i + 1)} className="px-3"><ChevronRight className="size-4" /></PrimaryButton> : <PrimaryButton onClick={() => setConfirm(true)}>Submit</PrimaryButton>}
      </div>

      {palette && (
        <Card>
          <div className="grid grid-cols-6 gap-2 sm:grid-cols-10">
            {quiz.questions.map((_, k) => (
              <button key={k} type="button" onClick={() => { setI(k); setPalette(false); }} aria-label={`Go to question ${k + 1}`}
                className={cn("grid h-9 place-items-center rounded-lg border text-xs font-bold", answers[k] != null && "border-primary bg-primary text-primary-foreground", marked.has(k) && "ring-2 ring-tone-violet", k === i && "outline outline-2 outline-offset-2 outline-foreground")}>{k + 1}</button>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Blue = answered • Plain = unanswered • Purple ring = marked for review</p>
        </Card>
      )}
      <SecondaryButton className="w-full" onClick={() => setConfirm(true)}>Submit test</SecondaryButton>

      {confirm && (
        <div role="dialog" aria-modal="true" aria-labelledby="confirm-title" className="fixed inset-0 z-[60] grid place-items-end bg-foreground/30 p-4 sm:place-items-center">
          <Card className="w-full max-w-sm space-y-3 p-5">
            <h2 id="confirm-title" className="text-lg font-bold">Submit {quiz.title}?</h2>
            <p className="text-sm text-muted-foreground">Answered {answered} of {quiz.questions.length}. {quiz.questions.length - answered} unanswered, {marked.size} marked for review. You can't change answers after submitting.</p>
            <div className="grid grid-cols-2 gap-2"><SecondaryButton disabled={submitting} onClick={() => setConfirm(false)}>Keep going</SecondaryButton><PrimaryButton disabled={submitting} onClick={submit}>{submitting ? "Submitting..." : "Submit"}</PrimaryButton></div>
          </Card>
        </div>
      )}
    </div>
  );
}

function Results({ id }: { id: string }) {
  const { data: r, isLoading, error, refetch } = useQuery({ queryKey: ["attempt", id], queryFn: () => quizApi.attempt(id) });
  if (isLoading) return <LoadingState text="Loading your result..." />;
  if (error || !r) return <ErrorState onRetry={() => refetch()} />;
  const score = Number(r.score);
  return (
    <div className="space-y-4">
      <Card className="flex items-center gap-4">
        <ProgressRing value={(Math.max(0, score) / r.total_marks) * 100} size={72} stroke={7} t="violet"><span className="text-xs">{score}</span></ProgressRing>
        <div className="min-w-0"><p className="truncate text-xs text-muted-foreground">{r.title} • saved to Progress</p><p className="text-2xl font-extrabold">{score} <span className="text-base text-muted-foreground">/ {r.total_marks}</span></p><p className="text-xs text-muted-foreground">Accuracy {Number(r.accuracy)}% • {fmtTime(r.time_taken)} taken</p></div>
      </Card>
      <div className="grid grid-cols-3 gap-2.5">
        {[{ l: "Correct", v: r.correct, i: CheckCircle2, t: "mint" as const }, { l: "Wrong", v: r.wrong, i: XCircle, t: "rose" as const }, { l: "Skipped", v: r.skipped, i: MinusCircle, t: "amber" as const }].map((s) => (
          <Card key={s.l} className="flex flex-col items-center gap-1 p-3"><IconTile icon={s.i} t={s.t} size="sm" /><p className="font-extrabold">{s.v}</p><p className="text-[11px] text-muted-foreground">{s.l}</p></Card>
        ))}
      </div>
      {r.subject_breakdown.length > 1 && (
        <Card className="divide-y py-0">
          {r.subject_breakdown.map((s) => (
            <div key={s.subject} className="flex items-center justify-between py-2.5 text-sm"><span className="font-semibold">{s.subject}</span><span className="text-muted-foreground">{s.correct}/{s.total} • <b className="text-foreground">{Number(s.score)}</b></span></div>
          ))}
        </Card>
      )}
      <h2 className="text-base font-bold">Detailed solutions</h2>
      <div className="space-y-2.5">
        {r.review.map((q, k) => {
          const ok = q.selected === q.correct_answer;
          const idx = (l: string) => "ABCD".indexOf(l);
          return (
            <Card key={q.question_id} className="p-3.5">
              <p className="text-sm font-semibold">{k + 1}. {q.question}</p>
              <p className={cn("mt-1.5 text-xs font-semibold", q.selected == null ? "text-tone-amber" : ok ? "text-tone-mint" : "text-tone-rose")}>
                {q.selected == null ? "Skipped" : ok ? "Correct (+2)" : `Your answer: ${q.options[idx(q.selected)]} (−0.5)`}
              </p>
              {!ok && <p className="text-xs">Correct: <b>{q.options[idx(q.correct_answer)]}</b></p>}
              {q.explanation && <p className="mt-1 text-xs text-muted-foreground">{q.explanation}</p>}
            </Card>
          );
        })}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Link to="/progress" className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border bg-card text-sm font-semibold"><Trophy className="size-4" />Progress</Link>
        <Link to="/learn" className="inline-flex h-11 items-center justify-center rounded-xl bg-primary text-sm font-semibold text-primary-foreground">Back to Learn</Link>
      </div>
    </div>
  );
}
