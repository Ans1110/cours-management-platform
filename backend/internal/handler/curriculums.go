package handler

import (
	"context"
	"errors"
	"net/http"
	"slices"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"

	"github.com/Ans1110/cours-management-platform/backend/internal/model"
	"github.com/Ans1110/cours-management-platform/backend/internal/thu"
)

// conflict is a slot in which two or more courses of a plan meet.
type conflict struct {
	Weekday   int     `json:"weekday"`
	Period    string  `json:"period"`
	CourseIDs []int64 `json:"courseIds"`
}

type curriculumView struct {
	model.Curriculum
	Courses      []courseView `json:"courses"`
	TotalCredits float64      `json:"totalCredits"`
	Conflicts    []conflict   `json:"conflicts"`
}

type slot struct {
	weekday int
	period  string
}

// buildPlan sums credits and finds clashes. Cancelled courses count for neither.
func buildPlan(cur model.Curriculum, courses []courseView) curriculumView {
	v := curriculumView{Curriculum: cur, Courses: courses, Conflicts: []conflict{}}
	taken := map[slot][]int64{}
	for i := range courses {
		c := &courses[i]
		if c.cancelled() {
			continue
		}
		v.TotalCredits += c.Credits
		for _, m := range c.Meetings {
			k := slot{m.Weekday, m.Period}
			taken[k] = append(taken[k], c.ID)
		}
	}
	for d := 1; d <= 7; d++ {
		for _, p := range thu.Periods {
			if ids := taken[slot{d, p}]; len(ids) > 1 {
				v.Conflicts = append(v.Conflicts, conflict{d, p, ids})
			}
		}
	}
	return v
}

func (s *server) plan(ctx context.Context, cur model.Curriculum) (curriculumView, error) {
	var courses []model.Course
	err := s.db.WithContext(ctx).
		Joins("JOIN curriculum_courses cc ON cc.course_id = courses.id").
		Where("cc.curriculum_id = ?", cur.ID).Order("cc.order_index, cc.id").Find(&courses).Error
	if err != nil {
		return curriculumView{}, err
	}
	views, err := s.views(ctx, courses)
	if err != nil {
		return curriculumView{}, err
	}
	return buildPlan(cur, views), nil
}

func (s *server) sendPlan(c *gin.Context, cur *model.Curriculum) {
	v, err := s.plan(c.Request.Context(), *cur)
	if err != nil {
		internal(c, err)
		return
	}
	c.JSON(http.StatusOK, v)
}

type curriculumInput struct {
	Title       string `json:"title" binding:"required,max=255"`
	Description string `json:"description" binding:"max=5000"`
	Goal        string `json:"goal" binding:"max=5000"`
	Term        string `json:"term"`
}

func bindCurriculum(c *gin.Context, in *curriculumInput) bool {
	if !bind(c, in) {
		return false
	}
	if in.Term != "" {
		if _, err := thu.ParseTerm(in.Term); err != nil {
			fail(c, http.StatusBadRequest, "Term must look like 115-1")
			return false
		}
	}
	return true
}

func (s *server) listCurriculums(c *gin.Context) {
	listOwned[model.Curriculum](s, c, "created_at DESC, id DESC")
}

func (s *server) getCurriculum(c *gin.Context) {
	if m, ok := owned[model.Curriculum](s, c, "Plan"); ok {
		s.sendPlan(c, m)
	}
}

func (s *server) createCurriculum(c *gin.Context) {
	var in curriculumInput
	if !bindCurriculum(c, &in) {
		return
	}
	m := model.Curriculum{UserID: userID(c), Title: in.Title, Description: in.Description, Goal: in.Goal, Term: in.Term}
	if err := s.db.WithContext(c.Request.Context()).Create(&m).Error; err != nil {
		internal(c, err)
		return
	}
	s.sendPlan(c, &m)
}

func (s *server) updateCurriculum(c *gin.Context) {
	m, ok := owned[model.Curriculum](s, c, "Plan")
	if !ok {
		return
	}
	in := curriculumInput{m.Title, m.Description, m.Goal, m.Term}
	if !bindCurriculum(c, &in) {
		return
	}
	m.Title, m.Description, m.Goal, m.Term = in.Title, in.Description, in.Goal, in.Term
	if err := s.db.WithContext(c.Request.Context()).Save(m).Error; err != nil {
		internal(c, err)
		return
	}
	s.sendPlan(c, m)
}

func (s *server) deleteCurriculum(c *gin.Context) {
	if m, ok := owned[model.Curriculum](s, c, "Plan"); ok {
		s.remove(c, m)
	}
}

func (s *server) duplicateCurriculum(c *gin.Context) {
	m, ok := owned[model.Curriculum](s, c, "Plan")
	if !ok {
		return
	}
	title := []rune(m.Title)
	copied := model.Curriculum{
		UserID: m.UserID, Title: string(title[:min(len(title), 248)]) + " (copy)",
		Description: m.Description, Goal: m.Goal, Term: m.Term,
	}
	err := s.db.WithContext(c.Request.Context()).Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(&copied).Error; err != nil {
			return err
		}
		return tx.Exec(`INSERT INTO curriculum_courses (curriculum_id, course_id, order_index)
			SELECT ?, course_id, order_index FROM curriculum_courses WHERE curriculum_id = ?`, copied.ID, m.ID).Error
	})
	if err != nil {
		internal(c, err)
		return
	}
	s.sendPlan(c, &copied)
}

func link(tx *gorm.DB, curriculumID, courseID int64) error {
	var next int
	if err := tx.Model(&model.CurriculumCourse{}).Select("COALESCE(MAX(order_index) + 1, 0)").
		Where("curriculum_id = ?", curriculumID).Scan(&next).Error; err != nil {
		return err
	}
	return tx.Create(&model.CurriculumCourse{CurriculumID: curriculumID, CourseID: courseID, OrderIndex: next}).Error
}

func (s *server) addCourse(c *gin.Context) {
	m, ok := owned[model.Curriculum](s, c, "Plan")
	if !ok {
		return
	}
	courseID, ok := pathID(c, "courseId")
	if !ok {
		return
	}
	ref := &courseID
	if !s.checkCourse(c, &ref) {
		return
	}
	if err := link(s.db.WithContext(c.Request.Context()), m.ID, courseID); err != nil {
		if errors.Is(err, gorm.ErrDuplicatedKey) {
			fail(c, http.StatusConflict, "This course is already in the plan")
			return
		}
		internal(c, err)
		return
	}
	s.sendPlan(c, m)
}

// addCatalogCourse puts a Tunghai course into a plan. If it clashes with courses already
// there the request is refused with 409 and the clashing courses, unless force is set.
func (s *server) addCatalogCourse(c *gin.Context) {
	m, ok := owned[model.Curriculum](s, c, "Plan")
	if !ok {
		return
	}
	var in struct {
		CatalogID int64 `json:"catalogId" binding:"required"`
		Force     bool  `json:"force"`
	}
	if !bind(c, &in) {
		return
	}
	item, err := s.cat.Get(c.Request.Context(), in.CatalogID)
	if err != nil {
		dbFail(c, err, "Course")
		return
	}
	if item.Cancelled {
		fail(c, http.StatusBadRequest, "This course has been cancelled by the university")
		return
	}
	if m.Term != "" && m.Term != item.Term {
		fail(c, http.StatusBadRequest, "This plan is for term "+m.Term+", but the course is offered in "+item.Term)
		return
	}
	plan, err := s.plan(c.Request.Context(), *m)
	if err != nil {
		internal(c, err)
		return
	}
	type clash struct {
		CourseID int64  `json:"courseId"`
		Title    string `json:"title"`
	}
	clashes := []clash{}
	for i := range plan.Courses {
		p := &plan.Courses[i]
		if p.CatalogID != nil && *p.CatalogID == item.ID {
			fail(c, http.StatusConflict, "This course is already in the plan")
			return
		}
		if !p.cancelled() && overlaps(p.Meetings, item.Meetings) {
			clashes = append(clashes, clash{p.ID, p.Title})
		}
	}
	if len(clashes) > 0 && !in.Force {
		c.AbortWithStatusJSON(http.StatusConflict, gin.H{
			"status": 409, "error": "Conflict", "message": "This course clashes with your timetable", "conflicts": clashes,
		})
		return
	}

	err = s.db.WithContext(c.Request.Context()).Transaction(func(tx *gorm.DB) error {
		course := model.Course{
			UserID: m.UserID, CatalogID: &item.ID, Code: item.Code, Title: item.Name, Category: item.DeptName,
			Teacher: item.Teachers, Credits: item.Credits,
		}
		// Courses of one term run at the same time, so take over the dates most of them have.
		var peer model.Course
		err := tx.Model(&peer).Select("start_date, end_date").Where("user_id = ? AND catalog_id IN (?) AND start_date IS NOT NULL AND end_date IS NOT NULL",
			m.UserID, s.sameTerm(item.ID)).
			Group("start_date, end_date").Order("COUNT(*) DESC, MIN(updated_at)").Limit(1).Find(&peer).Error
		if err != nil {
			return err
		}
		course.StartDate, course.EndDate = peer.StartDate, peer.EndDate
		// The same catalog course is shared by all of a user's plans.
		if err := tx.Where("user_id = ? AND catalog_id = ?", m.UserID, item.ID).
			Attrs(course).FirstOrCreate(&course).Error; err != nil {
			return err
		}
		if m.Term == "" {
			if err := tx.Model(m).Update("term", item.Term).Error; err != nil {
				return err
			}
		}
		return link(tx, m.ID, course.ID)
	})
	if err != nil {
		dbFail(c, err, "Course")
		return
	}
	s.sendPlan(c, m)
}

func overlaps(a, b []model.Meeting) bool {
	return slices.ContainsFunc(a, func(x model.Meeting) bool {
		return slices.ContainsFunc(b, func(y model.Meeting) bool { return x.Weekday == y.Weekday && x.Period == y.Period })
	})
}

// removeCourse takes a course out of a plan. A catalog course nobody touched and no other plan
// uses is deleted as well, so trying out options does not litter the course list.
func (s *server) removeCourse(c *gin.Context) {
	m, ok := owned[model.Curriculum](s, c, "Plan")
	if !ok {
		return
	}
	courseID, ok := pathID(c, "courseId")
	if !ok {
		return
	}
	err := s.db.WithContext(c.Request.Context()).Transaction(func(tx *gorm.DB) error {
		if err := tx.Where("curriculum_id = ? AND course_id = ?", m.ID, courseID).
			Delete(&model.CurriculumCourse{}).Error; err != nil {
			return err
		}
		return tx.Exec(`DELETE FROM courses
			WHERE id = ? AND user_id = ? AND catalog_id IS NOT NULL
			  AND COALESCE(description, '') = ''
			  AND NOT EXISTS (SELECT 1 FROM curriculum_courses x WHERE x.course_id = courses.id)
			  AND NOT EXISTS (SELECT 1 FROM notes n WHERE n.course_id = courses.id)
			  AND NOT EXISTS (SELECT 1 FROM todos t WHERE t.course_id = courses.id)`, courseID, m.UserID).Error
	})
	if err != nil {
		internal(c, err)
		return
	}
	s.sendPlan(c, m)
}

func (s *server) reorderCourses(c *gin.Context) {
	m, ok := owned[model.Curriculum](s, c, "Plan")
	if !ok {
		return
	}
	var in struct {
		CourseIDs []int64 `json:"courseIds" binding:"required,max=500"`
	}
	if !bind(c, &in) {
		return
	}
	err := s.db.WithContext(c.Request.Context()).Transaction(func(tx *gorm.DB) error {
		for i, id := range in.CourseIDs {
			if err := tx.Model(&model.CurriculumCourse{}).Where("curriculum_id = ? AND course_id = ?", m.ID, id).
				Update("order_index", i).Error; err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		internal(c, err)
		return
	}
	s.sendPlan(c, m)
}
