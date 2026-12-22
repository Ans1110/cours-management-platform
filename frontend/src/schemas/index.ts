import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

export const registerSchema = z.object({
  email: z.string().email("Enter a valid email address"),
  password: z
    .string()
    .min(6, "Password must be at least 6 characters")
    .max(72, "Password must not exceed 72 characters"),
  name: z.string().trim().min(1, "Name is required").max(100, "Name must not exceed 100 characters"),
});

/** Native selects yield "" for "no course". */
const courseId = z.preprocess((v) => (v ? Number(v) : null), z.number().nullable());

export const courseSchema = z
  .object({
    title: z.string().min(1, "Title is required").max(255),
    description: z.string().max(2000),
    category: z.string().max(100),
    teacher: z.string().max(255),
    credits: z.coerce.number().min(0, "Credits cannot be negative").max(99),
    startDate: z.string(),
    endDate: z.string(),
  })
  .refine((c) => !c.startDate || !c.endDate || c.endDate >= c.startDate, {
    message: "End date must not be before the start date",
    path: ["endDate"],
  });

export const noteSchema = z.object({
  title: z.string().min(1, "Title is required").max(255),
  content: z.string().max(20000, "Notes can hold at most 20,000 characters"),
  courseId,
});

export const todoSchema = z.object({
  title: z.string().min(1, "Title is required").max(255),
  description: z.string().max(2000),
  priority: z.enum(["low", "medium", "high"]),
  dueDate: z.string(),
  courseId,
});

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type CourseForm = z.infer<typeof courseSchema>;
export type NoteForm = z.infer<typeof noteSchema>;
export type TodoForm = z.infer<typeof todoSchema>;
