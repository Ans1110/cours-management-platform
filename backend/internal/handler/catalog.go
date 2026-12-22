package handler

import (
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"github.com/Ans1110/cours-management-platform/backend/internal/catalog"
	"github.com/Ans1110/cours-management-platform/backend/internal/model"
	"github.com/Ans1110/cours-management-platform/backend/internal/thu"
)

func (s *server) catalogTerms(c *gin.Context) {
	terms, err := s.cat.Terms(c.Request.Context())
	if err != nil {
		slog.Error("list terms", "err", err)
		fail(c, http.StatusBadGateway, "The Tunghai course site cannot be reached right now")
		return
	}
	c.JSON(http.StatusOK, terms)
}

func (s *server) syncTerm(c *gin.Context) {
	t, err := thu.ParseTerm(c.Param("term"))
	if err != nil {
		fail(c, http.StatusBadRequest, "Term must look like 115-1")
		return
	}
	switch err := s.cat.StartSync(c.Request.Context(), t); {
	case err == nil:
		c.JSON(http.StatusAccepted, gin.H{"message": "Sync started"})
	case errors.Is(err, catalog.ErrBusy), errors.Is(err, catalog.ErrCooldown):
		fail(c, http.StatusConflict, sentence(err))
	case errors.Is(err, catalog.ErrTerm):
		fail(c, http.StatusNotFound, sentence(err))
	default:
		internal(c, err)
	}
}

func sentence(err error) string {
	m := err.Error()
	return strings.ToUpper(m[:1]) + m[1:]
}

// termQuery reads ?term=, defaulting to the current one.
func (s *server) termQuery(c *gin.Context) (thu.Term, bool) {
	if v := c.Query("term"); v != "" {
		t, err := thu.ParseTerm(v)
		if err != nil {
			fail(c, http.StatusBadRequest, "Term must look like 115-1")
			return t, false
		}
		return t, true
	}
	t, err := s.cat.Current(c.Request.Context())
	if err != nil {
		slog.Error("current term", "err", err)
		fail(c, http.StatusBadGateway, "The Tunghai course site cannot be reached right now")
		return t, false
	}
	return t, true
}

func (s *server) catalogDepartments(c *gin.Context) {
	t, ok := s.termQuery(c)
	if !ok {
		return
	}
	d, err := s.cat.Departments(c.Request.Context(), t)
	if err != nil {
		internal(c, err)
		return
	}
	c.JSON(http.StatusOK, d)
}

func (s *server) searchCatalog(c *gin.Context) {
	t, ok := s.termQuery(c)
	if !ok {
		return
	}
	q := catalog.Query{
		Term: t, Text: clip(c.Query("q"), 100), Dept: c.Query("dept"), College: c.Query("college"),
		Kind: c.Query("kind"), Sort: c.Query("sort"),
		OnlyOpen: c.Query("open") == "true", WithCancelled: c.Query("cancelled") == "true",
		Page: intQuery(c, "page", 1, 1, 10000), Size: intQuery(c, "size", 30, 1, 100),
		Weekday: intQuery(c, "day", 0, 0, 7),
	}
	for _, p := range strings.Split(c.Query("periods"), ",") {
		if thu.ValidPeriod(p) {
			q.Periods = append(q.Periods, p)
		}
	}
	if v, err := strconv.ParseFloat(c.Query("credits"), 64); err == nil {
		q.Credits = &v
	}
	if v := c.Query("fits"); v != "" {
		var cur model.Curriculum
		if err := s.db.WithContext(c.Request.Context()).Where("id = ? AND user_id = ?", v, userID(c)).First(&cur).Error; err != nil {
			dbFail(c, err, "Plan")
			return
		}
		plan, err := s.plan(c.Request.Context(), cur)
		if err != nil {
			internal(c, err)
			return
		}
		for i := range plan.Courses {
			if !plan.Courses[i].cancelled() {
				q.Avoid = append(q.Avoid, plan.Courses[i].Meetings...)
			}
		}
	}
	items, total, err := s.cat.Search(c.Request.Context(), q)
	if err != nil {
		internal(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"items": items, "total": total, "page": q.Page, "size": q.Size})
}

func (s *server) getCatalogCourse(c *gin.Context) {
	if m, ok := s.catalogByID(c); ok {
		c.JSON(http.StatusOK, m)
	}
}

func (s *server) getSyllabus(c *gin.Context) {
	m, ok := s.catalogByID(c)
	if !ok {
		return
	}
	y, err := s.cat.Syllabus(c.Request.Context(), m)
	if err != nil {
		slog.Warn("fetch syllabus", "code", m.Code, "err", err)
		fail(c, http.StatusBadGateway, "The syllabus could not be loaded from the Tunghai course site")
		return
	}
	c.JSON(http.StatusOK, y)
}

func (s *server) catalogByID(c *gin.Context) (*model.CatalogCourse, bool) {
	id, ok := pathID(c, "id")
	if !ok {
		return nil, false
	}
	m, err := s.cat.Get(c.Request.Context(), id)
	if err != nil {
		dbFail(c, err, "Course")
		return nil, false
	}
	return m, true
}

func intQuery(c *gin.Context, name string, def, lo, hi int) int {
	n, err := strconv.Atoi(c.Query(name))
	if err != nil {
		return def
	}
	return min(max(n, lo), hi)
}

func clip(s string, n int) string {
	if r := []rune(s); len(r) > n {
		return string(r[:n])
	}
	return s
}
