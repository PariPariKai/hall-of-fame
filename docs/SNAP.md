# Snap-линзы на вебке (проба Camera Kit)

`snap.html` показывает вебку с линзой из Lens Studio через Snap Camera Kit Web SDK.
В OBS это браузерный источник вместо камеры, как `masks.html`. Сейчас это проба: сравнить со своими масками по качеству, задержке и нагрузке.

Ссылка для OBS: `https://pariparikai.github.io/hall-of-fame/snap.html`

Токен и ID группы вводятся на самой странице и хранятся только в браузере, где её открыли (в OBS — в его собственном хранилище). В ссылку и в репозиторий они не попадают.

## Что нужно от Snap (делает стример сам)

1. Войти в Snap-аккаунт на https://my-lenses.snapchat.com/ (тот же, что в Lens Studio).
2. Включить Camera Kit для организации: https://my-lenses.snapchat.com/camera-kit. Организацию после включения поменять нельзя.
3. Во вкладке Apps раздела Camera Kit создать проект. На его странице будут App ID, Group ID и API-токены. Нужен **Staging** токен для **Web**.
4. Lens Scheduler: https://my-lenses.snapchat.com/camera-kit/lens-scheduler. Здесь группы линз и их ID. Для первой пробы подойдёт готовая группа с тестовыми линзами Snap, если она есть в списке.
5. Своя линза: собрать в Lens Studio и загрузить в свою группу (подробно: [Upload Lenses](https://developers.snap.com/camera-kit/ar-content/upload-lenses)).

Staging-токен — для тестов: на картинке может быть надпись Snap о тестовом режиме, у запросов лимиты. Для эфира без пометок нужен Production-токен, его Snap выдаёт после проверки приложения.

## Запуск

1. Открыть `snap.html?setup` в браузере или в OBS через «Взаимодействовать».
2. Вставить токен и Lens Group ID, нажать «Сохранить и запустить».
3. Внизу панели появятся кнопки линз группы. «Скрыть панель» убирает её с кадра.
4. В OBS после настройки ссылка без `?setup`: включится последняя выбранная в панели линза, а если не выбрана, просто камера.

Демо-группа Snap (Demo Lens Group ID на странице проекта): первая линза «Simple Typing Test» — белый экран для набора текста, не для лица. Для пробы лица: Face Landmarks, Face Expressions, CamKit Distort, CamKit Hair Color, CamKit Segmentat.

Параметры ссылки:

| Параметр | Что делает |
|---|---|
| `?setup` | панель настройки и кнопки линз |
| `?debug` | панель и журнал: камера, поворот, линзы, ошибки SDK |
| `?lens=ID` | включить конкретную линзу группы |
| `?cam=Logitech` | камера по части названия |
| `?rotate=90` | повернуть кадр (0, 90, 180, 270). Без параметра берётся поворот, найденный в `masks.html` |
| `?mirror` | зеркально |
| `?fps=30` | частота камеры (по умолчанию 60) |
| `?res=720` | 1280×720 вместо 1920×1080 |

Из кода: `window.snap.set('ID')`, `window.snap.set('none')`, список `window.snap.lenses`.

## Своя линза (Lens Studio + Claude)

Lens Studio 5.25+ сам подключает Claude через встроенный MCP-сервер ([инструкция Snap](https://docs.lensstudio.com/build-with-ai/clad/set-up/developer-mode-with-claude-code)).

1. Lens Studio: войти в Snap-аккаунт, создать проект (для лица подойдёт шаблон Face или Distort), сохранить в `HALL OF FAME RULETKA\lenses\<название>` (вне папки files, то есть вне репозитория сайта).
2. Меню **AI Assistant** > **AI Model Context Protocol (MCP)** > **Configure Server** > **Start Server**. Lens Studio кладёт в папку проекта `.mcp.json` с ключом доступа, наружу он не уходит.
3. Открыть в Claude новую сессию в папке проекта, разрешить сервер `lens-studio`. Lens Studio при этом должен быть открыт с этим проектом.
4. Готовую линзу: **Publish Lens** > организация > Lens Folder (в первый раз **+ Create New Lens Folder**) > видимость **Save As Draft** (только Camera Kit, без ручной модерации) > **Submit**.
5. Lens Folder добавить как Lens Source в [Lens Scheduler](https://my-lenses.snapchat.com/camera-kit/lens-scheduler), линзу — в свою группу. Её ID группы вставить в панель snap.html.

Ограничение: ИИ-инструменты Lens Studio (CLAD) официально рассчитаны на Snapchat и Spectacles, Camera Kit у них в списке «не поддерживается». Сама линза в Camera Kit работать должна, но проверять на snap.html.

## Как устроено

- SDK `@snap/camera-kit` 1.23.1 грузится с esm.sh в виде `?bundle` (без `?bundle` и с jsdelivr зависимости не сходятся, проверено).
- Порядок: токен → группа линз (ошибка токена видна сразу, даже без камеры) → сессия → камера → линза.
- Камера висит боком: кадр поворачивается на холсте и уходит в Camera Kit потоком `captureStream`.
- Ошибка внутри линзы: Snap сам выключает линзу, страница пишет об этом.
- Не подключено: хаос-рулетка, баллы, донаты. Сначала проба качества.

Источники: [Setting up accounts](https://developers.snap.com/camera-kit/getting-started/setting-up-accounts),
[Web configuration](https://developers.snap.com/camera-kit/integrate-sdk/web/web-configuration),
[Camera Kit Web for beginners](https://developers.snap.com/camera-kit/integrate-sdk/web/guides/camera-kit-web-for-beginners),
[npm @snap/camera-kit](https://npmjs.com/package/@snap/camera-kit).
