package handler

import (
	"errors"
	"io/fs"
	"log/slog"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"gorm.io/gorm"

	"github.com/Ans1110/cours-management-platform/backend/internal/model"
)

type noteInput struct {
	Title    string `json:"title" binding:"required,max=255"`
	Content  string `json:"content" binding:"max=20000"` // TEXT holds 65,535 bytes
	CourseID *int64 `json:"courseId"`
}

func (s *server) listNotes(c *gin.Context) {
	if v := c.Query("courseId"); v != "" {
		listOwned[model.Note](s, c, "updated_at DESC, id DESC", "course_id = ?", v)
		return
	}
	listOwned[model.Note](s, c, "updated_at DESC, id DESC")
}

func (s *server) getNote(c *gin.Context) {
	if m, ok := owned[model.Note](s, c, "Note"); ok {
		c.JSON(http.StatusOK, m)
	}
}

func (s *server) createNote(c *gin.Context) { s.saveNote(c, &model.Note{UserID: userID(c)}) }

func (s *server) updateNote(c *gin.Context) {
	if m, ok := owned[model.Note](s, c, "Note"); ok {
		s.saveNote(c, m)
	}
}

func (s *server) saveNote(c *gin.Context, m *model.Note) {
	in := noteInput{m.Title, m.Content, m.CourseID}
	if !bind(c, &in) || !s.checkCourse(c, &in.CourseID) {
		return
	}
	m.Title, m.Content, m.CourseID = in.Title, in.Content, in.CourseID
	if err := s.db.WithContext(c.Request.Context()).Save(m).Error; err != nil {
		internal(c, err)
		return
	}
	c.JSON(http.StatusOK, m)
}

func (s *server) deleteNote(c *gin.Context) {
	m, ok := owned[model.Note](s, c, "Note")
	if !ok {
		return
	}
	var files []model.Attachment
	if err := s.db.WithContext(c.Request.Context()).Where("note_id = ?", m.ID).Find(&files).Error; err != nil {
		internal(c, err)
		return
	}
	if err := s.db.WithContext(c.Request.Context()).Delete(m).Error; err != nil {
		internal(c, err)
		return
	}
	for _, f := range files {
		s.unlink(f)
	}
	c.Status(http.StatusNoContent)
}

type todoInput struct {
	Title       string     `json:"title" binding:"required,max=255"`
	Description string     `json:"description" binding:"max=2000"`
	Priority    string     `json:"priority" binding:"oneof=low medium high"`
	Status      string     `json:"status" binding:"oneof=pending in_progress completed"`
	DueDate     model.Date `json:"dueDate"`
	CourseID    *int64     `json:"courseId"`
}

func (s *server) listTodos(c *gin.Context) {
	if v := c.Query("status"); v != "" {
		listOwned[model.Todo](s, c, "created_at DESC, id DESC", "status = ?", v)
		return
	}
	listOwned[model.Todo](s, c, "created_at DESC, id DESC")
}

func (s *server) getTodo(c *gin.Context) {
	if m, ok := owned[model.Todo](s, c, "Task"); ok {
		c.JSON(http.StatusOK, m)
	}
}

func (s *server) createTodo(c *gin.Context) {
	s.saveTodo(c, &model.Todo{UserID: userID(c), Priority: "medium", Status: "pending"})
}

func (s *server) updateTodo(c *gin.Context) {
	if m, ok := owned[model.Todo](s, c, "Task"); ok {
		s.saveTodo(c, m)
	}
}

func (s *server) saveTodo(c *gin.Context, m *model.Todo) {
	in := todoInput{m.Title, m.Description, m.Priority, m.Status, m.DueDate, m.CourseID}
	if !bind(c, &in) || !s.checkCourse(c, &in.CourseID) {
		return
	}
	m.Title, m.Description, m.Priority, m.Status = in.Title, in.Description, in.Priority, in.Status
	m.DueDate, m.CourseID = in.DueDate, in.CourseID
	if err := s.db.WithContext(c.Request.Context()).Save(m).Error; err != nil {
		internal(c, err)
		return
	}
	c.JSON(http.StatusOK, m)
}

func (s *server) updateTodoStatus(c *gin.Context) {
	m, ok := owned[model.Todo](s, c, "Task")
	if !ok {
		return
	}
	var in struct {
		Status string `json:"status" binding:"required,oneof=pending in_progress completed"`
	}
	if !bind(c, &in) {
		return
	}
	m.Status = in.Status
	if err := s.db.WithContext(c.Request.Context()).Save(m).Error; err != nil {
		internal(c, err)
		return
	}
	c.JSON(http.StatusOK, m)
}

func (s *server) deleteTodo(c *gin.Context) {
	if m, ok := owned[model.Todo](s, c, "Task"); ok {
		s.remove(c, m)
	}
}

const maxUpload = 20 << 20

var reExt = regexp.MustCompile(`^\.[A-Za-z0-9]{1,10}$`)

// ownsNote reports whether the note belongs to the user, writing the error response if not.
func (s *server) ownsNote(c *gin.Context, noteID any) (*model.Note, bool) {
	var n model.Note
	if err := s.db.WithContext(c.Request.Context()).Where("id = ? AND user_id = ?", noteID, userID(c)).First(&n).Error; err != nil {
		dbFail(c, err, "Note")
		return nil, false
	}
	return &n, true
}

func (s *server) uploadFile(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxUpload+1<<16)
	fh, err := c.FormFile("file")
	if err != nil {
		var tooBig *http.MaxBytesError
		if errors.As(err, &tooBig) {
			fail(c, http.StatusRequestEntityTooLarge, "Files can be at most 20 MB")
			return
		}
		fail(c, http.StatusBadRequest, "File is required")
		return
	}
	note, ok := s.ownsNote(c, c.PostForm("noteId"))
	if !ok {
		return
	}
	ext := filepath.Ext(fh.Filename)
	if !reExt.MatchString(ext) {
		ext = ""
	}
	name := uuid.NewString() + strings.ToLower(ext)
	path := filepath.Join(s.cfg.UploadDir, name)
	if err := c.SaveUploadedFile(fh, path); err != nil {
		internal(c, err)
		return
	}
	typ, _, err := mime.ParseMediaType(fh.Header.Get("Content-Type"))
	if err != nil || len(typ) > 100 {
		typ = "application/octet-stream"
	}
	a := model.Attachment{
		NoteID: note.ID, FileName: clip(fh.Filename, 255), FileType: typ, FileURL: "/uploads/" + name, FileSize: fh.Size,
	}
	if err := s.db.WithContext(c.Request.Context()).Create(&a).Error; err != nil {
		_ = os.Remove(path)
		internal(c, err)
		return
	}
	c.JSON(http.StatusOK, a)
}

func (s *server) listFiles(c *gin.Context) {
	n, ok := s.ownsNote(c, c.Param("id"))
	if !ok {
		return
	}
	out := []model.Attachment{}
	if err := s.db.WithContext(c.Request.Context()).Where("note_id = ?", n.ID).Order("id").Find(&out).Error; err != nil {
		internal(c, err)
		return
	}
	c.JSON(http.StatusOK, out)
}

func (s *server) userAttachments(c *gin.Context) *gorm.DB {
	return s.db.WithContext(c.Request.Context()).Where("note_id IN (?)",
		s.db.Model(&model.Note{}).Select("id").Where("user_id = ?", userID(c)))
}

func (s *server) deleteFile(c *gin.Context) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	var a model.Attachment
	if err := s.userAttachments(c).First(&a, id).Error; err != nil {
		dbFail(c, err, "File")
		return
	}
	if err := s.db.WithContext(c.Request.Context()).Delete(&a).Error; err != nil {
		internal(c, err)
		return
	}
	s.unlink(a)
	c.Status(http.StatusNoContent)
}

func (s *server) unlink(a model.Attachment) {
	err := os.Remove(filepath.Join(s.cfg.UploadDir, filepath.Base(a.FileURL)))
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		slog.Warn("cannot delete uploaded file", "attachment", a.ID, "err", err)
	}
}

func (s *server) serveFile(c *gin.Context) {
	var a model.Attachment
	if err := s.userAttachments(c).Where("file_url = ?", "/uploads/"+c.Param("name")).First(&a).Error; err != nil {
		dbFail(c, err, "File")
		return
	}
	// Uploads come from users: only types that cannot run scripts are shown inline.
	disposition := "attachment"
	switch a.FileType {
	case "image/png", "image/jpeg", "image/gif", "image/webp", "application/pdf", "text/plain":
		disposition = "inline"
	}
	c.Header("Content-Type", a.FileType)
	c.Header("X-Content-Type-Options", "nosniff")
	if a.FileType != "application/pdf" { // a sandbox would disable the browser's PDF viewer
		c.Header("Content-Security-Policy", "default-src 'none'; sandbox")
	}
	c.Header("Cache-Control", "private, max-age=3600")
	c.Header("Content-Disposition", mime.FormatMediaType(disposition, map[string]string{"filename": a.FileName}))
	c.File(filepath.Join(s.cfg.UploadDir, filepath.Base(a.FileURL)))
}
