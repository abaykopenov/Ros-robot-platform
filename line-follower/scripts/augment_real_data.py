#!/usr/bin/env python3
"""
Generate augmented training data from real camera frames.
Takes real floor images and overlays white tape lines at various positions/angles.
This creates training data that matches the ACTUAL environment.

Usage:
  python3 scripts/augment_real_data.py --frames ./data_real/frames --output ./data_augmented --count 2000
"""

import argparse
import csv
import cv2
import numpy as np
import os
import random
import glob


def draw_tape_line(img, offset, angle, tape_width=12, tape_color=None):
    """Draw a realistic white tape line on the image."""
    h, w = img.shape[:2]

    # Center x from offset (-1..1)
    cx = int(w / 2 + offset * w / 2)

    # Line endpoints using angle
    length = h * 1.2
    dx = np.sin(angle) * length
    dy = np.cos(angle) * length

    x_bot = int(cx + dx * 0.3)
    y_bot = h + 10
    x_top = int(cx - dx * 0.7)
    y_top = int(h - dy)

    # Tape color variation (slightly off-white for realism)
    if tape_color is None:
        base = random.randint(220, 255)
        tape_color = (base, base, base - random.randint(0, 15))

    # Draw tape with slight randomness
    thickness = tape_width + random.randint(-3, 3)
    cv2.line(img, (x_bot, y_bot), (x_top, y_top), tape_color, max(thickness, 5))

    # Add slight edge blur for realism
    if random.random() > 0.3:
        mask = np.zeros(img.shape[:2], dtype=np.uint8)
        cv2.line(mask, (x_bot, y_bot), (x_top, y_top), 255, thickness + 4)
        blurred = cv2.GaussianBlur(img, (5, 5), 0)
        edge_mask = cv2.dilate(mask, np.ones((3, 3), np.uint8)) - cv2.erode(mask, np.ones((3, 3), np.uint8))
        img[edge_mask > 0] = blurred[edge_mask > 0]

    return img


def augment_image(img):
    """Apply random augmentations to make training more robust."""
    # Random brightness
    if random.random() > 0.3:
        factor = random.uniform(0.6, 1.4)
        img = np.clip(img * factor, 0, 255).astype(np.uint8)

    # Random contrast
    if random.random() > 0.3:
        factor = random.uniform(0.7, 1.3)
        mean = np.mean(img)
        img = np.clip((img - mean) * factor + mean, 0, 255).astype(np.uint8)

    # Random blur
    if random.random() > 0.5:
        ksize = random.choice([3, 5])
        img = cv2.GaussianBlur(img, (ksize, ksize), 0)

    # Random noise
    if random.random() > 0.5:
        noise = np.random.normal(0, random.uniform(3, 12), img.shape).astype(np.int16)
        img = np.clip(img.astype(np.int16) + noise, 0, 255).astype(np.uint8)

    # Random horizontal flip (with offset sign flip)
    flip = False
    if random.random() > 0.5:
        img = cv2.flip(img, 1)
        flip = True

    return img, flip


def generate_augmented_dataset(frames_dir, output_dir, count, img_size=(224, 224)):
    """Generate augmented training data from real frames."""

    os.makedirs(os.path.join(output_dir, 'frames'), exist_ok=True)

    # Load all real frames
    frame_files = sorted(glob.glob(os.path.join(frames_dir, '*.jpg')))
    if not frame_files:
        frame_files = sorted(glob.glob(os.path.join(frames_dir, '*.png')))
    if not frame_files:
        print("ERROR: No frames found in %s" % frames_dir)
        return

    print("[Aug] Found %d real frames in %s" % (len(frame_files), frames_dir))

    # Also load frames without lines (for "no line" samples)
    csv_path = os.path.join(output_dir, 'labels.csv')
    csv_file = open(csv_path, 'w', newline='')
    writer = csv.writer(csv_file)
    writer.writerow(['filename', 'offset', 'angle', 'confidence', 'detected'])

    generated = 0
    for i in range(count):
        # Pick random real frame
        bg_path = random.choice(frame_files)
        bg = cv2.imread(bg_path)
        if bg is None:
            continue

        bg = cv2.resize(bg, img_size)

        # 85% with line, 15% without
        has_line = random.random() < 0.85

        if has_line:
            # Random offset and angle
            offset = random.uniform(-0.7, 0.7)
            angle = random.uniform(-0.6, 0.6)

            # Random tape width (real tape varies 8-18px at 224px)
            tape_w = random.randint(8, 18)

            # Draw tape
            img = draw_tape_line(bg.copy(), offset, angle, tape_width=tape_w)
            conf = 0.9
            detected = 1
        else:
            img = bg.copy()
            offset = 0.0
            angle = 0.0
            conf = 0.0
            detected = 0

        # Augment
        img, flipped = augment_image(img)
        if flipped and has_line:
            offset = -offset
            angle = -angle

        # Save
        fname = "aug_%06d.jpg" % generated
        cv2.imwrite(os.path.join(output_dir, 'frames', fname), img)
        writer.writerow([fname, "%.4f" % offset, "%.4f" % angle,
                         "%.4f" % conf, detected])

        generated += 1
        if generated % 200 == 0:
            print("[Aug] Generated %d/%d" % (generated, count))

    csv_file.close()
    print("\n[Aug] Done! %d augmented images saved to %s" % (generated, output_dir))
    print("[Aug] Labels: %s" % csv_path)


def merge_datasets(dirs, output_dir):
    """Merge multiple dataset directories into one."""
    os.makedirs(os.path.join(output_dir, 'frames'), exist_ok=True)

    csv_path = os.path.join(output_dir, 'labels.csv')
    csv_file = open(csv_path, 'w', newline='')
    writer = csv.writer(csv_file)
    writer.writerow(['filename', 'offset', 'angle', 'confidence', 'detected'])

    total = 0
    for d in dirs:
        src_csv = os.path.join(d, 'labels.csv')
        src_frames = os.path.join(d, 'frames')
        if not os.path.exists(src_csv):
            print("[Merge] Skip %s (no labels.csv)" % d)
            continue

        with open(src_csv, 'r') as f:
            reader = csv.reader(f)
            next(reader)  # Skip header
            for row in reader:
                # Copy frame with new name
                src_img = os.path.join(src_frames, row[0])
                if not os.path.exists(src_img):
                    continue
                new_name = "merged_%06d.jpg" % total
                dst_img = os.path.join(output_dir, 'frames', new_name)

                img = cv2.imread(src_img)
                if img is not None:
                    img = cv2.resize(img, (224, 224))
                    cv2.imwrite(dst_img, img)
                    writer.writerow([new_name] + row[1:])
                    total += 1

    csv_file.close()
    print("[Merge] Combined %d images into %s" % (total, output_dir))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--frames', default='./data_real/frames')
    parser.add_argument('--output', default='./data_augmented')
    parser.add_argument('--count', type=int, default=2000)
    parser.add_argument('--merge', nargs='+', help='Merge multiple dirs')
    parser.add_argument('--merge_output', default='./data_combined')
    args = parser.parse_args()

    if args.merge:
        merge_datasets(args.merge, args.merge_output)
    else:
        generate_augmented_dataset(args.frames, args.output, args.count)
