package handler

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"golang.org/x/crypto/bcrypt"
	"golang.org/x/time/rate"
	"gorm.io/gorm"

	"github.com/Ans1110/cours-management-platform/backend/internal/model"
)

const (
	accessTTL     = 15 * time.Minute
	refreshTTL    = 7 * 24 * time.Hour
	accessCookie  = "access_token"
	refreshCookie = "refresh_token"
)

type claims struct {
	Type string `json:"typ"`
	jwt.RegisteredClaims
}

func (s *server) sign(uid int64, typ string, ttl time.Duration) (string, error) {
	now := time.Now()
	return jwt.NewWithClaims(jwt.SigningMethodHS256, claims{typ, jwt.RegisteredClaims{
		ID:        rand.Text(),
		Subject:   strconv.FormatInt(uid, 10),
		IssuedAt:  jwt.NewNumericDate(now),
		ExpiresAt: jwt.NewNumericDate(now.Add(ttl)),
	}}).SignedString(s.cfg.JWTSecret)
}

func (s *server) verify(token, typ string) (int64, error) {
	var cl claims
	_, err := jwt.ParseWithClaims(token, &cl, func(*jwt.Token) (any, error) { return s.cfg.JWTSecret, nil },
		jwt.WithValidMethods([]string{"HS256"}), jwt.WithExpirationRequired())
	if err != nil {
		return 0, err
	}
	if cl.Type != typ {
		return 0, errors.New("wrong token type")
	}
	return strconv.ParseInt(cl.Subject, 10, 64)
}

func (s *server) authenticate(c *gin.Context) {
	token, ok := strings.CutPrefix(c.GetHeader("Authorization"), "Bearer ")
	if !ok {
		token, _ = c.Cookie(accessCookie)
	}
	uid, err := s.verify(token, "access")
	if err != nil {
		fail(c, http.StatusUnauthorized, "Not signed in")
		return
	}
	c.Set("userID", uid)
}

// startSession issues both tokens and stores them in httpOnly cookies.
func (s *server) startSession(c *gin.Context, uid int64) error {
	access, err := s.sign(uid, "access", accessTTL)
	if err != nil {
		return err
	}
	refresh, err := s.sign(uid, "refresh", refreshTTL)
	if err != nil {
		return err
	}
	db := s.db.WithContext(c.Request.Context())
	if err := db.Where("user_id = ? AND (revoked = TRUE OR expires_at < ?)", uid, time.Now()).
		Delete(&model.RefreshToken{}).Error; err != nil {
		return err
	}
	if err := db.Create(&model.RefreshToken{
		UserID: uid, Token: hashToken(refresh), ExpiresAt: time.Now().Add(refreshTTL),
	}).Error; err != nil {
		return err
	}
	s.setCookie(c, accessCookie, access, int(accessTTL.Seconds()))
	s.setCookie(c, refreshCookie, refresh, int(refreshTTL.Seconds()))
	return nil
}

func (s *server) setCookie(c *gin.Context, name, value string, maxAge int) {
	// Browsers reject SameSite=None without Secure, so None is only used over HTTPS.
	sameSite := http.SameSiteLaxMode
	if s.cfg.CookieSecure {
		sameSite = http.SameSiteNoneMode
	}
	http.SetCookie(c.Writer, &http.Cookie{
		Name: name, Value: value, Path: "/", Domain: s.cfg.CookieDomain, MaxAge: maxAge,
		HttpOnly: true, Secure: s.cfg.CookieSecure, SameSite: sameSite,
	})
}

func hashToken(t string) string {
	h := sha256.Sum256([]byte(t))
	return hex.EncodeToString(h[:])
}

func (s *server) sendSession(c *gin.Context, u *model.User) {
	if err := s.startSession(c, u.ID); err != nil {
		internal(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"tokenType": "Bearer", "expiresIn": accessTTL.Milliseconds(), "user": u})
}

func (s *server) register(c *gin.Context) {
	var in struct {
		Email    string `json:"email" binding:"required,email,max=255"`
		Password string `json:"password" binding:"required,min=6,max=72"`
		Name     string `json:"name" binding:"required,max=100"`
	}
	if !bind(c, &in) {
		return
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(in.Password), bcrypt.DefaultCost)
	if err != nil {
		fail(c, http.StatusBadRequest, "Password is too long")
		return
	}
	pw := string(hash)
	u := model.User{Email: strings.ToLower(in.Email), Password: &pw, Name: in.Name, Provider: "local"}
	if err := s.db.WithContext(c.Request.Context()).Create(&u).Error; err != nil {
		if errors.Is(err, gorm.ErrDuplicatedKey) {
			fail(c, http.StatusBadRequest, "Email already registered")
			return
		}
		internal(c, err)
		return
	}
	s.sendSession(c, &u)
}

// Compared against when the account does not exist, so timing does not reveal registered emails.
var dummyHash, _ = bcrypt.GenerateFromPassword([]byte("no such user"), bcrypt.DefaultCost)

func (s *server) login(c *gin.Context) {
	var in struct {
		Email    string `json:"email" binding:"required,email"`
		Password string `json:"password" binding:"required"`
	}
	if !bind(c, &in) {
		return
	}
	var u model.User
	err := s.db.WithContext(c.Request.Context()).Where("email = ?", strings.ToLower(in.Email)).First(&u).Error
	if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		internal(c, err)
		return
	}
	hash := dummyHash
	if u.Password != nil {
		hash = []byte(*u.Password)
	}
	if bcrypt.CompareHashAndPassword(hash, []byte(in.Password)) != nil || u.Password == nil {
		fail(c, http.StatusBadRequest, "Invalid email or password")
		return
	}
	s.sendSession(c, &u)
}

func (s *server) refresh(c *gin.Context) {
	token, _ := c.Cookie(refreshCookie)
	uid, err := s.verify(token, "refresh")
	if err != nil {
		fail(c, http.StatusUnauthorized, "Not signed in")
		return
	}
	// Rotation: each refresh token works once. The conditional update makes that race-free.
	res := s.db.WithContext(c.Request.Context()).Model(&model.RefreshToken{}).
		Where("token = ? AND user_id = ? AND revoked = FALSE", hashToken(token), uid).Update("revoked", true)
	if res.Error != nil {
		internal(c, res.Error)
		return
	}
	var u model.User
	if res.RowsAffected == 0 || s.db.WithContext(c.Request.Context()).First(&u, uid).Error != nil {
		fail(c, http.StatusUnauthorized, "Not signed in")
		return
	}
	s.sendSession(c, &u)
}

func (s *server) me(c *gin.Context) {
	var u model.User
	if err := s.db.WithContext(c.Request.Context()).First(&u, userID(c)).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			fail(c, http.StatusUnauthorized, "Not signed in")
			return
		}
		internal(c, err)
		return
	}
	c.JSON(http.StatusOK, u)
}

func (s *server) logout(c *gin.Context) {
	if err := s.db.WithContext(c.Request.Context()).Where("user_id = ?", userID(c)).Delete(&model.RefreshToken{}).Error; err != nil {
		internal(c, err)
		return
	}
	s.setCookie(c, accessCookie, "", -1)
	s.setCookie(c, refreshCookie, "", -1)
	c.JSON(http.StatusOK, gin.H{"message": "Logged out successfully"})
}

// rateLimit allows perMinute requests per client IP.
func rateLimit(perMinute int) gin.HandlerFunc {
	type entry struct {
		lim  *rate.Limiter
		seen time.Time
	}
	var mu sync.Mutex
	clients := map[string]*entry{}
	swept := time.Now()
	return func(c *gin.Context) {
		now := time.Now()
		mu.Lock()
		if now.Sub(swept) > 5*time.Minute {
			for k, e := range clients {
				if now.Sub(e.seen) > 5*time.Minute {
					delete(clients, k)
				}
			}
			swept = now
		}
		e := clients[c.ClientIP()]
		if e == nil {
			e = &entry{lim: rate.NewLimiter(rate.Every(time.Minute/time.Duration(perMinute)), perMinute)}
			clients[c.ClientIP()] = e
		}
		e.seen = now
		ok := e.lim.Allow()
		mu.Unlock()
		if !ok {
			fail(c, http.StatusTooManyRequests, "Too many requests. Please try again later.")
		}
	}
}
