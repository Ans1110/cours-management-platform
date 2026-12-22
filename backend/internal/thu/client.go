package thu

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"time"

	"github.com/Ans1110/cours-management-platform/backend/internal/model"
)

const (
	pageSize     = 200
	requestPause = 500 * time.Millisecond // be gentle with the university's server
	maxBody      = 8 << 20
)

// Term is an academic term, e.g. year 115 (ROC calendar), number 1.
type Term struct{ Year, No int }

var reTerm = regexp.MustCompile(`^(\d{2,3})-([1-4])$`)

func ParseTerm(s string) (Term, error) {
	m := reTerm.FindStringSubmatch(s)
	if m == nil {
		return Term{}, fmt.Errorf("invalid term %q, expected e.g. 115-1", s)
	}
	y, _ := strconv.Atoi(m[1])
	n, _ := strconv.Atoi(m[2])
	return Term{y, n}, nil
}

func (t Term) String() string { return fmt.Sprintf("%d-%d", t.Year, t.No) }

// Previous returns the regular (non-summer) term before t.
func (t Term) Previous() Term {
	if t.No >= 2 {
		return Term{t.Year, t.No - 1}
	}
	return Term{t.Year - 1, 2}
}

type Client struct {
	Base string
	HTTP *http.Client
}

func NewClient() *Client {
	return &Client{Base: "https://course.thu.edu.tw", HTTP: &http.Client{Timeout: 30 * time.Second}}
}

func (c *Client) get(ctx context.Context, path string) ([]byte, error) {
	var last error
	for attempt := range 3 {
		if attempt > 0 {
			if err := sleep(ctx, time.Duration(attempt)*2*time.Second); err != nil {
				return nil, err
			}
		}
		body, retry, err := c.once(ctx, path)
		if err == nil {
			return body, nil
		}
		last = err
		if !retry {
			break
		}
	}
	return nil, last
}

func (c *Client) once(ctx context.Context, path string) (body []byte, retry bool, err error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.Base+path, nil)
	if err != nil {
		return nil, false, err
	}
	req.Header.Set("User-Agent", "course-management-importer/1.0")
	res, err := c.HTTP.Do(req)
	if err != nil {
		return nil, ctx.Err() == nil, err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil, res.StatusCode >= 500 || res.StatusCode == 429, fmt.Errorf("GET %s: %s", path, res.Status)
	}
	body, err = io.ReadAll(io.LimitReader(res.Body, maxBody))
	return body, true, err
}

var (
	reYearInput = regexp.MustCompile(`name="year" value="(\d+)"`)
	reTermInput = regexp.MustCompile(`name="term" value="(\d)"`)
)

// CurrentTerm asks the site which term it currently shows by default.
func (c *Client) CurrentTerm(ctx context.Context) (Term, error) {
	b, err := c.get(ctx, "/")
	if err != nil {
		return Term{}, err
	}
	return ParseTerm(group(reYearInput, string(b), 1) + "-" + group(reTermInput, string(b), 1))
}

// Courses downloads every course of a term. It fails rather than return a partial list.
func (c *Client) Courses(ctx context.Context, t Term) ([]model.CatalogCourse, error) {
	var out []model.CatalogCourse
	seen := map[string]bool{}
	for start := 0; ; start += pageSize {
		q := url.Values{
			"year": {strconv.Itoa(t.Year)}, "term": {strconv.Itoa(t.No)},
			"draw": {"1"}, "start": {strconv.Itoa(start)}, "length": {strconv.Itoa(pageSize)},
		}
		b, err := c.get(ctx, "/api/course-list?"+q.Encode())
		if err != nil {
			return nil, err
		}
		var page struct {
			Total int        `json:"recordsTotal"`
			Data  [][]string `json:"data"`
		}
		if err := json.Unmarshal(b, &page); err != nil {
			return nil, fmt.Errorf("decode course list at %d: %w", start, err)
		}
		for i, r := range page.Data {
			course, err := parseRow(r, t)
			if err != nil {
				return nil, fmt.Errorf("course list row %d: %w", start+i, err)
			}
			if !seen[course.Code] {
				seen[course.Code] = true
				out = append(out, course)
			}
		}
		if start+len(page.Data) >= page.Total {
			return out, nil
		}
		if len(page.Data) == 0 {
			return nil, fmt.Errorf("course list ended early: got %d of %d", start, page.Total)
		}
		if err := sleep(ctx, requestPause); err != nil {
			return nil, err
		}
	}
}

func (c *Client) Syllabus(ctx context.Context, t Term, code string) (*Syllabus, error) {
	b, err := c.get(ctx, fmt.Sprintf("/view/%d/%d/%s", t.Year, t.No, url.PathEscape(code)))
	if err != nil {
		return nil, err
	}
	return ParseSyllabus(string(b))
}

func sleep(ctx context.Context, d time.Duration) error {
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-time.After(d):
		return nil
	}
}
