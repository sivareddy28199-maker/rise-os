import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { CheckCircle, ChevronRight, Loader2 } from "lucide-react";
import { maxChat } from "@/lib/max.functions";
import { contentJobStatus, resumeContentJob } from "@/lib/content.functions";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import type { MaxAction } from "@/lib/max.server";
import { ChatBubble, ChatComposer, PageHeader } from "@/components/rise/ui";

export const Route = createFileRoute("/_authenticated/max")({
  head: () => ({ meta: [{ title: "Max — Rise OS" }, { name: "description", content: "Max, your personal study and productivity assistant." }, { property: "og:title", content: "Max — Rise OS" }, { property: "og:description", content: "Your personal assistant." }] }),
  component: Max,
});

type Msg = { id: number; from: "user" | "ai"; time: string; text: string; actions?: MaxAction[]; error?: boolean };
const QUICK = ["Plan my day", "What should I study today?", "Summarize my progress"];
const now = () => new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const KEY = "rise-max-chat";

function Max() {
  const chat = useServerFn(maxChat);
  const checkJob = useServerFn(contentJobStatus);
  const resumeJob = useServerFn(resumeContentJob);
  const qc = useQueryClient();
  const job = useQuery({ queryKey: ["content-job-status"], queryFn: () => checkJob(), staleTime: 60_000 });
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => { try { setMsgs(JSON.parse(sessionStorage.getItem(KEY) ?? "[]")); } catch { setMsgs([]); } }, []);
  useEffect(() => { sessionStorage.setItem(KEY, JSON.stringify(msgs.slice(-40))); end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [msgs]);

  const send = async (t: string) => {
    const content = t.trim();
    if (!content || busy) return;
    const user: Msg = { id: Date.now(), from: "user", time: now(), text: content };
    const history = [...msgs.filter((m) => !m.error && m.text), user].slice(-20).map((m) => ({ role: m.from === "user" ? ("user" as const) : ("assistant" as const), content: m.text.slice(0, 4000) }));
    setMsgs((m) => [...m, user]);
    setText("");
    setBusy(true);
    try {
      const r = await chat({ data: { messages: history } });
      if (r.actions.length) qc.invalidateQueries({ queryKey: ["dashboard"] });
      setMsgs((m) => [...m, { id: Date.now() + 1, from: "ai", time: now(), text: r.error ?? r.reply, actions: r.actions, error: !!r.error }]);
    } catch (e) {
      console.error(e);
      setMsgs((m) => [...m, { id: Date.now() + 1, from: "ai", time: now(), text: "Max couldn't be reached. Check your connection and try again.", error: true }]);
    } finally { setBusy(false); }
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="MAX" subtitle="Your personal assistant." />
      {job.data?.paused_reason && <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3 text-sm">
        <p className="text-destructive">Daily content updates are paused. Check your Gemini connection and quota before resuming.</p>
        <Button variant="outline" size="sm" onClick={async () => { try { await resumeJob(); await job.refetch(); toast.success("Daily updates will resume on the next scheduled run."); } catch { toast.error("Couldn't resume updates. Please try again."); } }}>Resume daily updates</Button>
      </div>}
      <div className="space-y-3">
        {!msgs.length && (
          <ChatBubble from="ai" time="">
            <p>Hi! I can plan your day, add tasks, habits and goals, explain topics, set up practice from the question bank and analyse your progress, all from your real Rise OS data.</p>
          </ChatBubble>
        )}
        {msgs.map((m) => (
          <ChatBubble key={m.id} from={m.from} time={m.time}>
            {m.text && <p className={m.error ? "whitespace-pre-wrap text-destructive" : "whitespace-pre-wrap"}>{m.text}</p>}
            {m.actions?.map((a, k) => (
              <div key={k} className="mt-2 flex items-center gap-3 rounded-xl border bg-background/60 p-2.5">
                <CheckCircle className="size-6 shrink-0 fill-tone-mint text-card" aria-hidden />
                <div className="min-w-0 flex-1"><p className="truncate font-semibold">{a.title}</p><p className="text-xs text-muted-foreground">{a.detail}</p></div>
                {a.link && <Link to="/quiz" search={a.link} className="inline-flex shrink-0 items-center text-xs font-semibold text-primary">Start<ChevronRight className="size-3.5" /></Link>}
              </div>
            ))}
          </ChatBubble>
        ))}
        {busy && <ChatBubble from="ai" time=""><span className="inline-flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" />Max is thinking...</span></ChatBubble>}
        <div ref={end} />
      </div>
      <div className="sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] space-y-2.5 bg-background/90 pt-2 backdrop-blur md:bottom-4">
        <div className="flex gap-2 overflow-x-auto [scrollbar-width:none]">
          {QUICK.map((q) => <button key={q} type="button" disabled={busy} onClick={() => send(q)} className="shrink-0 rounded-full border bg-card px-3.5 py-1.5 text-[13px] font-medium hover:border-primary/40 disabled:opacity-50">{q}</button>)}
        </div>
        <ChatComposer value={text} onChange={setText} onSend={() => send(text)} />
      </div>
    </div>
  );
}
