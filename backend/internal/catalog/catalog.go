// Package catalog keeps a local, searchable copy of Tunghai's course offerings.
package catalog

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"strings"
	"sync"
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"github.com/Ans1110/cours-management-platform/backend/internal/model"
	"github.com/Ans1110/cours-management-platform/backend/internal/thu"
)

const (
	refreshAfter    = 24 * time.Hour   // automatic refresh of the current term
	manualCooldown  = 10 * time.Minute // minimum gap between user-triggered syncs of one term
	syllabusFresh   = 24 * time.Hour
	syncTimeout     = 10 * time.Minute
	syllabusTimeout = 15 * time.Second
	termsOffered    = 5 // current term plus earlier ones the UI offers
)

var (
	ErrBusy     = errors.New("this term is already being synced")
	ErrCooldown = errors.New("this term was synced a few minutes ago, try again later")
	ErrTerm     = errors.New("this term is not available")
)

// Source is the upstream site; an interface so tests can run offline.
type Source interface {
	CurrentTerm(context.Context) (thu.Term, error)
	Courses(context.Context, thu.Term) ([]model.CatalogCourse, error)
	Syllabus(context.Context, thu.Term, string) (*thu.Syllabus, error)
}

type Service struct {
	db  *gorm.DB
	src Source

	mu        sync.Mutex
	running   map[thu.Term]bool
	current   thu.Term
	currentAt time.Time
}

func New(db *gorm.DB, src Source) *Service {
	return &Service{db: db, src: src, running: map[thu.Term]bool{}}
}

// Current returns the term the university currently shows, remembered for an hour.
// When the site is unreachable it falls back to the newest term we hold.
func (s *Service) Current(ctx context.Context) (thu.Term, error) {
	s.mu.Lock()
	t, at := s.current, s.currentAt
	s.mu.Unlock()
	if t.Year != 0 && time.Since(at) < time.Hour {
		return t, nil
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	fresh, err := s.src.CurrentTerm(ctx)
	if err == nil {
		s.mu.Lock()
		s.current, s.currentAt = fresh, time.Now()
		s.mu.Unlock()
		return fresh, nil
	}
	slog.Warn("cannot read current term from course site", "err", err)
	if t.Year != 0 {
		return t, nil
	}
	var last model.CatalogSync
	if dbErr := s.db.Order("term_year DESC, term_no DESC").First(&last).Error; dbErr != nil {
		return thu.Term{}, fmt.Errorf("current term unknown: %w", err)
	}
	return thu.Term{Year: last.TermYear, No: last.TermNo}, nil
}

type TermInfo struct {
	Term     string     `json:"term"`
	Current  bool       `json:"current"`
	Status   string     `json:"status"` // none, running, ok, failed
	Courses  int64      `json:"courses"`
	SyncedAt *time.Time `json:"syncedAt"`
	Error    string     `json:"error"`
}

// Terms lists the current term, the ones before it and anything else already synced.
func (s *Service) Terms(ctx context.Context) ([]TermInfo, error) {
	cur, err := s.Current(ctx)
	if err != nil {
		return nil, err
	}
	var syncs []model.CatalogSync
	if err := s.db.WithContext(ctx).Find(&syncs).Error; err != nil {
		return nil, err
	}
	var counts []struct {
		TermYear, TermNo int
		N                int64
		SyncedAt         time.Time
	}
	if err := s.db.WithContext(ctx).Model(&model.CatalogCourse{}).
		Select("term_year, term_no, COUNT(*) AS n, MAX(synced_at) AS synced_at").
		Group("term_year, term_no").Scan(&counts).Error; err != nil {
		return nil, err
	}

	infos := map[thu.Term]*TermInfo{}
	at := func(t thu.Term) *TermInfo {
		if infos[t] == nil {
			infos[t] = &TermInfo{Term: t.String(), Current: t == cur, Status: "none"}
		}
		return infos[t]
	}
	for i, t := 0, cur; i < termsOffered; i, t = i+1, t.Previous() {
		at(t)
	}
	for _, x := range syncs {
		i := at(thu.Term{Year: x.TermYear, No: x.TermNo})
		i.Status, i.Error = x.Status, x.Error
	}
	for _, x := range counts {
		i := at(thu.Term{Year: x.TermYear, No: x.TermNo})
		i.Courses, i.SyncedAt = x.N, &x.SyncedAt
	}
	keys := make([]thu.Term, 0, len(infos))
	for k := range infos {
		keys = append(keys, k)
	}
	slices.SortFunc(keys, func(a, b thu.Term) int { return (b.Year*10 + b.No) - (a.Year*10 + a.No) })
	out := make([]TermInfo, len(keys))
	for i, k := range keys {
		out[i] = *infos[k]
	}
	return out, nil
}

// StartSync begins a background sync requested by a user.
func (s *Service) StartSync(ctx context.Context, t thu.Term) error {
	terms, err := s.Terms(ctx)
	if err != nil {
		return err
	}
	i := slices.IndexFunc(terms, func(x TermInfo) bool { return x.Term == t.String() })
	if i < 0 {
		return ErrTerm
	}
	if terms[i].SyncedAt != nil && time.Since(*terms[i].SyncedAt) < manualCooldown {
		return ErrCooldown
	}
	if !s.acquire(t) {
		return ErrBusy
	}
	// Record the state before returning so the next status poll already sees it.
	if err := s.begin(t); err != nil {
		s.release(t)
		return err
	}
	go func() {
		defer s.release(t)
		ctx, cancel := context.WithTimeout(context.Background(), syncTimeout)
		defer cancel()
		_ = s.run(ctx, t)
	}()
	return nil
}

// Sync downloads a term and waits for it to finish.
func (s *Service) Sync(ctx context.Context, t thu.Term) error {
	if !s.acquire(t) {
		return ErrBusy
	}
	defer s.release(t)
	if err := s.begin(t); err != nil {
		return err
	}
	return s.run(ctx, t)
}

// AutoSync keeps the current term up to date until ctx ends.
func (s *Service) AutoSync(ctx context.Context) {
	// A sync cannot survive a restart, so anything still marked running was interrupted.
	s.db.Model(&model.CatalogSync{}).Where("status = ?", "running").
		Updates(map[string]any{"status": "failed", "error": "interrupted by a restart"})
	for {
		if t, err := s.Current(ctx); err == nil {
			var newest struct{ At *time.Time }
			s.db.Model(&model.CatalogCourse{}).Select("MAX(synced_at) AS at").
				Where("term_year = ? AND term_no = ?", t.Year, t.No).Scan(&newest)
			if newest.At == nil || time.Since(*newest.At) > refreshAfter {
				c, cancel := context.WithTimeout(ctx, syncTimeout)
				_ = s.Sync(c, t)
				cancel()
			}
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(time.Hour):
		}
	}
}

func (s *Service) acquire(t thu.Term) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.running[t] {
		return false
	}
	s.running[t] = true
	return true
}

func (s *Service) release(t thu.Term) {
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.running, t)
}

func (s *Service) begin(t thu.Term) error {
	return s.db.Clauses(clause.OnConflict{
		Columns: []clause.Column{{Name: "term_year"}, {Name: "term_no"}}, UpdateAll: true,
	}).Create(&model.CatalogSync{
		TermYear: t.Year, TermNo: t.No, Status: "running", StartedAt: time.Now(),
	}).Error
}

func (s *Service) run(ctx context.Context, t thu.Term) error {
	start := time.Now()
	courses, err := s.src.Courses(ctx, t)
	if err == nil && len(courses) == 0 {
		err = errors.New("the course site returned no courses for this term")
	}
	if err == nil {
		err = s.store(ctx, t, courses)
	}
	now := time.Now()
	upd := map[string]any{"status": "ok", "error": "", "total": len(courses), "finished_at": now}
	if err != nil {
		upd["status"], upd["error"] = "failed", err.Error()
		slog.Error("catalog sync failed", "term", t.String(), "err", err)
	} else {
		slog.Info("catalog synced", "term", t.String(), "courses", len(courses), "took", now.Sub(start).Round(time.Millisecond))
	}
	if dbErr := s.db.Model(&model.CatalogSync{}).
		Where("term_year = ? AND term_no = ?", t.Year, t.No).Updates(upd).Error; dbErr != nil {
		return errors.Join(err, dbErr)
	}
	return err
}

var syncedColumns = []string{
	"name", "name_en", "dept_code", "dept_name", "college", "kind", "credits", "credits_raw", "teachers",
	"class_group", "time_text", "memo", "capacity", "enrolled", "waitlisted", "cancelled", "synced_at",
}

// store replaces the term's data atomically. Courses that disappeared upstream are kept but
// marked cancelled, because users may have them in a plan.
func (s *Service) store(ctx context.Context, t thu.Term, courses []model.CatalogCourse) error {
	now := time.Now().Truncate(time.Second)
	for i := range courses {
		courses[i].SyncedAt = now
	}
	return s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Clauses(clause.OnConflict{
			Columns:   []clause.Column{{Name: "term_year"}, {Name: "term_no"}, {Name: "code"}},
			DoUpdates: clause.AssignmentColumns(syncedColumns),
		}).
			CreateInBatches(&courses, 200).Error; err != nil {
			return err
		}
		term := tx.Model(&model.CatalogCourse{}).Where("term_year = ? AND term_no = ?", t.Year, t.No)

		// Read every course we hold, to also find those that disappeared upstream.
		var rows []struct {
			ID   int64
			Code string
		}
		if err := term.Session(&gorm.Session{}).Select("id, code").Scan(&rows).Error; err != nil {
			return err
		}
		ids := make(map[string]int64, len(rows))
		for _, r := range rows {
			ids[r.Code] = r.ID
		}
		var gone []int64
		current := make([]int64, 0, len(courses))
		var meetings []model.CatalogMeeting
		for _, c := range courses {
			id := ids[c.Code]
			delete(ids, c.Code)
			current = append(current, id)
			for _, m := range c.Meetings {
				meetings = append(meetings, model.CatalogMeeting{CatalogCourseID: id, Meeting: m})
			}
		}
		for _, id := range ids {
			gone = append(gone, id)
		}
		if len(gone) > 0 {
			if err := tx.Model(&model.CatalogCourse{}).Where("id IN ?", gone).
				Updates(map[string]any{"cancelled": true, "synced_at": now}).Error; err != nil {
				return err
			}
		}
		if err := tx.Where("catalog_course_id IN ?", current).Delete(&model.CatalogMeeting{}).Error; err != nil {
			return err
		}
		if len(meetings) == 0 {
			return nil
		}
		return tx.CreateInBatches(&meetings, 1000).Error
	})
}

// Query describes a catalog search. Zero values mean "any".
type Query struct {
	Term          thu.Term
	Text          string
	Dept, College string
	Kind          string
	Weekday       int
	Periods       []string
	Credits       *float64
	OnlyOpen      bool
	WithCancelled bool
	Avoid         []model.Meeting // hide courses that meet in any of these slots
	Sort          string
	Page, Size    int
}

func (s *Service) Search(ctx context.Context, q Query) ([]model.CatalogCourse, int64, error) {
	db := s.db.WithContext(ctx).Model(&model.CatalogCourse{}).
		Where("term_year = ? AND term_no = ?", q.Term.Year, q.Term.No)
	for _, word := range strings.Fields(q.Text) {
		like := "%" + escapeLike(word) + "%"
		db = db.Where(`(name ILIKE ? OR name_en ILIKE ? OR teachers ILIKE ? OR dept_name ILIKE ? OR class_group ILIKE ? OR code ILIKE ?)`,
			like, like, like, like, like, escapeLike(word)+"%")
	}
	if q.Dept != "" {
		db = db.Where("dept_code = ?", q.Dept)
	}
	if q.College != "" {
		db = db.Where("college = ?", q.College)
	}
	if q.Kind != "" {
		db = db.Where("kind = ?", q.Kind)
	}
	if q.Credits != nil {
		db = db.Where("credits = ?", *q.Credits)
	}
	if q.OnlyOpen {
		db = db.Where("enrolled < capacity")
	}
	if !q.WithCancelled {
		db = db.Where("cancelled = FALSE")
	}
	if q.Weekday != 0 || len(q.Periods) > 0 {
		sub := s.db.Model(&model.CatalogMeeting{}).Select("catalog_course_id")
		if q.Weekday != 0 {
			sub = sub.Where("weekday = ?", q.Weekday)
		}
		if len(q.Periods) > 0 {
			sub = sub.Where("period IN ?", q.Periods)
		}
		db = db.Where("id IN (?)", sub)
	}
	if len(q.Avoid) > 0 {
		slots := make([][]any, len(q.Avoid))
		for i, m := range q.Avoid {
			slots[i] = []any{m.Weekday, m.Period}
		}
		db = db.Where("id NOT IN (?)", s.db.Model(&model.CatalogMeeting{}).
			Select("catalog_course_id").Where("(weekday, period) IN ?", slots))
	}

	db = db.Session(&gorm.Session{})
	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	order := "code"
	switch q.Sort {
	case "seats":
		order = "(capacity - enrolled) DESC, code"
	case "popular":
		order = "enrolled::float / GREATEST(capacity, 1) DESC, code"
	case "name":
		order = "name, code"
	}
	items := []model.CatalogCourse{}
	if err := db.Omit("syllabus").Order(order).Offset((q.Page - 1) * q.Size).Limit(q.Size).
		Find(&items).Error; err != nil {
		return nil, 0, err
	}
	return items, total, s.attachMeetings(ctx, items)
}

func (s *Service) Get(ctx context.Context, id int64) (*model.CatalogCourse, error) {
	items := make([]model.CatalogCourse, 1)
	if err := s.db.WithContext(ctx).First(&items[0], id).Error; err != nil {
		return nil, err
	}
	return &items[0], s.attachMeetings(ctx, items)
}

// ByID loads several catalog courses at once, without their syllabus.
func (s *Service) ByID(ctx context.Context, ids []int64) (map[int64]*model.CatalogCourse, error) {
	out := map[int64]*model.CatalogCourse{}
	if len(ids) == 0 {
		return out, nil
	}
	var items []model.CatalogCourse
	if err := s.db.WithContext(ctx).Omit("syllabus").Find(&items, ids).Error; err != nil {
		return nil, err
	}
	if err := s.attachMeetings(ctx, items); err != nil {
		return nil, err
	}
	for i := range items {
		out[items[i].ID] = &items[i]
	}
	return out, nil
}

func (s *Service) attachMeetings(ctx context.Context, items []model.CatalogCourse) error {
	if len(items) == 0 {
		return nil
	}
	at := make(map[int64]*model.CatalogCourse, len(items))
	ids := make([]int64, len(items))
	for i := range items {
		items[i].Term = thu.Term{Year: items[i].TermYear, No: items[i].TermNo}.String()
		items[i].Meetings = []model.Meeting{}
		ids[i], at[items[i].ID] = items[i].ID, &items[i]
	}
	var ms []model.CatalogMeeting
	if err := s.db.WithContext(ctx).Where("catalog_course_id IN ?", ids).Order("weekday, id").Find(&ms).Error; err != nil {
		return err
	}
	for _, m := range ms {
		c := at[m.CatalogCourseID]
		c.Meetings = append(c.Meetings, m.Meeting)
	}
	return nil
}

// Syllabus returns the course outline, fetching it on first use. A stale copy is better than none.
func (s *Service) Syllabus(ctx context.Context, c *model.CatalogCourse) (*thu.Syllabus, error) {
	var cached *thu.Syllabus
	if c.Syllabus != nil {
		cached = &thu.Syllabus{}
		if err := json.Unmarshal([]byte(*c.Syllabus), cached); err != nil {
			cached = nil
		}
	}
	if cached != nil && c.SyllabusAt != nil && time.Since(*c.SyllabusAt) < syllabusFresh {
		return cached, nil
	}
	ctx, cancel := context.WithTimeout(ctx, syllabusTimeout)
	defer cancel()
	fresh, err := s.src.Syllabus(ctx, thu.Term{Year: c.TermYear, No: c.TermNo}, c.Code)
	if err != nil {
		if cached != nil {
			slog.Warn("serving stale syllabus", "code", c.Code, "err", err)
			return cached, nil
		}
		return nil, err
	}
	b, err := json.Marshal(fresh)
	if err != nil {
		return nil, err
	}
	return fresh, s.db.Model(&model.CatalogCourse{}).Where("id = ?", c.ID).
		Updates(map[string]any{"syllabus": string(b), "syllabus_at": time.Now()}).Error
}

type Department struct {
	Code        string `json:"code"`
	Name        string `json:"name"`
	College     string `json:"college"`
	CollegeName string `json:"collegeName"`
	Courses     int    `json:"courses"`
}

func (s *Service) Departments(ctx context.Context, t thu.Term) ([]Department, error) {
	out := []Department{}
	err := s.db.WithContext(ctx).Model(&model.CatalogCourse{}).
		Select("dept_code AS code, MAX(dept_name) AS name, MAX(college) AS college, COUNT(*) AS courses").
		Where("term_year = ? AND term_no = ? AND cancelled = FALSE", t.Year, t.No).
		Group("dept_code").Order("dept_code").Scan(&out).Error
	for i := range out {
		out[i].CollegeName = thu.Colleges[out[i].College]
	}
	return out, err
}

func escapeLike(s string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(s)
}
