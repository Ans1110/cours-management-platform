export interface User {
  id: number;
  email: string;
  name: string;
  avatarUrl?: string;
  provider: string;
}

/** Tokens travel in httpOnly cookies, never in the body. */
export interface AuthResponse {
  tokenType: string;
  expiresIn: number;
  user: User;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterRequest extends LoginRequest {
  name: string;
}

/** One class period. weekday: 1 = Monday … 7 = Sunday. */
export interface Meeting {
  weekday: number;
  period: string;
  room: string;
}

export type CourseKind = "required" | "required_elective" | "elective" | "";

/** A course offered by Tunghai University in one term. */
export interface CatalogCourse {
  id: number;
  term: string;
  code: string;
  name: string;
  nameEn: string;
  deptCode: string;
  deptName: string;
  college: string;
  kind: CourseKind;
  credits: number;
  creditsRaw: string;
  teachers: string;
  classGroup: string;
  timeText: string;
  memo: string;
  capacity: number;
  enrolled: number;
  waitlisted: number;
  cancelled: boolean;
  syncedAt: string;
  meetings: Meeting[];
}

export interface CatalogTerm {
  term: string;
  current: boolean;
  status: "none" | "running" | "ok" | "failed";
  courses: number;
  syncedAt: string | null;
  error: string;
}

export interface Department {
  code: string;
  name: string;
  college: string;
  collegeName: string;
  courses: number;
}

export interface Syllabus {
  grading: { name: string; percent: number; note: string }[];
  sections: { title: string; body: string }[];
  history: { date: string; enrolled: number; waitlisted: number }[];
}

export interface CatalogFilters {
  q: string;
  dept: string;
  college: string;
  kind: string;
  day: string;
  period: string;
  open: boolean;
  fits: boolean;
  sort: string;
}

export interface CatalogPage {
  items: CatalogCourse[];
  total: number;
  page: number;
  size: number;
}

export interface Course {
  id: number;
  userId: number;
  catalogId: number | null;
  code: string;
  title: string;
  description: string;
  category: string;
  teacher: string;
  credits: number;
  startDate: string | null;
  endDate: string | null;
  coverUrl: string;
  createdAt: string;
  updatedAt: string;
  meetings: Meeting[];
  catalog: CatalogCourse | null;
}

export type CourseInput = Partial<
  Pick<
    Course,
    | "title"
    | "description"
    | "category"
    | "teacher"
    | "credits"
    | "startDate"
    | "endDate"
  >
>;

export interface Note {
  id: number;
  userId: number;
  courseId: number | null;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export type NoteInput = Partial<Pick<Note, "title" | "content" | "courseId">>;

export interface Attachment {
  id: number;
  noteId: number;
  fileName: string;
  fileType: string;
  fileUrl: string;
  fileSize: number;
  createdAt: string;
}

export interface Todo {
  id: number;
  userId: number;
  courseId: number | null;
  title: string;
  description: string;
  priority: "low" | "medium" | "high";
  status: "pending" | "in_progress" | "completed";
  dueDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export type TodoInput = Partial<
  Pick<Todo, "title" | "description" | "priority" | "status" | "dueDate" | "courseId">
>;

export interface Curriculum {
  id: number;
  userId: number;
  title: string;
  description: string;
  goal: string;
  /** e.g. "115-1"; empty when the plan is not tied to a term */
  term: string;
  createdAt: string;
  updatedAt: string;
}

/** A plan with everything needed to draw its timetable. */
export interface Plan extends Curriculum {
  courses: Course[];
  totalCredits: number;
  conflicts: { weekday: number; period: string; courseIds: number[] }[];
}

export type CurriculumInput = Partial<Pick<Curriculum, "title" | "description" | "goal" | "term">>;

export interface Category {
  id: number;
  userId: number;
  name: string;
  createdAt: string;
}

export interface PathItem {
  id: string;
  kind: "course" | "resource";
  title: string;
  credits: number;
  url: string;
  note: string;
  /** Ticked by hand. Courses with dates also complete on their own. */
  done: boolean;
  courseId: number | null;
}

export interface PathStage {
  id: string;
  title: string;
  items: PathItem[];
}

export interface LearningPath {
  id: number;
  title: string;
  goal: string;
  stages: PathStage[];
  createdAt: string;
  updatedAt: string;
}

/** A department's required courses by year and semester. */
export interface DepartmentPath {
  terms: string[];
  missing: string;
  stages: { year: number; termNo: number; courses: { name: string; credits: number }[] }[];
}
