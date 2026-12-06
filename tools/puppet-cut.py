"""Нарезка 2D-персонажа для masks.html (modules/masks/puppet.js).

Вход: папка с картинками персонажа на сплошном зелёном фоне (#00FF00):
  base.png — основа (глаза открыты, рот закрыт), остальные — варианты той же картинки
  (глаза закрыты, рот открыт и т.д.), сделанные правкой основы в нейросети.
Выход в папку персонажа: base.png с прозрачным фоном и накладки-вырезки из вариантов.
Накладка выравнивается по основе (нейросеть могла чуть сдвинуть картинку) по кольцу вокруг области.

  python tools/puppet-cut.py <src> <out> key base.png
  python tools/puppet-cut.py <src> <out> split base.png body.png [chinY [halfW]]   (слои головы и тела)
  python tools/puppet-cut.py <src> <out> patch eyes_closed.png eyesL x y w h [feather]
Печатает JSON слоя для character.json.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter


def load(p):
    return np.asarray(Image.open(p).convert('RGB')).astype(np.float32)


def key(rgb):
    """Зелёный фон в прозрачность, зелёная кайма с краёв убирается."""
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    green = g - np.maximum(r, b)
    a = 1 - np.clip((green - 10) / 45, 0, 1)
    # цвет без примеси фона: C = a·F + (1 − a)·зелёный → F = (C − (1 − a)·зелёный) / a
    bg = np.array([0, 255, 0], np.float32)
    out = (rgb - (1 - a)[..., None] * bg) / np.maximum(a, 0.08)[..., None]
    out = np.where((a < 0.999)[..., None], out, rgb)
    out[..., 1] = np.minimum(out[..., 1], np.maximum(out[..., 0], out[..., 2]) + 12)
    return np.dstack([out, a * 255]).clip(0, 255).astype(np.uint8)


def align(base, var, box, search=24, ring=36):
    """Сдвиг (dx, dy) варианта относительно основы: сравнение кольца вокруг области."""
    x, y, w, h = box
    H, W = base.shape[:2]
    x0, y0 = max(0, x - ring), max(0, y - ring)
    x1, y1 = min(W, x + w + ring), min(H, y + h + ring)
    m = np.ones((y1 - y0, x1 - x0), bool)
    m[y - y0:y - y0 + h, x - x0:x - x0 + w] = False
    ref = base[y0:y1, x0:x1].mean(-1)
    best, bd = None, (0, 0)
    for dy in range(-search, search + 1, 2):
        for dx in range(-search, search + 1, 2):
            if y0 + dy < 0 or x0 + dx < 0 or y1 + dy > H or x1 + dx > W:
                continue
            c = var[y0 + dy:y1 + dy, x0 + dx:x1 + dx].mean(-1)
            e = np.mean((c - ref)[m] ** 2)
            if best is None or e < best:
                best, bd = e, (dx, dy)
    # уточнение с шагом 1
    cx, cy = bd
    for dy in range(cy - 1, cy + 2):
        for dx in range(cx - 1, cx + 2):
            if y0 + dy < 0 or x0 + dx < 0 or y1 + dy > H or x1 + dx > W:
                continue
            c = var[y0 + dy:y1 + dy, x0 + dx:x1 + dx].mean(-1)
            e = np.mean((c - ref)[m] ** 2)
            if e < best:
                best, bd = e, (dx, dy)
    return bd, best


def main():
    src, out, cmd = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3]
    out.mkdir(parents=True, exist_ok=True)
    if cmd == 'key':
        name = sys.argv[4]
        Image.fromarray(key(load(src / name))).save(out / name, optimize=True)
        print(json.dumps({'src': name}))
        return
    if cmd == 'split':
        # split base.png body.png — слой тела (шея и тело без головы и волос, дорисованы нейросетью) и слой головы:
        # голова = всё из основы, что отличается от тела (лицо, волосы поверх плеч, антенны); там, где видно само тело, голова прозрачная
        name, bname = sys.argv[4], sys.argv[5]
        base, body = load(src / name), load(src / bname)
        if body.shape != base.shape:
            body = np.asarray(Image.fromarray(body.astype(np.uint8)).resize(base.shape[1::-1], Image.LANCZOS)).astype(np.float32)
        kb, kbody = key(base), key(body)
        diff = np.sqrt(((base - body) ** 2).sum(-1))
        head_a = np.clip((diff - 18) / 30, 0, 1)
        # ниже подбородка (6-й аргумент, Y) в голове остаются только волосы: светлые и сиреневые, не тёплые (кожа, золото) и не тёмные (одежда)
        if len(sys.argv) > 6:
            chin = int(sys.argv[6])
            r, g, b = base[..., 0], base[..., 1], base[..., 2]
            hairish = np.clip(((r + g + b) / 3 - 85) / 30, 0, 1) * np.clip((b - r + 14) / 12, 0, 1)
            below = np.clip((np.arange(base.shape[0])[:, None] - chin) / 20, 0, 1)
            head_a *= 1 - below * (1 - hairish)
            # 7-й аргумент: полуширина полосы по центру тела, где ниже подбородка волос точно нет (камень, шов)
            if len(sys.argv) > 7:
                hw, W = int(sys.argv[7]), base.shape[1]
                center = np.clip((hw - np.abs(np.arange(W)[None, :] - W / 2)) / 10, 0, 1)
                head_a *= 1 - below * center
        # чуть расширить и смягчить маску головы, чтобы по краю волос не было щелей
        m = Image.fromarray((head_a * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(1.2))
        head_a = np.asarray(m).astype(np.float32) / 255
        head = kb.astype(np.float32)
        head[..., 3] *= head_a
        Image.fromarray(head.clip(0, 255).astype(np.uint8)).save(out / 'head.png', optimize=True)
        Image.fromarray(kbody).save(out / 'body.png', optimize=True)
        print(json.dumps([{'id': 'body', 'src': 'body.png', 'role': 'body'}, {'id': 'head', 'src': 'head.png'}]))
        return
    if cmd == 'patch':
        name, pid = sys.argv[4], sys.argv[5]
        x, y, w, h = map(int, sys.argv[6:10])
        feather = int(sys.argv[10]) if len(sys.argv) > 10 else 14
        base, var = load(src / 'base.png'), load(src / name)
        if var.shape != base.shape:
            var = np.asarray(Image.fromarray(var.astype(np.uint8)).resize(base.shape[1::-1], Image.LANCZOS)).astype(np.float32)
        (dx, dy), err = align(base, var, (x, y, w, h))
        crop = var[y + dy:y + dy + h, x + dx:x + dx + w]
        rgba = key(crop).astype(np.float32)
        # мягкий край: прямоугольник со скруглённым спадом
        yy, xx = np.mgrid[0:h, 0:w]
        d = np.minimum.reduce([xx, yy, w - 1 - xx, h - 1 - yy]).astype(np.float32)
        rgba[..., 3] *= np.clip(d / feather, 0, 1)
        fn = f'{pid}.png'
        Image.fromarray(rgba.clip(0, 255).astype(np.uint8)).save(out / fn, optimize=True)
        print(json.dumps({'id': pid, 'src': fn, 'rect': [x, y, w, h], 'shift': [dx, dy], 'err': round(float(err), 1)}))


if __name__ == '__main__':
    main()
