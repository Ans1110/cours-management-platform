package thu

import (
	"regexp"
	"strconv"
	"strings"

	"golang.org/x/net/html"
)

type GradeItem struct {
	Name    string `json:"name"`
	Percent int    `json:"percent"`
	Note    string `json:"note"`
}

type Section struct {
	Title string `json:"title"`
	Body  string `json:"body"`
}

// SeatPoint is one day of the registration history.
type SeatPoint struct {
	Date       string `json:"date"`
	Enrolled   int    `json:"enrolled"`
	Waitlisted int    `json:"waitlisted"`
}

type Syllabus struct {
	Grading  []GradeItem `json:"grading"`
	Sections []Section   `json:"sections"`
	History  []SeatPoint `json:"history"`
}

var reSeat = regexp.MustCompile(`\['(\d{1,2}/\d{1,2})',\s*(\d+),\s*-?\d+,\s*(\d+)\]`)

// ParseSyllabus reads a course page (/view/{year}/{term}/{code}).
func ParseSyllabus(page string) (*Syllabus, error) {
	doc, err := html.Parse(strings.NewReader(page))
	if err != nil {
		return nil, err
	}
	s := &Syllabus{Grading: []GradeItem{}, Sections: []Section{}, History: []SeatPoint{}}
	for _, item := range findClass(doc, "accordion-item") {
		titles, bodies := findClass(item, "accordion-button"), findClass(item, "accordion-body")
		if len(titles) == 0 || len(bodies) == 0 {
			continue
		}
		title, body := nodeText(titles[0]), nodeText(bodies[0])
		if title != "評分方式" {
			if body != "" {
				s.Sections = append(s.Sections, Section{title, body})
			}
			continue
		}
		for _, tr := range find(bodies[0], func(n *html.Node) bool { return n.Data == "tr" }) {
			td := find(tr, func(n *html.Node) bool { return n.Data == "td" })
			if len(td) < 2 {
				continue
			}
			g := GradeItem{Name: nodeText(td[0])}
			g.Percent, _ = strconv.Atoi(strings.TrimSuffix(nodeText(td[1]), "%"))
			if len(td) > 2 {
				g.Note = nodeText(td[2])
			}
			if g.Name != "" {
				s.Grading = append(s.Grading, g)
			}
		}
	}
	for _, m := range reSeat.FindAllStringSubmatch(page, -1) {
		e, _ := strconv.Atoi(m[2])
		w, _ := strconv.Atoi(m[3])
		s.History = append(s.History, SeatPoint{m[1], e, w})
	}
	return s, nil
}

func find(n *html.Node, match func(*html.Node) bool) []*html.Node {
	var out []*html.Node
	for c := range n.Descendants() {
		if c.Type == html.ElementNode && match(c) {
			out = append(out, c)
		}
	}
	return out
}

func findClass(n *html.Node, class string) []*html.Node {
	return find(n, func(n *html.Node) bool {
		for _, a := range n.Attr {
			if a.Key == "class" {
				for _, c := range strings.Fields(a.Val) {
					if c == class {
						return true
					}
				}
			}
		}
		return false
	})
}

// nodeText returns the text of a node, keeping <br> and paragraph breaks.
func nodeText(n *html.Node) string {
	var b strings.Builder
	for c := range n.Descendants() {
		switch {
		case c.Type == html.TextNode:
			b.WriteString(reSpace.ReplaceAllString(c.Data, " "))
		case c.Type == html.ElementNode && (c.Data == "br" || c.Data == "p" || c.Data == "li"):
			b.WriteString("\n")
		}
	}
	lines := strings.Split(b.String(), "\n")
	for i := range lines {
		lines[i] = strings.TrimSpace(lines[i])
	}
	return strings.TrimSpace(strings.Join(lines, "\n"))
}
