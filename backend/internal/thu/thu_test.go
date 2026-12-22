package thu

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"reflect"
	"strings"
	"testing"

	"github.com/Ans1110/cours-management-platform/backend/internal/model"
)

func meetings(day int, room string, periods ...string) []model.Meeting {
	var out []model.Meeting
	for _, p := range periods {
		out = append(out, model.Meeting{Weekday: day, Period: p, Room: room})
	}
	return out
}

func TestParseMeetings(t *testing.T) {
	cat := func(x ...[]model.Meeting) []model.Meeting {
		out := []model.Meeting{}
		for _, m := range x {
			out = append(out, m...)
		}
		return out
	}
	for in, want := range map[string][]model.Meeting{
		"":                         cat(),
		"無資料":                      cat(),
		"三/3,4[H207]":              cat(meetings(3, "H207", "3", "4")),
		"五/2,3,4":                  cat(meetings(5, "", "2", "3", "4")),
		"二/4[H207]  五/3,4[LAN011]": cat(meetings(2, "H207", "4"), meetings(5, "LAN011", "3", "4")),
		"一/6,7,四/2,B,10[系館]":       cat(meetings(1, "系館", "6", "7"), meetings(4, "系館", "2", "B", "10")),
		"一/1  二/2[A101]":           cat(meetings(1, "", "1"), meetings(2, "A101", "2")),
		"三/B,5[MD1612]":            cat(meetings(3, "MD1612", "B", "5")),
		"二/10,11[博雅書院習齋C區]":        cat(meetings(2, "博雅書院習齋C區", "10", "11")),
		"一/1,1[X]":                 cat(meetings(1, "X", "1")),
	} {
		if got := ParseMeetings(in); !reflect.DeepEqual(got, want) {
			t.Errorf("ParseMeetings(%q) = %v, want %v", in, got, want)
		}
	}
}

func TestParseCredits(t *testing.T) {
	for _, c := range []struct {
		raw  string
		term int
		want float64
	}{{"3-0", 1, 3}, {"3-2", 1, 3}, {"3-2", 2, 2}, {"0-2", 2, 2}, {"0-2", 1, 2}, {"0.5-0", 1, 0.5}, {"0-0", 1, 0}, {"", 1, 0}} {
		if got := parseCredits(c.raw, c.term); got != c.want {
			t.Errorf("parseCredits(%q, %d) = %v, want %v", c.raw, c.term, got, c.want)
		}
	}
}

func TestTerm(t *testing.T) {
	x, err := ParseTerm("115-1")
	if err != nil || x.Previous().String() != "114-2" || x.Previous().Previous().String() != "114-1" {
		t.Fatalf("unexpected terms from %v (%v)", x, err)
	}
	for _, bad := range []string{"", "115", "115-5", "115-1x", "../1-1"} {
		if _, err := ParseTerm(bad); err == nil {
			t.Errorf("ParseTerm(%q) should fail", bad)
		}
	}
}

func serve(t *testing.T, h http.HandlerFunc) *Client {
	t.Helper()
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	return &Client{Base: srv.URL, HTTP: srv.Client()}
}

// The fixture holds rows captured from the live site.
func TestCourses(t *testing.T) {
	c := serve(t, func(w http.ResponseWriter, r *http.Request) { http.ServeFile(w, r, "testdata/course-list.json") })
	list, err := c.Courses(context.Background(), Term{115, 1})
	if err != nil {
		t.Fatal(err)
	}
	by := map[string]model.CatalogCourse{}
	for _, x := range list {
		by[x.Code] = x
	}
	if len(by) != 9 {
		t.Fatalf("got %d courses, want 9", len(by))
	}
	a := by["0001"]
	if a.Name != "台日交流與文化轉譯" || a.NameEn != "Taiwan-Japan Exchange and Cultural Translation" ||
		a.Kind != "elective" || a.Credits != 2 || a.Teachers != "高禎臨、菅田陽平" || a.DeptCode != "100" ||
		a.DeptName != "文學院" || a.College != "1" || a.ClassGroup != "共選修1-4(文學院開)" ||
		a.Capacity != 70 || a.Enrolled != 6 || a.Cancelled || len(a.Meetings) != 0 || !strings.HasPrefix(a.Memo, "密集授課，採人工加選") {
		t.Errorf("0001 parsed wrong: %+v", a)
	}
	if x := by["2687"]; !x.Cancelled || x.Name != "民事訴訟法" || x.Kind != "required" {
		t.Errorf("cancelled course parsed wrong: %+v", x)
	}
	if x := by["1110"]; x.Waitlisted != 6 {
		t.Errorf("waitlist = %d, want 6", x.Waitlisted)
	}
	if x := by["2731"]; x.Name != "Sex & Sexuality: Culture and Ideas" {
		t.Errorf("entities not decoded: %q", x.Name)
	}
	if x := by["0452"]; x.Kind != "required_elective" {
		t.Errorf("kind = %q", x.Kind)
	}
}

func TestCoursesRejectsPartialList(t *testing.T) {
	c := serve(t, func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(`{"recordsTotal": 10, "data": []}`))
	})
	if _, err := c.Courses(context.Background(), Term{115, 1}); err == nil {
		t.Fatal("a truncated list must be an error")
	}
}

func TestParseSyllabus(t *testing.T) {
	page, err := os.ReadFile("testdata/course-0021.html")
	if err != nil {
		t.Fatal(err)
	}
	s, err := ParseSyllabus(string(page))
	if err != nil {
		t.Fatal(err)
	}
	want := []GradeItem{{"課堂討論", 20, ""}, {"期中考", 30, ""}, {"期末考", 30, ""}}
	if !reflect.DeepEqual(s.Grading, want) {
		t.Errorf("grading = %+v", s.Grading)
	}
	if len(s.Sections) != 2 || s.Sections[0].Title != "教育目標" || s.Sections[1].Title != "參考書目" {
		t.Fatalf("sections = %+v", s.Sections)
	}
	if n := strings.Count(s.Sections[1].Body, "\n"); n != 9 {
		t.Errorf("reference list should keep its line breaks, got %d", n)
	}
	if len(s.History) < 50 || s.History[0] != (SeatPoint{"6/12", 0, 0}) {
		t.Errorf("history: %d points, first %+v", len(s.History), s.History[0])
	}
}
