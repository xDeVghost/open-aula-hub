<div align="center">

# Open Aula Hub

**Лёгкий, быстрый и полностью локальный конфигуратор на Rust + Tauri 2 для магнитной клавиатуры AULA HERO 68 HE**

Без рекламы, магазина, облаков, сплеш-экранов и 200-мегабайтного Electron.

[![Latest Release](https://img.shields.io/github/v/release/xDeVghost/open-aula-hub?label=Release&color=0ea5e9)](https://github.com/xDeVghost/open-aula-hub/releases/latest)
[![Platform](https://img.shields.io/badge/Windows-x64-0078D6?logo=windows&logoColor=white)](https://github.com/xDeVghost/open-aula-hub/releases/latest)
[![Built with Rust](https://img.shields.io/badge/Rust-Tauri%202-orange?logo=rust&logoColor=white)](https://tauri.app/)
[![License: MIT](https://img.shields.io/badge/License-MIT-emerald.svg)](LICENSE)

<br />

<a href="https://github.com/xDeVghost/open-aula-hub/releases/latest/download/OpenAulaHub-Setup.exe">
  <img src="https://img.shields.io/badge/⬇_СКАЧАТЬ_УСТАНОВЩИК_(Windows_x64)-0284c7?style=for-the-badge" alt="Скачать установщик Open Aula Hub" height="44" />
</a>

<sub>Прямая загрузка: <code>OpenAulaHub-Setup.exe</code> · все версии в <a href="https://github.com/xDeVghost/open-aula-hub/releases/latest">GitHub Releases</a> · автообновление встроено в приложение</sub>

</div>

---

![Open Aula Hub — Основная подсветка](docs/screenshots/lighting-main.png)

## Поддерживаемые клавиатуры

| Модель | Подключение | USB VID / PID | Протокол | Статус |
| :--- | :--- | :--- | :--- | :--- |
| **AULA HERO 68 HE** | USB (провод) | `372E : 103E` | `kb_by_v3_wired` | ✅ **Полная поддержка** |
| Другие проводные магнитные AULA (HERO 84 HE, WIN60 / WIN68 HE и др.) | USB (провод) | `372E : *` (`UsagePage FF60`) | `kb_by_v3_wired` | 🧪 Экспериментальный режим (схема показана для 68%) |

> [!NOTE]
> Обычные механические (не-HE) клавиатуры и беспроводные донглы с другим протоколом пока не поддерживаются. При подключении неподдерживаемого устройства приложение безопасно сообщит, что клавиатура не обнаружена, и ничего не отправит.

---

## Возможности

- **Полная поддержка подсветки** — все 20 эффектов основной подсветки, **боковая подсветка / верхний RGB-лайтбокс (Side Light)**, поклавишная раскраска (Per-Key) и синхронизация параметров с клавиатуры
- **Магнитный ход (Hall Effect)** — точка срабатывания, Rapid Trigger (раздельная настройка нажатия и отпускания), мёртвые зоны, выбор свитча, калибровка и быстрый **Live-тест хода** прямо на схеме клавиш
- **6 игровых функций с интерактивными тестами** — SOCD (Snap Tap), DKS (4 действия по ходу), MPT (3 точки глубины), MT (Тап / Удержание), TGL (фиксация), END (срабатывание при отпускании)
- **Игры и режимы** — автоматическое переключение профилей/пресетов по запущенным `.exe` процессам Windows (с автовозвратом и резервной копией), сворачивание в системный трей и автозапуск с Windows
- **Профили** — управление 3 встроенными слотами памяти клавиатуры + неограниченная библиотека редактируемых профилей на ПК с автосохранением и экспортом/импортом JSON
- **Клавиши, слои и макросы** — переназначение `Win / Fn / Fn1`, запись макросов с клавиатуры и готовые шаблоны
- **Частота опроса до 8 кГц** и системные переключатели (`Win Lock`, `macOS`, адаптивная калибровка, фильтр дребезга)
- **Лёгкий и приватный** — нативное ядро на Rust (`~3.8 МБ` установщик вместо `~213 МБ` официального Aula Hub), 100% локально (offline-first), тёмная и светлая темы
- **Встроенные обновления** — криптографически подписанные (Ed25519) обновления через GitHub Releases прямо из раздела «Настройки»

---

## Скриншоты

<details>
<summary><b>Показать ещё скриншоты (Лайтбокс, Магнитный ход, Игры и режимы, SOCD)</b></summary>
<br />

| Лайтбокс (Side Light) | Магнитный ход (HE) |
| :---: | :---: |
| ![Лайтбокс](docs/screenshots/lighting-side.png) | ![Магнитный ход](docs/screenshots/actuation.png) |

| Игры и режимы (автопереключение) | Игровые функции (SOCD / Snap Tap) |
| :---: | :---: |
| ![Игры и режимы](docs/screenshots/games.png) | ![SOCD](docs/screenshots/advanced-socd.png) |

</details>

---

## Безопасность, антивирусы и Windows SmartScreen

Open Aula Hub — бесплатный open-source проект. Установщик **не подписан платным коммерческим сертификатом Authenticode/EV**, поэтому при первом запуске Windows SmartScreen может показать предупреждение *«Система Windows защитила ваш компьютер»*.

- Для запуска нажмите **«Подробнее» → «Выполнить в любом случае»**.
- Встроенные **автообновления подписаны криптографическим ключом Ed25519** (публичный ключ встроен в приложение — подменить файл обновления невозможно).
- Вы можете сверить контрольную сумму **SHA-256**, указанную в описании каждого релиза, или собрать приложение самостоятельно из исходного кода ниже.

> [!TIP]
> Перед запуском Open Aula Hub закройте официальный **Aula Hub** — оба приложения работают с одним и тем же USB HID-интерфейсом.

---

## Хотите поддержку вашей модели?

Если у вас другая магнитная клавиатура **AULA** (например, `HERO 84 HE`, `WIN60 HE`, `WIN68 HE` и т.д.) и вы хотите, чтобы мы добавили её раскладку и полную поддержку:

1. **Создайте [Issue](https://github.com/xDeVghost/open-aula-hub/issues/new)** с названием модели (например: `Поддержка AULA HERO 84 HE`).
2. Приложите **VID и PID** вашей клавиатуры — это можно получить в PowerShell (только чтение, никаких изменений):
   ```powershell
   Get-PnpDevice -Class HIDClass -Status OK |
     Where-Object { $_.InstanceId -match 'VID_372E' } |
     Select-Object FriendlyName, InstanceId | Format-List
   ```
   *(Если `VID_372E` ничего не вернул — найдите клавиатуру в «Диспетчере устройств» → «Устройства HID» → «Свойства» → «Сведения» → «ИД оборудования».)*
3. Если у вас установлен Rust, можно также запустить **строго read-only** диагностику (ничего не записывает в клавиатуру) и прикрепить её вывод:
   ```powershell
   cargo test -p aula-hid -- --ignored --nocapture
   ```
4. Укажите, есть ли у вашей модели **боковая подсветка / RGB-лайтбокс**, и готовы ли вы протестировать тестовую сборку.

---

## Сборка из исходного кода

Требования: **Windows 10/11 (x64)**, [Rust (stable)](https://rustup.rs/), [Node.js 20+](https://nodejs.org/).

```powershell
git clone https://github.com/xDeVghost/open-aula-hub.git
cd open-aula-hub

# Установка зависимостей фронтенда
npm install

# Юнит- и golden-тесты протокола (без записи на клавиатуру)
cargo test --workspace

# Проверка фронтенда и сборка установщика (NSIS)
npx tauri build
```

Готовый установщик появится в `target\release\bundle\nsis\`.

---

## Структура проекта

- `crates/aula-protocol/` — pure-Rust реализация 64-байтного протокола `kb_by_v3_wired` (без OS-зависимостей) + golden-тесты
- `crates/aula-hid/` — нативный Windows HID-транспорт на `hidapi`
- `src-tauri/` — бэкенд Tauri 2 (трей, автозапуск Windows, монитор процессов для игровых режимов, библиотека профилей, автообновления)
- `src/` — фронтенд на React 19 + TypeScript + Vite 6 + Tailwind CSS v4

---

## Лицензия

Проект распространяется под лицензией [MIT](LICENSE).  
Open Aula Hub является независимым open-source проектом и не аффилирован с брендом AULA.
