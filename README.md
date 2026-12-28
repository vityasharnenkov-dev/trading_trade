# Training Trade

Тренажер трейдингу: історія свічка за свічкою, угоди, малювання, журнал. Окрема програма для Mac і Windows.

**Скачати:** [для Mac](https://github.com/vityasharnenkov-dev/trading_trade/releases/latest/download/Training-Trade-Mac.pkg) · [для Windows](https://github.com/vityasharnenkov-dev/trading_trade/releases/latest/download/Training-Trade-Setup.exe)

Відкрийте установник і натисніть «Встановити». Програма без платного сертифіката, тому система попередить. На Mac: «Системні параметри» → «Приватність і безпека» → «Усе одно відкрити». На Windows: «Докладніше» → «Усе одно запустити». Далі програма оновлюється сама.

## Як влаштовано

- `web/` — інтерфейс без збірки: `core.js` (дані, індикатори, угоди), `chart.js` (графік), `style.js` і `edit.js` (стилі фігур), `glass.js` (теми), `app.js` (решта).
- `main.go`, `history.go`, `histdata.go`, `lzma.go` — локальна програма: віддає `web/` на 127.0.0.1:8765, відкриває вікно Chrome, качає історію.
- `update.go` — оновлення: інтерфейс береться з гілки `main`, двигун з останнього релізу.

Котирування в репозиторій не викладаємо: дозволу на це від джерел немає. Програма качає їх сама.

Історія зберігається в `~/Library/Application Support/TrainingTrade` (Mac) або `%AppData%\TrainingTrade` (Windows). Джерела: HistData, Dukascopy. ES і Nasdaq — індексні CFD, не ф'ючерси CME.

## Як випустити оновлення

1. Змінили щось у `web/` — запустіть `python3 tools/stamp.py`, закомітьте й запуште в `main`. Відкриті програми підхоплять зміну приблизно за дві хвилини.
2. Змінили код Go — підніміть номер у `VERSION`, далі те саме. GitHub Actions збере реліз, програма замінить двигун сама. Якщо інтерфейсу потрібен новий двигун, підніміть і `NEEDS`.

Перевірка: `go test ./...`. Збірка вручну: `./build.sh`.
