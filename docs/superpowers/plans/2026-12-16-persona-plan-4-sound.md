# persona — план 4: звук и запуск

> **Для исполнителей-агентов:** ОБЯЗАТЕЛЬНЫЙ ПОД-НАВЫК: superpowers:subagent-driven-development (рекомендуется) или
> superpowers:executing-plans — задачу за задачей. Шаги отмечаются чекбоксами (`- [ ]`).

**Цель:** сайт звучит: у каждой вкладки своя тема-петля, при смене вкладки темы переходят друг в друга, у вкладки под
курсором тема слышна «из-за стены», `sound=on/off` запоминается, щелчки интерфейса и набор в форме слышны; при первом
заходе за визит — экран запуска с терминальным журналом и входом по клику или клавише.

**Архитектура:** звуковой движок `static/js/sound/engine.js` — один объект на страницу, создаётся в `app.js` и
передаётся вкладкам как `ctx.audio`; всё время, таймеры, `AudioContext` и загрузка файлов в него внедряются, поэтому
переходы, отказ через 10 с, удержание темы и «стена» прогоняются в `node --test` на поддельном `AudioContext`. Темы —
бесшовные петли Opus в контейнере WebM, играют из буфера Web Audio; сжатые байты держатся в памяти, распакован только
звучащий буфер. Короткие записи — те же MP3-превью Freesound, байт в байт (время щелчков в спеке измерено по ним).
Экран запуска `static/js/boot.js` — расписание событий из чистых функций плюс тонкий исполнитель.

**Стек:** Zola 0.23.6, Node 24 (`node --test`), Web Audio API, ffmpeg 9.1 (только у автора, для подготовки файлов).

**Спека:** `docs/superpowers/specs/2026-11-25-persona-final-design.md` — «Запуск сайта», «Звук и музыка» (все
подразделы), «Переходы и живые фоны», «Уменьшить движение». Образец поведения — `docs/prototype/index.html`: движок
тем — строки ~2775–3065, щелчки — ~3066–3095, треск неона — ~3105–3225, набор — ~3226–3268, запуск — ~3741–3890, стили
запуска — ~920–942, 1007–1009, 1137.

## Глобальные ограничения

- Весь код — JavaScript, ES-модули, без npm-зависимостей и без сборщика. Логика без DOM — в именованных экспортах,
  покрыта `node --test`.
- Файлы звука лежат на сайте, в `static/audio/`, с готовыми именами (ниже); CI не нужны ни ffmpeg, ни
  `D:\media-pool`. Чужие адреса звука в коде сайта запрещены.
- Пока звук выключен (`persona-sound` = `off`), не скачивается ни один файл из `static/audio/`.
- localStorage `persona-sound`: `off` — выключен, иначе включён; чтение и запись в `try` (в приватном режиме бросает).
  sessionStorage `persona-boot` = `1` — запуск уже был за визит.
- Звуки входа идут прямо на `destination`, мимо общего регулятора; всё остальное — через общий регулятор (`master`,
  0 → 0,9 за 0,8 с при включении, → 0 за 0,6 с при выключении).
- Числа из спеки — дословно: переход тем 1,6 с, отказ 10 с; «стена»: 0,25 с под курсором, тема 0,35 громкости,
  НЧ-фильтр 700 Гц, звучащая тема 0,45 за 0,4 с, уход 0,6 с; вкладка 0,35, щелчок 0,45; набор — 120 мс, высота
  ±8 %, удаление ×0,82, не чаще раза в 22 мс; запуск — тайминги из «Запуск сайта».
- Без JS страница выглядит, как сейчас: всё, что прячет запуск, висит на `html.js.boot`.
- Сайт не публикуется (план 8).
- Коммиты: `тип: строчное предложение о получившемся состоянии`, без тела, с трейлером
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Файлы звука

| Файл в `static/audio/` | Откуда (`D:\media-pool\persona-audio\`, кроме Metta) | Как |
|---|---|---|
| `theme-sxm.webm` | `theme-sxm-limit-70.mp3` | петля, Opus 80 кбит/с, 48 кГц, стерео |
| `theme-etudes.webm` | `theme-etudes-gymnopedie-no-1.mp3` | петля, так же |
| `theme-base.webm` | `theme-base-up-in-the-sky.ogg` | петля, так же |
| `theme-metta.webm` | `docs/prototype/files/metta-theme-loop.opus` | перепаковка без пересжатия (`-c:a copy`) |
| `ui-tab.mp3` | `ui-tab-metronome-tap-54407.mp3` | копия байт в байт |
| `ui-click.mp3` | `ui-click-hover-tick-871921.mp3` | копия |
| `neon-crackle.mp3` | `neon-crackle-trp-574100.mp3` | копия (плану 5 и запуску) |
| `neon-hum.mp3` | `neon-hum-samwd-457438.mp3` | копия (план 5) |
| `ash-brush.mp3` | `ash-brush-rocks-328937.mp3` | копия (план 7) |

Громкость тем выровнена по RMS темы Metta Corpse: −22,85 дБ полной шкалы (измерено ffmpeg `astats`, 2026-12-16).

## Review Focus

- Браузер не дал звук (Escape до входа ничего не делает; клавиша-модификатор или касание без активации оставляет
  `AudioContext` в `suspended`): вход проходит молча за 0,7 с ожидания, звук начинается со следующего жеста — тест
  в задаче 5, движок — задача 2.
- Тема не загрузилась или не декодировалась (старый Safari, обрыв сети): старая уходит через 10 с, сайт работает молча,
  в консоли одно предупреждение, без необработанных отказов промисов — тест в задаче 2.
- Быстрые смены вкладок A → B → A за время перехода: A не перезапускается с начала, а возвращается с того места и той
  громкости, где была; распакованных буферов не больше двух — тест в задаче 2.
- Звук выключили посреди запуска или перехода: всё смолкает за 0,6 с, никакой отложенный таймер потом не включает тему —
  тесты в задачах 2 и 5.
- localStorage или sessionStorage бросает (приватный режим): звук считается включённым, запуск показывается — тест в
  задаче 3.

---

### Задача 1: файлы звука — с автором

Не отдаётся субагенту: исходники лежат у автора, ffmpeg — у автора, швы петель слушает автор. Ведёт контроллер.

**Файлы:**
- Create: `tools/make-audio.mjs`, `tests/make-audio.test.mjs`, `static/audio/*` (таблица «Файлы звука»)

**Interfaces:**
- Produces: файлы из таблицы; `loopGraph({ from, to, overlap, gainDb }) → string` (фильтр ffmpeg),
  `themeArgs(src, out, loop) → string[]`, `LOOPS` — `{ sxm, etudes, base }` по `{ src, from, to, overlap, gainDb }`.

- [ ] **Шаг 1: тест `tests/make-audio.test.mjs`**

```js
test('a loop lays its last overlap seconds over its first, equal-power', () => {
  const g = loopGraph({ from: 2, to: 62, overlap: 3, gainDb: -1.5 });
  assert.match(g, /atrim=start=2:end=62/);
  assert.match(g, /afade=t=in:d=3:curve=qsin/);
  assert.match(g, /afade=t=out:st=57:d=3:curve=qsin/);   // 62 - 2 - 3
  assert.match(g, /volume=-1\.5dB/);
});
test('the theme args take audio only, resample to 48 kHz and encode Opus 80k into WebM', () => {
  const a = themeArgs('in.mp3', 'out.webm', LOOPS.sxm);
  for (const x of ['-map', '0:a:0', '-ar', '48000', '-c:a', 'libopus', '-b:a', '80k', 'out.webm']) assert.ok(a.includes(x), x);
});
```

- [ ] **Шаг 2: `tools/make-audio.mjs`** по образцу `tools/make-etude-videos.mjs` (`FFMPEG` и `AUDIO_SRC` из
  окружения, по умолчанию `ffmpeg` и `D:\media-pool\persona-audio`). Петля длиной `to − from − overlap`: первые
  `overlap` секунд — сумма начала (нарастание `qsin`) и хвоста (затухание `qsin`), дальше середина без изменений; шов
  конца с началом — продолжение хвоста. У Limit 70 в файле обложка-картинка — только `0:a:0`. Metta — `-c:a copy` в
  WebM. Короткие записи — копирование байт в байт.
- [ ] **Шаг 3: точки петель.** Для каждой темы найти тишину в начале и затухание в конце (`silencedetect`,
  огибающая по 50 мс) и взять `from` после вступления тишины, `to` до начала затухания; `overlap` — 3 с, у
  «Gymnopédie» — по фразе: шов попадает на долгую ноту или паузу между фразами, `overlap` 1–2 с. `gainDb` — чтобы
  RMS петли стал −22,85 дБ (замер `astats` после пересжатия, допуск ±0,5 дБ). Записать числа в `LOOPS`.
- [ ] **Шаг 4:** `node --test tests/make-audio.test.mjs` — PASS; `node tools/make-audio.mjs` — печатает имя, длину,
  RMS и размер каждого файла; каждая тема ≤ 5 МБ.
- [ ] **Шаг 5: слушает автор.** Контроллер собирает страницу-проверку в scratchpad (не в репозиторий): по кнопке на
  тему — играет из буфера Web Audio с `loop` с позиции за 8 с до шва. Автор слушает в своём Chrome каждый шов и
  громкость тем относительно друг друга. Замечания — новые числа в `LOOPS`, шаги 4–5 заново.
- [ ] **Шаг 6: коммит** `feat: the site has its own seamless theme loops and sound samples`.

### Задача 2: звуковой движок

**Файлы:**
- Create: `static/js/sound/engine.js`, `tests/helpers/fake-audio.mjs`, `tests/sound-engine.test.mjs`

**Interfaces:**
- Produces (`ctx.audio` — планы 5–7 работают только через него):

```js
export const THEME_OF = { sxm: 'sxm', etudes: 'etudes', metta: 'metta', about: 'base', contact: 'base' };
export function createSound({ createContext, fetchBytes, storage, timers, files }) → audio
// createContext() → AudioContext; fetchBytes(url) → Promise<ArrayBuffer>; storage — localStorage-подобный;
// timers — { set(fn, ms) → id, clear(id) }; files — { theme: { sxm: url, … }, sample: { 'ui-tab': url, … } }
audio.wanted()            // bool: звук не выключен посетителем
audio.live()              // bool: контекст создан и играет
audio.subscribe(fn)       // fn({ wanted, live }) при каждой смене; возвращает отписку
audio.gesture()           // из обработчика жеста: создаёт и будит контекст, master 0 → 0,9 за 0,8 с,
                          // live = true, играет текущую тему (если не hold), затем prefetch всех тем
audio.toggle()            // переключатель: wanted ↔, запись в storage, выкл — master → 0 за 0,6 с и стоп всех
audio.theme(name)         // тема вкладки: при live — переход, иначе запоминает текущую и prefetch
audio.prefetch(name)      // сжатые байты темы, без распаковки (ничего, если !wanted)
audio.preview(name)       // «из-за стены»; audio.endPreview()
audio.hold(on)            // запуск придерживает тему до «> open»
audio.context()           // AudioContext | null
audio.out()               // master GainNode | null
audio.sample(name)        // Promise<AudioBuffer | null>: скачивает и распаковывает один раз; null, если !wanted
audio.play(name, { gain = 1, rate = 1, at = 0, offset = 0, dur, direct = false })
                          // разовое воспроизведение записи через at секунд от currentTime; ничего, если !live;
                          // dur — с затуханием последних 30 мс; direct — мимо master
```

- `tests/helpers/fake-audio.mjs`: `fakeContext()` — `currentTime` двигается вручную (`advance(s)`), узлы
  `GainNode`/`BiquadFilterNode`/`AudioBufferSourceNode` записывают `setValueAtTime`/`linearRampToValueAtTime`/
  `exponentialRampToValueAtTime`, `start(at, offset)`, `stop()`, `connect`; `decodeAudioData` отдаёт буфер с
  `duration` из байтов теста или отказывает; `resume()` — управляемый промис (`state` `running` или остаётся
  `suspended`); `fakeTimers()` — `set`/`clear`/`run(ms)`.

- [ ] **Шаг 1: тесты `tests/sound-engine.test.mjs`** (имена и проверки):
  - `stored off: nothing is fetched and gesture does nothing` — `storage.getItem('persona-sound') === 'off'` → ни
    одного `fetchBytes`, `gesture()` не создаёт контекст, `sample()` → `null`.
  - `gesture starts the current theme and fades the master in` — master `0 → 0.9` за 0,8; источник темы `loop`,
    `start(_, 0)`; её gain `0 → 1` за 1,6, фильтр открыт (≥ 20000).
  - `switching crosses only when the new theme sounds` — пока распаковка новой не закончилась, старая на 1; после —
    обе за 1,6 с в разные стороны; старый источник останавливается после 1,6 с.
  - `a theme that never sounds lets the old one go after 10 s` — `decodeAudioData` отказывает или висит → через
    10 000 мс старая уходит; `console.warn` один раз; нет необработанных отказов.
  - `coming back mid-fade resumes where it was` — A → B → A до конца перехода: у A нет нового `start`, gain идёт от
    текущего значения к 1.
  - `a theme comes back at its offset` — A играла 12 с, ушла; вернулась — `start(_, 12 % duration)`.
  - `only sounding themes stay decoded` — после ухода темы её `AudioBuffer` отпущен (повторное возвращение снова
    вызывает `decodeAudioData` с копией байтов), байты сохранены (повторного `fetchBytes` нет).
  - `hold keeps the theme back until release` — `hold(true)`, `gesture()` → тема не стартует; `hold(false)` →
    стартует.
  - `preview muffles the other theme and ducks the playing one` — `preview('base')`: base gain → 0,35 за 0,5, фильтр
    700; текущая → 0,45 за 0,4; `endPreview()` — base → 0 за 0,6, текущая → 1 за 0,6; `theme('base')` во время
    preview — фильтр открывается и gain → 1 за 1,6 без нового `start`.
  - `toggle off silences everything at once and is remembered` — master → 0 за 0,6, источники остановлены,
    `storage.setItem('persona-sound', 'off')`, отложенный таймер перехода после этого ничего не включает.
  - `storage that throws counts as on` — `getItem` бросает → `wanted() === true`; `setItem` бросает → `toggle()` всё
    равно переключает.
  - `play goes direct when asked` — `play('ui-tab', { direct: true })` подключён к `destination`, иначе к master.
- [ ] **Шаг 2:** `node --test tests/sound-engine.test.mjs` — FAIL (нет модуля).
- [ ] **Шаг 3: `static/js/sound/engine.js`.** Логика переходов — как в прототипе (`player`/`enter`/`leave`/`swap`/
  `preview`), но всё — буферы Web Audio (без `<audio>`): источник → НЧ-фильтр → gain → master. `decodeAudioData`
  получает `bytes.slice(0)` (он отбирает буфер). Распакованный буфер темы отпускается, когда её уход закончился и
  она не под «стеной».
- [ ] **Шаг 4:** тесты — PASS, `npm test` — всё зелёное.
- [ ] **Шаг 5: коммит** `feat: a sound engine plays each tab's theme loop and crosses between them`.

### Задача 3: звук на странице — переключатель, темы вкладок, «стена»

**Файлы:**
- Modify: `static/js/app.js`, `static/js/pages.js` (`makeContext` получает `audio`), `templates/base.html`
- Create: `static/js/sound/wire.js`, `tests/sound-wire.test.mjs`
- Test: `tests/shell.test.mjs` (разметка шапки)

**Interfaces:**
- Consumes: `createSound`, `THEME_OF` (задача 2).
- Produces: `soundFiles(base = '/audio/') → files` (имена из таблицы); `readPref(storage) → bool`;
  `switchLabel(wanted) → 'on' | 'off'`; `installSound(doc, audio)` — жесты, переключатель, «стена»;
  `makeContext(win, route, audio)`.

- [ ] **Шаг 1: тесты.** `tests/sound-wire.test.mjs`: `soundFiles()` даёт ровно девять адресов из таблицы;
  `readPref` — `'off'` → false, иначе и при исключении → true. `tests/shell.test.mjs`: в `<head>` до таблицы стилей
  есть встроенный скрипт, который при `persona-sound` = `off` ставит `html.snd-off` (в `try`); в `#snd` два слова —
  `<b class="s-on">on</b><b class="s-off">off</b>`, CSS показывает одно по `html.snd-off` (надпись верна с первой
  отрисовки, без мигания `on`).
- [ ] **Шаг 2:** FAIL.
- [ ] **Шаг 3: реализация.**
  - `app.js`: `const audio = createSound({ createContext: () => new AudioContext(), fetchBytes: (u) =>
    fetch(u).then((r) => r.arrayBuffer()), storage: localStorage, timers, files: soundFiles() })`; `installSound
    (document, audio)`; в `render()` после смены вкладки — `audio.theme(THEME_OF[next.tab])`; при загрузке —
    `audio.theme(THEME_OF[document.body.dataset.tab])` (это prefetch до жеста).
  - `installSound`: `pointerdown`, `pointerup`, `keydown` на `document` в фазе захвата → `audio.gesture()`, кроме
    цели внутри `#snd`; `#snd` click → `audio.toggle()`; класс `html.snd-off` по `subscribe`;
    `pointerenter` на `.tab[data-p]` только для `pointerType === 'mouse'` → через 250 мс `audio.preview(THEME_OF[p])`,
    если тема не текущая и не идёт запуск (`html.boot`); `pointerleave` — отмена и `endPreview()`.
  - `base.html` и `sass/_shell.scss`: встроенный скрипт и два слова в `#snd` (шаг 1); ширина `.snd b` по-прежнему
    3ch, шапка не сдвигается при переключении.
- [ ] **Шаг 4:** тесты — PASS; `npm test` — зелёный. Проверка в панели браузера (контроллер, звук в панели заглушён
  подменой `AudioContext.prototype.resume`/`destination`): смена вкладок не ломается, `sound=` переключается и
  запоминается, при `off` во вкладке Network нет запросов к `/audio/`.
- [ ] **Шаг 5: коммит** `feat: the header switch turns the tab themes on and off and a hovered tab sounds from behind a wall`.

### Задача 4: щелчки интерфейса, набор, треск неона

**Файлы:**
- Create: `static/js/sound/sfx.js`, `tests/sound-sfx.test.mjs`
- Modify: `static/js/app.js` (подключение)

**Interfaces:**
- Consumes: `audio.play`, `audio.sample`, `audio.wanted`, `audio.live` (задача 2).
- Produces: `clickKind(target, openTab) → 'tab' | 'click' | null`; `typingTick(state, ev, now, rnd) → { state,
  tick: { gain, rate } | null }`; `CRACKLE_TICKS` (секунды из спеки: 1,86; 2,09; 2,245; 2,61; 3,085; 3,135; 3,92;
  4,355; 7,865; 8,23; 8,505; 8,8); `crackle(audio, rnd, { direct })` — два щелчка по 85 мс в 0 и 141 мс, каждый —
  случайный тик из `CRACKLE_TICKS`, пик 0,22–0,34, высота 0,94–1,08 (ограничения 0,9 с и 120 мс — в плане 5);
  `installSfx(doc, audio, { touch })`.

- [ ] **Шаг 1: тесты.** `target` — простые объекты с `closest(sel)`/`matches(sel)` (без DOM):
  - `clickKind`: вкладка другой вкладки → `'tab'`; открытой → `null`; `#snd` → `null`; `input`/`textarea`/`select`/
    `label` → `null`, кроме метки `.cf-drop` → `'click'`; кнопка, ссылка, `summary`, `[role=button]` → `'click'`;
    пункт меню телефона `#mnuOv a[data-p]` → как вкладка.
  - `typingTick`: `insertText` → gain 0,2 ± 15 %, rate 0,92–1,08; `deleteContentBackward` → rate ×0,82;
    `insertFromPaste` → один щелчок; `isComposing` → `null`; второй щелчок раньше 22 мс → `null`; `formatBold` →
    `null`.
  - `crackle`: два вызова `audio.play('neon-crackle', …)` с `offset` из `CRACKLE_TICKS`, `dur` 0,085, второй — через
    0,141 с (параметр `at` относительно `currentTime`); при `!audio.live()` — ни одного.
- [ ] **Шаг 2:** FAIL.
- [ ] **Шаг 3: реализация.** `installSfx`: щелчок в фазе захвата на `click` внутри `.px` (вкладка ещё
  старая, как в прототипе): `'tab'` → `ui-tab` 0,35, `'click'` → `ui-click` 0,45; `change` на `select` →
  `ui-click`; ввод — `typingTick` → `ui-click` с `dur` 0,12 и затуханием последних 30 мс, никогда при `touch`
  (`(hover: none) and (pointer: coarse)`); `focusin` в поле при `wanted` → `audio.sample('ui-click')` (подгрузка).
  Стирание пепла на Metta Corpse не щёлкает — селектор `#p-metta .mc-entry` в `clickKind` → `null` (живой пепел —
  план 7, селектор уже есть в разметке плана 1).
- [ ] **Шаг 4:** тесты — PASS; `npm test` — зелёный.
- [ ] **Шаг 5: коммит** `feat: clicks, tab switches and typing in the form are heard`.

### Задача 5: экран запуска

**Файлы:**
- Create: `static/js/boot.js`, `sass/_boot.scss`, `tests/boot.test.mjs`
- Modify: `templates/base.html` (встроенный скрипт, `#typed`, `#bootlog`), `sass/main.scss`, `static/js/app.js`
- Test: `tests/shell.test.mjs`

**Interfaces:**
- Consumes: `audio` (задача 2: `wanted`, `live`, `gesture`, `hold`, `play`, `sample`, `theme`), `crackle` (задача 4).
- Produces: `shouldBoot({ booted, js }) → bool`; `beforeLogin(rnd) → events`; `afterLogin({ heard, wanted, tabs,
  open, rnd }) → events`; `stillBoot(...)` для «уменьшить движение»; событие — `{ at, kind, … }`, `at` в мс от начала
  фазы; `OPEN_PATH = { about: '/about', sxm: '/sxm-tools', etudes: '/études', metta: '/metta-corpse',
  contact: '/contact' }`; `runBoot(doc, audio, { reduced, now, timers, rnd, storage })`. Пока на `<html>` класс
  `boot`, логотип и вкладки не отвечают на курсор (план 5 проверяет `html.boot`).

- [ ] **Шаг 1: тесты `tests/boot.test.mjs`** (`rnd` подставной):
  - `beforeLogin`: первая буква через 500 мс, шаг 60–130 мс на знак `sxm-sxpxxl`; строка `session` с
    `connecting as sxm-sxpxxl …`, через 450 мс ` ok`; затем `login` с `click or press any key` (класс `wait`).
  - `afterLogin` при `heard`: восемь точек `••••••••` по 55–95 мс, у каждой `play ui-click` 0,22 с высотой
    0,92–1,08, `ok` — `ui-tab` 0,3; строка `tabs` — пять вкладок по 110 мс в порядке шапки, имена `about · sxm-tools ·
    études · metta-corpse · contact`; у `sxm`/`etudes`/`metta` — `crackle`, у `about`/`contact` — `ui-click` 0,16,
    высота 0,84–0,94; `ok` — `ui-tab` 0,26; `sound  on  ok` — `ui-click` 0,2 высота 1,15; `open  /sxm-tools …` —
    `release` (тема входит), ` ok` — `ui-tab` 0,3; затем `reveal`. Все звуки — `direct: true`.
  - прямая ссылка: `open: 'metta'` → строка `open  /metta-corpse`.
  - `afterLogin` при `wanted: false`: ни одного звука, строка `sound  off  click sound=off to turn it on`, ожидания нет.
  - `afterLogin` при `wanted && !heard`: молча, подсказка `plays from your first click · sound=on turns it off`.
  - `stillBoot`: сразу `persona=sxm-sxpxxl`, `session … ok`, немигающее приглашение (класс `hint`); после входа —
    `••••••••  ok` целиком, один `ui-tab`, сразу `reveal` с темой.
  - `shouldBoot`: `booted` → false; sessionStorage бросает → true.
  - `runBoot` на фейковых таймерах: Escape до входа — ничего; любая другая клавиша или щелчок — вход (в том числе
    нажатая, пока печатается имя); после входа щелчок или клавиша — остаток пропускается, страница открыта; контекст
    не проснулся за 700 мс — вход молча, `hold(false)`; `toggle()` во время запуска — дальше ни одного звука.
  - `tests/shell.test.mjs`: в `<head>` до стилей встроенный скрипт ставит `boot` на `<html>`, если нет
    `persona-boot` в sessionStorage (в `try`); в `#page` весь текст вкладки (для поиска и читалок).
- [ ] **Шаг 2:** FAIL.
- [ ] **Шаг 3: реализация.**
  - `base.html`: в шапке `persona=` + `<span id="typed">sxm-sxpxxl</span>` (текст на месте без JS);
    `<div id="bootlog" aria-hidden="true">` в `.px`.
  - `_boot.scss` (по прототипу, строки ~920–942, 1007–1009, 1137): `html.js.boot` — вкладки, `#snd`, `#page` с
    `opacity: 0` и `pointer-events: none`, у шапки нет нижней линии; `#bootlog` по центру (`top` 190 px, на узком —
    150 px, 11,5 px), ключ строки 90 px с `> `, `ok` — `var(--cy)`, `hint` — приглушённый, `wait` — мигание
    1,1 с шагом; `.tube` — включение трубки 0,55 с; `html.reveal #page > *` — подъём на 10 px за 0,6 с, задержки
    0,12 с по порядку; журнал растворяется за 0,4 с. При `prefers-reduced-motion` — без анимаций.
  - `boot.js`: события `beforeLogin`/`afterLogin`/`stillBoot` выполняются по таймерам; вход — `audio.gesture()`
    в самом обработчике жеста, затем ожидание `live()` до 700 мс; `hold(true)` с начала, если `wanted`;
    `release` — `hold(false)`; после `reveal` — `sessionStorage.setItem('persona-boot', '1')`, снять `boot`.
    Записи `ui-click`, `ui-tab`, `neon-crackle` подгружаются при старте запуска, если `wanted`.
  - `app.js`: `runBoot`, если на `<html>` есть `boot`.
- [ ] **Шаг 4:** тесты — PASS; `npm test` — зелёный. Проверка в панели (контроллер, звук заглушён): первый заход —
  журнал и приглашение; щелчок — вход до SXM Tools; повторное открытие в той же вкладке — без запуска; прямая ссылка
  `/contact/` — запуск кончается на Contact; `sound=off` — без ожидания и без запросов к `/audio/`; «уменьшить
  движение» (эмуляция в DevTools) — неподвижный вариант.
- [ ] **Шаг 5: коммит** `feat: the first visit opens with a terminal login that lets the music in`.

### Задача 6: проверка на слух — с автором

Не отдаётся субагенту. Автор слушает в своём Chrome по `zola serve` (`http://127.0.0.1:1111/`), контроллер ведёт.

1. Новая вкладка браузера — запуск: печать имени, приглашение, вход щелчком — точки со щелчками, трещат вкладки
   проектов, тема SXM Tools входит на `> open`.
2. Вкладки по очереди — переходы без тишины и без щелчка на шве; вернуться на вкладку — тема с того же места.
3. Курсор на вкладку шапки 0,25 с — её тема глухо из-за стены, текущая тише; уйти — всё как было; щёлкнуть — стена
   открывается.
4. Щелчки ссылок и кнопок, смена вкладки, набор в форме Contact.
5. `sound=off` — тишина сразу; обновить страницу — запуск без ожидания, `sound=off` сохранён; `sound=on` — тема.
6. Каждая тема играет дольше своей длины — шов петли не слышен; громкость тем ровная.
7. Safari (если есть под рукой) — темы звучат.

Замечания — исправления по ходу, по одному коммиту. Затем итоговое ревью ветки, слияние автором, тег `v0.4.0-alpha`
по слову автора.
