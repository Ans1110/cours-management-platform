package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/Ans1110/cours-management-platform/backend/internal/catalog"
	"github.com/Ans1110/cours-management-platform/backend/internal/config"
	"github.com/Ans1110/cours-management-platform/backend/internal/db"
	"github.com/Ans1110/cours-management-platform/backend/internal/handler"
	"github.com/Ans1110/cours-management-platform/backend/internal/thu"
)

func main() {
	if err := run(); err != nil {
		slog.Error("server stopped", "err", err)
		os.Exit(1)
	}
}

func run() error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	cfg, err := config.Load()
	if err != nil {
		return err
	}
	if err := cfg.RequireServer(); err != nil {
		return err
	}
	g, err := db.Open(cfg.DSN)
	if err != nil {
		return err
	}
	if err := db.Migrate(g); err != nil {
		return err
	}
	if err := os.MkdirAll(cfg.UploadDir, 0o755); err != nil {
		return err
	}
	cat := catalog.New(g, thu.NewClient())
	if cfg.CatalogAutoSync {
		go cat.AutoSync(ctx)
	}

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           handler.New(cfg, g, cat),
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       2 * time.Minute,
	}
	go func() {
		<-ctx.Done()
		c, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_ = srv.Shutdown(c)
	}()
	slog.Info("listening", "addr", srv.Addr)
	if err := srv.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}
