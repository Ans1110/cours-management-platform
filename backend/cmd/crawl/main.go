// Command crawl imports Tunghai course data into the database.
//
//	go run ./cmd/crawl            # current term
//	go run ./cmd/crawl 114-2 114-1
package main

import (
	"context"
	"fmt"
	"os"
	"os/signal"

	"github.com/Ans1110/cours-management-platform/backend/internal/catalog"
	"github.com/Ans1110/cours-management-platform/backend/internal/config"
	"github.com/Ans1110/cours-management-platform/backend/internal/db"
	"github.com/Ans1110/cours-management-platform/backend/internal/thu"
)

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "crawl:", err)
		os.Exit(1)
	}
}

func run() error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	g, err := db.Open(cfg.DSN)
	if err != nil {
		return err
	}
	if err := db.Migrate(g); err != nil {
		return err
	}
	client := thu.NewClient()
	var terms []thu.Term
	for _, a := range os.Args[1:] {
		t, err := thu.ParseTerm(a)
		if err != nil {
			return err
		}
		terms = append(terms, t)
	}
	if len(terms) == 0 {
		t, err := client.CurrentTerm(ctx)
		if err != nil {
			return err
		}
		terms = append(terms, t)
	}
	svc := catalog.New(g, client)
	for _, t := range terms {
		if err := svc.Sync(ctx, t); err != nil {
			return fmt.Errorf("term %s: %w", t, err)
		}
	}
	return nil
}
