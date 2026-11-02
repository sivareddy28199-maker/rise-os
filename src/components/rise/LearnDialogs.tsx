import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PrimaryButton, SecondaryButton, EmptyState } from "./ui";
import { notesQuery, notesApi, type Note } from "@/services/learn";
import { useRiseMutation } from "@/services/dashboard";
import { useQueryClient } from "@tanstack/react-query";

const selectCls = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";
type Subject = { id: string; name: string; topics: { id: string; name: string }[] | null };

export function PracticeDialog({ open, onOpenChange, subjects, initialSubject, onStart }: {
  open: boolean; onOpenChange: (o: boolean) => void; subjects: Subject[]; initialSubject?: string | undefined;
  onStart: (p: { subject?: string; topic?: string; difficulty?: "easy" | "medium" | "hard"; count: number }) => void;
}) {
  const [subject, setSubject] = useState("");
  const [topic, setTopic] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [count, setCount] = useState(10);
  useEffect(() => { if (open) { setSubject(initialSubject ?? ""); setTopic(""); } }, [open, initialSubject]);
  const topics = subjects.find((s) => s.id === subject)?.topics ?? [];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm rounded-2xl">
        <DialogHeader><DialogTitle>Practice questions</DialogTitle><DialogDescription>Weak topics are prioritised automatically.</DialogDescription></DialogHeader>
        <form className="space-y-3" onSubmit={(e) => {
          e.preventDefault();
          onStart({ count, ...(topic ? { topic } : subject ? { subject } : {}), ...(difficulty ? { difficulty: difficulty as "easy" } : {}) });
        }}>
          <div className="space-y-1.5"><Label htmlFor="p-sub">Subject</Label>
            <select id="p-sub" className={selectCls} value={subject} onChange={(e) => { setSubject(e.target.value); setTopic(""); }}>
              <option value="">All subjects</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select></div>
          <div className="space-y-1.5"><Label htmlFor="p-top">Topic</Label>
            <select id="p-top" className={selectCls} value={topic} disabled={!subject} onChange={(e) => setTopic(e.target.value)}>
              <option value="">All topics</option>{topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select></div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5"><Label htmlFor="p-dif">Difficulty</Label>
              <select id="p-dif" className={selectCls} value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
                <option value="">Any</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option>
              </select></div>
            <div className="space-y-1.5"><Label htmlFor="p-cnt">Questions</Label>
              <select id="p-cnt" className={selectCls} value={count} onChange={(e) => setCount(Number(e.target.value))}>
                {[5, 10, 20, 30, 50].map((n) => <option key={n} value={n}>{n}</option>)}
              </select></div>
          </div>
          <PrimaryButton type="submit" className="w-full">Start practice</PrimaryButton>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function NotesSheet({ open, onOpenChange, topics }: { open: boolean; onOpenChange: (o: boolean) => void; topics: { id: string; name: string; subject_id: string }[] }) {
  const [search, setSearch] = useState("");
  const [edit, setEdit] = useState<Partial<Note> | null>(null);
  const qc = useQueryClient();
  const list = useQuery({ ...notesQuery(search), enabled: open });
  const done = () => { qc.invalidateQueries({ queryKey: ["notes"] }); setEdit(null); };
  const save = useRiseMutation(notesApi.save, { success: "Note saved" });
  const remove = useRiseMutation(notesApi.remove, { success: "Note deleted" });
  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) setEdit(null); }}>
      <DialogContent className="max-h-[85dvh] max-w-md overflow-y-auto rounded-2xl">
        <DialogHeader><DialogTitle>{edit ? (edit.id ? "Edit note" : "New note") : "My Notes"}</DialogTitle><DialogDescription className="sr-only">Your private notes</DialogDescription></DialogHeader>
        {edit ? (
          <form className="space-y-3" onSubmit={(e) => {
            e.preventDefault();
            const t = topics.find((x) => x.id === edit.topic_id);
            save.mutate({ ...(edit.id ? { id: edit.id } : {}), title: edit.title ?? "", content: edit.content ?? "", topic_id: t?.id ?? null, subject_id: t?.subject_id ?? null }, { onSuccess: done });
          }}>
            <div className="space-y-1.5"><Label htmlFor="n-title">Title</Label><Input id="n-title" required maxLength={200} value={edit.title ?? ""} onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></div>
            <div className="space-y-1.5"><Label htmlFor="n-topic">Topic (optional)</Label>
              <select id="n-topic" className={selectCls} value={edit.topic_id ?? ""} onChange={(e) => setEdit({ ...edit, topic_id: e.target.value || null })}>
                <option value="">None</option>{topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select></div>
            <div className="space-y-1.5"><Label htmlFor="n-body">Note</Label><Textarea id="n-body" rows={8} value={edit.content ?? ""} onChange={(e) => setEdit({ ...edit, content: e.target.value })} /></div>
            <PrimaryButton type="submit" className="w-full" disabled={!edit.title?.trim() || save.isPending}>{save.isPending ? "Saving..." : "Save note"}</PrimaryButton>
            <div className="grid grid-cols-2 gap-2">
              <SecondaryButton onClick={() => setEdit(null)}>Back</SecondaryButton>
              {edit.id && <SecondaryButton className="text-destructive" disabled={remove.isPending} onClick={() => remove.mutate(edit.id!, { onSuccess: done })}>Delete</SecondaryButton>}
            </div>
          </form>
        ) : (
          <div className="space-y-3">
            <div className="flex gap-2">
              <Input aria-label="Search notes" placeholder="Search notes..." value={search} onChange={(e) => setSearch(e.target.value)} />
              <PrimaryButton className="h-10 shrink-0" onClick={() => setEdit({ title: "", content: "", topic_id: null })}>New</PrimaryButton>
            </div>
            {list.isLoading ? <p className="py-6 text-center text-sm text-muted-foreground">Loading notes...</p>
              : list.error ? <p className="py-6 text-center text-sm text-destructive">Couldn't load notes. Please try again.</p>
              : list.data?.length ? (
                <div className="divide-y rounded-xl border">
                  {list.data.map((n) => (
                    <button key={n.id} type="button" onClick={() => setEdit(n)} className="block w-full px-3 py-2.5 text-left hover:bg-muted/60">
                      <p className="truncate text-sm font-semibold">{n.title}</p>
                      <p className="truncate text-xs text-muted-foreground">{n.content || "Empty note"}</p>
                    </button>
                  ))}
                </div>
              ) : <EmptyState title={search ? "No matching notes" : "No notes yet"} text="Notes are private to your account." />}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
