#!/usr/bin/env python3
"""
Hakiaura V5 Soft-Pixel Live Mascot Builder (Half-Body & Full-Body Sitting)
Processes 8 soft sel-out pixel-art 2x2 sheets (2048x2048 on #00FF00 chroma green) into:
- Cleanly chroma-keyed, green-despilled, 160-color lossless WebP multi-frame sprite strips
- Half-body mode (--mode half, 96x92 @ 2x): bottom edge locked flush to composer top rim
- Full-body sitting mode (--mode sit, 96x116 @ 2x): constant head-crown scale & seat-line lock
  so hips stay glued to the composer rim while both legs dangle and swing freely in front!
- Dual-theme (dark Moss Forest + light Sunlit Cream) 2x verification boards with green rim guide

Examples:
  py tools/mascot-pipeline/build-mascot-v5.py --skin-id hakimi-pixel --mode half ^
    --raw-dir _aux/assets/hakimi-live-v5 --fix-typing-tail --strip-working-wood
  py tools/mascot-pipeline/build-mascot-v5.py --skin-id hakimi-sit-pixel --mode sit ^
    --raw-dir _aux/assets/hakimi-sit-v5 --clones-from hakimi-pixel
  py tools/mascot-pipeline/build-mascot-v5.py --skin-id xiaoyu-pixel --mode half ^
    --raw-dir _aux/assets/xiaoyu-live-v5
  py tools/mascot-pipeline/build-mascot-v5.py --skin-id xiaoyu-sit-pixel --mode sit ^
    --raw-dir _aux/assets/xiaoyu-sit-v5 --clones-from xiaoyu-pixel
"""

from __future__ import annotations

import argparse
import json
import math
import subprocess
from collections import deque
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

from PIL import Image, ImageDraw


def is_chroma_green(r: int, g: int, b: int) -> bool:
    mx = max(r, b)
    return g >= 110 and (g - mx) >= 42 and g > r * 1.25 and g > b * 1.25


def is_green_halo(r: int, g: int, b: int) -> bool:
    mx = max(r, b)
    return g >= 85 and (g - mx) >= 22 and g > r * 1.12 and g > b * 1.12


def is_wood_bar(r: int, g: int, b: int) -> bool:
    return (110 <= r <= 198) and (72 <= g <= 138) and (48 <= b <= 108) and (r - b) >= 42 and (r - g) >= 28


def detect_bottom_wood_bar(cell: Image.Image) -> bool:
    rgba = cell.convert("RGBA")
    cw, ch = rgba.size
    pix = rgba.load()
    wood_hits = 0
    total = 0
    for y in range(int(ch * 0.94), ch - 1):
        for x in range(int(cw * 0.05), int(cw * 0.95), 2):
            r, g, b, _ = pix[x, y]
            total += 1
            if is_wood_bar(r, g, b):
                wood_hits += 1
    return total > 0 and (wood_hits / total) > 0.35


def chroma_key_cell(cell: Image.Image, strip_wood: bool = False) -> Image.Image:
    rgba = cell.convert("RGBA")
    cw, ch = rgba.size
    pix = rgba.load()

    if strip_wood:
        cut_y = int(ch * 0.926)
        for y in range(cut_y, ch):
            for x in range(cw):
                pix[x, y] = (0, 255, 0, 255)
        for y in range(int(ch * 0.905), cut_y):
            for x in range(cw):
                r, g, b, _ = pix[x, y]
                if is_wood_bar(r, g, b):
                    pix[x, y] = (0, 255, 0, 255)

    visited = bytearray(cw * ch)
    q: deque[Tuple[int, int]] = deque()

    def try_seed(x: int, y: int) -> None:
        idx = y * cw + x
        if visited[idx]:
            return
        r, g, b, _ = pix[x, y]
        if is_chroma_green(r, g, b):
            visited[idx] = 1
            q.append((x, y))

    for x in range(cw):
        try_seed(x, 0)
        try_seed(x, ch - 1)
    for y in range(ch):
        try_seed(0, y)
        try_seed(cw - 1, y)

    while q:
        x, y = q.popleft()
        pix[x, y] = (0, 0, 0, 0)
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if 0 <= nx < cw and 0 <= ny < ch:
                idx = ny * cw + nx
                if not visited[idx]:
                    r, g, b, _ = pix[nx, ny]
                    if is_chroma_green(r, g, b):
                        visited[idx] = 1
                        q.append((nx, ny))

    # Remove enclosed pure-green islands (gaps between hair locks, arms, legs, props, tail)
    for y in range(1, ch - 1):
        for x in range(1, cw - 1):
            r, g, b, a = pix[x, y]
            if a > 0 and g >= 150 and (g - max(r, b)) >= 80 and r < 115 and b < 115:
                pix[x, y] = (0, 0, 0, 0)

    # 2-pass perimeter halo cleanup + smooth green despill
    for _ in range(2):
        to_clear: List[Tuple[int, int]] = []
        for y in range(ch):
            for x in range(cw):
                r, g, b, a = pix[x, y]
                if a == 0:
                    continue
                touches_bg = False
                for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                    if nx < 0 or nx >= cw or ny < 0 or ny >= ch or pix[nx, ny][3] == 0:
                        touches_bg = True
                        break
                if touches_bg:
                    if is_green_halo(r, g, b):
                        to_clear.append((x, y))
                    elif g > max(r, b) + 6:
                        ng = int(round((r + b) * 0.5))
                        pix[x, y] = (r, min(g, ng + 4), b, a)
        for x, y in to_clear:
            pix[x, y] = (0, 0, 0, 0)

    # Final gentle despill near transparent boundary
    for y in range(ch):
        for x in range(cw):
            r, g, b, a = pix[x, y]
            if a == 0:
                continue
            if g > max(r, b) + 18 and g > 120:
                near_bg = False
                for oy in range(-2, 3):
                    for ox in range(-2, 3):
                        nx, ny = x + ox, y + oy
                        if 0 <= nx < cw and 0 <= ny < ch and pix[nx, ny][3] == 0:
                            near_bg = True
                            break
                    if near_bg:
                        break
                if near_bg:
                    pix[x, y] = (r, int(round(max(r, b))), b, a)

    return rgba


def split_2x2(path: Path, cell_size: int = 256) -> List[Image.Image]:
    im = Image.open(path).convert("RGBA")
    iw, ih = im.size
    hw, hh = iw // 2, ih // 2
    cells = [
        im.crop((0, 0, hw, hh)),
        im.crop((hw, 0, iw, hh)),
        im.crop((0, hh, hw, ih)),
        im.crop((hw, hh, iw, ih)),
    ]
    return [c.resize((cell_size, cell_size), Image.Resampling.BOX) for c in cells]


def pad_rgb_into_alpha(im: Image.Image, passes: int = 3) -> Image.Image:
    w, h = im.size
    src = im.copy()
    for _ in range(passes):
        nxt = src.copy()
        sp = src.load()
        np = nxt.load()
        for y in range(h):
            for x in range(w):
                if sp[x, y][3] > 0:
                    continue
                rs = gs = bs = cnt = 0
                for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                    if 0 <= nx < w and 0 <= ny < h and sp[nx, ny][3] > 0:
                        rs += sp[nx, ny][0]
                        gs += sp[nx, ny][1]
                        bs += sp[nx, ny][2]
                        cnt += 1
                if cnt > 0:
                    np[x, y] = (rs // cnt, gs // cnt, bs // cnt, 255)
        src = nxt
    return src


def clean_floating_bottom_artifacts(im: Image.Image) -> Image.Image:
    cw, ch = im.size
    pix = im.load()
    for y in range(ch - 3, ch):
        non_t = sum(1 for x in range(cw) if pix[x, y][3] > 0)
        if non_t > int(cw * 0.96):
            for x in range(cw):
                pix[x, y] = (0, 0, 0, 0)
    return im


def measure_head_band(im: Image.Image) -> Tuple[float, int]:
    """
    Find robust horizontal head center (cx) and crown top (crown_y) from the upper body,
    ignoring narrow stray sparkles, raised wands, or thin ahoge tips.
    """
    w, h = im.size
    pix = im.load()
    row_spans: List[Tuple[int, int, int]] = []
    for y in range(h):
        xs = [x for x in range(w) if pix[x, y][3] > 180]
        if len(xs) >= 14:  # wide enough to be head/headdress/ears, not thin ahoge or sparkle
            row_spans.append((y, xs[0], xs[-1]))
    if not row_spans:
        bbox = im.getbbox()
        if not bbox:
            return w / 2.0, 0
        return (bbox[0] + bbox[2]) / 2.0, bbox[1]
    crown_y = row_spans[0][0]
    # Average horizontal center over the head core (top 30..75px below crown)
    head_rows = [r for r in row_spans if crown_y + 12 <= r[0] <= crown_y + 62]
    if not head_rows:
        head_rows = row_spans[:20]
    cx = sum((r[1] + r[2]) * 0.5 for r in head_rows) / len(head_rows)
    return cx, crown_y


def resize_soft_hard_alpha(crop: Image.Image, nw: int, nh: int) -> Image.Image:
    rgb_pad = pad_rgb_into_alpha(crop)
    rgb_small = rgb_pad.resize((nw, nh), Image.Resampling.LANCZOS)
    alpha_small = crop.getchannel("A").resize((nw, nh), Image.Resampling.BILINEAR)

    out_small = Image.new("RGBA", (nw, nh), (0, 0, 0, 0))
    sp_rgb = rgb_small.load()
    sp_a = alpha_small.load()
    sp_out = out_small.load()
    for y in range(nh):
        for x in range(nw):
            a = sp_a[x, y]
            if a >= 135:
                r, g, b = sp_rgb[x, y][:3]
                if a < 220 and g > max(r, b) + 12:
                    g = int(round((r + b) * 0.5))
                sp_out[x, y] = (r, g, b, 255)
    return out_small


def normalize_half_body(
    im: Image.Image,
    out_w: int,
    out_h: int,
    target_h: int = 88,
    align_bottom: bool = True,
    use_head_cx: bool = True,
) -> Image.Image:
    im = clean_floating_bottom_artifacts(im)
    bbox = im.getbbox()
    if not bbox:
        return Image.new("RGBA", (out_w, out_h), (0, 0, 0, 0))
    crop = im.crop(bbox)
    cw, ch = crop.size

    scale = min((out_w - 4) / max(1, cw), target_h / max(1, ch))
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    out_small = resize_soft_hard_alpha(crop, nw, nh)

    if use_head_cx:
        sp = out_small.load()
        xs = [x for y in range(max(1, int(nh * 0.45))) for x in range(nw) if sp[x, y][3] > 0]
        head_cx = (min(xs) + max(xs)) / 2.0 if xs else nw / 2.0
    else:
        head_cx = nw / 2.0

    ox = max(0, min(out_w - nw, int(round(out_w // 2 - head_cx))))
    oy = (out_h - nh) if align_bottom else max(1, (out_h - nh) // 2)

    canvas = Image.new("RGBA", (out_w, out_h), (0, 0, 0, 0))
    canvas.alpha_composite(out_small, (ox, oy))
    return canvas


def normalize_sitting_body(
    im: Image.Image,
    out_w: int,
    out_h: int,
    fixed_scale: float,
    crown_target_y: int = 10,
    dy_nudge: int = 0,
) -> Image.Image:
    """
    Full-body sitting normalization:
    Uses a CONSTANT scale factor derived from idle[0] and anchors the head crown horizontally & vertically,
    so the character's head and seated hips stay 100% locked to the composer rim even when legs kick up
    or arms raise high in celebration!
    """
    im = clean_floating_bottom_artifacts(im)
    bbox = im.getbbox()
    if not bbox:
        return Image.new("RGBA", (out_w, out_h), (0, 0, 0, 0))
    head_cx_raw, crown_y_raw = measure_head_band(im)
    crop = im.crop(bbox)
    cw, ch = crop.size

    # Cap scale only if an extra-wide pose (e.g. arms wide open) would clip canvas width
    eff_scale = min(fixed_scale, (out_w - 2) / max(1, cw))
    nw = max(1, int(round(cw * eff_scale)))
    nh = max(1, int(round(ch * eff_scale)))
    out_small = resize_soft_hard_alpha(crop, nw, nh)

    # Map measured head center & crown y into resized crop coordinates
    head_cx_s = (head_cx_raw - bbox[0]) * eff_scale
    crown_y_s = (crown_y_raw - bbox[1]) * eff_scale

    ox = int(round((out_w // 2) - head_cx_s))
    ox = max(0, min(out_w - nw, ox))
    oy = int(round(crown_target_y - crown_y_s)) + dy_nudge
    oy = max(0, min(out_h - nh, oy))

    canvas = Image.new("RGBA", (out_w, out_h), (0, 0, 0, 0))
    canvas.alpha_composite(out_small, (ox, oy))
    return canvas


def fix_typing_tail_consistency(cells: List[Image.Image]) -> List[Image.Image]:
    fixed = [c.copy() for c in cells]
    cw, ch = fixed[0].size

    p0 = fixed[0].load()
    for y in range(int(ch * 0.35), int(ch * 0.72)):
        for x in range(0, int(cw * 0.21)):
            if p0[x, y][3] == 0:
                continue
            if x < int(cw * 0.145) or (y < int(ch * 0.62) and x < int(cw * 0.19)):
                p0[x, y] = (0, 0, 0, 0)

    donor = fixed[2]
    tail_patch = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
    pd = donor.load()
    pt = tail_patch.load()
    for y in range(int(ch * 0.40), int(ch * 0.90)):
        for x in range(int(cw * 0.795), cw):
            if pd[x, y][3] > 0:
                pt[x, y] = pd[x, y]

    for idx, shift in ((0, (-3, 4)), (1, (-1, 2))):
        base = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
        base.alpha_composite(tail_patch, shift)
        base.alpha_composite(fixed[idx], (0, 0))
        fixed[idx] = base
    return fixed


def make_subtle_bounce_frame(
    im: Image.Image,
    dx: int = 0,
    dy: int = 0,
    squash_px: int = 0,
    sparkle_pts: Optional[Sequence[Tuple[int, int, Tuple[int, int, int, int]]]] = None,
    keep_bottom: bool = True,
) -> Image.Image:
    out_w, out_h = im.size
    out = Image.new("RGBA", (out_w, out_h), (0, 0, 0, 0))
    if squash_px != 0:
        nh = max(20, out_h - squash_px)
        scaled = im.resize((out_w, nh), Image.Resampling.NEAREST)
        oy = (out_h - nh) if keep_bottom else ((out_h - nh) // 2 + dy)
        out.alpha_composite(scaled, (dx, oy))
    else:
        out.alpha_composite(im, (dx, dy))

    if sparkle_pts:
        px = out.load()
        for sx, sy, col in sparkle_pts:
            for ox, oy in ((0, 0), (-1, 0), (1, 0), (0, -1), (0, 1)):
                tx, ty = sx + ox, sy + oy
                if 0 <= tx < out_w and 0 <= ty < out_h:
                    px[tx, ty] = (col[0], col[1], col[2], 255)
    return out


def save_webp_lossless(im: Image.Image, out_webp: Path, tmp_png: Path, max_colors: int = 160) -> int:
    tmp_png.parent.mkdir(parents=True, exist_ok=True)
    alpha = im.getchannel("A")
    rgb = (
        im.convert("RGB")
        .quantize(colors=max_colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
        .convert("RGBA")
    )
    rgb.putalpha(alpha)
    rgb.save(tmp_png, "PNG")
    out_webp.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        ["cwebp", "-quiet", "-lossless", "-z", "6", "-exact", str(tmp_png), "-o", str(out_webp)],
        check=True,
    )
    return out_webp.stat().st_size


def main() -> None:
    parser = argparse.ArgumentParser(description="Build Hakiaura V5 soft-pixel live mascot strips (half or sitting).")
    parser.add_argument("--skin-id", required=True, help="Exact target skin ID (e.g. hakimi-pixel, hakimi-sit-pixel, xiaoyu-pixel, xiaoyu-sit-pixel).")
    parser.add_argument("--mode", choices=["half", "sit"], default="half", help="Layout mode: half (96x92) or sit (96x116).")
    parser.add_argument("--raw-dir", required=True, help="Directory containing the 8 raw 2x2 sheets.")
    parser.add_argument("--clones-from", default=None, help="Optional skin ID to copy clone_*.webp from.")
    parser.add_argument("--width", type=int, default=None, help="Logical width override.")
    parser.add_argument("--height", type=int, default=None, help="Logical height override.")
    parser.add_argument("--seat-y", type=int, default=80, help="Sitting mode visual seat-line Y in logical pixels for verification guide (default 80).")
    parser.add_argument("--colors", type=int, default=160, help="Adaptive palette colors per strip (default 160).")
    parser.add_argument("--fix-typing-tail", action="store_true", help="Fix typing cell 0 left tail / cell 1 missing tail.")
    parser.add_argument("--strip-working-wood", action="store_true", help="Force strip flat brown desk bar on sheet_working_raw.png.")
    args = parser.parse_args()

    repo = Path(__file__).resolve().parents[2]
    raw_dir = Path(args.raw_dir)
    if not raw_dir.is_absolute():
        raw_dir = (repo / raw_dir).resolve()

    is_sit = args.mode == "sit"
    W = args.width if args.width is not None else 96
    H = args.height if args.height is not None else (116 if is_sit else 92)

    skin_id = args.skin_id
    skin_dir = repo / "assets" / "mascot" / skin_id
    sprites_dir = skin_dir / "sprites"
    sprites_dir.mkdir(parents=True, exist_ok=True)
    tmp_dir = raw_dir / "tmp_soft_png"
    tmp_dir.mkdir(parents=True, exist_ok=True)

    # Preserve existing clone_*.webp before cleaning old V4 sprites!
    preserved_clones: Dict[str, bytes] = {}
    for idx in range(3):
        cf = sprites_dir / f"clone_{idx}.webp"
        if cf.exists():
            preserved_clones[f"clone_{idx}.webp"] = cf.read_bytes()
    if args.clones_from:
        src_clones = repo / "assets" / "mascot" / args.clones_from / "sprites"
        for idx in range(3):
            cf = src_clones / f"clone_{idx}.webp"
            if cf.exists():
                preserved_clones[f"clone_{idx}.webp"] = cf.read_bytes()

    # Clean stale V4 body_*/part_* sprites in target sprites directory
    for old_f in sprites_dir.glob("*.webp"):
        old_f.unlink(missing_ok=True)

    print(f"[{skin_id}] ({args.mode}, {W}x{H}) Processing 8 soft-pixel sheets from {raw_dir}...", flush=True)

    idle_raw = split_2x2(raw_dir / "sheet_idle_raw.png")
    typing_raw = split_2x2(raw_dir / "sheet_typing_raw.png")
    working_raw = split_2x2(raw_dir / "sheet_working_raw.png")
    tl_raw = split_2x2(raw_dir / "sheet_think_listen_raw.png")
    rs_raw = split_2x2(raw_dir / "sheet_read_search_raw.png")
    he_raw = split_2x2(raw_dir / "sheet_happy_eat_raw.png")
    ss_raw = split_2x2(raw_dir / "sheet_shy_sleep_raw.png")
    drama_raw = split_2x2(raw_dir / "sheet_drama_raw.png")
    extra_raw = split_2x2(raw_dir / "sheet_work_extra_raw.png")

    strip_wood = args.strip_working_wood or (not is_sit and any(detect_bottom_wood_bar(c) for c in working_raw))
    if strip_wood:
        print(f"[{skin_id}] Stripping bottom wooden bar on sheet_working_raw.png", flush=True)

    idle_cells = [chroma_key_cell(c) for c in idle_raw]
    typing_cells = [chroma_key_cell(c) for c in typing_raw]
    if args.fix_typing_tail:
        typing_cells = fix_typing_tail_consistency(typing_cells)
    working_cells = [chroma_key_cell(c, strip_wood=strip_wood) for c in working_raw]
    tl_cells = [chroma_key_cell(c) for c in tl_raw]
    rs_cells = [chroma_key_cell(c) for c in rs_raw]
    he_cells = [chroma_key_cell(c) for c in he_raw]
    ss_cells = [chroma_key_cell(c) for c in ss_raw]
    drama_cells = [chroma_key_cell(c) for c in drama_raw]
    extra_cells = [chroma_key_cell(c) for c in extra_raw]

    if is_sit:
        # Derive constant reference scale from idle[0] so head & seated hips NEVER jump across poses!
        ref_bbox = idle_cells[0].getbbox() or (0, 0, 256, 256)
        ref_h = max(1, ref_bbox[3] - ref_bbox[1])
        fixed_scale = 110.0 / ref_h
        norm = lambda c, dy=0: normalize_sitting_body(c, W, H, fixed_scale=fixed_scale, crown_target_y=10, dy_nudge=dy)

        idle_f = [norm(c) for c in idle_cells]
        typing_f = [norm(c) for c in typing_cells]
        working_f = [norm(c) for c in working_cells]
        think_f = [norm(tl_cells[0]), norm(tl_cells[1])]
        listen_f = [norm(tl_cells[2]), norm(tl_cells[3])]
        read_f = [norm(rs_cells[0]), norm(rs_cells[1])]
        search_f = [norm(rs_cells[2]), norm(rs_cells[3])]
        happy_f = [norm(he_cells[0]), norm(he_cells[1]), norm(extra_cells[3])]
        eat_f = [norm(he_cells[2]), norm(he_cells[3])]
        shy_f = [norm(ss_cells[0]), norm(ss_cells[1])]
        sleep_f = [norm(ss_cells[2], dy=2), norm(ss_cells[3], dy=2)]
        err_0 = norm(drama_cells[0])
        hiss_0 = norm(drama_cells[1])
        sulk_0 = norm(drama_cells[2])
        drag_0 = norm(drama_cells[3])
        draw_0 = norm(extra_cells[0])
        deleg_0 = norm(extra_cells[1])
        compact_0 = norm(extra_cells[2])
    else:
        norm = lambda c, th=88, ab=True, uh=True: normalize_half_body(
            c, out_w=W, out_h=H, target_h=th, align_bottom=ab, use_head_cx=uh
        )
        idle_f = [norm(c, 88) for c in idle_cells]
        typing_f = [norm(c, 88) for c in typing_cells]
        working_f = [norm(c, 88) for c in working_cells]
        think_f = [norm(tl_cells[0], 88), norm(tl_cells[1], 88)]
        listen_f = [norm(tl_cells[2], 88), norm(tl_cells[3], 88)]
        read_f = [norm(rs_cells[0], 88), norm(rs_cells[1], 88)]
        search_f = [norm(rs_cells[2], 88), norm(rs_cells[3], 88)]
        happy_f = [norm(he_cells[0], 88), norm(he_cells[1], 88), norm(extra_cells[3], 88)]
        eat_f = [norm(he_cells[2], 88), norm(he_cells[3], 88)]
        shy_f = [norm(ss_cells[0], 88), norm(ss_cells[1], 88)]
        sleep_f = [norm(ss_cells[2], 72), norm(ss_cells[3], 72)]
        err_0 = norm(drama_cells[0], 88)
        hiss_0 = norm(drama_cells[1], 88)
        sulk_0 = norm(drama_cells[2], 88)
        drag_0 = norm(drama_cells[3], 88, ab=False, uh=False)
        draw_0 = norm(extra_cells[0], 88)
        deleg_0 = norm(extra_cells[1], 88)
        compact_0 = norm(extra_cells[2], 86)

    STAR_GOLD = (255, 236, 130, 255)
    STAR_CYAN = (146, 232, 255, 255)
    STAR_PINK = (255, 168, 240, 255)
    kb = not is_sit

    clips: Dict[str, Tuple[List[Image.Image], int]] = {
        "idle": ([idle_f[0], idle_f[1], idle_f[0], idle_f[2], idle_f[0], idle_f[3]], 340),
        "typing": (typing_f, 185),
        "working": (working_f, 220),
        "thinking": ([
            think_f[0],
            make_subtle_bounce_frame(think_f[0], squash_px=1, keep_bottom=kb),
            think_f[1],
            make_subtle_bounce_frame(think_f[1], sparkle_pts=[(74, 20, STAR_GOLD)], keep_bottom=kb),
        ], 340),
        "listening": ([
            listen_f[0],
            listen_f[1],
            make_subtle_bounce_frame(listen_f[0], squash_px=1, keep_bottom=kb),
            listen_f[1],
        ], 300),
        "reading": ([
            read_f[0],
            make_subtle_bounce_frame(read_f[0], squash_px=1, keep_bottom=kb),
            read_f[1],
            make_subtle_bounce_frame(read_f[1], sparkle_pts=[(48, 56, STAR_GOLD)], keep_bottom=kb),
        ], 320),
        "searching": ([
            search_f[0],
            make_subtle_bounce_frame(search_f[0], sparkle_pts=[(24, 50, STAR_CYAN)], keep_bottom=kb),
            search_f[1],
            make_subtle_bounce_frame(search_f[1], sparkle_pts=[(72, 50, STAR_CYAN)], keep_bottom=kb),
        ], 300),
        "happy": ([happy_f[0], happy_f[1], happy_f[2], happy_f[1]], 240),
        "eating": ([
            eat_f[0],
            make_subtle_bounce_frame(eat_f[0], squash_px=1, keep_bottom=kb),
            eat_f[1],
            make_subtle_bounce_frame(eat_f[1], squash_px=1, sparkle_pts=[(64, 46, STAR_GOLD)], keep_bottom=kb),
        ], 260),
        "shy": ([
            shy_f[0],
            make_subtle_bounce_frame(shy_f[0], dx=-1, keep_bottom=kb),
            shy_f[1],
            make_subtle_bounce_frame(shy_f[1], dx=1, sparkle_pts=[(72, 34, STAR_PINK)], keep_bottom=kb),
        ], 320),
        "sleeping": ([
            sleep_f[0],
            make_subtle_bounce_frame(sleep_f[0], squash_px=1, keep_bottom=kb),
            sleep_f[1],
            make_subtle_bounce_frame(sleep_f[1], squash_px=1, keep_bottom=kb),
        ], 420),
        "drawing": ([
            draw_0,
            make_subtle_bounce_frame(draw_0, dx=-1, sparkle_pts=[(18, 34, STAR_PINK), (23, 28, STAR_CYAN)], keep_bottom=kb),
            make_subtle_bounce_frame(draw_0, squash_px=1, sparkle_pts=[(21, 30, STAR_GOLD)], keep_bottom=kb),
            make_subtle_bounce_frame(draw_0, dx=1, sparkle_pts=[(16, 38, STAR_CYAN)], keep_bottom=kb),
        ], 200),
        "delegating": ([
            deleg_0,
            make_subtle_bounce_frame(deleg_0, dx=-1, sparkle_pts=[(26, 20, STAR_GOLD), (34, 15, STAR_CYAN)], keep_bottom=kb),
            make_subtle_bounce_frame(deleg_0, squash_px=1, sparkle_pts=[(22, 26, STAR_PINK), (30, 18, STAR_GOLD)], keep_bottom=kb),
            make_subtle_bounce_frame(deleg_0, dx=1, sparkle_pts=[(28, 16, STAR_CYAN)], keep_bottom=kb),
        ], 200),
        "compacting": ([
            compact_0,
            make_subtle_bounce_frame(compact_0, squash_px=2, keep_bottom=kb),
            make_subtle_bounce_frame(compact_0, squash_px=3, keep_bottom=kb),
            make_subtle_bounce_frame(compact_0, squash_px=2, keep_bottom=kb),
        ], 170),
        "error": ([
            err_0,
            make_subtle_bounce_frame(err_0, dx=-2, keep_bottom=kb),
            make_subtle_bounce_frame(err_0, dx=2, squash_px=1, keep_bottom=kb),
            make_subtle_bounce_frame(err_0, dx=-1, keep_bottom=kb),
        ], 130),
        "hiss": ([
            hiss_0,
            make_subtle_bounce_frame(hiss_0, dx=-1, squash_px=1, keep_bottom=kb),
            make_subtle_bounce_frame(hiss_0, dx=1, keep_bottom=kb),
            make_subtle_bounce_frame(hiss_0, squash_px=2, keep_bottom=kb),
        ], 150),
        "sulk": ([
            sulk_0,
            make_subtle_bounce_frame(sulk_0, dx=-1, keep_bottom=kb),
            sulk_0,
            make_subtle_bounce_frame(sulk_0, dx=1, keep_bottom=kb),
        ], 300),
        "drag": ([
            make_subtle_bounce_frame(drag_0, dx=-1, dy=0, keep_bottom=False),
            make_subtle_bounce_frame(drag_0, dx=0, dy=1, keep_bottom=False),
            make_subtle_bounce_frame(drag_0, dx=1, dy=0, keep_bottom=False),
            make_subtle_bounce_frame(drag_0, dx=0, dy=-1, keep_bottom=False),
        ], 190),
    }

    # Optional V6 per-pose extra variant sheets (auto-detected if present in raw_dir)
    variant_clips_added: List[str] = []
    optional_pairs = [
        ("sheet_idle_var1_raw.png", [
            ("idle_tea", 0, 1, 88, 340, "gentle", [(48, 42, STAR_GOLD)]),
            ("idle_stretch", 2, 3, 91, 360, "stretch", [(22, 18, STAR_PINK), (74, 18, STAR_GOLD)]),
        ]),
        ("sheet_idle_var2_raw.png", [
            ("idle_play", 0, 1, 88, 290, "sway", [(28, 32, STAR_GOLD), (68, 30, STAR_PINK)]),
            ("idle_music", 2, 3, 88, 310, "sway", [(22, 22, STAR_PINK), (74, 20, STAR_CYAN)]),
        ]),
        ("sheet_think_var_raw.png", [
            ("thinking_pen", 0, 1, 88, 330, "gentle", [(32, 32, STAR_GOLD)]),
            ("thinking_holo", 2, 3, 88, 310, "gentle", [(26, 48, STAR_CYAN), (34, 42, STAR_GOLD)]),
        ]),
        ("sheet_type_work_var_raw.png", [
            ("typing_rush", 0, 1, 88, 150, "rush", [(34, 64, STAR_GOLD), (56, 62, STAR_CYAN)]),
            ("working_term", 2, 3, 88, 240, "gentle", [(28, 52, STAR_CYAN)]),
        ]),
        ("sheet_listen_read_var_raw.png", [
            ("listening_notes", 0, 1, 88, 300, "gentle", [(44, 56, STAR_GOLD)]),
            ("reading_scroll", 2, 3, 88, 320, "gentle", [(48, 58, STAR_GOLD)]),
        ]),
        ("sheet_sleep_happy_var_raw.png", [
            ("sleeping_dream", 0, 1, 72, 430, "sleep", None),
            ("happy_wink", 2, 3, 88, 240, "cheer", [(24, 28, STAR_GOLD), (74, 26, STAR_PINK)]),
        ]),
        ("sheet_drama_var_raw.png", [
            ("error_dizzy", 0, 1, 88, 175, "shake", None),
            ("sulk_peek", 2, 3, 88, 340, "sulk", None),
        ]),
    ]

    for sheet_name, specs in optional_pairs:
        sheet_path = raw_dir / sheet_name
        if not sheet_path.exists():
            continue
        raw_cells = split_2x2(sheet_path)
        keyed = [chroma_key_cell(c) for c in raw_cells]
        for clip_key, i0, i1, half_th, ms, style, sparks in specs:
            if is_sit:
                dy_n = 2 if clip_key.startswith("sleeping") else 0
                f0 = norm(keyed[i0], dy=dy_n)
                f1 = norm(keyed[i1], dy=dy_n)
            else:
                f0 = norm(keyed[i0], half_th)
                f1 = norm(keyed[i1], half_th)

            sp0 = [sparks[0]] if sparks and len(sparks) >= 1 else None
            sp1 = [sparks[-1]] if sparks and len(sparks) >= 1 else None
            if style == "sway":
                seq = [
                    f0,
                    make_subtle_bounce_frame(f0, dx=-1, squash_px=1, keep_bottom=kb),
                    f1,
                    make_subtle_bounce_frame(f1, dx=1, sparkle_pts=sp1, keep_bottom=kb),
                ]
            elif style == "rush":
                seq = [
                    f0,
                    make_subtle_bounce_frame(f0, squash_px=1, sparkle_pts=sp0, keep_bottom=kb),
                    f1,
                    make_subtle_bounce_frame(f1, dx=1, squash_px=1, sparkle_pts=sp1, keep_bottom=kb),
                ]
            elif style == "cheer":
                seq = [
                    f0,
                    make_subtle_bounce_frame(f0, squash_px=1, sparkle_pts=sp0, keep_bottom=kb),
                    f1,
                    make_subtle_bounce_frame(f1, squash_px=1, sparkle_pts=sp1, keep_bottom=kb),
                ]
            elif style == "shake":
                seq = [
                    f0,
                    make_subtle_bounce_frame(f0, dx=-1, squash_px=1, keep_bottom=kb),
                    f1,
                    make_subtle_bounce_frame(f1, dx=1, keep_bottom=kb),
                ]
            elif style == "sulk":
                seq = [
                    f0,
                    make_subtle_bounce_frame(f0, squash_px=1, keep_bottom=kb),
                    f1,
                    make_subtle_bounce_frame(f1, squash_px=1, keep_bottom=kb),
                ]
            elif style == "stretch":
                seq = [
                    f0,
                    make_subtle_bounce_frame(f0, squash_px=1, keep_bottom=kb),
                    f1,
                    make_subtle_bounce_frame(f1, sparkle_pts=sp1, keep_bottom=kb),
                ]
            elif style == "sleep":
                seq = [
                    f0,
                    make_subtle_bounce_frame(f0, squash_px=1, keep_bottom=kb),
                    f1,
                    make_subtle_bounce_frame(f1, squash_px=1, keep_bottom=kb),
                ]
            else:
                seq = [
                    f0,
                    make_subtle_bounce_frame(f0, squash_px=1, keep_bottom=kb),
                    f1,
                    make_subtle_bounce_frame(f1, sparkle_pts=sp1, keep_bottom=kb),
                ]
            clips[clip_key] = (seq, ms)
            variant_clips_added.append(clip_key)

    clips_meta: Dict[str, dict] = {}
    bodies_meta: Dict[str, str] = {}
    total_bytes = 0

    for pose, (frames, ms) in clips.items():
        strip = Image.new("RGBA", (W * len(frames), H), (0, 0, 0, 0))
        for i, fr in enumerate(frames):
            strip.alpha_composite(fr, (i * W, 0))
        fname = f"clip_{pose}.webp"
        sz = save_webp_lossless(strip, sprites_dir / fname, tmp_dir / f"clip_{pose}.png", max_colors=args.colors)
        total_bytes += sz
        clips_meta[pose] = {"file": fname, "frames": len(frames), "ms": ms}
        if pose in ("idle", "happy"):
            bf = f"body_{pose}.webp"
            bsz = save_webp_lossless(frames[0], sprites_dir / bf, tmp_dir / f"body_{pose}.png", max_colors=args.colors)
            total_bytes += bsz
            bodies_meta[pose] = bf

    clones_list: List[str] = []
    for fname in sorted(preserved_clones.keys()):
        dst = sprites_dir / fname
        dst.write_bytes(preserved_clones[fname])
        clones_list.append(fname)
        total_bytes += dst.stat().st_size

    manifest = {
        "id": skin_id,
        "format": f"live-strip-v5-{args.mode}",
        "width": W,
        "height": H,
        "clips": clips_meta,
        "bodies": bodies_meta,
        "parts": {},
        "clones": clones_list,
    }
    (skin_dir / "skin.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"[{skin_id}] Exported {len(clips)} strips to {skin_dir} ({total_bytes / 1024:.1f} KB total)", flush=True)

    # Dual-theme 2x verification boards (green horizontal guide marks composer top rim!)
    verify_poses = [
        ("idle", 0), ("idle", 5), ("typing", 1), ("typing", 3),
        ("working", 0), ("working", 2), ("working", 3), ("happy", 0),
        ("happy", 2), ("eating", 0), ("eating", 2), ("reading", 2),
        ("searching", 0), ("thinking", 1), ("listening", 1), ("shy", 2),
        ("sleeping", 2), ("drawing", 1), ("delegating", 1), ("compacting", 2),
        ("error", 0), ("hiss", 0), ("sulk", 0), ("drag", 0),
    ]
    sc = 2
    cols = 6
    rows = math.ceil(len(verify_poses) / cols)
    pad = 10
    cw_cell = W * sc + pad * 2
    ch_cell = H * sc + pad * 2 + 16
    rim_y = args.seat_y * sc if is_sit else H * sc

    for bg_name, bg_col, txt_col in (
        ("proof_soft_dark.png", (20, 31, 26, 255), (225, 240, 230, 255)),
        ("proof_soft_light.png", (248, 241, 230, 255), (64, 52, 42, 255)),
    ):
        board = Image.new("RGBA", (cols * cw_cell, rows * ch_cell), bg_col)
        dr = ImageDraw.Draw(board)
        for idx, (pose, fi) in enumerate(verify_poses):
            fr = clips[pose][0][fi]
            up = fr.resize((W * sc, H * sc), Image.Resampling.NEAREST)
            r, c = idx // cols, idx % cols
            ox, oy = c * cw_cell + pad, r * ch_cell + pad + 14
            # Draw composer top rim line BEHIND sitting character so dangling legs hang naturally in front of it!
            dr.line([(ox, oy + rim_y), (ox + W * sc, oy + rim_y)], fill=(96, 210, 152, 220), width=2)
            board.alpha_composite(up, (ox, oy))
            dr.text((ox, r * ch_cell + 2), f"{pose}[{fi}]", fill=txt_col)
        out_p = raw_dir / bg_name
        board.save(out_p, "PNG")
        print(f"[{skin_id}] Wrote {out_p}", flush=True)

    if variant_clips_added:
        v_entries = []
        for ck in variant_clips_added:
            v_entries.append((ck, 0))
            v_entries.append((ck, 2))
        v_cols = 7
        v_rows = math.ceil(len(v_entries) / v_cols)
        for bg_name, bg_col, txt_col in (
            ("proof_variants_dark.png", (20, 31, 26, 255), (225, 240, 230, 255)),
            ("proof_variants_light.png", (248, 241, 230, 255), (64, 52, 42, 255)),
        ):
            board = Image.new("RGBA", (v_cols * cw_cell, v_rows * ch_cell), bg_col)
            dr = ImageDraw.Draw(board)
            for idx, (pose, fi) in enumerate(v_entries):
                fr = clips[pose][0][fi]
                up = fr.resize((W * sc, H * sc), Image.Resampling.NEAREST)
                r, c = idx // v_cols, idx % v_cols
                ox, oy = c * cw_cell + pad, r * ch_cell + pad + 14
                dr.line([(ox, oy + rim_y), (ox + W * sc, oy + rim_y)], fill=(96, 210, 152, 220), width=2)
                board.alpha_composite(up, (ox, oy))
                dr.text((ox, r * ch_cell + 2), f"{pose}[{fi}]", fill=txt_col)
            out_p = raw_dir / bg_name
            board.save(out_p, "PNG")
            print(f"[{skin_id}] Wrote {out_p}", flush=True)


if __name__ == "__main__":
    main()
