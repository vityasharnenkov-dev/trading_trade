package main

import (
	"archive/zip"
	"bytes"
	"crypto/aes"
	"crypto/cipher"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base32"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"

	"golang.org/x/crypto/argon2"
)

// Акаунти. Сервера немає: дані кожного лежать на його комп'ютері, зашифровані AES-256-GCM.
// Ключ даних випадковий; він зашифрований ключем, виведеним із пароля (Argon2id), і окремо — кодом відновлення.
// Доступ видає адміністратор: код доступу підписано його приватним ключем Ed25519, а програма знає лише відкритий.

const adminPublic = "WFNonMcb+Cv5KW5/mPB+iNruThEIktsoJO35Wygu4lw="

type Licence struct {
	ID    string `json:"id"`
	Login string `json:"u"`
	Role  string `json:"r"`           // user або admin
	Exp   int64  `json:"e"`           // до якого часу діє, 0 — безстроково
	Req   string `json:"q,omitempty"` // номер заявки, на яку видано
	Pass  string `json:"p,omitempty"` // перевірка пароля, який призначив адміністратор
	Made  int64  `json:"m"`
}

type wrapped struct {
	Salt []byte `json:"salt"`
	Box  []byte `json:"box"`
}

type accountFile struct {
	ID    string  `json:"id"`
	Login string  `json:"login"`
	Pass  wrapped `json:"pass"`
	Rec   wrapped `json:"rec"`
	Code  string  `json:"code"` // код доступу
}

type session struct {
	acc accountFile
	lic Licence
	key []byte
	mu  *sync.Mutex
}

type Accounts struct {
	dir  string
	pub  ed25519.PublicKey
	mu   sync.Mutex
	in   map[string]*session // мітка входу → відкритий акаунт
	bad  map[string]int      // невдалі спроби
	next map[string]time.Time
	rev  map[string]int64
	lock map[string]*sync.Mutex // запис документів акаунта — по черзі
}

func NewAccounts(dir string) *Accounts {
	k := env("TT_ADMIN_PUBLIC", adminPublic)
	pub, _ := base64.StdEncoding.DecodeString(k)
	if len(pub) != ed25519.PublicKeySize {
		pub = make([]byte, ed25519.PublicKeySize)
	}
	return &Accounts{dir: filepath.Join(dir, "accounts"), pub: pub, in: map[string]*session{}, bad: map[string]int{}, next: map[string]time.Time{}, rev: map[string]int64{}, lock: map[string]*sync.Mutex{}}
}

func random(n int) []byte {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		panic(err)
	}
	return b
}

func seal(key, plain []byte, name string) []byte {
	c, err := aes.NewCipher(key)
	if err != nil {
		panic(err)
	}
	g, err := cipher.NewGCM(c)
	if err != nil {
		panic(err)
	}
	n := random(g.NonceSize())
	return g.Seal(n, n, plain, []byte(name))
}

var errSeal = errors.New("дані пошкоджено або ключ не той")

func unseal(key, box []byte, name string) ([]byte, error) {
	c, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	g, err := cipher.NewGCM(c)
	if err != nil {
		return nil, err
	}
	if len(box) < g.NonceSize() {
		return nil, errSeal
	}
	p, err := g.Open(nil, box[:g.NonceSize()], box[g.NonceSize():], []byte(name))
	if err != nil {
		return nil, errSeal
	}
	return p, nil
}

func derive(secret string, salt []byte) []byte {
	return argon2.IDKey([]byte(secret), salt, 3, 64<<10, 4, 32)
}
func wrap(secret string, key []byte) wrapped {
	s := random(16)
	return wrapped{s, seal(derive(secret, s), key, "key")}
}
func (w wrapped) open(secret string) ([]byte, error) {
	return unseal(derive(secret, w.Salt), w.Box, "key")
}

var b32 = base32.NewEncoding("ABCDEFGHJKLMNPQRSTUVWXYZ23456789").WithPadding(base32.NoPadding)

// readable: код групами по 5 знаків, без схожих літер.
func readable(b []byte) string {
	s := b32.EncodeToString(b)
	var p []string
	for ; len(s) > 5; s = s[5:] {
		p = append(p, s[:5])
	}
	return strings.Join(append(p, s), "-")
}
func plainCode(s string) string {
	return strings.Map(func(r rune) rune {
		if r >= 'a' && r <= 'z' {
			return r - 32
		}
		if r >= 'A' && r <= 'Z' || r >= '0' && r <= '9' {
			return r
		}
		return -1
	}, s)
}

var loginRe = regexp.MustCompile(`^[\p{L}\p{N}._-]{3,32}$`)

func checkNew(login, pass string) error {
	if !loginRe.MatchString(login) {
		return errors.New("логін: від 3 до 32 літер, цифр, крапок або дефісів")
	}
	if len([]rune(pass)) < 8 {
		return errors.New("пароль має бути не коротший за 8 знаків")
	}
	return nil
}

// ── коди доступу
func passCheck(pass string) string {
	s := random(12)
	return base64.RawURLEncoding.EncodeToString(append(s, argon2.IDKey([]byte(pass), s, 3, 64<<10, 4, 16)...))
}
func passMatches(check, pass string) bool {
	b, err := base64.RawURLEncoding.DecodeString(check)
	return err == nil && len(b) == 28 && subtle.ConstantTimeCompare(b[12:], argon2.IDKey([]byte(pass), b[:12], 3, 64<<10, 4, 16)) == 1
}
func sign(l Licence, key ed25519.PrivateKey) string {
	j, _ := json.Marshal(l)
	return "TT1." + base64.RawURLEncoding.EncodeToString(j) + "." + base64.RawURLEncoding.EncodeToString(ed25519.Sign(key, append([]byte("training-trade licence:"), j...)))
}
func (a *Accounts) verify(code string) (Licence, error) {
	var l Licence
	p := strings.Split(strings.Join(strings.Fields(code), ""), ".")
	if len(p) != 3 || p[0] != "TT1" {
		return l, errors.New("це не код доступу")
	}
	j, e1 := base64.RawURLEncoding.DecodeString(p[1])
	s, e2 := base64.RawURLEncoding.DecodeString(p[2])
	if e1 != nil || e2 != nil || !ed25519.Verify(a.pub, append([]byte("training-trade licence:"), j...), s) || json.Unmarshal(j, &l) != nil {
		return l, errors.New("код доступу неправильний або скопійований не повністю")
	}
	return l, nil
}

var errExpired = errors.New("термін доступу закінчився. Попросіть в адміністратора новий код")

func (l Licence) alive() error {
	if l.Exp != 0 && time.Now().Unix() > l.Exp {
		return errExpired
	}
	return nil
}

// ── файли
func (a *Accounts) list() []accountFile {
	var out []accountFile
	fs, _ := filepath.Glob(filepath.Join(a.dir, "*", "account.json"))
	sort.Strings(fs)
	for _, p := range fs {
		var f accountFile
		if b, err := os.ReadFile(p); err == nil && json.Unmarshal(b, &f) == nil && f.ID == filepath.Base(filepath.Dir(p)) {
			out = append(out, f)
		}
	}
	return out
}
func (a *Accounts) find(login string) (accountFile, bool) {
	for _, f := range a.list() {
		if strings.EqualFold(f.Login, strings.TrimSpace(login)) {
			return f, true
		}
	}
	return accountFile{}, false
}
func (a *Accounts) store(f accountFile) error {
	b, _ := json.MarshalIndent(f, "", " ")
	return writePrivate(filepath.Join(a.dir, f.ID, "account.json"), b)
}
func writePrivate(p string, b []byte) error {
	if err := os.MkdirAll(filepath.Dir(p), 0o700); err != nil {
		return err
	}
	if err := os.WriteFile(p+".tmp", b, 0o600); err != nil {
		return err
	}
	return os.Rename(p+".tmp", p)
}

func (a *Accounts) create(l Licence, code, pass string) (*session, string, error) {
	f := accountFile{ID: hex.EncodeToString(random(8)), Login: l.Login, Code: code}
	key, rec := random(32), random(20)
	f.Pass, f.Rec = wrap(pass, key), wrap(plainCode(readable(rec)), key)
	if err := a.store(f); err != nil {
		return nil, "", err
	}
	return a.open(f, l, key), readable(rec), nil
}
func (a *Accounts) open(f accountFile, l Licence, key []byte) *session {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.lock[f.ID] == nil {
		a.lock[f.ID] = &sync.Mutex{}
	}
	return &session{f, l, key, a.lock[f.ID]}
}

// throttle: після п'яти помилок кожна наступна спроба чекає довше.
func (a *Accounts) throttle(who string) error {
	a.mu.Lock()
	defer a.mu.Unlock()
	if w := time.Until(a.next[who]); w > 0 {
		return errors.New("забагато спроб. Зачекайте " + w.Round(time.Second).String())
	}
	return nil
}
func (a *Accounts) attempt(who string, ok bool) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if ok {
		delete(a.bad, who)
		delete(a.next, who)
		return
	}
	a.bad[who]++
	if n := a.bad[who] - 5; n >= 0 {
		a.next[who] = time.Now().Add(min(15*time.Minute, 10*time.Second<<min(n, 7)))
	}
}

func (a *Accounts) login(login, pass string) (*session, error) {
	who := strings.ToLower(strings.TrimSpace(login))
	if err := a.throttle(who); err != nil {
		return nil, err
	}
	f, ok := a.find(login)
	if !ok {
		derive(pass, make([]byte, 16)) // однаковий час для наявного й відсутнього логіна
		a.attempt(who, false)
		return nil, errors.New("неправильний логін або пароль")
	}
	key, err := f.Pass.open(pass)
	a.attempt(who, err == nil)
	if err != nil {
		return nil, errors.New("неправильний логін або пароль")
	}
	l, err := a.verify(f.Code)
	if err != nil {
		return nil, err
	}
	if !strings.EqualFold(l.Login, f.Login) {
		return nil, errors.New("код доступу виданий на інший логін")
	}
	if err := l.alive(); err != nil {
		return nil, err
	}
	return a.open(f, l, key), nil
}

type request struct {
	ID    string `json:"q"`
	Login string `json:"u"`
	Made  int64  `json:"m"`
}

func (a *Accounts) requests() []request {
	r := []request{}
	b, _ := os.ReadFile(filepath.Join(a.dir, "requests.json"))
	_ = json.Unmarshal(b, &r)
	return r
}
func (r request) code() string {
	j, _ := json.Marshal(r)
	return "TTR." + base64.RawURLEncoding.EncodeToString(j)
}
func parseRequest(s string) (r request, err error) {
	s, ok := strings.CutPrefix(strings.Join(strings.Fields(s), ""), "TTR.")
	b, e := base64.RawURLEncoding.DecodeString(s)
	if !ok || e != nil || json.Unmarshal(b, &r) != nil || r.ID == "" || !loginRe.MatchString(r.Login) {
		return r, errors.New("це не заявка: вона починається з TTR")
	}
	return r, nil
}

// activate: код доступу + логін + пароль. Новий акаунт створюється, наявному поновлюється доступ.
func (a *Accounts) activate(login, pass, code string) (*session, string, error) {
	if err := a.throttle("activate"); err != nil {
		return nil, "", err
	}
	l, err := a.verify(code)
	if err == nil && !strings.EqualFold(l.Login, strings.TrimSpace(login)) {
		err = errors.New("цей код виданий на інший логін")
	}
	if err == nil {
		err = l.alive()
	}
	if err != nil {
		a.attempt("activate", false)
		return nil, "", err
	}
	if f, ok := a.find(login); ok { // поновлення
		key, err := f.Pass.open(pass)
		a.attempt("activate", err == nil)
		if err != nil {
			return nil, "", errors.New("акаунт уже є, але пароль неправильний")
		}
		f.Code = code
		if err := a.store(f); err != nil {
			return nil, "", err
		}
		return a.open(f, l, key), "", nil
	}
	if l.Req != "" {
		known := false
		for _, r := range a.requests() {
			known = known || r.ID == l.Req
		}
		if !known {
			return nil, "", errors.New("заявку подано на іншому комп’ютері. Щоб перенести акаунт, скористайтесь резервною копією")
		}
	}
	if l.Pass != "" && !passMatches(l.Pass, pass) {
		a.attempt("activate", false)
		return nil, "", errors.New("пароль не той, що призначив адміністратор")
	}
	if err := checkNew(l.Login, pass); err != nil {
		return nil, "", err
	}
	a.attempt("activate", true)
	return a.create(l, code, pass)
}

// ── документи акаунта
var docName = regexp.MustCompile(`^[a-z0-9_-]{1,40}$`)

func (a *Accounts) docPath(s *session, name string) string {
	return filepath.Join(a.dir, s.acc.ID, name+".enc")
}
func (a *Accounts) read(s *session, name string) ([]byte, error) {
	b, err := os.ReadFile(a.docPath(s, name))
	if err != nil {
		return nil, err
	}
	return unseal(s.key, b, s.acc.ID+"/"+name)
}
func (a *Accounts) write(s *session, name string, b []byte) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	return a.writeLocked(s, name, b)
}

// edit читає й записує документ журналу одним кроком, щоб нічиї зміни не загубились між ними.
func (a *Accounts) edit(s *session, name string, f func(map[string]any) error) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	d := map[string]any{}
	b, err := a.read(s, name)
	if err == nil {
		err = json.Unmarshal(b, &d)
	}
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	if err := f(d); err != nil {
		return err
	}
	if b, err = json.Marshal(d); err != nil {
		return err
	}
	return a.writeLocked(s, name, b)
}
func (a *Accounts) writeLocked(s *session, name string, b []byte) error {
	if err := writePrivate(a.docPath(s, name), seal(s.key, b, s.acc.ID+"/"+name)); err != nil {
		return err
	}
	a.mu.Lock()
	a.rev[s.acc.ID]++
	a.mu.Unlock()
	return nil
}

// ── файл адміністратора: ключ підпису та особистий журнал, зашифровані одноразовим кодом
type adminBundle struct {
	Key   []byte                     `json:"key"`
	Docs  map[string]json.RawMessage `json:"docs"`
	Blobs map[string][]byte          `json:"blobs"`
}

func sealBundle(b adminBundle, code string) []byte {
	j, _ := json.Marshal(b)
	s := random(16)
	return append(append([]byte("TTADMIN1"), s...), seal(derive(plainCode(code), s), j, "admin")...)
}
func openBundle(raw []byte, code string) (b adminBundle, err error) {
	if len(raw) < 40 || string(raw[:8]) != "TTADMIN1" {
		return b, errors.New("це не файл адміністратора")
	}
	j, err := unseal(derive(plainCode(code), raw[8:24]), raw[24:], "admin")
	if err != nil {
		return b, errors.New("код до файлу неправильний")
	}
	return b, json.Unmarshal(j, &b)
}

func (a *Accounts) importAdmin(raw []byte, code, login, pass string) (*session, string, error) {
	if err := a.throttle("admin"); err != nil {
		return nil, "", err
	}
	b, err := openBundle(raw, code)
	a.attempt("admin", err == nil)
	if err != nil {
		return nil, "", err
	}
	key := ed25519.PrivateKey(b.Key)
	if len(key) != ed25519.PrivateKeySize || !bytes.Equal(key.Public().(ed25519.PublicKey), a.pub) {
		return nil, "", errors.New("цей файл від іншої програми")
	}
	login = strings.TrimSpace(login)
	if err := checkNew(login, pass); err != nil {
		return nil, "", err
	}
	if _, ok := a.find(login); ok {
		return nil, "", errors.New("такий логін на цьому комп’ютері вже є. Просто увійдіть")
	}
	l := Licence{ID: hex.EncodeToString(random(6)), Login: login, Role: "admin", Made: time.Now().Unix()}
	s, rec, err := a.create(l, sign(l, key), pass)
	if err != nil {
		return nil, "", err
	}
	docs := map[string][]byte{"adminkey": b.Key}
	for n, d := range b.Docs {
		docs[n] = d
	}
	for n, d := range b.Blobs {
		docs["b_"+n] = d
	}
	for n, d := range docs {
		if !docName.MatchString(n) {
			continue
		}
		if err := a.write(s, n, d); err != nil {
			_ = os.RemoveAll(filepath.Join(a.dir, s.acc.ID))
			return nil, "", err
		}
	}
	return s, rec, nil
}

// ── HTTP
const cookieName = "tt_session"

func (a *Accounts) who(r *http.Request) *session {
	c, err := r.Cookie(cookieName)
	if err != nil {
		return nil
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	s := a.in[c.Value]
	if s == nil || s.lic.alive() != nil {
		return nil
	}
	return s
}

func fail(w http.ResponseWriter, code int, err error) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
}
func answer(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(v)
}
func body(w http.ResponseWriter, r *http.Request, v any) bool {
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<16)).Decode(v) != nil {
		fail(w, 400, errors.New("неправильний запит"))
		return false
	}
	return true
}

func (a *Accounts) enter(w http.ResponseWriter, r *http.Request, s *session, rec string) {
	t := hex.EncodeToString(random(32))
	a.mu.Lock()
	if c, err := r.Cookie(cookieName); err == nil {
		delete(a.in, c.Value)
	}
	a.in[t] = s
	a.mu.Unlock()
	if r.Header.Get("X-Remember") == "1" {
		if err := a.remember(s); err != nil {
			log.Print(err)
		}
	}
	http.SetCookie(w, &http.Cookie{Name: cookieName, Value: t, Path: "/", HttpOnly: true, SameSite: http.SameSiteStrictMode})
	answer(w, map[string]any{"user": s.info(), "recovery": rec})
}
func (s *session) info() map[string]any {
	return map[string]any{"id": s.acc.ID, "login": s.acc.Login, "role": s.lic.Role, "exp": s.lic.Exp}
}

// need: лише для того, хто увійшов.
func (a *Accounts) need(f func(http.ResponseWriter, *http.Request, *session)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		s := a.who(r)
		if s == nil {
			fail(w, 401, errors.New("потрібно увійти"))
			return
		}
		f(w, r, s)
	}
}

type issued struct {
	Licence
	Code string `json:"code"`
}

func (a *Accounts) routes(mux *http.ServeMux, post func(http.HandlerFunc) http.HandlerFunc) {
	type cred struct{ Login, Pass, Code, New string }
	mux.HandleFunc("/api/me", func(w http.ResponseWriter, r *http.Request) {
		v := map[string]any{"remember": a.rememberFile().ID != "", "can": true, "user": nil, "accounts": []string{}, "requests": []any{}}
		if s := a.who(r); s != nil {
			u := s.info()
			u["remembered"] = a.isRemembered(s.acc.ID)
			v["user"] = u
		}
		var L []string
		for _, f := range a.list() {
			L = append(L, f.Login)
		}
		v["accounts"] = L
		var Q []map[string]any
		for _, q := range a.requests() {
			if _, ok := a.find(q.Login); !ok {
				Q = append(Q, map[string]any{"login": q.Login, "code": q.code(), "made": q.Made})
			}
		}
		v["requests"] = Q
		answer(w, v)
	})
	mux.HandleFunc("/api/login", post(func(w http.ResponseWriter, r *http.Request) {
		var c cred
		if !body(w, r, &c) {
			return
		}
		s, err := a.login(c.Login, c.Pass)
		if err != nil {
			fail(w, 403, err)
			return
		}
		a.enter(w, r, s, "")
	}))
	mux.HandleFunc("/api/resume", post(func(w http.ResponseWriter, r *http.Request) {
		s, err := a.resume()
		if err != nil {
			fail(w, 403, err)
			return
		}
		a.enter(w, r, s, "")
	}))
	mux.HandleFunc("/api/remember", post(a.need(func(w http.ResponseWriter, r *http.Request, s *session) {
		var c struct{ On bool }
		if !body(w, r, &c) {
			return
		}
		if c.On {
			if err := a.remember(s); err != nil {
				fail(w, 500, err)
				return
			}
		} else {
			a.forget(s.acc.ID)
		}
		answer(w, c.On)
	})))
	mux.HandleFunc("/api/logout", post(func(w http.ResponseWriter, r *http.Request) {
		if s := a.who(r); s != nil {
			a.forget(s.acc.ID)
		}
		if c, err := r.Cookie(cookieName); err == nil {
			a.mu.Lock()
			delete(a.in, c.Value)
			a.mu.Unlock()
		}
		http.SetCookie(w, &http.Cookie{Name: cookieName, Path: "/", MaxAge: -1, HttpOnly: true, SameSite: http.SameSiteStrictMode})
		answer(w, true)
	}))
	mux.HandleFunc("/api/request", post(func(w http.ResponseWriter, r *http.Request) {
		var c cred
		if !body(w, r, &c) {
			return
		}
		c.Login = strings.TrimSpace(c.Login)
		if !loginRe.MatchString(c.Login) {
			fail(w, 400, errors.New("логін: від 3 до 32 літер, цифр, крапок або дефісів"))
			return
		}
		if _, ok := a.find(c.Login); ok {
			fail(w, 400, errors.New("такий логін на цьому комп’ютері вже є"))
			return
		}
		a.mu.Lock()
		defer a.mu.Unlock()
		L := a.requests()
		for _, q := range L {
			if strings.EqualFold(q.Login, c.Login) {
				answer(w, map[string]string{"code": q.code()})
				return
			}
		}
		q := request{hex.EncodeToString(random(8)), c.Login, time.Now().Unix()}
		if L = append(L, q); len(L) > 20 {
			L = L[1:]
		}
		j, _ := json.Marshal(L)
		if err := writePrivate(filepath.Join(a.dir, "requests.json"), j); err != nil {
			fail(w, 500, err)
			return
		}
		answer(w, map[string]string{"code": q.code()})
	}))
	mux.HandleFunc("/api/activate", post(func(w http.ResponseWriter, r *http.Request) {
		var c cred
		if !body(w, r, &c) {
			return
		}
		s, rec, err := a.activate(c.Login, c.Pass, c.Code)
		if err != nil {
			fail(w, 403, err)
			return
		}
		a.enter(w, r, s, rec)
	}))
	mux.HandleFunc("/api/recover", post(func(w http.ResponseWriter, r *http.Request) {
		var c cred
		if !body(w, r, &c) {
			return
		}
		who := "rec:" + strings.ToLower(c.Login)
		if err := a.throttle(who); err != nil {
			fail(w, 403, err)
			return
		}
		f, ok := a.find(c.Login)
		var key []byte
		err := errors.New("логін або код відновлення неправильний")
		if ok {
			if k, e := f.Rec.open(plainCode(c.Code)); e == nil {
				key, err = k, checkNew(f.Login, c.New)
			}
		}
		a.attempt(who, key != nil)
		if err == nil {
			f.Pass = wrap(c.New, key)
			err = a.store(f)
			a.forget(f.ID)
		}
		if err != nil {
			fail(w, 403, err)
			return
		}
		s, err := a.login(c.Login, c.New)
		if err != nil {
			fail(w, 403, err)
			return
		}
		a.enter(w, r, s, "")
	}))
	mux.HandleFunc("/api/password", post(a.need(func(w http.ResponseWriter, r *http.Request, s *session) {
		var c cred
		if !body(w, r, &c) {
			return
		}
		if err := a.throttle(s.acc.ID); err != nil {
			fail(w, 403, err)
			return
		}
		_, err := s.acc.Pass.open(c.Pass)
		a.attempt(s.acc.ID, err == nil)
		if err != nil {
			fail(w, 403, errors.New("теперішній пароль неправильний"))
			return
		}
		if err := checkNew(s.acc.Login, c.New); err != nil {
			fail(w, 400, err)
			return
		}
		rec := random(20)
		s.mu.Lock()
		f := s.acc
		f.Pass, f.Rec = wrap(c.New, s.key), wrap(plainCode(readable(rec)), s.key)
		if err = a.store(f); err == nil {
			s.acc = f
			a.forget(f.ID)
		}
		s.mu.Unlock()
		if err != nil {
			fail(w, 500, err)
			return
		}
		answer(w, map[string]string{"recovery": readable(rec)})
	})))
	mux.HandleFunc("/api/adminfile", post(func(w http.ResponseWriter, r *http.Request) {
		if err := r.ParseMultipartForm(80 << 20); err != nil {
			fail(w, 400, errors.New("файл не прочитався"))
			return
		}
		f, _, err := r.FormFile("file")
		if err != nil {
			fail(w, 400, errors.New("оберіть файл адміністратора"))
			return
		}
		defer f.Close()
		raw, err := io.ReadAll(io.LimitReader(f, 80<<20))
		if err != nil {
			fail(w, 400, err)
			return
		}
		s, rec, err := a.importAdmin(raw, r.FormValue("code"), r.FormValue("login"), r.FormValue("pass"))
		if err != nil {
			fail(w, 403, err)
			return
		}
		a.enter(w, r, s, rec)
	}))
	// видати доступ: на заявку або з готовим логіном і паролем
	mux.HandleFunc("/api/issue", post(a.need(func(w http.ResponseWriter, r *http.Request, s *session) {
		if s.lic.Role != "admin" {
			fail(w, 403, errors.New("лише для адміністратора"))
			return
		}
		var q struct {
			Request, Login, Pass string
			Days                 int
		}
		if !body(w, r, &q) {
			return
		}
		key, err := a.read(s, "adminkey")
		if err != nil || len(key) != ed25519.PrivateKeySize {
			fail(w, 500, errors.New("в акаунті немає ключа адміністратора"))
			return
		}
		l := Licence{ID: hex.EncodeToString(random(6)), Role: "user", Made: time.Now().Unix()}
		if q.Request != "" {
			p, err := parseRequest(q.Request)
			if err != nil {
				fail(w, 400, err)
				return
			}
			l.Login, l.Req = p.Login, p.ID
		} else {
			l.Login = strings.TrimSpace(q.Login)
			if err := checkNew(l.Login, q.Pass); err != nil {
				fail(w, 400, err)
				return
			}
			l.Pass = passCheck(q.Pass)
		}
		if q.Days > 0 {
			l.Exp = time.Now().AddDate(0, 0, q.Days).Unix()
		}
		it := issued{l, sign(l, key)}
		s.mu.Lock()
		L := []issued{}
		if b, err := a.read(s, "issued"); err == nil {
			_ = json.Unmarshal(b, &L)
		}
		s.mu.Unlock()
		j, _ := json.Marshal(append(L, it))
		if err := a.write(s, "issued", j); err != nil {
			fail(w, 500, err)
			return
		}
		answer(w, it)
	})))
	mux.HandleFunc("/api/issued", a.need(func(w http.ResponseWriter, r *http.Request, s *session) {
		if s.lic.Role != "admin" {
			fail(w, 403, errors.New("лише для адміністратора"))
			return
		}
		L := []issued{}
		if b, err := a.read(s, "issued"); err == nil {
			_ = json.Unmarshal(b, &L)
		}
		answer(w, L)
	}))
	a.docs(mux, post)
	a.backup(mux, post)
}

var private = map[string]bool{"adminkey": true, "issued": true, "chat": true, "chatkey": true}

func (a *Accounts) docs(mux *http.ServeMux, post func(http.HandlerFunc) http.HandlerFunc) {
	doc := func(prefix, empty string) http.HandlerFunc {
		return a.need(func(w http.ResponseWriter, r *http.Request, s *session) {
			n := prefix + strings.TrimPrefix(r.URL.Path[strings.LastIndex(r.URL.Path, "/"):], "/")
			if !docName.MatchString(n) || private[n] {
				fail(w, 404, errors.New("немає такого документа"))
				return
			}
			switch r.Method {
			case "GET":
				b, err := a.read(s, n)
				if errors.Is(err, os.ErrNotExist) {
					b, err = []byte(empty), nil
				}
				if err != nil {
					log.Print(n, ": ", err)
					fail(w, 500, err)
					return
				}
				w.Header().Set("Content-Type", "application/json")
				w.Header().Set("Cache-Control", "no-store")
				_, _ = w.Write(b)
			case "PUT", "POST":
				if r.Header.Get("X-Training-Trade") != "1" {
					fail(w, 403, errors.New("заборонено"))
					return
				}
				b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 64<<20))
				if err != nil || !json.Valid(b) {
					fail(w, 400, errors.New("неправильні дані"))
					return
				}
				if err := a.write(s, n, b); err != nil {
					fail(w, 500, err)
					return
				}
				answer(w, map[string]int64{"v": a.version(s)})
			default:
				fail(w, 405, errors.New("метод"))
			}
		})
	}
	mux.HandleFunc("/api/doc/", doc("", "null"))
	mux.HandleFunc("/journal/api/doc/", doc("j_", `{"rows":[]}`))
	mux.HandleFunc("/journal/api/version", a.need(func(w http.ResponseWriter, r *http.Request, s *session) {
		answer(w, map[string]int64{"v": a.version(s)})
	}))
	mux.HandleFunc("/journal/api/upload", post(a.need(func(w http.ResponseWriter, r *http.Request, s *session) {
		f, _, err := r.FormFile("file")
		if err != nil {
			fail(w, 400, err)
			return
		}
		defer f.Close()
		b, err := io.ReadAll(io.LimitReader(f, 20<<20))
		if err != nil || !strings.HasPrefix(http.DetectContentType(b), "image/") {
			fail(w, 400, errors.New("потрібне зображення"))
			return
		}
		h := sha256.Sum256(b) // той самий скрін не зберігається двічі
		id := hex.EncodeToString(h[:16])
		if err := a.write(s, "b_"+id, b); err != nil {
			fail(w, 500, err)
			return
		}
		answer(w, map[string]string{"id": id, "url": "/_blob/" + id})
	})))
	mux.HandleFunc("/_blob/", a.need(func(w http.ResponseWriter, r *http.Request, s *session) {
		id, _, _ := strings.Cut(strings.TrimPrefix(r.URL.Path, "/_blob/"), ".")
		if !regexp.MustCompile(`^[0-9a-f]{32}$`).MatchString(id) {
			http.NotFound(w, r)
			return
		}
		b, err := a.read(s, "b_"+id)
		t := http.DetectContentType(b)
		if err != nil || !strings.HasPrefix(t, "image/") {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", t)
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "no-store")
		_, _ = w.Write(b)
	}))
}
func (a *Accounts) version(s *session) int64 {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.rev[s.acc.ID]
}

// ── резервна копія: ті самі зашифровані файли одним архівом
func (a *Accounts) backup(mux *http.ServeMux, post func(http.HandlerFunc) http.HandlerFunc) {
	mux.HandleFunc("/api/backup", a.need(func(w http.ResponseWriter, r *http.Request, s *session) {
		s.mu.Lock()
		defer s.mu.Unlock()
		var b bytes.Buffer
		z := zip.NewWriter(&b)
		fs, _ := filepath.Glob(filepath.Join(a.dir, s.acc.ID, "*"))
		for _, p := range fs {
			if filepath.Base(p) == "chatkey.enc" { // ключ Claude лишається на цьому комп'ютері
				continue
			}
			if d, err := os.ReadFile(p); err == nil && !strings.HasSuffix(p, ".tmp") {
				if f, err := z.Create(filepath.Base(p)); err == nil {
					_, _ = f.Write(d)
				}
			}
		}
		_ = z.Close()
		w.Header().Set("Content-Type", "application/octet-stream")
		w.Header().Set("Content-Disposition", `attachment; filename="training-trade-`+time.Now().Format("2006-01-02")+`.ttcopy"`)
		_, _ = w.Write(b.Bytes())
	}))
	mux.HandleFunc("/api/restore", post(func(w http.ResponseWriter, r *http.Request) {
		if err := r.ParseMultipartForm(200 << 20); err != nil {
			fail(w, 400, errors.New("файл не прочитався"))
			return
		}
		f, h, err := r.FormFile("file")
		if err != nil {
			fail(w, 400, errors.New("оберіть файл копії"))
			return
		}
		defer f.Close()
		z, err := zip.NewReader(f, h.Size)
		if err != nil {
			fail(w, 400, errors.New("це не резервна копія"))
			return
		}
		s, err := a.restore(z, r.FormValue("pass"))
		if err != nil {
			fail(w, 403, err)
			return
		}
		a.enter(w, r, s, "")
	}))
}

// restore перевіряє пароль до запису; попередній стан того самого акаунта лишається поруч як .old.
func (a *Accounts) restore(z *zip.Reader, pass string) (*session, error) {
	if err := a.throttle("restore"); err != nil {
		return nil, err
	}
	files, total := map[string][]byte{}, 0
	for _, e := range z.File {
		n := e.Name
		if n != "account.json" && !docName.MatchString(strings.TrimSuffix(n, ".enc")) || strings.ContainsAny(n, `/\`) {
			return nil, errors.New("це не резервна копія")
		}
		r, err := e.Open()
		if err != nil {
			return nil, err
		}
		b, err := io.ReadAll(io.LimitReader(r, 64<<20))
		r.Close()
		if total += len(b); err != nil || total > 500<<20 {
			return nil, errors.New("копія пошкоджена")
		}
		files[n] = b
	}
	var f accountFile
	if json.Unmarshal(files["account.json"], &f) != nil || !regexp.MustCompile(`^[0-9a-f]{16}$`).MatchString(f.ID) {
		return nil, errors.New("це не резервна копія")
	}
	key, err := f.Pass.open(pass)
	a.attempt("restore", err == nil)
	if err != nil {
		return nil, errors.New("пароль від цієї копії неправильний")
	}
	l, err := a.verify(f.Code)
	if err != nil {
		return nil, err
	}
	if err := l.alive(); err != nil {
		return nil, err
	}
	for n, b := range files {
		if n != "account.json" {
			if _, err := unseal(key, b, f.ID+"/"+strings.TrimSuffix(n, ".enc")); err != nil {
				return nil, errors.New("копія пошкоджена: " + n)
			}
		}
	}
	if o, ok := a.find(f.Login); ok && o.ID != f.ID {
		return nil, errors.New("на цьому комп’ютері вже є інший акаунт із таким логіном")
	}
	dir := filepath.Join(a.dir, f.ID)
	tmp := dir + ".new"
	_ = os.RemoveAll(tmp)
	for n, b := range files {
		if err := writePrivate(filepath.Join(tmp, n), b); err != nil {
			return nil, err
		}
	}
	if _, err := os.Stat(dir); err == nil {
		_ = os.RemoveAll(dir + ".old")
		if err := os.Rename(dir, dir+".old"); err != nil {
			return nil, err
		}
	}
	if err := os.Rename(tmp, dir); err != nil {
		return nil, err
	}
	a.forget(f.ID)
	a.mu.Lock()
	for t, s := range a.in {
		if s.acc.ID == f.ID {
			delete(a.in, t)
		}
	}
	a.rev[f.ID]++
	a.mu.Unlock()
	return a.open(f, l, key), nil
}
