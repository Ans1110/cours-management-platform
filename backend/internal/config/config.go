// Package config loads runtime settings from the environment.
package config

import (
	"errors"
	"fmt"
	"os"
	"strings"

	"github.com/joho/godotenv"
)

type OAuthClient struct{ ID, Secret string }

type Config struct {
	Port            string
	DSN             string
	JWTSecret       []byte
	Google, GitHub  OAuthClient
	FrontendOrigins []string
	BackendURL      string
	CookieSecure    bool
	CookieDomain    string
	UploadDir       string
	CatalogAutoSync bool
}

// Load reads .env (if present) and the environment. Real environment variables win.
func Load() (*Config, error) {
	_ = godotenv.Load()

	c := &Config{
		Port:            env("PORT", "8080"),
		DSN:             os.Getenv("DATABASE_URL"),
		JWTSecret:       []byte(os.Getenv("JWT_SECRET")),
		Google:          OAuthClient{os.Getenv("GOOGLE_CLIENT_ID"), os.Getenv("GOOGLE_CLIENT_SECRET")},
		GitHub:          OAuthClient{os.Getenv("GITHUB_CLIENT_ID"), os.Getenv("GITHUB_CLIENT_SECRET")},
		BackendURL:      strings.TrimRight(os.Getenv("BACKEND_URL"), "/"),
		CookieSecure:    env("COOKIE_SECURE", "false") == "true",
		CookieDomain:    os.Getenv("COOKIE_DOMAIN"),
		UploadDir:       env("UPLOAD_DIR", "uploads"),
		CatalogAutoSync: env("CATALOG_AUTO_SYNC", "true") == "true",
	}
	for _, o := range strings.Split(env("FRONTEND_URL", "http://localhost:5173"), ",") {
		if o = strings.TrimRight(strings.TrimSpace(o), "/"); o != "" {
			c.FrontendOrigins = append(c.FrontendOrigins, o)
		}
	}
	if c.DSN == "" {
		return nil, errors.New("DATABASE_URL is not set, e.g. postgres://localhost:5432/course_management")
	}
	if len(c.FrontendOrigins) == 0 {
		return nil, errors.New("FRONTEND_URL must contain at least one origin")
	}
	return c, nil
}

// RequireServer checks settings only the HTTP server needs.
func (c *Config) RequireServer() error {
	if len(c.JWTSecret) < 32 {
		return fmt.Errorf("JWT_SECRET must be at least 32 characters (got %d)", len(c.JWTSecret))
	}
	return nil
}

func env(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
