import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import PageHeader from "@/components/common/PageHeader";
import { Empty, Loading } from "@/components/common/States";
import PathDialog from "@/components/path/PathDialog";
import PathList from "@/components/path/PathList";
import { useCourses, usePaths } from "@/hooks";

export default function PathsPage() {
  const { data: paths = [], isLoading } = usePaths();
  const { data: courses = [] } = useCourses();
  const [open, setOpen] = useState(false);
  if (isLoading) return <Loading label="Loading learning paths" />;
  return (
    <div className="space-y-5">
      <PageHeader title="Learning paths" subtitle="Where you are heading, beyond this term.">
        <Button onClick={() => setOpen(true)}>
          <Plus /> New path
        </Button>
      </PageHeader>
      {paths.length ? (
        <PathList paths={paths} courses={courses} />
      ) : (
        <Empty title="No learning paths yet">
          Start with your department’s required courses, or plan your own way to a goal.
        </Empty>
      )}
      {open && <PathDialog onClose={() => setOpen(false)} />}
    </div>
  );
}
