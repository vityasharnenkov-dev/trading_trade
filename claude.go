package main

import (
	"bufio"
	"bytes"
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"
)

// Запуск Claude Code, який власник сам встановив і в який сам увійшов. Програма його не змінює, входу не бачить і не зберігає.
// Працюємо лише від підписки: ключі й платні входи відхиляємо, а понад ліміт зупиняємось.

// claudeLink: State — ok, missing (не встановлено), login (не ввійшли), paid (вхід, за який платять окремо). Cmd — команда, яка це виправить.
type claudeLink struct {
	State string `json:"state"`
	Plan  string `json:"plan,omitempty"`
	Cmd   string `json:"cmd,omitempty"`
}

// findClaude: у програми, відкритої не з термінала, PATH короткий, тому перевіряємо звичні місця встановлення.
func findClaude() string {
	if p := os.Getenv("TT_CLAUDE"); p != "" {
		return p
	}
	home, _ := os.UserHomeDir()
	l := []string{filepath.Join(home, ".local", "bin", "claude"), "/opt/homebrew/bin/claude", "/usr/local/bin/claude", filepath.Join(home, ".claude", "local", "claude")}
	if runtime.GOOS == "windows" {
		l = []string{filepath.Join(home, ".local", "bin", "claude.exe"), filepath.Join(os.Getenv("LOCALAPPDATA"), "Microsoft", "WinGet", "Links", "claude.exe"),
			filepath.Join(os.Getenv("APPDATA"), "npm", "node_modules", "@anthropic-ai", "claude-code", "bin", "claude.exe")}
	}
	if p, err := exec.LookPath("claude"); err == nil && (runtime.GOOS != "windows" || strings.EqualFold(filepath.Ext(p), ".exe")) {
		l = append(l, p)
	}
	for _, p := range l {
		if i, err := os.Stat(p); err == nil && !i.IsDir() && filepath.IsAbs(p) {
			return p
		}
	}
	return ""
}

// claudeEnv прибирає змінні, через які Claude Code узяв би ключ чи чужий сервер замість підписки.
func claudeEnv(env []string) []string {
	out, skip := []string{}, "127.0.0.1,localhost"
	for _, e := range env {
		k, v, _ := strings.Cut(e, "=")
		switch k = strings.ToUpper(k); {
		case k == "NO_PROXY":
			skip = v + "," + skip
		case k == "CLAUDE_CONFIG_DIR" || k == "CLAUDE_CODE_OAUTH_TOKEN" || k == "CLAUDE_CODE_GIT_BASH_PATH":
			out = append(out, e)
		case strings.HasPrefix(k, "ANTHROPIC_") || strings.HasPrefix(k, "CLAUDE"):
		default:
			out = append(out, e)
		}
	}
	return append(out, "NO_PROXY="+skip, "no_proxy="+skip, "CLAUDE_CODE_DISABLE_AUTO_MEMORY=1", "MAX_MCP_OUTPUT_TOKENS=60000")
}

func (c *Chat) claude(ctx context.Context, path string, arg ...string) (*exec.Cmd, error) {
	dir := filepath.Join(filepath.Dir(c.acc.dir), "claude") // порожня тека: Claude Code не має бачити чужих файлів
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	x := exec.CommandContext(ctx, path, arg...)
	x.Dir, x.Env, x.WaitDelay = dir, claudeEnv(os.Environ()), 5*time.Second
	hideConsole(x)
	return x, nil
}

func claudeCmd(path string) string {
	win := runtime.GOOS == "windows"
	switch {
	case path == "" && win:
		return `irm https://claude.ai/install.ps1 | iex; & "$HOME\.local\bin\claude.exe" auth login --claudeai`
	case path == "":
		return `curl -fsSL https://claude.ai/install.sh | bash && ~/.local/bin/claude auth login --claudeai`
	case win:
		return `& '` + strings.ReplaceAll(path, `'`, `''`) + `' auth login --claudeai`
	}
	return `'` + strings.ReplaceAll(path, `'`, `'\''`) + `' auth login --claudeai`
}

// check питає Claude Code, чи він є і під яким входом працює.
func (c *Chat) check(ctx context.Context) claudeLink {
	path := findClaude()
	l := claudeLink{State: "missing", Cmd: claudeCmd(path)}
	if path != "" {
		l.State = "login"
		ctx, stop := context.WithTimeout(ctx, 20*time.Second)
		defer stop()
		if x, err := c.claude(ctx, path, "auth", "status", "--json"); err != nil {
			log.Print("чат: ", err)
		} else {
			b, err := x.Output() // без входу код виходу 1, але відповідь є
			var st struct {
				LoggedIn         bool
				AuthMethod       string
				APIProvider      string
				SubscriptionType string
			}
			if json.Unmarshal(b, &st) != nil {
				log.Print("чат: Claude Code не відповів про вхід: ", err)
			} else if st.LoggedIn && (st.APIProvider == "" || st.APIProvider == "firstParty") && (st.AuthMethod == "claude.ai" || st.AuthMethod == "oauth_token") {
				l.State, l.Plan = "ok", st.SubscriptionType
			} else if st.LoggedIn {
				l.State = "paid"
			}
		}
	}
	c.mu.Lock()
	c.link = l
	c.mu.Unlock()
	return l
}

// ask передає повідомлення Claude Code і чекає відповіді. acts — що за цей час записано в журнал, навіть якщо сталася помилка.
func (c *Chat) ask(ctx context.Context, s *session, msg []byte) (said string, acts []chatAct, err error) {
	switch c.check(ctx).State {
	case "missing":
		return "", nil, errors.New("на комп’ютері немає Claude Code, встановіть його за підказкою в налаштуваннях чату")
	case "login":
		return "", nil, errors.New("увійдіть у Claude за підказкою в налаштуваннях чату")
	case "paid":
		return "", nil, errors.New("Claude Code увійшов не через підписку, за таке беруть окрему плату. Увійдіть за підказкою в налаштуваннях чату")
	}
	ctx, stop := context.WithCancel(ctx)
	defer stop()
	m, err := c.serveJournal(s)
	if err != nil {
		return "", nil, err
	}
	defer m.close()
	x, err := c.claude(ctx, findClaude())
	if err != nil {
		return "", nil, err
	}
	// адреса й одноразовий пароль журналу йдуть файлом: рядок запуску видно іншим програмам
	f, err := os.CreateTemp(x.Dir, "journal-*.json")
	if err != nil {
		return "", nil, err
	}
	defer os.Remove(f.Name())
	err = json.NewEncoder(f).Encode(map[string]any{"mcpServers": map[string]any{"journal": map[string]any{"type": "http", "url": m.url, "headers": map[string]string{"Authorization": "Bearer " + m.token}}}})
	if e := f.Close(); err == nil {
		err = e
	}
	if err != nil {
		return "", nil, err
	}
	// жодних власних інструментів, налаштувань і збереженої розмови: лише журнал
	x.Args = append(x.Args, "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--tools", "", "--setting-sources", "",
		"--strict-mcp-config", "--mcp-config", f.Name(), "--allowedTools", "mcp__journal", "--permission-mode", "dontAsk", "--no-session-persistence", "--disable-slash-commands",
		"--effort", "medium", "--system-prompt", chatRules)
	x.Stdin = bytes.NewReader(append(msg, '\n'))
	var stderr bytes.Buffer
	x.Stderr = &stderr
	out, err := x.StdoutPipe()
	if err != nil {
		return "", nil, err
	}
	if err = x.Start(); err != nil {
		return "", nil, errors.New("Claude Code не запустився: " + err.Error())
	}
	r := readClaude(out, stop)
	_, _ = io.Copy(io.Discard, out)
	bad := x.Wait()
	acts = m.close()
	said = strings.Join(r.said, "\n\n")
	if r.done && r.err == nil {
		return said, acts, nil
	}
	if r.kind == "authentication_failed" {
		c.mu.Lock()
		c.link.State, c.link.Cmd = "login", claudeCmd(findClaude())
		c.mu.Unlock()
	}
	if r.err == nil {
		log.Print("чат: Claude Code зупинився: ", bad, " ", strings.TrimSpace(stderr.String()))
		r.err = errors.New("Claude Code зупинився, спробуйте ще раз")
		if errors.Is(ctx.Err(), context.DeadlineExceeded) {
			r.err = errors.New("Claude не відповів вчасно, спробуйте ще раз")
		} else if strings.Contains(stderr.String(), "unknown option") {
			r.err = errors.New("ваш Claude Code застарів, оновіть його командою claude update")
		}
	}
	return said, acts, r.err
}

type claudeSaid struct {
	said []string
	done bool   // відповідь дійшла кінця
	kind string // вид помилки за словами Claude Code
	err  error
}

func readClaude(out io.Reader, stop func()) (r claudeSaid) {
	var reset int64
	in := bufio.NewReader(out)
	for {
		line, end := in.ReadBytes('\n')
		var e struct {
			Type    string
			Error   string
			IsError bool `json:"is_error"`
			Result  string
			Message struct{ Content json.RawMessage }
			Limit   struct {
				ResetsAt       int64
				IsUsingOverage bool
			} `json:"rate_limit_info"`
		}
		if json.Unmarshal(line, &e) == nil {
			switch e.Type {
			case "rate_limit_event":
				if reset = e.Limit.ResetsAt; e.Limit.IsUsingOverage {
					r.err = limitError(reset)
					stop()
					return
				}
			case "assistant":
				if e.Error != "" {
					r.kind = e.Error
					break
				}
				var l []struct{ Type, Text string }
				_ = json.Unmarshal(e.Message.Content, &l)
				for _, b := range l {
					if t := strings.TrimSpace(b.Text); b.Type == "text" && t != "" {
						r.said = append(r.said, t)
					}
				}
			case "result":
				r.done = true
				if e.IsError || e.Result == "" && len(r.said) == 0 {
					r.err = claudeError(r.kind, e.Result, reset)
				}
			}
		}
		if end != nil {
			return
		}
	}
}

func limitError(reset int64) error {
	t := "ліміт вашої підписки Claude вичерпано"
	if reset > 1e12 { // мілісекунди
		reset /= 1000
	}
	if reset > 0 {
		t += ", він оновиться " + time.Unix(reset, 0).Format("02.01 о 15:04")
	}
	return errors.New(t)
}

func claudeError(kind, text string, reset int64) error {
	switch kind {
	case "authentication_failed":
		return errors.New("вхід у Claude закінчився, увійдіть ще раз за підказкою в налаштуваннях чату")
	case "rate_limit", "billing_error":
		return limitError(reset)
	case "overloaded", "server_error":
		return errors.New("Claude зараз перевантажений, спробуйте за хвилину")
	}
	if text = strings.TrimSpace(text); text == "" {
		return errors.New("Claude не дав відповіді, спробуйте ще раз")
	}
	return errors.New("Claude не відповів: " + text)
}

// ── журнал для Claude Code: сервер інструментів (MCP) на час однієї відповіді, лише на цьому комп'ютері й з одноразовим паролем

type journalServer struct {
	url, token string
	srv        *http.Server
	mu         sync.Mutex
	acts       []chatAct
	off        bool
}

// close спершу чекає на розпочатий запис, а нових уже не приймає.
func (m *journalServer) close() []chatAct {
	m.mu.Lock()
	defer m.mu.Unlock()
	if !m.off {
		m.off = true
		_ = m.srv.Close()
	}
	return m.acts
}

func (c *Chat) serveJournal(s *session) (*journalServer, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return nil, err
	}
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return nil, err
	}
	m := &journalServer{url: "http://" + ln.Addr().String() + "/", token: hex.EncodeToString(b)}
	m.srv = &http.Server{ReadHeaderTimeout: 10 * time.Second, Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if subtle.ConstantTimeCompare([]byte(r.Header.Get("Authorization")), []byte("Bearer "+m.token)) != 1 {
			http.Error(w, "forbidden", 403)
			return
		}
		if r.Method != "POST" {
			http.Error(w, "method", 405)
			return
		}
		var q struct {
			ID     json.RawMessage
			Method string
			Params struct {
				ProtocolVersion string
				Name            string
				Arguments       json.RawMessage
			}
		}
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 4<<20)).Decode(&q) != nil {
			http.Error(w, "bad request", 400)
			return
		}
		if q.ID == nil { // сповіщення відповіді не потребують
			w.WriteHeader(202)
			return
		}
		out := map[string]any{"jsonrpc": "2.0", "id": q.ID}
		switch q.Method {
		case "initialize":
			out["result"] = map[string]any{"protocolVersion": q.Params.ProtocolVersion, "capabilities": map[string]any{"tools": map[string]any{}}, "serverInfo": map[string]any{"name": "journal", "version": version}}
		case "ping":
			out["result"] = map[string]any{}
		case "tools/list":
			out["result"] = map[string]any{"tools": chatTools}
		case "tools/call":
			t, err := m.call(c, s, q.Params.Name, q.Params.Arguments)
			if err != nil {
				t = "Не вийшло: " + err.Error()
			}
			out["result"] = map[string]any{"content": []any{map[string]any{"type": "text", "text": t}}, "isError": err != nil}
		default:
			out["error"] = map[string]any{"code": -32601, "message": "method not found"}
		}
		answer(w, out)
	})}
	go func() { _ = m.srv.Serve(ln) }()
	return m, nil
}

func (m *journalServer) call(c *Chat, s *session, name string, in []byte) (string, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.off {
		return "", errors.New("розмову завершено")
	}
	t, act, err := c.tool(s, name, in)
	if act != nil {
		m.acts = append(m.acts, *act)
	}
	return t, err
}
