import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Search, Calculator, Brain, BookA, Newspaper, ChevronRight, BookOpen, PenSquare, ClipboardCheck, NotebookPen, RotateCcw, Timer, FileText } from "lucide-react";
import { subjectsQuery, progressQuery } from "@/lib/data";
import { dashboardQuery } from "@/services/dashboard";
import { notesQuery, questionSearchQuery } from "@/services/learn";
import { Card, IconTile, PageHeader, ProgressBar, SectionHeader, SubjectCard, TopicCard, EmptyState, type Tone } from "@/components/rise/ui";
import { PracticeDialog, NotesSheet } from "@/components/rise/LearnDialogs";

export const Route = createFileRoute("/_authenticated/learn")({
  head: () => ({ meta: [{ title: "Learn — Rise OS" }, { name: "description", content: "Study smarter, improve faster with subjects, quizzes and mock tests." }, { property: "og:title", content: "Learn — Rise OS" }, { property: "og:description", content: "Study smarter, improve faster." }] }),
  component: Learn,
});

const ICONS: Record<string, { icon: typeof Calculator; t: Tone }> = {
  quant: { icon: Calculator, t: "blue" }, reasoning: { icon: Brain, t: "orange" }, english: { icon: BookA, t: "mint" }, ga: { icon: Newspaper, t: "rose" },
};

function useDebounced(v: string, ms = 300) {
  const [d, setD] = useState(v);
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return d;
}

function Learn() {
  const nav = useNavigate();
  const subjects = useQuery(subjectsQuery);
  const progress = useQuery(progressQuery);
  const dash = useQuery(dashboardQuery);
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const notes = useQuery({ ...notesQuery(dq), enabled: dq.trim().length > 0 });
  const qs = useQuery(questionSearchQuery(dq));
  const [practice, setPractice] = useState<{ open: boolean; subject?: string }>({ open: false });
  const [notesOpen, setNotesOpen] = useState(false);

  const topics = useMemo(() => (subjects.data ?? []).flatMap((s) => (s.topics ?? []).map((t) => ({ ...t, subject: s.short_name ?? s.name, subject_id: s.id }))), [subjects.data]);
  const topicById = useMemo(() => new Map(topics.map((t) => [t.id, t])), [topics]);
  const recent = [...(progress.data ?? [])].sort((a, b) => b.last_studied.localeCompare(a.last_studied)).filter((p) => topicById.has(p.topic_id));
  const cont = recent[0];
  const weak = dash.data?.weak_topics[0];
  const term = dq.trim().toLowerCase();
  const subjHits = term ? (subjects.data ?? []).filter((s) => s.name.toLowerCase().includes(term)) : [];
  const topicHits = term ? topics.filter((t) => t.name.toLowerCase().includes(term)).slice(0, 6) : [];

  const tiles: { label: string; icon: typeof PenSquare; t: Tone; onClick: () => void }[] = [
    { label: "Practice Questions", icon: PenSquare, t: "violet", onClick: () => setPractice({ open: true }) },
    { label: "Take a Quiz", icon: ClipboardCheck, t: "rose", onClick: () => nav({ to: "/quiz", search: { mode: "daily" } }) },
    { label: "My Notes", icon: NotebookPen, t: "blue", onClick: () => setNotesOpen(true) },
    { label: "Current Affairs", icon: Newspaper, t: "orange", onClick: () => nav({ to: "/current-affairs" }) },
    { label: "Revision", icon: RotateCcw, t: "mint", onClick: () => (weak ? nav({ to: "/quiz", search: { mode: "practice", topic: weak.topic_id, count: 15 } }) : setPractice({ open: true })) },
  ];

  return (
    <div className="space-y-4">
      <PageHeader title="Learn" subtitle="Study smarter, improve faster." />
      <label className="flex h-11 items-center gap-2.5 rounded-xl border bg-card px-3.5">
        <Search className="size-4 text-muted-foreground" aria-hidden />
        <span className="sr-only">Search</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search subjects, topics or notes..." className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
      </label>

      {term && (
        <Card className="divide-y py-0">
          {subjHits.map((s) => <button key={s.id} type="button" onClick={() => setPractice({ open: true, subject: s.id })} className="flex w-full items-center gap-3 py-3 text-left"><IconTile icon={ICONS[s.slug]?.icon ?? BookOpen} t={ICONS[s.slug]?.t ?? "blue"} size="sm" /><span className="text-sm font-semibold">{s.name}</span></button>)}
          {topicHits.map((t) => <Link key={t.id} to="/quiz" search={{ mode: "practice", topic: t.id, count: 10 }} className="flex items-center gap-3 py-3"><IconTile icon={BookOpen} t="blue" size="sm" /><div className="min-w-0"><p className="truncate text-sm font-semibold">{t.name}</p><p className="text-xs text-muted-foreground">{t.subject} • Practice</p></div></Link>)}
          {(notes.data ?? []).slice(0, 5).map((n) => <button key={n.id} type="button" onClick={() => setNotesOpen(true)} className="flex w-full items-center gap-3 py-3 text-left"><IconTile icon={FileText} t="violet" size="sm" /><div className="min-w-0"><p className="truncate text-sm font-semibold">{n.title}</p><p className="truncate text-xs text-muted-foreground">Note</p></div></button>)}
          {(qs.data ?? []).map((x) => <Link key={x.id} to="/quiz" search={{ mode: "practice", topic: x.topic_id, count: 10 }} className="flex items-center gap-3 py-3"><IconTile icon={PenSquare} t="orange" size="sm" /><p className="line-clamp-2 min-w-0 text-sm">{x.question}</p></Link>)}
          {!subjHits.length && !topicHits.length && !notes.data?.length && !qs.data?.length && <p className="py-4 text-center text-sm text-muted-foreground">{notes.isFetching || qs.isFetching ? "Searching..." : `No results for "${dq}".`}</p>}
        </Card>
      )}

      <div className="grid grid-cols-4 gap-2.5">
        {subjects.isLoading ? [0, 1, 2, 3].map((i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-muted" />)
          : (subjects.data ?? []).map((s) => <SubjectCard key={s.id} icon={ICONS[s.slug]?.icon ?? BookOpen} t={ICONS[s.slug]?.t ?? "blue"} name={s.short_name ?? s.name} onClick={() => setPractice({ open: true, subject: s.id })} />)}
      </div>

      {cont ? (
        <Link to="/quiz" search={{ mode: "practice", topic: cont.topic_id, count: 10 }} className="block rounded-2xl border border-secondary bg-secondary/60 p-4">
          <p className="text-xs font-semibold text-primary">Continue Learning</p>
          <div className="mt-2 flex items-center gap-3">
            <IconTile icon={BookOpen} t="blue" className="bg-card" />
            <div className="min-w-0 flex-1"><p className="truncate font-bold">{topicById.get(cont.topic_id)?.name}</p><p className="text-xs text-muted-foreground">{topicById.get(cont.topic_id)?.subject} • {cont.questions_solved} questions solved</p></div>
            <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
          </div>
          <div className="mt-3 flex items-center gap-3"><ProgressBar value={cont.progress} className="flex-1 bg-card" /><span className="text-xs font-bold">{cont.progress}%</span></div>
        </Link>
      ) : !progress.isLoading && (
        <Card className="border-secondary bg-secondary/60"><p className="text-xs font-semibold text-primary">Continue Learning</p><p className="mt-1 text-sm text-muted-foreground">Practise any topic and it will show up here.</p></Card>
      )}

      <Link to="/quiz" search={{ mode: "mock" }} className="flex items-center gap-3 rounded-2xl p-4 text-primary-foreground" style={{ background: "var(--gradient-focus)" }}>
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary-foreground/20"><Timer className="size-5" aria-hidden /></span>
        <div className="min-w-0 flex-1"><p className="font-bold">Full Mock Test</p><p className="text-xs opacity-85">Timed • +2 correct, −0.5 wrong</p></div>
        <ChevronRight className="size-4" aria-hidden />
      </Link>

      <div className="grid grid-cols-2 gap-2.5">
        {tiles.map((t) => (
          <button key={t.label} type="button" className="flex items-center gap-3 rounded-2xl border bg-card p-3.5 text-left transition hover:border-primary/40" onClick={t.onClick}>
            <IconTile icon={t.icon} t={t.t} /><span className="text-sm font-semibold leading-tight">{t.label}</span>
          </button>
        ))}
      </div>

      <section>
        <SectionHeader title="Recent Topics" />
        {recent.length ? (
          <Card className="divide-y py-0">
            {recent.slice(0, 5).map((p, i) => {
              const t = topicById.get(p.topic_id)!;
              return <TopicCard key={p.id} icon={BookOpen} t={i % 2 ? "rose" : "blue"} title={t.name} meta={`${t.subject} • ${Number(p.accuracy)}% accuracy`} pct={p.progress} onClick={() => nav({ to: "/quiz", search: { mode: "practice", topic: p.topic_id, count: 10 } })} />;
            })}
          </Card>
        ) : <EmptyState title="No topics studied yet" text="Start a practice set or the Daily Quiz." />}
      </section>

      <PracticeDialog open={practice.open} initialSubject={practice.subject} subjects={subjects.data ?? []} onOpenChange={(o) => setPractice({ open: o })}
        onStart={(p) => nav({ to: "/quiz", search: { mode: "practice", ...p } })} />
      <NotesSheet open={notesOpen} onOpenChange={setNotesOpen} topics={topics} />
    </div>
  );
}
