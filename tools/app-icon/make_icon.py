# SPDX-License-Identifier: AGPL-3.0-or-later
"""Render the app icon and write it where the web app, the phone app and the watch app take it from.

The man is the one of https://github.com/GodOfPolenta/exercise-animations, seen from behind
with the arms flexed. Needs a clone of that repository and its packages (see tools/README.md):

    python make_icon.py path/to/exercise-animations
"""

import argparse
import os
import sys
import tempfile
from pathlib import Path

import numpy as np
import potrace
from PIL import Image, ImageEnhance

REPO = Path(__file__).resolve().parents[2]
WEB = REPO / "web" / "public"
APPS = [REPO / "android" / module / "src" / "main" / "res" for module in ("app", "wear")]

CANVAS = 108  # an Android icon layer in dp; the launcher shows at most the middle 72
PIXELS = 1296
METRES = 1.46  # what the canvas covers: the elbows stay inside the round mask
CENTRE = (0, 0, 1.445)
MUSCLES = {
    "latissimus": 1,
    "trapezius": 1,
    "teres-major": 1,
    "biceps": 1,
    "infraspinatus": 0.5,
    "deltoid-post": 0.5,
    "triceps": 0.5,
}
GLOW, EDGE = (62, 66, 74), (14, 15, 17)


def render(animations: Path, out: Path) -> None:
    """The man on a transparent background, lit from the sides so he stands out on a dark tile."""
    source = animations / "source"
    if not (source / "rest.npz").exists():
        sys.exit(f"run `python rest.py` in {source} first")
    sys.path.insert(0, str(source))
    import bpy
    import ren
    from mathutils import Vector

    def flexed(_: float) -> tuple:
        scene = ren.moves.Scene()
        scene.grip_r = 0.005  # almost nothing in the hand: a fist
        ren.moves.stand(scene, 0.15, 14, 0.0, -3)
        trunk = scene.fr["torso"][1]
        up, inward = np.radians(30), np.radians(48)
        for m in (-1, 1):
            upper = ren.unit(trunk @ np.array([m * np.cos(up), 0.02, np.sin(up)]))
            fore = ren.unit(trunk @ np.array([-m * np.sin(inward), 0.03, np.cos(inward)]))
            elbow = scene.sho(m) + upper * ren.moves.UPPER
            palm = ren.unit(np.array([-m * np.cos(inward), 0, -np.sin(inward)]))
            hand = elbow + fore * (ren.moves.FORE - 0.005)
            scene.arm(m, hand, palm=palm, el=elbow, bar=np.array([0.0, 1.0, 0.0]))
        scene.head(0.05)
        return scene, None

    ren.moves.flexed = flexed
    studio = ren.Studio(PIXELS, 40)
    bpy.data.worlds["w"].node_tree.nodes["Background"].inputs[1].default_value = 0.25
    for light in [o for o in studio.s.objects if o.type == "LIGHT"]:
        light.data.energy *= 0.55
    for place, energy, size in (((-2.2, 1.6, 2.4), 160, 0.6), ((2.2, 1.6, 2.4), 160, 0.6), ((0, -3.2, 2.9), 60, 1.5)):
        lamp = bpy.data.lights.new("rim", "AREA")
        lamp.energy, lamp.size = energy, size
        holder = bpy.data.objects.new("rim", lamp)
        studio.s.collection.objects.link(holder)
        holder.location = place
        holder.rotation_euler = (Vector((0, 0, 1.4)) - Vector(place)).to_track_quat("-Z", "Y").to_euler()
    studio.frame("flexed", 0, [0], [str(out)], active=MUSCLES, cams=[(180, 3, CENTRE, METRES)])


def background(size: int) -> Image.Image:
    """The same gradient as ic_launcher_background.xml."""
    y, x = (np.mgrid[:size, :size] + 0.5) / size
    r = np.clip(np.hypot(x - 0.5, y - 0.4) / 0.55, 0, 1)[..., None]
    return Image.fromarray(np.uint8(np.array(GLOW) * (1 - r) + np.array(EDGE) * r + 0.5)).convert("RGBA")


def middle(image: Image.Image, dp: float) -> Image.Image:
    """The middle square of the canvas, `dp` wide."""
    edge = round(image.width * (1 - dp / CANVAS) / 2)
    return image.crop((edge, edge, image.width - edge, image.height - edge))


def outline(man: Image.Image) -> str:
    """The silhouette as the path of an Android vector drawable, in dp of the canvas."""
    k = CANVAS / man.width
    empty = np.asarray(man.getchannel("A")) <= 128  # potrace draws what is False
    parts = []
    for curve in potrace.Bitmap(empty).trace(turdsize=200, opttolerance=2.0):
        point = lambda p: f"{p.x * k:.1f},{p.y * k:.1f}"  # noqa: E731
        parts.append(f"M{point(curve.start_point)}")
        for s in curve.segments:
            parts.append(
                f"L{point(s.c)}L{point(s.end_point)}"
                if s.is_corner
                else f"C{point(s.c1)} {point(s.c2)} {point(s.end_point)}"
            )
        parts.append("Z")
    return "".join(parts)


def vector(comment: str, size: int, view: int, body: str) -> str:
    return (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        f"<!-- {comment} Made by tools/app-icon. -->\n"
        '<vector xmlns:android="http://schemas.android.com/apk/res/android"\n'
        f'    android:width="{size}dp"\n    android:height="{size}dp"\n'
        f'    android:viewportWidth="{view}"\n    android:viewportHeight="{view}">\n{body}</vector>\n'
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("animations", type=Path, help="clone of the exercise-animations repository")
    args = parser.parse_args()
    os.environ.setdefault("OMP_NUM_THREADS", "2")
    with tempfile.TemporaryDirectory() as folder:
        picture = Path(folder) / "man.png"
        render(args.animations.resolve(), picture)
        man = Image.open(picture).convert("RGBA")
    alpha = man.getchannel("A")
    man = ImageEnhance.Contrast(ImageEnhance.Color(man.convert("RGB")).enhance(1.18)).enhance(1.1)
    man.putalpha(alpha)

    tile = background(PIXELS)
    tile.alpha_composite(man)
    for name, dp, size in (
        ("app-icon-48", 72, 48),
        ("app-icon-180", 78, 180),
        ("app-icon-192", 78, 192),
        ("app-icon-512", 78, 512),
        ("app-icon-maskable-512", 84, 512),
    ):
        middle(tile, dp).convert("RGB").resize((size, size), Image.Resampling.LANCZOS).save(WEB / f"{name}.png")

    path = f'<path android:fillColor="#FFFFFF" android:pathData="{outline(man)}" />\n'
    # The canvas is 108 and the small icon shows the middle 68 of it, so it is moved by 20.
    small = f'    <group android:translateX="-20" android:translateY="-20">\n        {path}    </group>\n'
    for res in APPS:
        layer = res / "mipmap-xxxhdpi" / "ic_launcher_foreground.webp"
        layer.parent.mkdir(exist_ok=True)
        man.resize((432, 432), Image.Resampling.LANCZOS).save(layer, quality=90, method=6)
        (res / "drawable" / "ic_launcher_monochrome.xml").write_text(
            vector("The icon in one colour, for themed icons.", 108, 108, f"    {path}"), encoding="utf-8", newline="\n"
        )
        (res / "drawable" / "ic_notification.xml").write_text(
            vector("The icon in one colour, for notifications.", 24, 68, small), encoding="utf-8", newline="\n"
        )


if __name__ == "__main__":
    main()
