// Package handler exposes the REST API under /api/v1.
package handler

import (
	"errors"
	"log/slog"
	"net/http"
	"reflect"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/gin-contrib/cors"
	"github.com/gin-gonic/gin"
	"github.com/gin-gonic/gin/binding"
	"github.com/go-playground/validator/v10"
	"github.com/jackc/pgx/v5/pgconn"
	"gorm.io/gorm"

	"github.com/Ans1110/cours-management-platform/backend/internal/catalog"
	"github.com/Ans1110/cours-management-platform/backend/internal/config"
	"github.com/Ans1110/cours-management-platform/backend/internal/model"
)

type server struct {
	cfg *config.Config
	db  *gorm.DB
	cat *catalog.Service
}

// Proxies normally reach us from private addresses, so only those may set X-Forwarded-For.
var privateNets = []string{
	"127.0.0.0/8", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "100.64.0.0/10", "::1/128", "fc00::/7",
}

// useJSONNames makes validation errors name fields as the client knows them. The validator is
// global to Gin, so it is configured only once.
var useJSONNames = sync.OnceFunc(func() {
	if v, ok := binding.Validator.Engine().(*validator.Validate); ok {
		v.RegisterTagNameFunc(func(f reflect.StructField) string {
			return strings.Split(f.Tag.Get("json"), ",")[0]
		})
	}
})

func New(cfg *config.Config, db *gorm.DB, cat *catalog.Service) http.Handler {
	useJSONNames()
	s := &server{cfg, db, cat}
	r := gin.New()
	r.MaxMultipartMemory = 1 << 20
	if err := r.SetTrustedProxies(privateNets); err != nil {
		panic(err) // constant input
	}
	r.Use(gin.LoggerWithConfig(gin.LoggerConfig{SkipPaths: []string{"/healthz"}, SkipQueryString: true}), gin.Recovery())
	r.Use(cors.New(cors.Config{
		AllowOrigins:     cfg.FrontendOrigins,
		AllowMethods:     []string{"GET", "POST", "PUT", "PATCH", "DELETE"},
		AllowHeaders:     []string{"Content-Type", "Authorization"},
		AllowCredentials: true,
		MaxAge:           12 * time.Hour,
	}))
	r.GET("/healthz", func(c *gin.Context) { c.Status(http.StatusNoContent) })

	v1 := r.Group("/api/v1", s.sameOrigin)

	login, refresh := rateLimit(5), rateLimit(10)
	v1.POST("/auth/register", login, s.register)
	v1.POST("/auth/login", login, s.login)
	v1.POST("/auth/refresh", refresh, s.refresh)
	v1.GET("/oauth2/authorization/:provider", s.oauthStart)
	v1.GET("/login/oauth2/code/:provider", s.oauthCallback)

	a := v1.Group("", s.authenticate)
	a.GET("/auth/me", s.me)
	a.POST("/auth/logout", s.logout)

	a.GET("/courses", s.listCourses)
	a.POST("/courses", s.createCourse)
	a.GET("/courses/:id", s.getCourse)
	a.PUT("/courses/:id", s.updateCourse)
	a.DELETE("/courses/:id", s.deleteCourse)
	a.PUT("/courses/:id/dates", s.setDates)
	a.PUT("/courses/:id/meetings", s.setMeetings)

	a.GET("/categories", s.listCategories)
	a.POST("/categories", s.createCategory)
	a.DELETE("/categories/:id", s.deleteCategory)

	a.GET("/curriculums", s.listCurriculums)
	a.POST("/curriculums", s.createCurriculum)
	a.GET("/curriculums/:id", s.getCurriculum)
	a.PUT("/curriculums/:id", s.updateCurriculum)
	a.DELETE("/curriculums/:id", s.deleteCurriculum)
	a.POST("/curriculums/:id/duplicate", s.duplicateCurriculum)
	a.POST("/curriculums/:id/catalog", s.addCatalogCourse)
	a.POST("/curriculums/:id/courses/:courseId", s.addCourse)
	a.DELETE("/curriculums/:id/courses/:courseId", s.removeCourse)
	a.PUT("/curriculums/:id/courses/order", s.reorderCourses)

	a.GET("/paths", s.listPaths)
	a.POST("/paths", s.createPath)
	a.PUT("/paths/:id", s.updatePath)
	a.DELETE("/paths/:id", s.deletePath)

	a.GET("/catalog/terms", s.catalogTerms)
	a.POST("/catalog/terms/:term/sync", s.syncTerm)
	a.GET("/catalog/departments", s.catalogDepartments)
	a.GET("/catalog/departments/:code/path", s.departmentPath)
	a.GET("/catalog/courses", s.searchCatalog)
	a.GET("/catalog/courses/:id", s.getCatalogCourse)
	a.GET("/catalog/courses/:id/syllabus", s.getSyllabus)

	a.GET("/notes", s.listNotes)
	a.POST("/notes", s.createNote)
	a.GET("/notes/:id", s.getNote)
	a.PUT("/notes/:id", s.updateNote)
	a.DELETE("/notes/:id", s.deleteNote)

	a.GET("/todos", s.listTodos)
	a.POST("/todos", s.createTodo)
	a.GET("/todos/:id", s.getTodo)
	a.PUT("/todos/:id", s.updateTodo)
	a.DELETE("/todos/:id", s.deleteTodo)
	a.PATCH("/todos/:id/status", s.updateTodoStatus)

	a.POST("/files/upload", s.uploadFile)
	a.GET("/files/note/:id", s.listFiles)
	a.DELETE("/files/:id", s.deleteFile)
	a.GET("/uploads/:name", s.serveFile)

	r.NoRoute(func(c *gin.Context) { fail(c, http.StatusNotFound, "Not found") })
	return r
}

// sameOrigin blocks state-changing requests from other sites. Cookies are SameSite=None in
// production, so CORS alone would not stop a cross-site form post.
func (s *server) sameOrigin(c *gin.Context) {
	switch c.Request.Method {
	case http.MethodGet, http.MethodHead, http.MethodOptions:
		return
	}
	if o := c.GetHeader("Origin"); o != "" && !slices.Contains(s.cfg.FrontendOrigins, o) {
		fail(c, http.StatusForbidden, "Origin not allowed")
	}
}

func fail(c *gin.Context, status int, msg string) {
	c.AbortWithStatusJSON(status, gin.H{"status": status, "error": http.StatusText(status), "message": msg})
}

// dbFail maps database errors to responses; what names the resource, e.g. "Course".
func dbFail(c *gin.Context, err error, what string) {
	switch {
	case errors.Is(err, gorm.ErrRecordNotFound):
		fail(c, http.StatusNotFound, what+" not found")
	case errors.Is(err, gorm.ErrDuplicatedKey):
		fail(c, http.StatusConflict, what+" already exists")
	default:
		internal(c, err)
	}
}

func internal(c *gin.Context, err error) {
	// Class 22: PostgreSQL cannot store the value, e.g. text that contains a NUL character.
	var pg *pgconn.PgError
	if errors.As(err, &pg) && strings.HasPrefix(pg.Code, "22") {
		fail(c, http.StatusBadRequest, "The text contains characters that cannot be stored")
		return
	}
	slog.Error("request failed", "method", c.Request.Method, "path", c.FullPath(), "err", err)
	fail(c, http.StatusInternalServerError, "An unexpected error occurred")
}

// bind decodes and validates the JSON body. Decoding into a pre-filled struct keeps the
// fields the client left out, which is how partial updates work.
func bind(c *gin.Context, dst any) bool {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 1<<20)
	err := c.ShouldBindJSON(dst)
	if err == nil {
		return true
	}
	var ve validator.ValidationErrors
	if errors.As(err, &ve) {
		fields := map[string]string{}
		for _, f := range ve {
			fields[f.Field()] = describe(f)
		}
		c.AbortWithStatusJSON(http.StatusBadRequest, gin.H{
			"status": 400, "error": "Bad Request", "message": describe(ve[0]), "fieldErrors": fields,
		})
		return false
	}
	msg := "Invalid request body"
	if strings.Contains(err.Error(), "date must be") {
		msg = "Dates must be in YYYY-MM-DD format"
	}
	fail(c, http.StatusBadRequest, msg)
	return false
}

func describe(f validator.FieldError) string {
	name := f.Field()
	if name != "" {
		name = strings.ToUpper(name[:1]) + name[1:]
	}
	isText := f.Kind() == reflect.String
	switch f.Tag() {
	case "required":
		return name + " is required"
	case "email":
		return "Invalid email format"
	case "oneof":
		return name + " must be one of: " + strings.ReplaceAll(f.Param(), " ", ", ")
	case "min":
		if isText {
			return name + " must be at least " + f.Param() + " characters"
		}
		return name + " must be at least " + f.Param()
	case "max":
		if isText {
			return name + " must not exceed " + f.Param() + " characters"
		}
		return name + " must not exceed " + f.Param()
	}
	return name + " is invalid"
}

func pathID(c *gin.Context, name string) (int64, bool) {
	id, err := strconv.ParseInt(c.Param(name), 10, 64)
	if err != nil || id <= 0 {
		fail(c, http.StatusBadRequest, "Invalid id")
		return 0, false
	}
	return id, true
}

func userID(c *gin.Context) int64 { return c.GetInt64("userID") }

// owned loads one row of the signed-in user by the :id path parameter.
func owned[T any](s *server, c *gin.Context, what string) (*T, bool) {
	id, ok := pathID(c, "id")
	if !ok {
		return nil, false
	}
	var v T
	if err := s.db.WithContext(c.Request.Context()).Where("id = ? AND user_id = ?", id, userID(c)).First(&v).Error; err != nil {
		dbFail(c, err, what)
		return nil, false
	}
	return &v, true
}

func listOwned[T any](s *server, c *gin.Context, order string, where ...any) {
	out := []T{}
	q := s.db.WithContext(c.Request.Context()).Where("user_id = ?", userID(c))
	if len(where) > 0 {
		q = q.Where(where[0], where[1:]...)
	}
	if err := q.Order(order).Find(&out).Error; err != nil {
		internal(c, err)
		return
	}
	c.JSON(http.StatusOK, out)
}

// checkCourse verifies that an optional course reference belongs to the user.
func (s *server) checkCourse(c *gin.Context, id **int64) bool {
	if *id == nil || **id == 0 {
		*id = nil
		return true
	}
	var n int64
	if err := s.db.WithContext(c.Request.Context()).Model(&model.Course{}).
		Where("id = ? AND user_id = ?", **id, userID(c)).Count(&n).Error; err != nil {
		internal(c, err)
		return false
	}
	if n == 0 {
		fail(c, http.StatusBadRequest, "Course not found")
		return false
	}
	return true
}
