package handler

import (
	"net/http"

	"github.com/gin-gonic/gin"

	"github.com/Ans1110/cours-management-platform/backend/internal/model"
)

type pathInput struct {
	Title string `json:"title" binding:"required,max=255"`
	Goal  string `json:"goal" binding:"max=5000"`
	// A pointer, because decoding into existing stages would mix old and new items.
	Stages *[]model.PathStage `json:"stages" binding:"omitempty,max=40,dive"`
}

func (in pathInput) apply(m *model.LearningPath) {
	m.Title, m.Goal = in.Title, in.Goal
	if in.Stages != nil {
		m.Stages = *in.Stages
	}
	if m.Stages == nil {
		m.Stages = []model.PathStage{}
	}
	for i := range m.Stages {
		if m.Stages[i].Items == nil {
			m.Stages[i].Items = []model.PathItem{}
		}
	}
}

func (s *server) listPaths(c *gin.Context) {
	listOwned[model.LearningPath](s, c, "created_at DESC, id DESC")
}

func (s *server) createPath(c *gin.Context) {
	var in pathInput
	if !bind(c, &in) {
		return
	}
	m := model.LearningPath{UserID: userID(c)}
	in.apply(&m)
	if err := s.db.WithContext(c.Request.Context()).Create(&m).Error; err != nil {
		internal(c, err)
		return
	}
	c.JSON(http.StatusOK, m)
}

func (s *server) updatePath(c *gin.Context) {
	m, ok := owned[model.LearningPath](s, c, "Learning path")
	if !ok {
		return
	}
	in := pathInput{Title: m.Title, Goal: m.Goal}
	if !bind(c, &in) {
		return
	}
	in.apply(m)
	if err := s.db.WithContext(c.Request.Context()).Save(m).Error; err != nil {
		internal(c, err)
		return
	}
	c.JSON(http.StatusOK, m)
}

func (s *server) deletePath(c *gin.Context) {
	if m, ok := owned[model.LearningPath](s, c, "Learning path"); ok {
		s.remove(c, m)
	}
}

// departmentPath proposes stages made of a department's required courses.
func (s *server) departmentPath(c *gin.Context) {
	t, ok := s.termQuery(c)
	if !ok {
		return
	}
	p, err := s.cat.DepartmentPath(c.Request.Context(), t, c.Param("code"))
	if err != nil {
		internal(c, err)
		return
	}
	c.JSON(http.StatusOK, p)
}
