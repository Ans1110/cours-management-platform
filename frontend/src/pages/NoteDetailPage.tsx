import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ArrowLeft, File, FileText, Image, Loader2, Pencil, Upload } from "lucide-react";
import { apiUrl } from "@/api";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/common/ConfirmButton";
import PageHeader from "@/components/common/PageHeader";
import { Empty, Loading } from "@/components/common/States";
import NoteDialog from "@/components/note/NoteDialog";
import { useAttachments, useCourse, useDeleteAttachment, useDeleteNote, useNote, useUploadAttachment } from "@/hooks";
import { formatFileSize } from "@/lib/course";

export default function NoteDetailPage() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const { data: note, isLoading } = useNote(id);
  const { data: course } = useCourse(note?.courseId ?? 0);
  const { data: files = [] } = useAttachments(id);
  const upload = useUploadAttachment();
  const removeFile = useDeleteAttachment(id);
  const removeNote = useDeleteNote();
  const [editing, setEditing] = useState(false);

  if (isLoading) return <Loading label="Loading note" />;
  if (!note)
    return (
      <Empty title="Note not found">
        <Button asChild>
          <Link to="/notes">Back to notes</Link>
        </Button>
      </Empty>
    );

  const onFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = "";
    for (const file of picked) {
      await upload.mutateAsync({ file, noteId: id }).catch(() => {}); // the error toast names the reason
    }
  };

  return (
    <article className="space-y-6">
      <Link to="/notes" className="inline-flex items-center gap-1.5 font-semibold text-muted-foreground hover:text-foreground">
        <ArrowLeft size={16} /> Notes
      </Link>
      <PageHeader
        title={note.title}
        subtitle={
          <>
            {course && (
              <>
                <Link to={`/courses/${course.id}`} className="font-semibold text-primary hover:underline">
                  {course.title}
                </Link>{" "}
                ·{" "}
              </>
            )}
            Updated {new Date(note.updatedAt).toLocaleDateString()}
          </>
        }
      >
        <Button variant="outline" onClick={() => setEditing(true)}>
          <Pencil /> Edit
        </Button>
        <ConfirmButton
          label="Delete note"
          onConfirm={() => removeNote.mutate(id, { onSuccess: () => navigate("/notes") })}
        />
      </PageHeader>

      <div className="rounded-xl border bg-card p-6">
        {note.content ? (
          <p className="max-w-[70ch] whitespace-pre-wrap break-words text-[17px] leading-relaxed">{note.content}</p>
        ) : (
          <p className="text-muted-foreground">This note is empty.</p>
        )}
      </div>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl">Files</h2>
          <label className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-input bg-card px-3 text-[13px] font-semibold hover:bg-muted cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-ring">
            {upload.isPending ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
            {upload.isPending ? "Uploading…" : "Upload"}
            <input type="file" multiple className="sr-only" onChange={onFiles} disabled={upload.isPending} />
          </label>
        </div>
        {files.length ? (
          <ul className="divide-y rounded-xl border bg-card">
            {files.map((f) => {
              const Icon = f.fileType.startsWith("image/") ? Image : /pdf|word|text/.test(f.fileType) ? FileText : File;
              return (
                <li key={f.id} className="flex items-center gap-3 px-4 py-2.5">
                  <Icon size={19} className="shrink-0 text-muted-foreground" />
                  <a
                    href={apiUrl(f.fileUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-w-0 flex-1 truncate font-semibold hover:underline"
                  >
                    {f.fileName}
                  </a>
                  <span className="num text-muted-foreground">{formatFileSize(f.fileSize)}</span>
                  <ConfirmButton label={`Delete ${f.fileName}`} onConfirm={() => removeFile.mutate(f.id)} />
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-muted-foreground">No files. Upload slides, photos or readings up to 20 MB each.</p>
        )}
      </section>
      {editing && <NoteDialog note={note} onClose={() => setEditing(false)} />}
    </article>
  );
}
