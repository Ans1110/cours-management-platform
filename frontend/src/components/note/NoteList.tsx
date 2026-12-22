import { Link } from "react-router";
import type { Course, Note } from "@/types";

/** Notes as a dense list: title, first lines, course and date. */
export default function NoteList({ notes, courses }: { notes: Note[]; courses?: Course[] }) {
  return (
    <ul className="divide-y overflow-hidden rounded-xl border bg-card">
      {notes.map((n) => {
        const course = courses?.find((c) => c.id === n.courseId);
        return (
          <li key={n.id}>
            <Link to={`/notes/${n.id}`} className="grid gap-x-6 px-4 py-3 hover:bg-muted/70 sm:grid-cols-[1fr_auto]">
              <span className="font-bold">{n.title}</span>
              <span className="num text-muted-foreground max-sm:order-last sm:text-right">
                {new Date(n.updatedAt).toLocaleDateString()}
              </span>
              <span className="line-clamp-2 max-w-[70ch] text-muted-foreground">{n.content}</span>
              {course && <span className="text-sm font-semibold text-primary sm:text-right">{course.title}</span>}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
