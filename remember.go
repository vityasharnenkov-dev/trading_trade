package main

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"time"
)

// «Запам'ятати мене». Ключ даних зашифровано випадковим секретом, а секрет лежить у сховищі системи:
// Keychain на Mac, DPAPI на Windows. Сам файл програми без входу в обліковий запис комп'ютера нічого не дає.
// Діє 60 днів від останнього входу; вихід із акаунта, зміна й відновлення пароля його скасовують.

const rememberFor = 60 * 24 * time.Hour

type remembered struct {
	ID    string `json:"id"`
	Until int64  `json:"until"`
	Box   []byte `json:"box"`
}

func (a *Accounts) rememberPath() string { return filepath.Join(a.dir, "remember.json") }
func (a *Accounts) rememberFile() (r remembered) {
	b, _ := os.ReadFile(a.rememberPath())
	_ = json.Unmarshal(b, &r)
	return
}
func (a *Accounts) isRemembered(id string) bool {
	r := a.rememberFile()
	return r.ID == id && id != "" && time.Now().Unix() < r.Until
}

func (a *Accounts) remember(s *session) error {
	if r := a.rememberFile(); r.ID != "" && r.ID != s.acc.ID {
		a.forget(r.ID)
	}
	k := random(32)
	if err := keepSecret(a.dir, s.acc.ID, k); err != nil {
		return errors.New("система не дозволила зберегти ключ входу")
	}
	j, _ := json.Marshal(remembered{s.acc.ID, time.Now().Add(rememberFor).Unix(), seal(k, s.key, "remember/"+s.acc.ID)})
	return writePrivate(a.rememberPath(), j)
}

func (a *Accounts) forget(id string) {
	if a.rememberFile().ID == id {
		_ = os.Remove(a.rememberPath())
	}
	dropSecret(a.dir, id)
}

// resume відкриває запам'ятований акаунт без пароля.
func (a *Accounts) resume() (*session, error) {
	r := a.rememberFile()
	if r.ID == "" {
		return nil, errors.New("вхід не запам’ятовано")
	}
	bad := errors.New("запам’ятований вхід більше не діє")
	if time.Now().Unix() >= r.Until {
		a.forget(r.ID)
		return nil, bad
	}
	k, err := readSecret(a.dir, r.ID)
	if err != nil {
		return nil, bad
	}
	key, err := unseal(k, r.Box, "remember/"+r.ID)
	if err != nil {
		a.forget(r.ID)
		return nil, bad
	}
	for _, f := range a.list() {
		if f.ID != r.ID {
			continue
		}
		l, err := a.verify(f.Code)
		if err == nil {
			err = l.alive()
		}
		if err != nil {
			return nil, err
		}
		s := a.open(f, l, key)
		return s, a.remember(s) // новий секрет і новий строк
	}
	a.forget(r.ID)
	return nil, bad
}
