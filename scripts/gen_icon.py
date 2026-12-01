"""Generate the Tauri icon set (orange rounded square + white chat bubble).

Usage: uv run --with pillow python scripts/gen_icon.py
"""

from PIL import Image, ImageDraw

ACCENT = (240, 104, 47, 255)  # Crisp-ish orange


def draw_icon(size: int, badge: bool = False) -> Image.Image:
    s = size / 512  # design space is 512x512
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    # Rounded square background
    d.rounded_rectangle(
        (0, 0, size - 1, size - 1),
        radius=int(96 * s),
        fill=ACCENT,
    )

    # Speech bubble (white, rounded, with a tail)
    bubble = (76 * s, 116 * s, 436 * s, 356 * s)
    d.rounded_rectangle(bubble, radius=int(56 * s), fill=(255, 255, 255, 255))
    d.polygon(
        [
            (150 * s, 344 * s),
            (150 * s, 420 * s),
            (240 * s, 344 * s),
        ],
        fill=(255, 255, 255, 255),
    )

    # Three accent dots inside the bubble
    for i, x in enumerate((152, 256, 360)):
        cx = x * s
        cy = 236 * s
        r = 26 * s
        d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=ACCENT)

    if badge:
        # Unread indicator: red disc with white ring, top-right corner.
        cx, cy, r = 424 * s, 88 * s, 72 * s
        d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(255, 255, 255, 255))
        r2 = 56 * s
        d.ellipse((cx - r2, cy - r2, cx + r2, cy + r2), fill=(214, 48, 49, 255))

    return img


def main() -> None:
    out = "src-tauri/icons"
    draw_icon(512).save(f"{out}/icon.png")
    draw_icon(512).resize((256, 256), Image.LANCZOS).save(f"{out}/128x128@2x.png")
    draw_icon(512).resize((128, 128), Image.LANCZOS).save(f"{out}/128x128.png")
    draw_icon(512).resize((32, 32), Image.LANCZOS).save(f"{out}/32x32.png")
    draw_icon(512, badge=True).save(f"{out}/icon-unread.png")
    print(f"icons written to {out}/")


if __name__ == "__main__":
    main()
