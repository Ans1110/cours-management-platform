package handler

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"golang.org/x/oauth2"
	"golang.org/x/oauth2/github"
	"golang.org/x/oauth2/google"
	"gorm.io/gorm"

	"github.com/Ans1110/cours-management-platform/backend/internal/config"
	"github.com/Ans1110/cours-management-platform/backend/internal/model"
)

const stateCookie = "oauth_state"

type profile struct{ ID, Email, Name, Avatar string }

func (s *server) oauthConfig(c *gin.Context) (*oauth2.Config, bool) {
	var cl config.OAuthClient
	o := &oauth2.Config{}
	switch c.Param("provider") {
	case "google":
		cl, o.Endpoint, o.Scopes = s.cfg.Google, google.Endpoint, []string{"openid", "profile", "email"}
	case "github":
		cl, o.Endpoint, o.Scopes = s.cfg.GitHub, github.Endpoint, []string{"user:email", "read:user"}
	}
	if cl.ID == "" {
		return nil, false
	}
	o.ClientID, o.ClientSecret = cl.ID, cl.Secret
	base := s.cfg.BackendURL
	if base == "" {
		scheme := "http"
		if c.Request.TLS != nil || c.GetHeader("X-Forwarded-Proto") == "https" {
			scheme = "https"
		}
		base = scheme + "://" + c.Request.Host
	}
	// Same path Spring Security used, so the URLs registered with the providers keep working.
	o.RedirectURL = base + "/api/v1/login/oauth2/code/" + c.Param("provider")
	return o, true
}

func (s *server) oauthStart(c *gin.Context) {
	o, ok := s.oauthConfig(c)
	if !ok {
		s.oauthError(c, "This sign-in provider is not configured", nil)
		return
	}
	state := rand.Text()
	s.setCookie(c, stateCookie, state, 600)
	c.Redirect(http.StatusFound, o.AuthCodeURL(state))
}

func (s *server) oauthCallback(c *gin.Context) {
	want, _ := c.Cookie(stateCookie)
	s.setCookie(c, stateCookie, "", -1)
	if want == "" || subtle.ConstantTimeCompare([]byte(want), []byte(c.Query("state"))) != 1 {
		s.oauthError(c, "Sign-in expired, please try again", nil)
		return
	}
	o, ok := s.oauthConfig(c)
	if !ok || c.Query("code") == "" {
		s.oauthError(c, "Sign-in was cancelled", nil)
		return
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 15*time.Second)
	defer cancel()
	tok, err := o.Exchange(ctx, c.Query("code"))
	if err != nil {
		s.oauthError(c, "Sign-in failed, please try again", err)
		return
	}
	provider := c.Param("provider")
	p, err := fetchProfile(o.Client(ctx, tok), provider)
	if err != nil {
		s.oauthError(c, "Could not read a verified email from "+provider, err)
		return
	}
	u, err := s.oauthUser(c.Request.Context(), provider, p)
	if err == nil {
		err = s.startSession(c, u.ID)
	}
	if err != nil {
		s.oauthError(c, "Sign-in failed, please try again", err)
		return
	}
	c.Redirect(http.StatusFound, s.cfg.FrontendOrigins[0]+"/oauth/callback")
}

func (s *server) oauthError(c *gin.Context, msg string, err error) {
	if err != nil {
		slog.Warn("oauth sign-in failed", "provider", c.Param("provider"), "err", err)
	}
	c.Redirect(http.StatusFound, s.cfg.FrontendOrigins[0]+"/login?error="+url.QueryEscape(msg))
}

func (s *server) oauthUser(ctx context.Context, provider string, p profile) (*model.User, error) {
	db := s.db.WithContext(ctx)
	p.Email = strings.ToLower(p.Email)
	var u model.User
	err := db.Where("email = ?", p.Email).First(&u).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		if p.Name == "" {
			p.Name, _, _ = strings.Cut(p.Email, "@")
		}
		u = model.User{Email: p.Email, Name: p.Name, AvatarURL: p.Avatar, Provider: provider, ProviderID: p.ID}
		return &u, db.Create(&u).Error
	}
	if err == nil && u.AvatarURL == "" && p.Avatar != "" {
		err = db.Model(&u).Update("avatar_url", p.Avatar).Error
	}
	return &u, err
}

// fetchProfile only accepts verified emails, because accounts are matched by email.
func fetchProfile(cl *http.Client, provider string) (profile, error) {
	if provider == "google" {
		var g struct {
			Sub, Email, Name, Picture string
			Verified                  bool `json:"email_verified"`
		}
		if err := getJSON(cl, "https://openidconnect.googleapis.com/v1/userinfo", &g); err != nil {
			return profile{}, err
		}
		if g.Email == "" || !g.Verified {
			return profile{}, errors.New("no verified email")
		}
		return profile{g.Sub, g.Email, g.Name, g.Picture}, nil
	}
	var g struct {
		ID          int64
		Login, Name string
		Avatar      string `json:"avatar_url"`
	}
	if err := getJSON(cl, "https://api.github.com/user", &g); err != nil {
		return profile{}, err
	}
	var emails []struct {
		Email             string
		Primary, Verified bool
	}
	if err := getJSON(cl, "https://api.github.com/user/emails", &emails); err != nil {
		return profile{}, err
	}
	if g.Name == "" {
		g.Name = g.Login
	}
	for _, e := range emails {
		if e.Primary && e.Verified {
			return profile{fmt.Sprint(g.ID), e.Email, g.Name, g.Avatar}, nil
		}
	}
	return profile{}, errors.New("no verified primary email")
}

func getJSON(cl *http.Client, u string, dst any) error {
	res, err := cl.Get(u)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("GET %s: %s", u, res.Status)
	}
	return json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(dst)
}
