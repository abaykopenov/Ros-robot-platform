#!/usr/bin/env python3
"""
Synthetic Dataset Generator for Line Follower Training.
Generates thousands of training images with white lines on various floors.
No real robot needed — pure synthetic data with augmentations.

Usage:
  python3 generate_dataset.py --count 5000 --out ./data
"""

import os
import csv
import random
import argparse
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance


def random_floor_color():
    """Generate realistic floor colors (gray, beige, tile-like)."""
    style = random.choice(['dark_tile', 'light_tile', 'concrete', 'wood', 'carpet'])
    if style == 'dark_tile':
        base = random.randint(40, 80)
        return (base + random.randint(-10, 10),
                base + random.randint(-10, 10),
                base + random.randint(-10, 10))
    elif style == 'light_tile':
        base = random.randint(160, 210)
        return (base + random.randint(-15, 15),
                base + random.randint(-15, 10),
                base + random.randint(-20, 5))
    elif style == 'concrete':
        base = random.randint(100, 150)
        return (base + random.randint(-5, 5),
                base + random.randint(-5, 5),
                base + random.randint(-3, 3))
    elif style == 'wood':
        return (random.randint(140, 180),
                random.randint(100, 140),
                random.randint(60, 100))
    else:  # carpet
        base = random.randint(80, 130)
        return (base + random.randint(-20, 20),
                base + random.randint(-15, 15),
                base + random.randint(-10, 10))


def add_floor_texture(img):
    """Add realistic floor texture (tile gaps, noise)."""
    draw = ImageDraw.Draw(img)
    w, h = img.size

    # Add tile gaps randomly
    if random.random() < 0.5:
        gap_color = tuple(max(0, c + random.randint(-30, 30))
                          for c in img.getpixel((w//2, h//2)))
        # Horizontal gaps
        for y in range(0, h, random.randint(40, 80)):
            y_off = y + random.randint(-3, 3)
            draw.line([(0, y_off), (w, y_off)], fill=gap_color, width=random.randint(1, 3))
        # Vertical gaps
        for x in range(0, w, random.randint(40, 80)):
            x_off = x + random.randint(-3, 3)
            draw.line([(x_off, 0), (x_off, h)], fill=gap_color, width=random.randint(1, 3))

    # Add noise
    arr = np.array(img)
    noise = np.random.normal(0, random.randint(3, 12), arr.shape).astype(np.int16)
    arr = np.clip(arr.astype(np.int16) + noise, 0, 255).astype(np.uint8)
    return Image.fromarray(arr)


def draw_white_line(img, offset, angle_deg, line_width=None):
    """Draw a white line on the image at given offset and angle."""
    draw = ImageDraw.Draw(img)
    w, h = img.size

    if line_width is None:
        line_width = random.randint(12, 35)

    # Center of line at bottom of image
    cx = w / 2 + offset * (w / 2)
    cy = h

    # Line direction based on angle
    angle_rad = np.radians(angle_deg)
    length = h * 1.5

    x1 = cx - length * np.sin(angle_rad)
    y1 = cy - length * np.cos(angle_rad)
    x2 = cx + length * np.sin(angle_rad)
    y2 = cy + length * np.cos(angle_rad)

    # Line color (white with slight variation)
    white_val = random.randint(220, 255)
    line_color = (white_val, white_val, white_val)

    # Draw thick line
    draw.line([(x1, y1), (x2, y2)], fill=line_color, width=line_width)

    # Add slight blur to line edges
    if random.random() < 0.3:
        img = img.filter(ImageFilter.GaussianBlur(radius=random.uniform(0.5, 1.5)))

    return img


def add_distractors(img):
    """Add distractor objects (shadows, bright spots, wall-like edges)."""
    draw = ImageDraw.Draw(img)
    w, h = img.size

    # Random shadow
    if random.random() < 0.4:
        shadow_x = random.randint(0, w)
        shadow_w = random.randint(w // 4, w // 2)
        overlay = Image.new('RGBA', img.size, (0, 0, 0, 0))
        shadow_draw = ImageDraw.Draw(overlay)
        shadow_draw.rectangle(
            [(shadow_x, 0), (shadow_x + shadow_w, h)],
            fill=(0, 0, 0, random.randint(30, 80))
        )
        img = Image.alpha_composite(img.convert('RGBA'), overlay).convert('RGB')

    # Random bright spot (simulating glare)
    if random.random() < 0.3:
        spot_x = random.randint(0, w)
        spot_y = random.randint(0, h)
        spot_r = random.randint(20, 60)
        for i in range(spot_r):
            alpha = int(80 * (1 - i / spot_r))
            draw = ImageDraw.Draw(img)
            draw.ellipse([(spot_x - i, spot_y - i),
                          (spot_x + i, spot_y + i)],
                         fill=None,
                         outline=(255, 255, 255))

    return img


def augment_image(img):
    """Apply random augmentations."""
    # Brightness
    if random.random() < 0.7:
        enhancer = ImageEnhance.Brightness(img)
        img = enhancer.enhance(random.uniform(0.5, 1.5))

    # Contrast
    if random.random() < 0.5:
        enhancer = ImageEnhance.Contrast(img)
        img = enhancer.enhance(random.uniform(0.7, 1.4))

    # Slight blur
    if random.random() < 0.3:
        img = img.filter(ImageFilter.GaussianBlur(radius=random.uniform(0.5, 2.0)))

    return img


def generate_sample(img_size=(224, 224), has_line=True):
    """Generate one training sample.
    Returns: (image, offset, angle_rad, detected)
    """
    w, h = img_size

    # Create floor background
    floor_color = random_floor_color()
    img = Image.new('RGB', (w, h), floor_color)

    # Add floor texture
    img = add_floor_texture(img)

    offset = 0.0
    angle_rad = 0.0
    detected = 0

    if has_line:
        # Random line parameters
        offset = random.uniform(-0.8, 0.8)      # -1 to 1 (center of image)
        angle_deg = random.uniform(-35, 35)      # degrees from vertical
        angle_rad = np.radians(angle_deg)

        # Draw line
        img = draw_white_line(img, offset, angle_deg)
        detected = 1

    # Add distractors
    img = add_distractors(img)

    # Augment
    img = augment_image(img)

    return img, offset, angle_rad, detected


def main():
    parser = argparse.ArgumentParser(description='Generate synthetic line following dataset')
    parser.add_argument('--count', type=int, default=5000,
                        help='Number of images to generate')
    parser.add_argument('--out', type=str,
                        default='/home/wheeltec/ros/line-follower/data',
                        help='Output directory')
    parser.add_argument('--size', type=int, default=224,
                        help='Image size (square)')
    parser.add_argument('--no_line_ratio', type=float, default=0.15,
                        help='Ratio of images without a line (negative samples)')
    args = parser.parse_args()

    frames_dir = os.path.join(args.out, 'frames')
    os.makedirs(frames_dir, exist_ok=True)

    csv_path = os.path.join(args.out, 'labels.csv')
    csv_file = open(csv_path, 'w', newline='')
    csv_writer = csv.writer(csv_file)
    csv_writer.writerow(['filename', 'offset', 'angle', 'confidence', 'detected'])

    print(f"Generating {args.count} synthetic images...")
    print(f"  Size: {args.size}x{args.size}")
    print(f"  Output: {args.out}")
    print(f"  No-line ratio: {args.no_line_ratio:.0%}")
    print()

    for i in range(args.count):
        has_line = random.random() > args.no_line_ratio

        img, offset, angle, detected = generate_sample(
            img_size=(args.size, args.size),
            has_line=has_line
        )

        fname = f"frame_{i:06d}.jpg"
        img.save(os.path.join(frames_dir, fname), quality=90)

        conf = 0.9 + random.uniform(-0.1, 0.1) if detected else 0.0
        csv_writer.writerow([fname, f"{offset:.4f}", f"{angle:.4f}",
                             f"{conf:.4f}", detected])

        if (i + 1) % 500 == 0:
            print(f"  Generated {i+1}/{args.count} images...")

    csv_file.close()
    print(f"\nDone! {args.count} images saved to {args.out}")
    print(f"  With line: {int(args.count * (1 - args.no_line_ratio))}")
    print(f"  Without line: {int(args.count * args.no_line_ratio)}")
    print(f"\nTrain: python3 train_mobilenet.py --data {args.out}")


if __name__ == '__main__':
    main()
