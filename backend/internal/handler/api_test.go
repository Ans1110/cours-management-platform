package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"

	"github.com/Ans1110/cours-management-platform/backend/internal/catalog"
	"github.com/Ans1110/cours-management-platform/backend/internal/config"
	"github.com/Ans1110/cours-management-platform/backend/internal/db"
	"github.com/Ans1110/cours-management-platform/backend/internal/model"
	"github.com/Ans1110/cours-management-platform/backend/internal/thu"
)

// These tests need a disposable PostgreSQL server, for example:
//
//	TEST_POSTGRES='postgres://localhost:5433/postgres' go test ./...
//
// Each test creates and drops its own database.
func testDB(t *testing.T) *gorm.DB {
	t.Helper()
	base := os.Getenv("TEST_POSTGRES")
	if base == "" {
		t.Skip("TEST_POSTGRES not set")
	}
	u, err := url.Parse(base)
	if err != nil {
		t.Fatal(err)
	}
	admin, err := db.Open(base)
	if err != nil {
		t.Fatal(err)
	}
	name := fmt.Sprintf("cm_%s_%d", strings.ToLower(t.Name()), time.Now().UnixNano())
	if err := admin.Exec("CREATE DATABASE " + name).Error; err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		admin.Exec("DROP DATABASE " + name + " WITH (FORCE)")
		x, _ := admin.DB()
		_ = x.Close()
	})
	u.Path = "/" + name
	g, err := db.Open(u.String())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { x, _ := g.DB(); _ = x.Close() })
	return g
}

type fakeSource struct{ courses []model.CatalogCourse }

func (f *fakeSource) CurrentTerm(context.Context) (thu.Term, error) {
	return thu.Term{Year: 115, No: 1}, nil
}
func (f *fakeSource) Courses(_ context.Context, t thu.Term) ([]model.CatalogCourse, error) {
	out := append([]model.CatalogCourse{}, f.courses...)
	for i := range out {
		out[i].TermYear, out[i].TermNo = t.Year, t.No
	}
	return out, nil
}
func (f *fakeSource) Syllabus(context.Context, thu.Term, string) (*thu.Syllabus, error) {
	return nil, errors.New("offline")
}

func item(code, name, times string, seats, taken int) model.CatalogCourse {
	return model.CatalogCourse{
		Code: code, Name: name, NameEn: "English " + code, Teachers: "王老師", DeptCode: "350", DeptName: "資訊工程學系",
		College: "3", Kind: "required", Credits: 3, TimeText: times, Meetings: thu.ParseMeetings(times), Capacity: seats, Enrolled: taken,
	}
}

type env struct {
	t   *testing.T
	url string
	db  *gorm.DB
	cat *catalog.Service
	src *fakeSource
	cfg *config.Config
}

func newEnv(t *testing.T) *env {
	gin.SetMode(gin.TestMode)
	g := testDB(t)
	if err := db.Migrate(g); err != nil {
		t.Fatal(err)
	}
	src := &fakeSource{courses: []model.CatalogCourse{
		item("0001", "資料結構", "一/3,4[ST020]", 50, 10),
		item("0002", "演算法", "一/4,5[ST021]", 50, 50),
		item("0003", "線性代數", "二/3,4[ST022]", 50, 20),
	}}
	cat := catalog.New(g, src)
	if err := cat.Sync(context.Background(), thu.Term{Year: 115, No: 1}); err != nil {
		t.Fatal(err)
	}
	cfg := &config.Config{
		JWTSecret: []byte(strings.Repeat("k", 32)), FrontendOrigins: []string{"http://localhost:5173"}, UploadDir: t.TempDir(),
	}
	srv := httptest.NewServer(New(cfg, g, cat))
	t.Cleanup(srv.Close)
	return &env{t, srv.URL + "/api/v1", g, cat, src, cfg}
}

type user struct {
	*env
	http *http.Client
}

func (e *env) anonymous() *user {
	jar, _ := cookiejar.New(nil)
	return &user{e, &http.Client{Jar: jar}}
}

func (e *env) signUp(email string) *user {
	u := e.anonymous()
	u.do("POST", "/auth/register", gin.H{"email": email, "password": "secret1", "name": "Test"}, 200, nil)
	return u
}

func (u *user) do(method, path string, body any, want int, out any) {
	u.t.Helper()
	b, _ := json.Marshal(body)
	req, _ := http.NewRequest(method, u.url+path, bytes.NewReader(b))
	req.Header.Set("Content-Type", "application/json")
	u.send(req, want, out)
}

func (u *user) send(req *http.Request, want int, out any) *http.Response {
	u.t.Helper()
	res, err := u.http.Do(req)
	if err != nil {
		u.t.Fatal(err)
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(res.Body)
	if res.StatusCode != want {
		u.t.Fatalf("%s %s = %d, want %d: %s", req.Method, req.URL.Path, res.StatusCode, want, raw)
	}
	if out != nil {
		if err := json.Unmarshal(raw, out); err != nil {
			u.t.Fatalf("%s: %v in %s", req.URL.Path, err, raw)
		}
	}
	return res
}

type found struct {
	Total int
	Items []model.CatalogCourse
}

func (u *user) search(query string) (codes string, ids map[string]int64) {
	u.t.Helper()
	var f found
	u.do("GET", "/catalog/courses?term=115-1&"+query, nil, 200, &f)
	ids = map[string]int64{}
	for _, x := range f.Items {
		codes += x.Code + " "
		ids[x.Code] = x.ID
	}
	return strings.TrimSpace(codes), ids
}

func TestAuth(t *testing.T) {
	t.Parallel()
	e := newEnv(t)
	a := e.signUp("a@example.com")
	a.do("GET", "/auth/me", nil, 200, nil)
	e.anonymous().do("GET", "/auth/me", nil, 401, nil)
	e.anonymous().do("GET", "/courses", nil, 401, nil)
	e.anonymous().do("POST", "/auth/register", gin.H{"email": "a@example.com", "password": "secret1", "name": "X"}, 400, nil)
	e.anonymous().do("POST", "/auth/login", gin.H{"email": "a@example.com", "password": "wrong"}, 400, nil)

	// Refresh tokens rotate and cannot be replayed or used as access tokens.
	req, _ := http.NewRequest("GET", e.url, nil)
	var old string
	for _, c := range a.http.Jar.Cookies(req.URL) {
		if c.Name == refreshCookie {
			old = c.Value
		}
	}
	a.do("POST", "/auth/refresh", nil, 200, nil)
	replay, _ := http.NewRequest("POST", e.url+"/auth/refresh", nil)
	replay.AddCookie(&http.Cookie{Name: refreshCookie, Value: old})
	e.anonymous().send(replay, 401, nil)
	misuse, _ := http.NewRequest("GET", e.url+"/auth/me", nil)
	misuse.Header.Set("Authorization", "Bearer "+old)
	e.anonymous().send(misuse, 401, nil)

	foreign, _ := http.NewRequest("POST", e.url+"/auth/logout", nil)
	foreign.Header.Set("Origin", "https://evil.example")
	a.send(foreign, 403, nil)

	a.do("POST", "/auth/logout", nil, 200, nil)
	a.do("GET", "/auth/me", nil, 401, nil)
}

func TestRateLimit(t *testing.T) {
	t.Parallel()
	u := newEnv(t).anonymous()
	for range 5 {
		u.do("POST", "/auth/login", gin.H{"email": "a@example.com", "password": "x"}, 400, nil)
	}
	u.do("POST", "/auth/login", gin.H{"email": "a@example.com", "password": "x"}, 429, nil)
}

func TestCatalogSearch(t *testing.T) {
	t.Parallel()
	e := newEnv(t)
	u := e.signUp("a@example.com")
	for query, want := range map[string]string{
		"":                       "0001 0002 0003",
		"q=演算":                   "0002",
		"q=english+0003":         "0003",
		"q=王老師+資料":               "0001",
		"q=%25":                  "",
		"q=0002":                 "0002",
		"open=true":              "0001 0003",
		"day=1&periods=3":        "0001",
		"periods=4":              "0001 0002 0003",
		"day=2":                  "0003",
		"dept=350&kind=required": "0001 0002 0003",
		"kind=elective":          "",
		"credits=2":              "",
		"sort=seats&size=1":      "0001",
		"size=1&page=2":          "0002",
	} {
		if got, _ := u.search(query); got != want {
			t.Errorf("search %q = %q, want %q", query, got, want)
		}
	}
	_, ids := u.search("")
	u.do("GET", fmt.Sprintf("/catalog/courses/%d/syllabus", ids["0001"]), nil, 502, nil)
	u.do("POST", "/catalog/terms/115-1/sync", nil, 409, nil) // just synced
	u.do("POST", "/catalog/terms/90-1/sync", nil, 404, nil)
}

func TestPlan(t *testing.T) {
	t.Parallel()
	e := newEnv(t)
	u := e.signUp("a@example.com")
	_, ids := u.search("")
	var p curriculumView
	u.do("POST", "/curriculums", gin.H{"title": "Plan A"}, 200, &p)
	path := fmt.Sprintf("/curriculums/%d", p.ID)

	u.do("POST", path+"/catalog", gin.H{"catalogId": ids["0001"]}, 200, &p)
	if len(p.Courses) != 1 || p.TotalCredits != 3 || p.Term != "115-1" || p.Courses[0].Meetings[0].Room != "ST020" {
		t.Fatalf("plan after first add: %+v", p)
	}
	u.do("POST", path+"/catalog", gin.H{"catalogId": ids["0001"]}, 409, nil)

	if got, _ := u.search(fmt.Sprintf("fits=%d", p.ID)); got != "0003" {
		t.Errorf("fits = %q, want only 0003", got)
	}
	var clash struct{ Conflicts []struct{ Title string } }
	u.do("POST", path+"/catalog", gin.H{"catalogId": ids["0002"]}, 409, &clash)
	if len(clash.Conflicts) != 1 || clash.Conflicts[0].Title != "資料結構" {
		t.Errorf("clash = %+v", clash)
	}
	u.do("POST", path+"/catalog", gin.H{"catalogId": ids["0002"], "force": true}, 200, &p)
	if len(p.Conflicts) != 1 || p.Conflicts[0].Weekday != 1 || p.Conflicts[0].Period != "4" {
		t.Errorf("conflicts = %+v", p.Conflicts)
	}

	// Reordering, duplicating, and sharing one course between plans.
	u.do("PUT", path+"/courses/order", gin.H{"courseIds": []int64{p.Courses[1].ID, p.Courses[0].ID}}, 200, &p)
	if p.Courses[0].Code != "0002" {
		t.Errorf("reorder failed: %s first", p.Courses[0].Code)
	}
	var dup curriculumView
	u.do("POST", path+"/duplicate", nil, 200, &dup)
	if len(dup.Courses) != 2 || dup.Title != "Plan A (copy)" {
		t.Errorf("duplicate = %+v", dup)
	}

	// Removing keeps the course while another plan uses it, then cleans it up.
	id := p.Courses[0].ID
	u.do("DELETE", fmt.Sprintf("%s/courses/%d", path, id), nil, 200, nil)
	u.do("GET", fmt.Sprintf("/courses/%d", id), nil, 200, nil)
	u.do("DELETE", fmt.Sprintf("/curriculums/%d/courses/%d", dup.ID, id), nil, 200, nil)
	u.do("GET", fmt.Sprintf("/courses/%d", id), nil, 404, nil)

	// A course with a note survives removal.
	keep := p.Courses[1].ID
	u.do("POST", "/notes", gin.H{"title": "n", "courseId": keep}, 200, nil)
	u.do("DELETE", fmt.Sprintf("%s/courses/%d", path, keep), nil, 200, nil)
	u.do("DELETE", fmt.Sprintf("/curriculums/%d/courses/%d", dup.ID, keep), nil, 200, nil)
	u.do("GET", fmt.Sprintf("/courses/%d", keep), nil, 200, nil)
}

func TestLearningPaths(t *testing.T) {
	t.Parallel()
	e := newEnv(t)
	u, other := e.signUp("a@example.com"), e.signUp("b@example.com")
	stage := func(items ...gin.H) []gin.H { return []gin.H{{"id": "s1", "title": "Basics", "items": items}} }
	course := gin.H{"id": "i1", "kind": "course", "title": "資料結構", "credits": 3, "note": "first"}

	var p model.LearningPath
	u.do("POST", "/paths", gin.H{"title": ""}, 400, nil)
	u.do("POST", "/paths", gin.H{"title": "Empty"}, 200, &p)
	if p.Stages == nil {
		t.Error("stages must be a list, not null")
	}
	for _, bad := range []gin.H{
		{"id": "x", "kind": "resource", "title": "x", "url": "javascript:alert(1)"},
		{"id": "x", "kind": "other", "title": "x"},
		{"id": "x", "kind": "course", "title": ""},
	} {
		u.do("POST", "/paths", gin.H{"title": "P", "stages": stage(bad)}, 400, nil)
	}
	u.do("POST", "/paths", gin.H{"title": "P", "goal": "G", "stages": stage(course)}, 200, &p)
	path := fmt.Sprintf("/paths/%d", p.ID)
	// Changing only the title keeps the stages; new stages replace the old ones completely.
	p = model.LearningPath{}
	u.do("PUT", path, gin.H{"title": "P2"}, 200, &p)
	if p.Goal != "G" || len(p.Stages) != 1 || p.Stages[0].Items[0].Note != "first" {
		t.Errorf("after rename: %+v", p)
	}
	p = model.LearningPath{}
	u.do("PUT", path, gin.H{"stages": stage(gin.H{"id": "i2", "kind": "resource", "title": "Book", "url": "https://example.com/a", "done": true})}, 200, &p)
	if i := p.Stages[0].Items; len(i) != 1 || i[0].Note != "" || i[0].Credits != 0 || !i[0].Done {
		t.Errorf("after replacing: %+v", i)
	}
	other.do("PUT", path, gin.H{"title": "hacked"}, 404, nil)
	other.do("DELETE", path, nil, 404, nil)
	var list []model.LearningPath
	other.do("GET", "/paths", nil, 200, &list)
	if len(list) != 0 {
		t.Error("another user's paths are visible")
	}
	u.do("DELETE", path, nil, 204, nil)
}

func TestDepartmentPath(t *testing.T) {
	t.Parallel()
	e := newEnv(t)
	u := e.signUp("a@example.com")
	in := func(code, name, group, kind string) model.CatalogCourse {
		c := item(code, name, "", 10, 0)
		c.ClassGroup, c.Kind = group, kind
		return c
	}
	sync := func(term thu.Term, courses ...model.CatalogCourse) {
		e.src.courses = courses
		if err := e.cat.Sync(context.Background(), term); err != nil {
			t.Fatal(err)
		}
	}
	sync(thu.Term{Year: 115, No: 1},
		in("0010", "C程式設計", "資工系1A", "required"), in("0011", "C程式設計", "資工系 1B", "required"),
		in("0012", "資料結構", "資工系2A", "required"), in("0013", "選修課", "資工系2A", "elective"),
		in("0014", "專題討論", "資工碩1", "required"), in("0015", "Calculus", "資工系1,2", "required"))
	get := func() (out catalog.DepartmentPath, text string) {
		u.do("GET", "/catalog/departments/350/path", nil, 200, &out)
		for _, s := range out.Stages {
			text += fmt.Sprintf("%d-%d:", s.Year, s.TermNo)
			for _, c := range s.Courses {
				text += c.Name + " "
			}
		}
		return
	}
	if p, got := get(); p.Missing != "114-2" || got != "1-1:C程式設計 2-1:資料結構 " {
		t.Errorf("fall only: missing %q, %q", p.Missing, got)
	}
	sync(thu.Term{Year: 114, No: 2}, in("0020", "物件導向", "資工系1A", "required"),
		in("0021", "Object Oriented Programming", "資工系國際組1", "required"))
	if p, got := get(); p.Missing != "" || got != "1-1:C程式設計 1-2:物件導向 2-1:資料結構 " {
		t.Errorf("both terms: missing %q, %q", p.Missing, got)
	}
}

func TestTermDates(t *testing.T) {
	t.Parallel()
	e := newEnv(t)
	u, other := e.signUp("a@example.com"), e.signUp("b@example.com")
	_, ids := u.search("")
	add := func(u *user, plan int64, code string) (p curriculumView) {
		u.do("POST", fmt.Sprintf("/curriculums/%d/catalog", plan), gin.H{"catalogId": ids[code], "force": true}, 200, &p)
		return p
	}
	var p, q curriculumView
	u.do("POST", "/curriculums", gin.H{"title": "P"}, 200, &p)
	other.do("POST", "/curriculums", gin.H{"title": "Q"}, 200, &q)
	add(u, p.ID, "0001")
	p = add(u, p.ID, "0002")
	add(other, q.ID, "0001")
	var own courseView
	u.do("POST", "/courses", gin.H{"title": "Own"}, 200, &own)

	first := fmt.Sprintf("/courses/%d/dates", p.Courses[0].ID)
	other.do("PUT", first, gin.H{"startDate": "2026-09-14", "endDate": "2027-01-15"}, 404, nil)
	u.do("PUT", first, gin.H{"startDate": "2026-09-14", "endDate": "2027-01-15", "wholeTerm": true}, 200, nil)
	second := fmt.Sprintf("/courses/%d/dates", p.Courses[1].ID)
	u.do("PUT", second, gin.H{"startDate": "2026-09-14", "endDate": "2026-12-01"}, 200, nil) // an exception
	p = add(u, p.ID, "0003")                                                                 // added later, takes over the dates of the term, not of the exception
	u.do("PUT", second, gin.H{"startDate": "2026-09-14", "endDate": "2027-01-15"}, 200, nil)
	u.do("GET", fmt.Sprintf("/curriculums/%d", p.ID), nil, 200, &p)
	for _, c := range p.Courses {
		if c.StartDate != "2026-09-14" || c.EndDate != "2027-01-15" {
			t.Errorf("%s: dates %q to %q", c.Code, c.StartDate, c.EndDate)
		}
	}
	u.do("GET", fmt.Sprintf("/courses/%d", own.ID), nil, 200, &own)
	other.do("GET", fmt.Sprintf("/curriculums/%d", q.ID), nil, 200, &q)
	if own.StartDate != "" || q.Courses[0].StartDate != "" {
		t.Error("dates leaked to an own course or to another user")
	}
	// Without wholeTerm only one course changes, and dates can be cleared.
	u.do("PUT", first, gin.H{"startDate": "", "endDate": ""}, 200, nil)
	u.do("GET", fmt.Sprintf("/curriculums/%d", p.ID), nil, 200, &p)
	if p.Courses[0].StartDate != "" || p.Courses[1].StartDate == "" {
		t.Errorf("clearing one course: %q, %q", p.Courses[0].StartDate, p.Courses[1].StartDate)
	}
	// Dates alone do not keep an abandoned catalog course.
	id := p.Courses[1].ID
	u.do("DELETE", fmt.Sprintf("/curriculums/%d/courses/%d", p.ID, id), nil, 200, nil)
	u.do("GET", fmt.Sprintf("/courses/%d", id), nil, 404, nil)
}

func TestResyncUpdatesPlans(t *testing.T) {
	t.Parallel()
	e := newEnv(t)
	u := e.signUp("a@example.com")
	_, ids := u.search("")
	var p curriculumView
	u.do("POST", "/curriculums", gin.H{"title": "P"}, 200, &p)
	path := fmt.Sprintf("/curriculums/%d", p.ID)
	u.do("POST", path+"/catalog", gin.H{"catalogId": ids["0001"]}, 200, nil)
	u.do("POST", path+"/catalog", gin.H{"catalogId": ids["0003"]}, 200, nil)

	// 0001 moves to Friday; 0003 vanishes from the site.
	e.src.courses = []model.CatalogCourse{item("0001", "資料結構", "五/6[ST999]", 50, 11), e.src.courses[1]}
	if err := e.cat.Sync(context.Background(), thu.Term{Year: 115, No: 1}); err != nil {
		t.Fatal(err)
	}
	u.do("GET", path, nil, 200, &p)
	moved, gone := p.Courses[0], p.Courses[1]
	if len(moved.Meetings) != 1 || moved.Meetings[0].Weekday != 5 || moved.Catalog.ID != ids["0001"] || moved.Catalog.Enrolled != 11 {
		t.Errorf("moved course = %+v %+v", moved.Meetings, moved.Catalog)
	}
	if !gone.Catalog.Cancelled || p.TotalCredits != 3 {
		t.Errorf("vanished course should be cancelled and not counted (credits %v)", p.TotalCredits)
	}
	if got, _ := u.search(""); got != "0001 0002" {
		t.Errorf("search after resync = %q", got)
	}
}

func TestOwnership(t *testing.T) {
	t.Parallel()
	e := newEnv(t)
	a, b := e.signUp("a@example.com"), e.signUp("b@example.com")
	var course courseView
	a.do("POST", "/courses", gin.H{"title": "Mine"}, 200, &course)
	var note model.Note
	a.do("POST", "/notes", gin.H{"title": "Secret", "courseId": course.ID}, 200, &note)

	var form bytes.Buffer
	w := multipart.NewWriter(&form)
	_ = w.WriteField("noteId", fmt.Sprint(note.ID))
	f, _ := w.CreateFormFile("file", "課綱.html")
	_, _ = f.Write([]byte("<script>alert(1)</script>"))
	_ = w.Close()
	upload := func(u *user, want int, out any) {
		req, _ := http.NewRequest("POST", e.url+"/files/upload", bytes.NewReader(form.Bytes()))
		req.Header.Set("Content-Type", w.FormDataContentType())
		u.send(req, want, out)
	}
	upload(b, 404, nil)
	var att model.Attachment
	upload(a, 200, &att)

	var plan curriculumView
	b.do("POST", "/curriculums", gin.H{"title": "B"}, 200, &plan)
	for _, r := range [][2]string{
		{"GET", fmt.Sprintf("/courses/%d", course.ID)}, {"DELETE", fmt.Sprintf("/courses/%d", course.ID)},
		{"GET", fmt.Sprintf("/notes/%d", note.ID)}, {"GET", fmt.Sprintf("/files/note/%d", note.ID)},
		{"DELETE", fmt.Sprintf("/files/%d", att.ID)}, {"GET", att.FileURL},
	} {
		b.do(r[0], r[1], nil, 404, nil)
	}
	b.do("POST", fmt.Sprintf("/curriculums/%d/courses/%d", plan.ID, course.ID), nil, 400, nil)
	b.do("POST", "/todos", gin.H{"title": "x", "courseId": course.ID}, 400, nil)
	e.anonymous().do("GET", att.FileURL, nil, 401, nil)

	req, _ := http.NewRequest("GET", e.url+att.FileURL, nil)
	res := a.send(req, 200, nil)
	if d := res.Header.Get("Content-Disposition"); !strings.HasPrefix(d, "attachment") {
		t.Errorf("HTML upload must download, got %q", d)
	}
	a.do("DELETE", fmt.Sprintf("/notes/%d", note.ID), nil, 204, nil)
	if left, _ := os.ReadDir(e.cfg.UploadDir); len(left) != 0 {
		t.Errorf("uploaded file left on disk after deleting its note")
	}
}

func TestCoursesAndTodos(t *testing.T) {
	t.Parallel()
	u := newEnv(t).signUp("a@example.com")
	u.do("POST", "/courses", gin.H{"title": ""}, 400, nil)
	u.do("POST", "/courses", gin.H{"title": "x", "startDate": "2026-13-01"}, 400, nil)
	u.do("POST", "/courses", gin.H{"title": "x", "startDate": "2026-02-01", "endDate": "2026-01-01"}, 400, nil)
	var c courseView
	u.do("POST", "/courses", gin.H{"title": "Go", "category": "CS", "startDate": "2026-01-05", "endDate": ""}, 200, &c)
	path := fmt.Sprintf("/courses/%d", c.ID)

	// A partial update keeps everything it does not mention.
	u.do("PUT", path, gin.H{"endDate": "2026-06-05"}, 200, nil)
	u.do("GET", path, nil, 200, &c)
	if c.Title != "Go" || c.Category != "CS" || c.StartDate != "2026-01-05" || c.EndDate != "2026-06-05" {
		t.Errorf("after partial update: %+v", c.Course)
	}
	u.do("PUT", path+"/dates", gin.H{"startDate": "2026-06-05", "endDate": "2026-06-01"}, 400, nil)
	u.do("PUT", path+"/dates", gin.H{"startDate": "2026-02-01", "endDate": "2026-06-01"}, 200, nil)
	u.do("GET", path, nil, 200, &c)
	if c.StartDate != "2026-02-01" || c.EndDate != "2026-06-01" || c.Title != "Go" {
		t.Errorf("after setting dates: %+v", c.Course)
	}
	u.do("PUT", path+"/meetings", gin.H{"meetings": []gin.H{{"weekday": 8, "period": "1"}}}, 400, nil)
	u.do("PUT", path+"/meetings", gin.H{"meetings": []gin.H{{"weekday": 1, "period": "B", "room": "R"}}}, 200, &c)
	if len(c.Meetings) != 1 {
		t.Errorf("meetings = %+v", c.Meetings)
	}

	var todo model.Todo
	u.do("POST", "/todos", gin.H{"title": "HW", "dueDate": "2026-03-01", "courseId": c.ID}, 200, &todo)
	u.do("GET", fmt.Sprintf("/todos/%d", todo.ID), nil, 200, &todo)
	if todo.DueDate != "2026-03-01" || todo.Priority != "medium" {
		t.Errorf("todo = %+v", todo)
	}
	u.do("PATCH", fmt.Sprintf("/todos/%d/status", todo.ID), gin.H{"status": "nope"}, 400, nil)
	u.do("DELETE", path, nil, 204, nil)
	u.do("GET", fmt.Sprintf("/todos/%d", todo.ID), nil, 200, &todo)
	if todo.CourseID != nil {
		t.Error("todo should outlive its course without the reference")
	}
}

func TestPostgresText(t *testing.T) {
	t.Parallel()
	e := newEnv(t)
	u := e.anonymous()
	reg := gin.H{"email": "Mixed@Example.com", "password": "secret1", "name": "M"}
	u.do("POST", "/auth/register", reg, 200, nil)
	reg["email"] = "mixed@example.com"
	e.anonymous().do("POST", "/auth/register", reg, 400, nil)
	e.anonymous().do("POST", "/auth/login", reg, 200, nil)
	u.do("POST", "/notes", gin.H{"title": "a\x00b"}, 400, nil)
	var page struct{ Total int }
	u.do("GET", "/catalog/courses?term=115-1&q=ENGLISH", nil, 200, &page)
	if page.Total != 3 {
		t.Errorf("search must ignore case, got %d results", page.Total)
	}
}
