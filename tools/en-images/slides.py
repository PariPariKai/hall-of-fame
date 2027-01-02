"""Английские картинки экспериментов: PariPariVault, Anti-HDR, Clip Factory, «Спаси кошку», PariCPU и карточки для соцсетей.
StreamFit — отдельно, в streamfit.mjs (сначала он: его картинка нужна для карточек).

  python tools/en-images/slides.py            — всё
  python tools/en-images/slides.py vault      — одно: vault | antihdr | clips | cat | cpu | share

Исходники: английские скриншоты Vault лежат в его проекте (VAULT), у Anti-HDR — в его репозитории на GitHub (ANTIHDR — папка с docs/images),
остальное берётся из русских картинок на сайте. Нужны Edge и Pillow.
"""
import os, re, subprocess, sys, tempfile
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
EXP = os.path.join(ROOT, 'experiments')
VAULT = os.environ.get('VAULT', 'E:/Claude  Projects/TikTok Archive/promo/screenshots/0.3.34/en')
ANTIHDR = os.environ.get('ANTIHDR', '')
EDGE = r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
TMP = tempfile.mkdtemp(prefix='en-images-').replace('\\', '/')
exp = lambda *p: os.path.join(EXP, *p)
rgb = lambda p: Image.open(p).convert('RGB')

# Сверху слева на карточке метки, снизу точки: верхние 130px и нижние 60px без текста
CSS = """*{box-sizing:border-box;margin:0}body{width:1600px;height:900px;overflow:hidden;position:relative;font-family:'Segoe UI';color:#fff;
background:radial-gradient(900px 700px at 85% 90%,#6b1f4d 0,transparent 70%),radial-gradient(900px 700px at 10% 0,#33206b 0,transparent 70%),#150d2b}
.t{position:absolute;left:80px;top:226px;width:600px;z-index:5}
h1{font-size:84px;line-height:1.04;font-weight:800;letter-spacing:-1px}h1 b{color:#ff6f98}
p{font-size:42px;line-height:1.25;color:#d9cfee;margin-top:28px}
.w{position:absolute;border-radius:22px;border:2px solid #ffffff33;box-shadow:0 30px 80px #000a;overflow:hidden}.w img{display:block;width:100%}"""

def crop(src, box, name):
    rgb(src).crop(box).save(f'{TMP}/{name}.png')

def shot(body, out, size=(1600, 900), quality=86, css=''):
    page, png = f'{TMP}/page.html', f'{TMP}/shot.png'
    with open(page, 'w', encoding='utf-8') as f:
        f.write(f'<!doctype html><meta charset=utf-8><style>{CSS}{css}</style>{body}')
    subprocess.run([EDGE, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files', f'--user-data-dir={TMP}/prof',
                    f'--window-size={size[0]},{size[1]}', f'--screenshot={png}', f'file:///{page}'], capture_output=True, timeout=90, check=True)
    im = rgb(png).crop((0, 0) + size)
    im.save(out, quality=quality, **({'method': 6} if out.endswith('.webp') else {'optimize': True}))
    os.remove(png)
    print(os.path.relpath(out, ROOT), os.path.getsize(out) // 1024, 'KB')

def slide(title, sub, rest):
    return f'<div class="t"><h1>{title}</h1><p>{sub}</p></div>{rest}'
def window(name, left, top, width, style=''):
    return f'<div class="w" style="left:{left}px;top:{top}px;width:{width}px;{style}"><img src="{name}.png"></div>'

def vault():
    v = lambda n: f'{VAULT}/{n}.png'
    crop(v('window-grid'), (0, 0, 2464, 1540), 'grid')
    crop(v('window-search'), (300, 90, 1560, 980), 'search')
    crop(v('window-translate'), (552, 98, 1914, 1447), 'tr')
    crop(v('window-translate'), (1322, 790, 1896, 1370), 'trz')
    crop(v('window-channels'), (900, 100, 2464, 1210), 'ch')
    for i, x in enumerate((328, 632, 936)): crop(v('window-gone'), (x, 250, x + 283, 750), f'g{i}')
    skins = ('plum', 'indigo', 'forest', 'cherry', 'classic')
    for s in skins: crop(v('skin-' + s), (0, 0, 2400, 2000), s)
    strips = ''.join(f'<div style="position:absolute;left:{700 + i * 170}px;top:170px;width:170px;height:640px;background:url({s}.png) -{i * 170}px 0/850px auto;{"border-left:3px solid #fff;" if i else ""}"></div>' for i, s in enumerate(skins))
    out = lambda n: exp('kaivault', f'en-0{n}.webp')
    shot(slide('PariPari<br><b>Vault</b>', 'All your TikTok likes on your PC. With search', window('grid', 700, 190, 1350)), out(1))
    shot(slide('Finds <b>words</b> said in videos', 'And the text on the screen too', window('search', 700, 190, 840)), out(2))
    shot(slide('The chef said <b>what?</b>', 'Translates right on your PC, offline', window('tr', 700, 150, 680) + window('trz', 1020, 270, 520, 'border-color:#ff6f98')), out(3))
    shot(slide('Saves whole <b>channels</b>', 'And looks for new videos by itself', window('ch', 700, 190, 840)), out(4))
    shot(slide('Deleted? <b>Still yours</b>', 'The video lives on your own disk', window('g1', 690, 270, 290, 'transform:rotate(-5deg)') + window('g2', 1250, 270, 290, 'transform:rotate(5deg)') + window('g0', 965, 220, 300)), out(5))
    shot(slide('5 colors <b>to pick from</b>', 'And 10 languages', strips), out(6))

def antihdr():
    if not ANTIHDR: sys.exit('Anti-HDR: укажи папку с interface-en.png и palettes-en.png в переменной ANTIHDR')
    ui, pal = rgb(f'{ANTIHDR}/interface-en.png'), rgb(f'{ANTIHDR}/palettes-en.png')
    def back(k): return ImageEnhance.Brightness(ui.resize((1600, 900)).filter(ImageFilter.GaussianBlur(60))).enhance(k)
    def put(c, im, w, x, y):
        im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
        s = Image.new('L', c.size, 0); ImageDraw.Draw(s).rectangle((x, y + 14, x + im.width, y + im.height + 14), fill=170)
        c.paste((0, 0, 0), (0, 0), s.filter(ImageFilter.GaussianBlur(28))); c.paste(im, (x, y))
    a = back(.5); put(a, ui, 1050, 275, 172)
    b = back(.45); put(b, pal, 1100, 250, 345)
    ImageDraw.Draw(b).text((800, 262), '5 themes, 348 palettes', font=ImageFont.truetype('C:/Windows/Fonts/segoeuib.ttf', 88), fill='white', anchor='mm')
    for n, im in ((2, a), (3, b)): im.save(exp('anti-hdr', f'en-0{n}.webp'), quality=88, method=6)

def clips():
    # Интерфейс пока русский, поэтому показываем места, где почти нет слов
    c = lambda n: exp('clip-factory', f'v2-0{n}.webp')
    crop(c(1), (150, 207, 1540, 545), 'crew')
    crop(c(2), (480, 170, 1120, 530), 'robot')
    crop(c(4), (60, 445, 1600, 800), 'line')
    crop(c(5), (60, 445, 1600, 800), 'memes')
    crop(c(6), (160, 262, 1440, 826), 'posts')
    crop(c(7), (150, 500, 1540, 830), 'chart')
    css = '.t{width:1300px;top:150px}p{margin-top:16px}'
    fade = '-webkit-mask-image:linear-gradient(180deg,#000 60%,transparent)'
    out = lambda n: exp('clip-factory', f'en-0{n}.webp')
    shot(slide('Clip <b>Factory</b>', 'The stream ends, the robots start cutting clips', '<img src="crew.png" style="position:absolute;left:0;top:450px;width:1600px;-webkit-mask-image:linear-gradient(180deg,transparent,#000 12%,#000 82%,transparent)">'), out(1), css=css)
    shot(slide('Drop a link.<br><b>Go make tea</b>', 'The crew finds the funny bits, argues and edits', window('robot', 860, 250, 680)), out(2))
    shot(slide('Its own <b>editor</b>', 'Subtitles, effects, transitions, freeze frames', window('line', 80, 440, 1440)), out(3), css=css)
    shot(slide('Memes? <b>Right in the timeline</b>', 'Pictures, sounds, zooms to the beat', window('memes', 80, 440, 1440)), out(4), css=css)
    shot(slide('Captions for <b>4 platforms</b>', 'TikTok, YouTube Shorts, Instagram and X', window('posts', 80, 400, 1440, fade)), out(5), css=css)
    shot(slide('Counts <b>your views</b>', 'And learns what works', window('chart', 80, 400, 1440)), out(6), css=css)

def cat():
    im = rgb(exp('spasi-koshku', 'cover.webp'))
    # Русские буквы светлые и почти одного цвета: находим их, захватываем обводку и затягиваем соседним фоном
    box = (130, 740, 1385, 905)
    hole = Image.new('L', im.size, 0)
    hole.paste(Image.eval(im.crop(box).split()[0], lambda v: 255 if v > 200 else 0), box)
    hole = hole.filter(ImageFilter.MaxFilter(35))
    area = (60, 640, 1480, 1000)
    bg, hole = im.crop(area), hole.crop(area)
    keep = hole.point(lambda v: 255 - v)
    fill = Image.new('RGB', bg.size)
    for r in (64, 32, 16, 8, 4):   # от грубого к точному: размытый фон, поделённый на размытую маску
        part, weight = (Image.composite(bg, Image.new('RGB', bg.size), keep).filter(ImageFilter.GaussianBlur(r)), keep.filter(ImageFilter.GaussianBlur(r)))
        norm = Image.merge('RGB', [Image.frombytes('L', bg.size, bytes(min(255, c * 255 // w) if w > 12 else 0 for c, w in zip(ch.tobytes(), weight.tobytes()))) for ch in part.split()])
        fill.paste(norm, (0, 0), weight.point(lambda w: 255 if w > 40 else 0))
    im.paste(Image.composite(fill, bg, hole.filter(ImageFilter.GaussianBlur(2))), area[:2])
    ImageDraw.Draw(im).text((754, 824), 'SAVE THE CAT!', font=ImageFont.truetype('C:/Windows/Fonts/segoeuib.ttf', 168), fill=(255, 214, 153), stroke_width=12, stroke_fill=(18, 12, 6), anchor='mm')
    im.save(exp('spasi-koshku', 'en-cover.webp'), quality=88, method=6)

def cpu():
    words = {'спокойно': 'chill', 'тепло': 'warm', 'горячо': 'hot', 'Температура CPU и GPU': 'CPU and GPU temperature', 'прямо у часов': 'right by the clock',
             'PariCPU: значки температуры CPU и GPU в трее рядом с часами': 'PariCPU: CPU and GPU temperature icons by the clock', 'PariCPU: значки CPU и GPU при 45, 68 и 86 °C': 'PariCPU: CPU and GPU icons at 45, 68 and 86 °C'}
    for src, n in (('tray-01', 1), ('colors-02', 2)):
        with open(exp('paricpu', src + '.svg'), encoding='utf-8') as f: s = f.read()
        for a, b in words.items(): s = s.replace(a, b)
        if re.search('[а-яА-Я]', s): sys.exit(f'PariCPU: в {src}.svg осталась русская надпись')
        with open(exp('paricpu', f'en-0{n}.svg'), 'w', encoding='utf-8', newline='\n') as f: f.write(s)

def share():
    """Картинка под ссылкой в соцсетях, 1200×630."""
    for lang, title, sub, pics in (
        ('ru', 'Программы, игры и моды.<br><b>Бесплатно</b>', 'Собрал с нейросетями для себя', ('kaivault/v3-01', 'streamfit/fit3-02', 'anti-hdr/v2-01', 'clip-factory/v2-01')),
        ('en', 'Apps, games and mods.<br><b>All free</b>', 'I built them with AI for myself', ('kaivault/en-01', 'streamfit/en-02', 'anti-hdr/v2-01', 'clip-factory/en-01'))):
        for i, p in enumerate(pics): rgb(exp(p + '.webp')).save(f'{TMP}/p{i}.png')
        tiles = ''.join(window(f'p{i}', (610, 910)[i % 2], (60, 330)[i // 2] + (i % 2) * 40, 420, 'transform:rotate(-4deg)') for i in range(4))
        body = f'<div class="t"><h1>{title}</h1><p>{sub}</p><p class="n">PariPariKai</p></div>{tiles}'
        css = 'body{width:1200px;height:630px;background:radial-gradient(700px 500px at 95% 100%,#1f4b6b 0,transparent 70%),radial-gradient(700px 500px at 0 0,#33206b 0,transparent 70%),#0e1220}.t{left:56px;top:96px;width:540px}h1{font-size:66px}h1 b{color:#FAC775}p{font-size:31px;margin-top:20px}.n{color:#FAC775;font-weight:700;letter-spacing:2px;margin-top:44px}'
        shot(body, exp(f'share-{lang}.jpg'), (1200, 630), 88, css)

JOBS = {'vault': vault, 'antihdr': antihdr, 'clips': clips, 'cat': cat, 'cpu': cpu, 'share': share}
for name in sys.argv[1:] or JOBS: JOBS[name]()
