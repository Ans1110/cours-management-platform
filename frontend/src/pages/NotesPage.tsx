import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import PageHeader from "@/components/common/PageHeader";
import { Empty, Loading } from "@/components/common/States";
import NoteDialog from "@/components/note/NoteDialog";
import NoteList from "@/components/note/NoteList";
import { useCourses, useNotes } from "@/hooks";

export default function NotesPage() {
  const { data: notes = [], isLoading } = useNotes();
  const { data: courses = [] } = useCourses();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [courseId, setCourseId] = useState("");

  const shown = notes.filter(
    (n) =>
      (!courseId || n.courseId === Number(courseId)) &&
      `${n.title}\n${n.content}`.toLowerCase().includes(q.trim().toLowerCase())
  );

  if (isLoading) return <Loading label="Loading notes" />;
  return (
    <div className="space-y-5">
      <PageHeader title="Notes" subtitle="What you want to remember from class.">
        <Button onClick={() => setOpen(true)}>
          <Plus /> New note
        </Button>
      </PageHeader>
      {notes.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-[1fr_16rem]">
          <Input type="search" aria-label="Search notes" placeholder="Search titles and text" value={q} onChange={(e) => setQ(e.target.value)} />
          <Select aria-label="Course" value={courseId} onChange={(e) => setCourseId(e.target.value)}>
            <option value="">All courses</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </Select>
        </div>
      )}
      {shown.length ? (
        <NoteList notes={shown} courses={courses} />
      ) : notes.length ? (
        <Empty title="No matching notes">Try another search or course.</Empty>
      ) : (
        <Empty title="No notes yet">Write your first note and link it to a course.</Empty>
      )}
      {open && <NoteDialog onClose={() => setOpen(false)} />}
    </div>
  );
}
