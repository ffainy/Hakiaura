#!/usr/bin/env python3
"""
Hakiaura V5 Soft-Pixel Live Mascot Builder (Multi-Character Reusable Pipeline)
Processes 8 soft sel-out pixel-art 2x2 sheets (2048x2048 on #00FF00 chroma green) into:
- Cleanly chroma-keyed, green-despilled, bottom-locked soft-pixel sprites (default 96x92 @ 2x)
- Preserves creamy sel-out colored outlines (zero harsh black borders) across dark & light themes
- Adaptive palette quantization + lossless WebP sprite strips (~160-180 KB total for all 18 states)
- Dual-theme (dark Moss Forest + light Sunlit Cream) 2x verification contact sheets

Example:
  py tools/mascot-pipeline/build-mascot-v5.py ^
    --id hakimi ^
    --raw-dir _aux/assets/hakimi-live-v5 ^
    --clones-from hakimi-pixel ^
    --fix-typing-tail --strip-working-wood

  py tools/mascot-pipeline/build-mascot-v5.py ^
    --id xiaoyu ^
    --raw-dir _aux/assets/xiaoyu-live-v5 ^
    --clones-from xiaoyu-pixel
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

DEFAULT_W, DEFAULT_H = 96, 92


def is_chroma_green(r: int, g: int, b: int) -> bool:
    """Detect bright chroma-key green background (tolerant to JPEG edge compression)."""
    mx = max(r, b)
    return g >= 110 and (g - mx) >= 42 and g > r * 1.25 and g > b * 1.25


def is_green_halo(r: int, g: int, b: int) -> bool:
    mx = max(r, b)
    return g >= 85 and (g - mx) >= 22 and g > r * 1.12 and g > b * 1.12


def is_wood_bar(r: int, g: int, b: int) -> bool:
    """Detect flat medium-brown wooden desk bar without touching bright gold gear or pale skin."""
    return (110 <= r <= 198) and (72 <= g <= 138) and (48 <= b <= 108) and (r - b) >= 42 and (r - g) >= 28


def detect_bottom_wood_bar(cell: Image.Image) -> bool:
    """Auto-detect if a 256x256 cell contains a flat brown desk strip across the bottom edge."""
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
    """
    Flood-fill chroma-key removal from all outer borders + gentle edge halo cleanup & green despill.
    Preserves internal cyan/teal laptop screen glow and all soft colored sel-out outlines.
    """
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

    # Remove enclosed pure-green islands (gaps between hair locks, arms, props, tail)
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

    # Final gentle despill near transparent boundary (keeps interior cyan glows intact)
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
    """Bleed boundary RGB into neighboring transparent pixels to prevent dark fringe during Lanczos resize."""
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


def normalize_to_canvas(
    im: Image.Image,
    out_w: int = DEFAULT_W,
    out_h: int = DEFAULT_H,
    target_h: int = 88,
    align_bottom: bool = True,
    dx_nudge: int = 0,
    dy_nudge: int = 0,
    use_head_cx: bool = True,
) -> Image.Image:
    """Downsample smoothly to crisp soft-pixel resolution with hard alpha and head-centered alignment."""
    im = clean_floating_bottom_artifacts(im)
    bbox = im.getbbox()
    if not bbox:
        return Image.new("RGBA", (out_w, out_h), (0, 0, 0, 0))
    crop = im.crop(bbox)
    cw, ch = crop.size

    scale = min((out_w - 4) / max(1, cw), target_h / max(1, ch))
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))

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

    if use_head_cx:
        xs = []
        top_lim = max(1, int(nh * 0.45))
        for y in range(top_lim):
            for x in range(nw):
                if sp_out[x, y][3] > 0:
                    xs.append(x)
        head_cx = (min(xs) + max(xs)) / 2.0 if xs else nw / 2.0
    else:
        head_cx = nw / 2.0

    anchor_cx = out_w // 2
    ox = int(round(anchor_cx - head_cx)) + dx_nudge
    ox = max(0, min(out_w - nw, ox))
    oy = (out_h - nh + dy_nudge) if align_bottom else max(1, (out_h - nh) // 2 + dy_nudge)

    canvas = Image.new("RGBA", (out_w, out_h), (0, 0, 0, 0))
    canvas.alpha_composite(out_small, (ox, oy))
    return canvas


def fix_typing_tail_consistency(cells: List[Image.Image]) -> List[Image.Image]:
    """Optional fixer for sheets where cell 0 placed tail on the far left and cell 1 omitted it."""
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
    parser = argparse.ArgumentParser(description="Build Hakiaura V5 soft-pixel live mascot strips.")
    parser.add_argument("--id", required=True, help="Character ID prefix (e.g. hakimi, xiaoyu). Skin ID becomes <id>-live-pixel.")
    parser.add_argument("--raw-dir", required=True, help="Directory containing the 8 raw 2x2 sheets.")
    parser.add_argument("--clones-from", default=None, help="Optional existing skin ID to reuse clone_*.webp from (e.g. hakimi-pixel).")
    parser.add_argument("--width", type=int, default=DEFAULT_W, help="Logical sprite width (default 96).")
    parser.add_argument("--height", type=int, default=DEFAULT_H, help="Logical sprite height (default 92).")
    parser.add_argument("--colors", type=int, default=160, help="Adaptive palette colors per strip (default 160).")
    parser.add_argument("--fix-typing-tail", action="store_true", help="Fix typing cell 0 left tail / cell 1 missing tail.")
    parser.add_argument("--strip-working-wood", action="store_true", help="Force strip flat brown desk bar on sheet_working_raw.png.")
    args = parser.parse_args()

    repo = Path(__file__).resolve().parents[2]
    raw_dir = Path(args.raw_dir)
    if not raw_dir.is_absolute():
        raw_dir = (repo / raw_dir).resolve()

    skin_id = f"{args.id}-live-pixel"
    skin_dir = repo / "assets" / "mascot" / skin_id
    sprites_dir = skin_dir / "sprites"
    sprites_dir.mkdir(parents=True, exist_ok=True)
    tmp_dir = raw_dir / "tmp_soft_png"
    tmp_dir.mkdir(parents=True, exist_ok=True)

    W, H = args.width, args.height
    print(f"[{skin_id}] Processing 8 soft-pixel sprite sheets from {raw_dir}...", flush=True)

    idle_raw = split_2x2(raw_dir / "sheet_idle_raw.png")
    typing_raw = split_2x2(raw_dir / "sheet_typing_raw.png")
    working_raw = split_2x2(raw_dir / "sheet_working_raw.png")
    tl_raw = split_2x2(raw_dir / "sheet_think_listen_raw.png")
    rs_raw = split_2x2(raw_dir / "sheet_read_search_raw.png")
    he_raw = split_2x2(raw_dir / "sheet_happy_eat_raw.png")
    ss_raw = split_2x2(raw_dir / "sheet_shy_sleep_raw.png")
    drama_raw = split_2x2(raw_dir / "sheet_drama_raw.png")
    extra_raw = split_2x2(raw_dir / "sheet_work_extra_raw.png")

    strip_wood = args.strip_working_wood or any(detect_bottom_wood_bar(c) for c in working_raw)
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

    norm = lambda c, th=88, ab=True, uh=True: normalize_to_canvas(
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

    clips: Dict[str, Tuple[List[Image.Image], int]] = {
        "idle": ([idle_f[0], idle_f[1], idle_f[0], idle_f[2], idle_f[0], idle_f[3]], 340),
        "typing": (typing_f, 185),
        "working": (working_f, 220),
        "thinking": ([
            think_f[0],
            make_subtle_bounce_frame(think_f[0], squash_px=1),
            think_f[1],
            make_subtle_bounce_frame(think_f[1], sparkle_pts=[(74, 20, STAR_GOLD)]),
        ], 340),
        "listening": ([
            listen_f[0],
            listen_f[1],
            make_subtle_bounce_frame(listen_f[0], squash_px=1),
            listen_f[1],
        ], 300),
        "reading": ([
            read_f[0],
            make_subtle_bounce_frame(read_f[0], squash_px=1),
            read_f[1],
            make_subtle_bounce_frame(read_f[1], sparkle_pts=[(48, 58, STAR_GOLD)]),
        ], 320),
        "searching": ([
            search_f[0],
            make_subtle_bounce_frame(search_f[0], sparkle_pts=[(24, 52, STAR_CYAN)]),
            search_f[1],
            make_subtle_bounce_frame(search_f[1], sparkle_pts=[(72, 52, STAR_CYAN)]),
        ], 300),
        "happy": ([happy_f[0], happy_f[1], happy_f[2], happy_f[1]], 240),
        "eating": ([
            eat_f[0],
            make_subtle_bounce_frame(eat_f[0], squash_px=1),
            eat_f[1],
            make_subtle_bounce_frame(eat_f[1], squash_px=1, sparkle_pts=[(64, 46, STAR_GOLD)]),
        ], 260),
        "shy": ([
            shy_f[0],
            make_subtle_bounce_frame(shy_f[0], dx=-1),
            shy_f[1],
            make_subtle_bounce_frame(shy_f[1], dx=1, sparkle_pts=[(72, 34, STAR_PINK)]),
        ], 320),
        "sleeping": ([
            sleep_f[0],
            make_subtle_bounce_frame(sleep_f[0], squash_px=1),
            sleep_f[1],
            make_subtle_bounce_frame(sleep_f[1], squash_px=1),
        ], 420),
        "drawing": ([
            draw_0,
            make_subtle_bounce_frame(draw_0, dx=-1, sparkle_pts=[(18, 34, STAR_PINK), (23, 28, STAR_CYAN)]),
            make_subtle_bounce_frame(draw_0, squash_px=1, sparkle_pts=[(21, 30, STAR_GOLD)]),
            make_subtle_bounce_frame(draw_0, dx=1, sparkle_pts=[(16, 38, STAR_CYAN)]),
        ], 200),
        "delegating": ([
            deleg_0,
            make_subtle_bounce_frame(deleg_0, dx=-1, sparkle_pts=[(26, 20, STAR_GOLD), (34, 15, STAR_CYAN)]),
            make_subtle_bounce_frame(deleg_0, squash_px=1, sparkle_pts=[(22, 26, STAR_PINK), (30, 18, STAR_GOLD)]),
            make_subtle_bounce_frame(deleg_0, dx=1, sparkle_pts=[(28, 16, STAR_CYAN)]),
        ], 200),
        "compacting": ([
            compact_0,
            make_subtle_bounce_frame(compact_0, squash_px=2),
            make_subtle_bounce_frame(compact_0, squash_px=4),
            make_subtle_bounce_frame(compact_0, squash_px=2),
        ], 170),
        "error": ([
            err_0,
            make_subtle_bounce_frame(err_0, dx=-2),
            make_subtle_bounce_frame(err_0, dx=2, squash_px=1),
            make_subtle_bounce_frame(err_0, dx=-1),
        ], 130),
        "hiss": ([
            hiss_0,
            make_subtle_bounce_frame(hiss_0, dx=-1, squash_px=1),
            make_subtle_bounce_frame(hiss_0, dx=1),
            make_subtle_bounce_frame(hiss_0, squash_px=2),
        ], 150),
        "sulk": ([
            sulk_0,
            make_subtle_bounce_frame(sulk_0, dx=-1),
            sulk_0,
            make_subtle_bounce_frame(sulk_0, dx=1),
        ], 300),
        "drag": ([
            make_subtle_bounce_frame(drag_0, dx=-1, dy=0, keep_bottom=False),
            make_subtle_bounce_frame(drag_0, dx=0, dy=1, keep_bottom=False),
            make_subtle_bounce_frame(drag_0, dx=1, dy=0, keep_bottom=False),
            make_subtle_bounce_frame(drag_0, dx=0, dy=-1, keep_bottom=False),
        ], 190),
    }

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
    clone_source = args.clones_from or f"{args.id}-pixel"
    src_clones = repo / "assets" / "mascot" / clone_source / "sprites"
    for idx in range(3):
        cf = src_clones / f"clone_{idx}.webp"
        if cf.exists():
            dst = sprites_dir / f"clone_{idx}.webp"
            dst.write_bytes(cf.read_bytes())
            clones_list.append(f"clone_{idx}.webp")
            total_bytes += dst.stat().st_size

    manifest = {
        "id": skin_id,
        "format": "live-strip-v5-soft",
        "width": W,
        "height": H,
        "clips": clips_meta,
        "bodies": bodies_meta,
        "parts": {},
        "clones": clones_list,
    }
    (skin_dir / "skin.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"[{skin_id}] Exported {len(clips)} strips to {skin_dir} ({total_bytes / 1024:.1f} KB total)", flush=True)

    # Dual-theme 2x verification boards
    verify_poses = [
        ("idle", 0), ("idle", 3), ("typing", 1), ("typing", 3),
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
            dr.line([(ox, oy + H * sc), (ox + W * sc, oy + H * sc)], fill=(96, 200, 148, 180), width=2)
            board.alpha_composite(up, (ox, oy))
            dr.text((ox, r * ch_cell + 2), f"{pose}[{fi}]", fill=txt_col)
        out_p = raw_dir / bg_name
        board.save(out_p, "PNG")
        print(f"[{skin_id}] Wrote {out_p}", flush=True)


if __name__ == "__main__":
    main()
