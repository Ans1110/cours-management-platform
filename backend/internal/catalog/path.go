package catalog

import (
	"context"
	"regexp"
	"strconv"
	"strings"

	"github.com/Ans1110/cours-management-platform/backend/internal/model"
	"github.com/Ans1110/cours-management-platform/backend/internal/thu"
)

type PathCourse struct {
	Name    string  `json:"name"`
	Credits float64 `json:"credits"`
}

type PathStage struct {
	Year    int          `json:"year"`
	TermNo  int          `json:"termNo"`
	Courses []PathCourse `json:"courses"`
}

type DepartmentPath struct {
	Terms   []string    `json:"terms"`   // the terms the courses were taken from
	Missing string      `json:"missing"` // a term to download first for a complete path
	Stages  []PathStage `json:"stages"`
}

// Undergraduate classes of exactly one year, such as 資工系2A or 中文系1.
var oneYear = regexp.MustCompile(`^[^0-9,、]*系[^0-9,、]*([1-5])\s*[A-Z]?$`)

func classYear(group string) int {
	// 國際組 takes the same courses in English, which would list everything twice.
	if strings.ContainsAny(group, "碩博專") || strings.Contains(group, "國際組") {
		return 0
	}
	m := oneYear.FindStringSubmatch(strings.TrimSpace(group))
	if m == nil {
		return 0
	}
	y, _ := strconv.Atoi(m[1])
	return y
}

// DepartmentPath lines up a department's required courses by year and semester. It uses the
// newest fall and spring term we hold, because every term lists only its own courses.
func (s *Service) DepartmentPath(ctx context.Context, current thu.Term, dept string) (*DepartmentPath, error) {
	out := &DepartmentPath{Terms: []string{}, Stages: []PathStage{}}
	found := map[[2]int][]PathCourse{}
	for _, t := range []thu.Term{current, current.Previous()} {
		var year *int
		if err := s.db.WithContext(ctx).Model(&model.CatalogCourse{}).Select("MAX(term_year)").
			Where("term_no = ?", t.No).Scan(&year).Error; err != nil {
			return nil, err
		}
		if year == nil {
			out.Missing = t.String()
			continue
		}
		var rows []model.CatalogCourse
		if err := s.db.WithContext(ctx).Select("name, credits, class_group").Where(
			"term_year = ? AND term_no = ? AND dept_code = ? AND kind = 'required' AND cancelled = FALSE", *year, t.No, dept).
			Order("code").Find(&rows).Error; err != nil {
			return nil, err
		}
		out.Terms = append(out.Terms, thu.Term{Year: *year, No: t.No}.String())
		for _, r := range rows {
			if y := classYear(r.ClassGroup); y > 0 {
				k := [2]int{y, t.No}
				found[k] = append(found[k], PathCourse{r.Name, r.Credits})
			}
		}
	}
	// Parallel classes repeat a course; keep it once, in the earliest year.
	seen := map[string]bool{}
	for year := 1; year <= 5; year++ {
		for no := 1; no <= 2; no++ {
			st := PathStage{Year: year, TermNo: no}
			for _, c := range found[[2]int{year, no}] {
				if !seen[c.Name] {
					seen[c.Name] = true
					st.Courses = append(st.Courses, c)
				}
			}
			if len(st.Courses) > 0 {
				out.Stages = append(out.Stages, st)
			}
		}
	}
	return out, nil
}
