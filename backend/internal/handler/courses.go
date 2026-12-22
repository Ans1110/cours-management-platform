package handler

import (
	"context"
	"fmt"
	"net/http"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"

	"github.com/Ans1110/cours-management-platform/backend/internal/model"
	"github.com/Ans1110/cours-management-platform/backend/internal/thu"
)

// courseView is a course with its weekly meetings. Courses added from the Tunghai catalog
// always show the catalog's live times, rooms and seats.
type courseView struct {
	model.Course
	Meetings []model.Meeting      `json:"meetings"`
	Catalog  *model.CatalogCourse `json:"catalog"`
}

func (v *courseView) cancelled() bool { return v.Catalog != nil && v.Catalog.Cancelled }

func (s *server) views(ctx context.Context, courses []model.Course) ([]courseView, error) {
	out := make([]courseView, len(courses))
	if len(courses) == 0 {
		return out, nil
	}
	var ids, catalogIDs []int64
	for _, c := range courses {
		if c.CatalogID != nil {
			catalogIDs = append(catalogIDs, *c.CatalogID)
		} else {
			ids = append(ids, c.ID)
		}
	}
	live, err := s.cat.ByID(ctx, catalogIDs)
	if err != nil {
		return nil, err
	}
	own := map[int64][]model.Meeting{}
	if len(ids) > 0 {
		var ms []model.CourseMeeting
		if err := s.db.WithContext(ctx).Where("course_id IN ?", ids).Order("weekday, id").Find(&ms).Error; err != nil {
			return nil, err
		}
		for _, m := range ms {
			own[m.CourseID] = append(own[m.CourseID], m.Meeting)
		}
	}
	for i, c := range courses {
		v := courseView{Course: c, Meetings: own[c.ID]}
		if c.CatalogID != nil && live[*c.CatalogID] != nil {
			v.Catalog = live[*c.CatalogID]
			v.Meetings = v.Catalog.Meetings
		}
		if v.Meetings == nil {
			v.Meetings = []model.Meeting{}
		}
		out[i] = v
	}
	return out, nil
}

func (s *server) sendCourse(c *gin.Context, course *model.Course) {
	v, err := s.views(c.Request.Context(), []model.Course{*course})
	if err != nil {
		internal(c, err)
		return
	}
	c.JSON(http.StatusOK, v[0])
}

type courseInput struct {
	Title       string     `json:"title" binding:"required,max=255"`
	Description string     `json:"description" binding:"max=2000"`
	Category    string     `json:"category" binding:"max=100"`
	Teacher     string     `json:"teacher" binding:"max=255"`
	Credits     float64    `json:"credits" binding:"min=0,max=99"`
	StartDate   model.Date `json:"startDate"`
	EndDate     model.Date `json:"endDate"`
	CoverURL    string     `json:"coverUrl" binding:"max=500"`
}

func (in courseInput) apply(m *model.Course) {
	m.Title, m.Description, m.Category = in.Title, in.Description, in.Category
	m.Teacher, m.Credits = in.Teacher, in.Credits
	m.StartDate, m.EndDate, m.CoverURL = in.StartDate, in.EndDate, in.CoverURL
}

func (s *server) bindCourse(c *gin.Context, in *courseInput) bool {
	if !bind(c, in) {
		return false
	}
	return checkDates(c, in.StartDate, in.EndDate)
}

func checkDates(c *gin.Context, start, end model.Date) bool {
	if start != "" && end != "" && end < start {
		fail(c, http.StatusBadRequest, "End date must not be before the start date")
		return false
	}
	return true
}

func (s *server) listCourses(c *gin.Context) {
	var courses []model.Course
	if err := s.db.WithContext(c.Request.Context()).Where("user_id = ?", userID(c)).
		Order("created_at DESC, id DESC").Find(&courses).Error; err != nil {
		internal(c, err)
		return
	}
	v, err := s.views(c.Request.Context(), courses)
	if err != nil {
		internal(c, err)
		return
	}
	c.JSON(http.StatusOK, v)
}

func (s *server) getCourse(c *gin.Context) {
	if m, ok := owned[model.Course](s, c, "Course"); ok {
		s.sendCourse(c, m)
	}
}

func (s *server) createCourse(c *gin.Context) {
	var in courseInput
	if !s.bindCourse(c, &in) {
		return
	}
	m := model.Course{UserID: userID(c)}
	in.apply(&m)
	if err := s.db.WithContext(c.Request.Context()).Create(&m).Error; err != nil {
		internal(c, err)
		return
	}
	s.sendCourse(c, &m)
}

func (s *server) updateCourse(c *gin.Context) {
	m, ok := owned[model.Course](s, c, "Course")
	if !ok {
		return
	}
	in := courseInput{m.Title, m.Description, m.Category, m.Teacher, m.Credits, m.StartDate, m.EndDate, m.CoverURL}
	if !s.bindCourse(c, &in) {
		return
	}
	in.apply(m)
	if err := s.db.WithContext(c.Request.Context()).Save(m).Error; err != nil {
		internal(c, err)
		return
	}
	s.sendCourse(c, m)
}

func (s *server) deleteCourse(c *gin.Context) {
	if m, ok := owned[model.Course](s, c, "Course"); ok {
		s.remove(c, m)
	}
}

// remove deletes a loaded row; dependent rows follow through foreign keys.
func (s *server) remove(c *gin.Context, m any) {
	if err := s.db.WithContext(c.Request.Context()).Delete(m).Error; err != nil {
		internal(c, err)
		return
	}
	c.Status(http.StatusNoContent)
}

// setDates changes when a course runs, which is what its progress is computed from. With
// wholeTerm every Tunghai course the user has in the same term gets the same dates.
func (s *server) setDates(c *gin.Context) {
	m, ok := owned[model.Course](s, c, "Course")
	if !ok {
		return
	}
	var in struct {
		StartDate model.Date `json:"startDate"`
		EndDate   model.Date `json:"endDate"`
		WholeTerm bool       `json:"wholeTerm"`
	}
	if !bind(c, &in) || !checkDates(c, in.StartDate, in.EndDate) {
		return
	}
	m.StartDate, m.EndDate = in.StartDate, in.EndDate
	q := s.db.WithContext(c.Request.Context()).Model(&model.Course{}).Where("user_id = ?", m.UserID)
	if in.WholeTerm && m.CatalogID != nil {
		q = q.Where("catalog_id IN (?)", s.sameTerm(*m.CatalogID))
	} else {
		q = q.Where("id = ?", m.ID)
	}
	if err := q.Updates(map[string]any{"start_date": in.StartDate, "end_date": in.EndDate}).Error; err != nil {
		internal(c, err)
		return
	}
	s.sendCourse(c, m)
}

// sameTerm selects the ids of all catalog courses offered in the same term as the given one.
func (s *server) sameTerm(catalogID int64) *gorm.DB {
	return s.db.Model(&model.CatalogCourse{}).Select("id").Where(
		"(term_year, term_no) = (SELECT term_year, term_no FROM catalog_courses WHERE id = ?)", catalogID)
}

func (s *server) setMeetings(c *gin.Context) {
	m, ok := owned[model.Course](s, c, "Course")
	if !ok {
		return
	}
	if m.CatalogID != nil {
		fail(c, http.StatusBadRequest, "Times of catalog courses come from the university and cannot be edited")
		return
	}
	var in struct {
		Meetings []model.Meeting `json:"meetings" binding:"max=105"`
	}
	if !bind(c, &in) {
		return
	}
	rows := make([]model.CourseMeeting, 0, len(in.Meetings))
	seen := map[string]bool{}
	for _, x := range in.Meetings {
		if x.Weekday < 1 || x.Weekday > 7 || !thu.ValidPeriod(x.Period) || len([]rune(x.Room)) > 100 {
			fail(c, http.StatusBadRequest, "Invalid class time")
			return
		}
		if k := fmt.Sprint(x.Weekday, "/", x.Period); !seen[k] {
			seen[k] = true
			rows = append(rows, model.CourseMeeting{CourseID: m.ID, Meeting: x})
		}
	}
	err := s.db.WithContext(c.Request.Context()).Transaction(func(tx *gorm.DB) error {
		if err := tx.Where("course_id = ?", m.ID).Delete(&model.CourseMeeting{}).Error; err != nil {
			return err
		}
		if len(rows) == 0 {
			return nil
		}
		return tx.Create(&rows).Error
	})
	if err != nil {
		internal(c, err)
		return
	}
	s.sendCourse(c, m)
}

func (s *server) listCategories(c *gin.Context) { listOwned[model.Category](s, c, "name") }

func (s *server) createCategory(c *gin.Context) {
	var in struct {
		Name string `json:"name" binding:"required,max=100"`
	}
	if !bind(c, &in) {
		return
	}
	m := model.Category{UserID: userID(c), Name: in.Name}
	if err := s.db.WithContext(c.Request.Context()).Create(&m).Error; err != nil {
		dbFail(c, err, "Category")
		return
	}
	c.JSON(http.StatusOK, m)
}

func (s *server) deleteCategory(c *gin.Context) {
	if m, ok := owned[model.Category](s, c, "Category"); ok {
		s.remove(c, m)
	}
}
