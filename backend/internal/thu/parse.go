// Package thu reads course data from Tunghai University's public course site
// (https://course.thu.edu.tw).
package thu

import (
	"fmt"
	"html"
	"regexp"
	"strconv"
	"strings"

	"github.com/Ans1110/cours-management-platform/backend/internal/model"
)

// Periods lists the class periods in the order they occur during the day.
// "A" is before period 1 and "B" is the noon period between 4 and 5.
var Periods = []string{"A", "1", "2", "3", "4", "B", "5", "6", "7", "8", "9", "10", "11", "12", "13"}

func ValidPeriod(p string) bool {
	for _, x := range Periods {
		if x == p {
			return true
		}
	}
	return false
}

// Colleges maps the first digit of a department code to its college.
var Colleges = map[string]string{
	"1": "文學院", "2": "理學院", "3": "工學院", "4": "管理學院", "5": "社會科學院",
	"6": "農學院", "7": "創藝學院", "8": "法律學院", "9": "國際學院",
}

var kinds = map[string]string{"1": "required", "2": "required_elective", "3": "elective"}

var weekdays = map[string]int{"一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "日": 7}

var (
	reTag      = regexp.MustCompile(`<[^>]*>`)
	reSpace    = regexp.MustCompile(`\s+`)
	reBreak    = regexp.MustCompile(`<br\s*/?>`)
	reMeeting  = regexp.MustCompile(`([一二三四五六日])/([0-9A-Z,]+)(?:\[([^\]]*)\])?`)
	reKind     = regexp.MustCompile(`>\s*([123])-`)
	reSmall    = regexp.MustCompile(`(?s)<small[^>]*>(.*?)</small>`)
	reDept     = regexp.MustCompile(`/view-dept/\d+/\d+/([^/"]+)/?"[^>]*>(?:<i[^>]*></i>)?([^<]*)`)
	reCapacity = regexp.MustCompile(`上限\s*(-?\d+)`)
	reEnrolled = regexp.MustCompile(`現選\s*(-?\d+)`)
	reWaiting  = regexp.MustCompile(`登記\s*(-?\d+)`)
)

// ParseMeetings expands text such as "二/4[H207]  五/3,4[LAN011]" into single periods.
// In "一/6,7,四/2,3[系館]" the room belongs to both days, so it is carried backwards.
func ParseMeetings(s string) []model.Meeting {
	idx := reMeeting.FindAllStringSubmatchIndex(s, -1)
	rooms := make([]string, len(idx))
	for i := len(idx) - 1; i >= 0; i-- {
		if idx[i][6] >= 0 {
			rooms[i] = strings.TrimSpace(s[idx[i][6]:idx[i][7]])
		} else if i+1 < len(idx) && idx[i][1] == idx[i+1][0] {
			rooms[i] = rooms[i+1]
		}
	}
	out := []model.Meeting{}
	seen := map[string]bool{}
	for i, m := range idx {
		day := weekdays[s[m[2]:m[3]]]
		for _, p := range strings.Split(s[m[4]:m[5]], ",") {
			key := fmt.Sprint(day, "/", p)
			if !ValidPeriod(p) || seen[key] {
				continue
			}
			seen[key] = true
			out = append(out, model.Meeting{Weekday: day, Period: p, Room: rooms[i]})
		}
	}
	return out
}

// parseCredits reads "first-second" semester credits and picks the one for this term.
func parseCredits(raw string, termNo int) float64 {
	first, second, _ := strings.Cut(raw, "-")
	a, _ := strconv.ParseFloat(strings.TrimSpace(first), 64)
	b, _ := strconv.ParseFloat(strings.TrimSpace(second), 64)
	if termNo == 2 {
		a, b = b, a
	}
	if a == 0 {
		return b
	}
	return a
}

// parseRow converts one row of /api/course-list. Columns 0-6 are HTML cells, 7-11 plain values.
func parseRow(r []string, t Term) (model.CatalogCourse, error) {
	var c model.CatalogCourse
	if len(r) < 12 {
		return c, fmt.Errorf("expected 12 columns, got %d", len(r))
	}
	c.TermYear, c.TermNo = t.Year, t.No
	c.Code, c.Name = text(r[7]), clip(text(r[8]), 255)
	if c.Code == "" || c.Name == "" {
		return c, fmt.Errorf("row without code or name: %q", r[7])
	}
	c.NameEn = clip(text(group(reSmall, r[1], 1)), 500)
	c.Kind = kinds[group(reKind, r[1], 1)]
	c.CreditsRaw = clip(text(r[11]), 16)
	c.Credits = parseCredits(c.CreditsRaw, t.No)
	c.TimeText = clip(text(r[9]), 500)
	c.Meetings = ParseMeetings(html.UnescapeString(r[9]))
	c.Teachers = clip(strings.ReplaceAll(text(r[10]), "/", "、"), 500)
	c.Capacity = number(reCapacity, r[5])
	c.Enrolled = number(reEnrolled, r[5])
	c.Waitlisted = number(reWaiting, r[5])
	c.Cancelled = strings.Contains(r[0], "停開")

	if m := reDept.FindStringSubmatch(r[6]); m != nil {
		c.DeptCode, c.DeptName = m[1], clip(text(m[2]), 100)
		if _, ok := Colleges[c.DeptCode[:1]]; ok {
			c.College = c.DeptCode[:1]
		}
	}
	if _, after, ok := strings.Cut(r[6], `ti-school me-1"></i>`); ok {
		c.ClassGroup = clip(text(reBreak.Split(after, 2)[0]), 500)
	}
	if _, after, ok := strings.Cut(r[6], `ti-info-circle me-1"></i>`); ok {
		c.Memo = multiline(after)
	}
	return c, nil
}

func text(s string) string {
	s = html.UnescapeString(reTag.ReplaceAllString(s, " "))
	return strings.TrimSpace(reSpace.ReplaceAllString(s, " "))
}

func multiline(s string) string {
	parts := reBreak.Split(s, -1)
	for i := range parts {
		parts[i] = text(parts[i])
	}
	return strings.TrimSpace(strings.Join(parts, "\n"))
}

func group(re *regexp.Regexp, s string, n int) string {
	if m := re.FindStringSubmatch(s); m != nil {
		return m[n]
	}
	return ""
}

func number(re *regexp.Regexp, s string) int {
	n, _ := strconv.Atoi(group(re, s, 1))
	return n
}

func clip(s string, n int) string {
	if r := []rune(s); len(r) > n {
		return string(r[:n])
	}
	return s
}
