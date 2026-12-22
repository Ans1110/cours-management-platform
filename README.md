# Course Management Platform

A full-stack course management platform for organizing learning resources, tracking progress, and managing study materials.

## Live Demo

- **Frontend:** https://course-management-st.up.railway.app/
- **Backend API:** https://cours-management-platform-api.up.railway.app

## Features

- **Tunghai course search** - Search every course of Tunghai University (東海大學) by name, teacher, code, department, time or free seats, and read its syllabus and grading
- **Planner** - Add courses to a weekly timetable, see clashes before they happen, and compare several plans per term
- **Courses** - Progress computed from the start and end date; add courses of your own next to the university's
- **Notes** - Notes per course with file attachments
- **Tasks** - Priorities and due dates, linked to courses
- **Authentication** - JWT-based auth with Google and GitHub OAuth support

## Tech Stack

### Frontend
- React 19 + TypeScript
- React Router 7 (data mode)
- TanStack Query 5
- Zustand (state management)
- React Hook Form + Zod (forms & validation)
- shadcn/ui + Tailwind CSS
- Vite

### Backend
- Go 1.26
- Gin (HTTP)
- GORM (PostgreSQL 16)
- JWT + OAuth 2.0

## Getting Started

### Prerequisites
- Bun
- Go 1.26+
- PostgreSQL 16+

### Frontend

```bash
cd frontend
bun install
bun run dev
```

### Backend

```bash
cd backend
createdb course_management
cp .env.example .env        # then fill in DATABASE_URL and JWT_SECRET
go run ./cmd/server
```

The database must exist; its tables are created and upgraded at startup.

### Tunghai course data

The server downloads the current term at startup and refreshes it daily. Other terms are
downloaded from the planner, or from the command line:

```bash
cd backend
go run ./cmd/crawl              # current term
go run ./cmd/crawl 114-1 114-2  # specific terms
```

The data comes from the public site https://course.thu.edu.tw. Requests are sent one at a time
with a pause in between.

### Tests

Tests that need a database are skipped unless `TEST_POSTGRES` points to a server on which test
databases may be created and dropped. Do not use a production server.

```bash
cd backend
TEST_POSTGRES='postgres://localhost:5432/postgres' go test -race ./...
```

### Deployment

`backend/Dockerfile` builds the API. Set the variables from `backend/.env.example`; over HTTPS use
`COOKIE_SECURE=true`, and set `FRONTEND_URL` to the exact frontend origin. Uploaded files are stored
in `UPLOAD_DIR`, which needs a persistent volume.

## Project Structure

```
├── frontend/
│   └── src/
│       ├── api/          # API client & endpoints
│       ├── components/   # UI components
│       ├── hooks/        # Custom React hooks
│       ├── pages/        # Route pages
│       ├── schemas/      # Zod validation
│       └── stores/       # Zustand stores
│
├── backend/
│   ├── cmd/server/       # API server
│   ├── cmd/crawl/        # Course download from the command line
│   └── internal/
│       ├── handler/      # Gin routes and handlers
│       ├── catalog/      # Tunghai catalog: sync and search
│       ├── thu/          # Client and parsers for course.thu.edu.tw
│       ├── db/           # Connection and SQL migrations
│       ├── model/        # GORM models
│       └── config/       # Environment variables
```

## API Endpoints

| Resource | Endpoints |
|----------|-----------|
| Auth | `/api/v1/auth/*` - Login, register, OAuth |
| Courses | `/api/v1/courses/*` - CRUD + dates |
| Notes | `/api/v1/notes/*` - CRUD + attachments |
| Plans | `/api/v1/curriculums/*` - Timetables and their courses |
| Learning paths | `/api/v1/paths/*` - Goals with stages of courses and resources |
| Catalog | `/api/v1/catalog/*` - Tunghai terms, search, syllabus |
| Todos | `/api/v1/todos/*` - Task management |
