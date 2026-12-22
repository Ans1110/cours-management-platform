// Package model holds the database entities, which double as API responses.
package model

import (
	"database/sql/driver"
	"encoding/json"
	"fmt"
	"time"
)

// Date is a calendar day (YYYY-MM-DD). The empty string is NULL / null.
type Date string

func (d *Date) Scan(v any) error {
	switch x := v.(type) {
	case nil:
		*d = ""
	case time.Time:
		*d = Date(x.Format(time.DateOnly))
	case []byte:
		*d = Date(firstN(string(x), 10))
	case string:
		*d = Date(firstN(x, 10))
	default:
		return fmt.Errorf("cannot scan %T into Date", v)
	}
	return nil
}

func (d Date) Value() (driver.Value, error) {
	if d == "" {
		return nil, nil
	}
	return string(d), nil
}

func (d Date) MarshalJSON() ([]byte, error) {
	if d == "" {
		return []byte("null"), nil
	}
	return json.Marshal(string(d))
}

func (d *Date) UnmarshalJSON(b []byte) error {
	var s *string
	if err := json.Unmarshal(b, &s); err != nil {
		return fmt.Errorf("date must be a YYYY-MM-DD string")
	}
	if s == nil || *s == "" {
		*d = ""
		return nil
	}
	if _, err := time.Parse(time.DateOnly, *s); err != nil {
		return fmt.Errorf("date must be in YYYY-MM-DD format")
	}
	*d = Date(*s)
	return nil
}

func firstN(s string, n int) string {
	if len(s) > n {
		return s[:n]
	}
	return s
}

type User struct {
	ID         int64     `json:"id"`
	Email      string    `json:"email"`
	Password   *string   `json:"-"`
	Name       string    `json:"name"`
	AvatarURL  string    `json:"avatarUrl"`
	Provider   string    `json:"provider"`
	ProviderID string    `json:"-"`
	CreatedAt  time.Time `json:"-"`
	UpdatedAt  time.Time `json:"-"`
}

type RefreshToken struct {
	ID        int64
	UserID    int64
	Token     string // SHA-256 of the token, hex encoded
	ExpiresAt time.Time
	Revoked   bool
	CreatedAt time.Time
}

type Course struct {
	ID          int64     `json:"id"`
	UserID      int64     `json:"userId"`
	CatalogID   *int64    `json:"catalogId"`
	Code        string    `json:"code"`
	Title       string    `json:"title"`
	Description string    `json:"description"`
	Category    string    `json:"category"`
	Teacher     string    `json:"teacher"`
	Credits     float64   `json:"credits"`
	StartDate   Date      `json:"startDate"`
	EndDate     Date      `json:"endDate"`
	CoverURL    string    `json:"coverUrl"`
	CreatedAt   time.Time `json:"createdAt"`
	UpdatedAt   time.Time `json:"updatedAt"`
}

// Meeting is one class period in the week. Weekday is 1 (Monday) to 7 (Sunday).
type Meeting struct {
	Weekday int    `json:"weekday"`
	Period  string `json:"period"`
	Room    string `json:"room"`
}

type CourseMeeting struct {
	ID       int64
	CourseID int64
	Meeting  `gorm:"embedded"`
}

type CatalogMeeting struct {
	ID              int64
	CatalogCourseID int64
	Meeting         `gorm:"embedded"`
}

type Note struct {
	ID        int64     `json:"id"`
	UserID    int64     `json:"userId"`
	CourseID  *int64    `json:"courseId"`
	Title     string    `json:"title"`
	Content   string    `json:"content"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
}

type Attachment struct {
	ID        int64     `json:"id"`
	NoteID    int64     `json:"noteId"`
	FileName  string    `json:"fileName"`
	FileType  string    `json:"fileType"`
	FileURL   string    `json:"fileUrl"`
	FileSize  int64     `json:"fileSize"`
	LinkURL   string    `json:"linkUrl"`
	CreatedAt time.Time `json:"createdAt"`
}

type Todo struct {
	ID          int64     `json:"id"`
	UserID      int64     `json:"userId"`
	CourseID    *int64    `json:"courseId"`
	Title       string    `json:"title"`
	Description string    `json:"description"`
	Priority    string    `json:"priority"`
	Status      string    `json:"status"`
	DueDate     Date      `json:"dueDate"`
	CreatedAt   time.Time `json:"createdAt"`
	UpdatedAt   time.Time `json:"updatedAt"`
}

type Category struct {
	ID        int64     `json:"id"`
	UserID    int64     `json:"userId"`
	Name      string    `json:"name"`
	CreatedAt time.Time `json:"createdAt"`
}

type Curriculum struct {
	ID          int64     `json:"id"`
	UserID      int64     `json:"userId"`
	Title       string    `json:"title"`
	Description string    `json:"description"`
	Goal        string    `json:"goal"`
	Term        string    `json:"term"` // e.g. "115-1"; empty for plans not tied to a term
	CreatedAt   time.Time `json:"createdAt"`
	UpdatedAt   time.Time `json:"updatedAt"`
}

// TableName keeps the original table name; GORM would pluralise to "curricula".
func (Curriculum) TableName() string { return "curriculums" }

type CurriculumCourse struct {
	ID           int64
	CurriculumID int64
	CourseID     int64
	OrderIndex   int
	CreatedAt    time.Time
}

// CatalogCourse is a course offered by Tunghai University in one term.
type CatalogCourse struct {
	ID         int64      `json:"id"`
	TermYear   int        `json:"-"`
	TermNo     int        `json:"-"`
	Code       string     `json:"code"`
	Name       string     `json:"name"`
	NameEn     string     `json:"nameEn"`
	DeptCode   string     `json:"deptCode"`
	DeptName   string     `json:"deptName"`
	College    string     `json:"college"`
	Kind       string     `json:"kind"`
	Credits    float64    `json:"credits"`
	CreditsRaw string     `json:"creditsRaw"`
	Teachers   string     `json:"teachers"`
	ClassGroup string     `json:"classGroup"`
	TimeText   string     `json:"timeText"`
	Memo       string     `json:"memo"`
	Capacity   int        `json:"capacity"`
	Enrolled   int        `json:"enrolled"`
	Waitlisted int        `json:"waitlisted"`
	Cancelled  bool       `json:"cancelled"`
	Syllabus   *string    `json:"-"`
	SyllabusAt *time.Time `json:"-"`
	SyncedAt   time.Time  `json:"syncedAt"`

	Term     string    `json:"term" gorm:"-"`
	Meetings []Meeting `json:"meetings" gorm:"-"`
}

type CatalogSync struct {
	TermYear   int `gorm:"primaryKey;autoIncrement:false"`
	TermNo     int `gorm:"primaryKey;autoIncrement:false"`
	Status     string
	Total      int
	Error      string
	StartedAt  time.Time
	FinishedAt *time.Time
}

// LearningPath leads to a goal through ordered stages, usually over several terms.
type LearningPath struct {
	ID        int64       `json:"id"`
	UserID    int64       `json:"-"`
	Title     string      `json:"title"`
	Goal      string      `json:"goal"`
	Stages    []PathStage `json:"stages" gorm:"serializer:json"`
	CreatedAt time.Time   `json:"createdAt"`
	UpdatedAt time.Time   `json:"updatedAt"`
}

type PathStage struct {
	ID    string     `json:"id" binding:"required,max=40"` // chosen by the client
	Title string     `json:"title" binding:"required,max=255"`
	Items []PathItem `json:"items" binding:"max=100,dive"`
}

// PathItem is a course to take or a resource to work through. A course item belongs to the
// user's course with that id, or else with the same title; the client matches them.
type PathItem struct {
	ID       string  `json:"id" binding:"required,max=40"`
	Kind     string  `json:"kind" binding:"oneof=course resource"`
	Title    string  `json:"title" binding:"required,max=255"`
	Credits  float64 `json:"credits" binding:"min=0,max=99"`
	URL      string  `json:"url" binding:"omitempty,http_url,max=2000"`
	Note     string  `json:"note" binding:"max=2000"`
	Done     bool    `json:"done"`
	CourseID *int64  `json:"courseId"`
}
