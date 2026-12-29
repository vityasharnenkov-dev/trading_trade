package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"os"
	"regexp"
	"sort"
	"strings"

	"github.com/anthropics/anthropic-sdk-go/v2"
)

// Що бот уміє робити з журналом: читати, додавати й змінювати записи. Видаляти не вміє.

type chatField struct {
	key, kind, desc string // kind: text, rich, num, int, date, time, enum
	enum            []string
}
type chatCol struct {
	col, tool, desc string
	fields          []chatField
	need            []string // без цих полів новий запис не створюється
}

var chatCols = []chatCol{
	{"journal", "save_trade", "Угода журналу. Нова: щонайменше d, p, x, s; для відкритої s = O.", []chatField{
		{"d", "date", "дата входу", nil}, {"tm", "time", "час входу за Варшавою", nil}, {"p", "text", "інструмент великими літерами, наприклад EURUSD, GER40", nil},
		{"x", "enum", "L лонг, S шорт", []string{"L", "S"}}, {"s", "enum", "W прибуток, L збиток, B беззбиток, O відкрита", []string{"W", "L", "B", "O"}},
		{"r", "num", "результат у R", nil}, {"k", "num", "ризик, % від розміру рахунку", nil}, {"u", "num", "результат у доларах без свопів і комісій", nil},
		{"a", "text", "назва акаунта точно як у accounts", nil}, {"se", "enum", "сесія входу", []string{"Frankfurt", "London", "New York", "Asia", "Out of KZ"}},
		{"n", "enum", "таймфрейм нарративу", []string{"W", "D", "H4", "H1"}}, {"f", "enum", "фаза ідеї", []string{"Trend", "Retracement", "Reversal"}},
		{"t", "enum", "тип позиції", []string{"Intraday", "Intraweek", "Swing"}}, {"pl", "int", "номер плану", nil},
		{"mi", "text", "назва помилки точно як у mistakes", nil}, {"v", "enum", "чи користувач сам визнав порушення правил", []string{"Ні", "Так"}},
		{"m", "rich", "нотатки: логіка, ціни входу, стопу й тейку", nil}}, []string{"d", "p", "x", "s"}},
	{"plans", "save_plan", "Торговий план. Новий: щонайменше d, p.", []chatField{
		{"d", "date", "дата плану", nil}, {"p", "text", "інструмент великими літерами", nil}, {"st", "enum", "статус", []string{"Planned", "Taken", "Correct", "Incorrect", "Not realized"}},
		{"rr", "num", "плановий R:R", nil}, {"A", "text", "точка A", nil}, {"B", "text", "точка B", nil}, {"dl", "text", "діапазон для лонга", nil}, {"ds", "text", "діапазон для шорта", nil},
		{"dv", "enum", "продовження чи розворот", []string{"Order Flow", "Reversal", "SOF"}}, {"ex", "text", "вхід від чого: SNR, FVG, RB", nil}, {"et", "enum", "таймфрейм входу", []string{"W", "D", "H4", "H1", "M15", "M5"}},
		{"tp", "text", "ціль", nil}, {"sl", "text", "де стоїть стоп", nil}, {"lp", "text", "від якої локальної точки", nil},
		{"n", "rich", "ідея словами користувача", nil}, {"nt", "rich", "нотатки: напрям, ціни входу, стопу й тейку, ризик", nil}, {"iv", "rich", "коли план скасовано", nil}}, []string{"d", "p"}},
	{"notes", "save_note", "Нотатка. Нова: щонайменше n.", []chatField{
		{"d", "date", "дата", nil}, {"n", "text", "заголовок", nil}, {"tg", "enum", "тег", []string{"Правило", "Висновок", "Ідея", "Патерн", "Інше"}}, {"b", "rich", "текст", nil}}, []string{"n"}},
	{"mistakes", "save_mistake", "Тип помилки для списку помилок. Нова: щонайменше n.", []chatField{
		{"n", "text", "назва", nil}, {"t", "enum", "тип", []string{"Психологічна", "Технічна", "Ризик", "Дисципліна"}}, {"ds", "rich", "опис і як уникнути", nil}}, []string{"n"}},
	{"accounts", "save_account", "Торговий рахунок. Новий: щонайменше n, s. Назву наявного не змінюй.", []chatField{
		{"n", "text", "назва", nil}, {"f", "text", "фірма", nil}, {"t", "enum", "тип", []string{"Challenge фаза 1", "Challenge фаза 2", "Funded", "Live", "Demo"}},
		{"s", "num", "стартовий розмір, $", nil}, {"d", "date", "дата старту", nil}, {"pt", "num", "ціль, %", nil}, {"dl", "num", "денний ліміт, %", nil}, {"ml", "num", "максимальна просадка, %", nil},
		{"dt", "enum", "розрахунок просадки", []string{"Static", "Trailing", "EOD"}}, {"ms", "enum", "статус", []string{"Active", "Passed", "Failed", "Closed"}},
		{"fe", "num", "свопи й комісії за весь час, $, від’ємне число", nil}}, []string{"n", "s"}},
}

var chatTools = func() []anthropic.BetaToolUnionParam {
	tool := func(name, desc string, props map[string]any, need []string) anthropic.BetaToolUnionParam {
		return anthropic.BetaToolUnionParam{OfTool: &anthropic.BetaToolParam{Name: name, Description: anthropic.String(desc), InputSchema: anthropic.BetaToolInputSchemaParam{Properties: props, Required: need}}}
	}
	type m = map[string]any
	out := []anthropic.BetaToolUnionParam{tool("read_journal", "Читає журнал, найновіші записи першими. Для угод повертає ще й підсумок за всіма знайденими. Поля записів ті самі, що в інструментах save_*. cfg — правила ризику, чекліст і стратегія.", m{
		"what":  m{"type": "string", "enum": []string{"journal", "plans", "accounts", "mistakes", "notes", "cfg"}},
		"id":    m{"type": "integer", "description": "лише запис із цим номером"},
		"from":  m{"type": "string", "description": "дата від, РРРР-ММ-ДД"},
		"to":    m{"type": "string", "description": "дата до включно, РРРР-ММ-ДД"},
		"text":  m{"type": "string", "description": "слово, яке є в записі: пара, сесія, нотатка"},
		"s":     m{"type": "string", "enum": []string{"W", "L", "B", "O"}, "description": "лише угоди з таким результатом"},
		"group": m{"type": "string", "enum": []string{"real", "test", "all"}, "description": "реальні (типово), тренувальні чи всі"},
		"limit": m{"type": "integer", "description": "скільки записів повернути, типово 20, до 100"},
	}, []string{"what"})}
	for _, c := range chatCols {
		p := m{"id": m{"type": "integer", "description": "номер наявного запису, щоб змінити лише вказані поля; без нього створюється новий"}}
		for _, f := range c.fields {
			v := m{"type": "string", "description": f.desc}
			switch f.kind {
			case "num":
				v["type"] = "number"
			case "int":
				v["type"] = "integer"
			case "enum":
				v["enum"] = f.enum
			case "date":
				v["description"] = f.desc + ", РРРР-ММ-ДД"
			case "time":
				v["description"] = f.desc + ", ГГ:ХХ"
			}
			p[f.key] = v
		}
		if c.col != "accounts" && c.col != "mistakes" {
			p["shots"] = m{"type": "array", "items": m{"type": "string"}, "description": "номери скрінів із розмови, які додати до запису"}
		}
		if c.col == "journal" || c.col == "plans" {
			p["test"] = m{"type": "boolean", "description": "true: тренувальний запис, група «Тест»"}
		}
		out = append(out, tool(c.tool, c.desc, p, nil))
	}
	return out
}()

func (c *Chat) doc(s *session, col string) (map[string]any, []map[string]any, error) {
	d := map[string]any{}
	b, err := c.acc.read(s, "j_"+col)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return nil, nil, err
	}
	if err == nil {
		if err = json.Unmarshal(b, &d); err != nil {
			return nil, nil, err
		}
	}
	return d, docRows(d), nil
}
func docRows(d map[string]any) []map[string]any {
	l, _ := d["rows"].([]any)
	out := []map[string]any{}
	for _, x := range l {
		if r, ok := x.(map[string]any); ok {
			out = append(out, r)
		}
	}
	return out
}
func num(v any) float64 { f, _ := v.(float64); return f }
func str(v any) string  { s, _ := v.(string); return s }

// tool виконує прохання бота. Другим повертає запис у журнал, якщо він був.
func (c *Chat) tool(s *session, name string, in []byte) (string, *chatAct, error) {
	if name == "read_journal" {
		out, err := c.look(s, in)
		return out, nil, err
	}
	for _, col := range chatCols {
		if col.tool == name {
			x := map[string]any{}
			if err := json.Unmarshal(in, &x); err != nil {
				return "", nil, errors.New("дані не прочитались")
			}
			act, err := c.put(s, col, x)
			if err != nil {
				return "", nil, err
			}
			return "Записано: " + string(act.After), act, nil
		}
	}
	return "", nil, errors.New("такої дії немає")
}

func (c *Chat) look(s *session, in []byte) (string, error) {
	var q struct {
		What, From, To, Text, S, Group string
		ID                             int64
		Limit                          int
	}
	if json.Unmarshal(in, &q) != nil {
		return "", errors.New("дані не прочитались")
	}
	if !regexp.MustCompile(`^(journal|plans|accounts|mistakes|notes|cfg)$`).MatchString(q.What) {
		return "", errors.New("такого розділу немає")
	}
	d, rows, err := c.doc(s, q.What)
	if err != nil {
		return "", err
	}
	if q.What == "cfg" {
		j, err := json.Marshal(d)
		if len(d) == 0 {
			return "Правила не налаштовано, діють типові: 1% на ідею, 2% на день.", nil
		}
		return string(j), err
	}
	hit := []map[string]any{}
	for _, r := range rows {
		j, _ := json.Marshal(r)
		day, test := str(r["d"]), r["g"] == "Тест"
		if q.ID != 0 && int64(num(r["id"])) != q.ID || q.From != "" && day < q.From || q.To != "" && day > q.To || q.S != "" && r["s"] != q.S ||
			q.Text != "" && !strings.Contains(strings.ToLower(string(j)), strings.ToLower(q.Text)) || q.ID == 0 && (q.Group == "test" && !test || (q.Group == "" || q.Group == "real") && test) {
			continue
		}
		hit = append(hit, r)
	}
	sort.SliceStable(hit, func(i, k int) bool {
		if a, b := str(hit[i]["d"]), str(hit[k]["d"]); a != b {
			return a > b
		}
		return num(hit[i]["id"]) > num(hit[k]["id"])
	})
	out := map[string]any{"found": len(hit)}
	if q.What == "journal" {
		n, R, P, U := map[string]int{}, 0., 0., 0.
		for _, r := range hit {
			n[str(r["s"])]++
			if r["s"] != "O" {
				k := num(r["k"])
				if k == 0 {
					k = 1
				}
				R, P, U = R+num(r["r"]), P+num(r["r"])*k, U+num(r["u"])
			}
		}
		out["summary"] = map[string]any{"by_result": n, "sum_r": round3(R), "sum_percent": round3(P), "sum_usd": round3(U)}
	}
	if q.Limit <= 0 {
		q.Limit = 20
	}
	out["rows"] = hit[:min(len(hit), q.Limit, 100)]
	j, err := json.Marshal(out)
	return string(j), err
}
func round3(f float64) float64 { return math.Round(f*1000) / 1000 }

var (
	reDate = regexp.MustCompile(`^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$`)
	reTime = regexp.MustCompile(`^([01]\d|2[0-3]):[0-5]\d$`)
	reShot = regexp.MustCompile(`<img src='/_blob/[0-9a-f]{32}'>`)
	reTag  = regexp.MustCompile(`(?i)<br\s*/?>`)
)

// clean перевіряє одне поле. Порожнє значення означає «прибрати поле».
func (f chatField) clean(v any) (any, error) {
	bad := func(t string) (any, error) { return nil, fmt.Errorf("поле %s: %s", f.key, t) }
	if v == nil || v == "" {
		return nil, nil
	}
	if f.kind == "num" || f.kind == "int" {
		n, ok := v.(float64)
		if !ok || f.kind == "int" && n != math.Trunc(n) {
			return bad("потрібне число")
		}
		return n, nil
	}
	t, ok := v.(string)
	if !ok {
		return bad("потрібен текст")
	}
	t = strings.TrimSpace(t)
	switch f.kind {
	case "date":
		if !reDate.MatchString(t) {
			return bad("дата має бути РРРР-ММ-ДД")
		}
	case "time":
		if !reTime.MatchString(t) {
			return bad("час має бути ГГ:ХХ")
		}
	case "enum":
		for _, e := range f.enum {
			if e == t {
				return t, nil
			}
		}
		return bad("можна лише " + strings.Join(f.enum, ", "))
	case "rich":
		return strings.ReplaceAll(reTag.ReplaceAllString(t, "\n"), "\n", "<br>"), nil
	}
	return t, nil
}

func (c *Chat) put(s *session, col chatCol, in map[string]any) (*chatAct, error) {
	set, known := map[string]any{}, map[string]bool{"id": true, "shots": true, "test": true}
	var rich string // куди додавати скріни
	for _, f := range col.fields {
		known[f.key] = true
		if f.kind == "rich" && rich == "" {
			rich = f.key
		}
		if v, ok := in[f.key]; ok {
			x, err := f.clean(v)
			if err != nil {
				return nil, err
			}
			set[f.key] = x
		}
	}
	for k := range in {
		if !known[k] {
			return nil, errors.New("немає поля " + k)
		}
	}
	shots, _ := in["shots"].([]any)
	for _, x := range shots {
		if id := str(x); !blobID.MatchString(id) {
			return nil, errors.New("немає такого скріна")
		} else if _, err := os.Stat(c.acc.docPath(s, "b_"+id)); err != nil {
			return nil, errors.New("немає такого скріна")
		}
	}
	if err := c.links(s, col.col, set); err != nil {
		return nil, err
	}
	act := &chatAct{Col: col.col}
	err := c.acc.edit(s, "j_"+col.col, func(d map[string]any) error {
		rows := docRows(d)
		row, at, top := map[string]any{}, -1, 0.
		for i, r := range rows {
			top = max(top, num(r["id"]))
			if in["id"] != nil && num(r["id"]) == num(in["id"]) {
				at = i
				for k, v := range r {
					row[k] = v
				}
				act.Before, _ = json.Marshal(r)
			}
		}
		if in["id"] != nil && at < 0 {
			return fmt.Errorf("запису %v немає", in["id"])
		}
		if row["rp"] != nil {
			return errors.New("цю угоду записав реплей, він сам її оновлює")
		}
		if n := set["n"]; col.col == "accounts" && at >= 0 && n != nil && n != row["n"] {
			return errors.New("назву рахунку користувач змінює сам у журналі: від неї залежать угоди")
		}
		if n := set["n"]; at < 0 && (col.col == "accounts" || col.col == "mistakes") {
			for _, r := range rows {
				if r["n"] == n {
					return fmt.Errorf("%q уже є, номер %v", n, r["id"])
				}
			}
		}
		if at < 0 {
			row["id"] = top + 1
			if col.col == "plans" {
				row["st"] = "Planned"
			}
			if col.col == "journal" {
				row["k"] = 1.
			}
		}
		for k, v := range set {
			if old := str(row[k]); reShot.MatchString(old) { // новий текст не губить старих скрінів
				t := str(v)
				for _, i := range reShot.FindAllString(old, -1) {
					if !strings.Contains(t, i) {
						t += "<br>" + i
					}
				}
				v = strings.TrimPrefix(t, "<br>")
			}
			if v == nil {
				delete(row, k)
			} else {
				row[k] = v
			}
		}
		if t, ok := in["test"].(bool); ok && (col.col == "journal" || col.col == "plans") {
			if delete(row, "g"); t {
				row["g"] = "Тест"
			}
		}
		for _, x := range shots {
			id := str(x)
			if col.col == "plans" {
				l, _ := row["sh"].([]any)
				if !strings.Contains(fmt.Sprint(l), id) {
					row["sh"] = append(append([]any{}, l...), id)
				}
			} else if t := str(row[rich]); !strings.Contains(t, id) {
				row[rich] = strings.TrimPrefix(t+"<br><img src='/_blob/"+id+"'>", "<br>")
			}
		}
		for _, k := range col.need {
			if row[k] == nil {
				return errors.New("бракує поля " + k)
			}
		}
		if col.col == "journal" {
			if err := c.checkTrade(s, row); err != nil {
				return err
			}
		}
		if at < 0 {
			rows = append(rows, row)
		} else {
			rows[at] = row
		}
		d["rows"] = rows
		act.ID = int64(num(row["id"]))
		act.After, _ = json.Marshal(row)
		act.Text = chatTitle(col.col, row, at < 0)
		return nil
	})
	if err != nil {
		return nil, err
	}
	return act, nil
}

// links: акаунт, помилка і план, на які посилається угода, мають існувати.
func (c *Chat) links(s *session, col string, set map[string]any) error {
	if col != "journal" {
		return nil
	}
	for _, l := range [][3]string{{"a", "accounts", "n"}, {"mi", "mistakes", "n"}, {"pl", "plans", "id"}} {
		if set[l[0]] == nil {
			continue
		}
		_, rows, err := c.doc(s, l[1])
		if err != nil {
			return err
		}
		ok := false
		for _, r := range rows {
			ok = ok || r[l[2]] == set[l[0]]
		}
		if !ok {
			return fmt.Errorf("у %s немає %v", l[1], set[l[0]])
		}
	}
	return nil
}

// checkTrade: те саме, що перевіряє форма журналу, і чи сходяться R, ризик і долари.
func (c *Chat) checkTrade(s *session, r map[string]any) error {
	if r["s"] == "B" || r["s"] == "O" {
		if r["r"] == nil {
			r["r"] = 0.
		}
	} else if r["r"] == nil {
		return errors.New("для закритої угоди потрібен r")
	}
	R, k := num(r["r"]), num(r["k"])
	if r["s"] == "L" && R > 0 || r["s"] == "W" && R < 0 {
		return errors.New("знак r не збігається з результатом s")
	}
	if k <= 0 || k > 100 {
		return errors.New("ризик k має бути більшим за нуль")
	}
	if r["u"] != nil && r["s"] != "O" && r["a"] != nil {
		_, acc, err := c.doc(s, "accounts")
		if err != nil {
			return err
		}
		for _, a := range acc {
			if size := num(a["s"]); a["n"] == r["a"] && size > 0 {
				if want := num(r["u"]) / size * 100 / k; math.Abs(want-R)*k > .02 {
					return fmt.Errorf("r × k не дорівнює u / %v × 100: за цих u і k має бути r = %v", size, round3(want))
				}
			}
		}
	}
	return nil
}

func chatTitle(col string, r map[string]any, fresh bool) string {
	what := map[string]string{"journal": "Угода", "plans": "План", "notes": "Нотатка", "mistakes": "Помилка", "accounts": "Рахунок"}[col]
	t := fmt.Sprintf("%s #%v", what, r["id"])
	if !fresh {
		t += " змінено"
	}
	t += ": " + map[bool]string{true: str(r["p"]), false: str(r["n"])}[col == "journal" || col == "plans"]
	if col == "journal" {
		t += map[string]string{"L": " лонг", "S": " шорт"}[str(r["x"])]
		if r["s"] == "O" {
			t += ", відкрита"
		} else {
			t += fmt.Sprintf(", %+gR", round3(num(r["r"])))
		}
		t += fmt.Sprintf(", ризик %g%%", num(r["k"]))
	}
	if d := str(r["d"]); d != "" && col != "accounts" {
		t += ", " + d
	}
	return t
}

// undo повертає запис до стану перед дією бота, якщо його відтоді ніхто не змінював.
func (c *Chat) undo(s *session, a chatAct) error {
	return c.acc.edit(s, "j_"+a.Col, func(d map[string]any) error {
		rows := docRows(d)
		for i, r := range rows {
			if int64(num(r["id"])) != a.ID {
				continue
			}
			if !sameJSON(r, a.After) {
				return errors.New("цей запис відтоді змінено, виправте його в журналі")
			}
			if a.Before == nil {
				d["rows"] = append(rows[:i:i], rows[i+1:]...)
				return nil
			}
			b := map[string]any{}
			if err := json.Unmarshal(a.Before, &b); err != nil {
				return err
			}
			rows[i] = b
			d["rows"] = rows
			return nil
		}
		return errors.New("цього запису вже немає в журналі")
	})
}
