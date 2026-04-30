#!/usr/bin/env python3
"""
Train MobileNet-v2 for white line detection.
Input:  224×224 RGB image
Output: offset (-1..1), angle (rad), confidence (0..1)

Usage:
  python3 train_mobilenet.py --data /home/wheeltec/ros/line-follower/data
  python3 train_mobilenet.py --data ./data --epochs 50 --lr 0.0001
"""

import os
import sys
import csv
import argparse
import random
import numpy as np
from PIL import Image as PILImage

try:
    import torch
    import torch.nn as nn
    import torch.optim as optim
    from torch.utils.data import Dataset, DataLoader
    from torchvision import models, transforms
except ImportError:
    print("ERROR: PyTorch not installed!")
    print("Install: pip3 install torch torchvision")
    sys.exit(1)


class LineDataset(Dataset):
    """Dataset of camera frames with line detection labels."""

    def __init__(self, data_dir, transform=None, split='train', train_ratio=0.85):
        self.data_dir = data_dir
        self.frames_dir = os.path.join(data_dir, 'frames')
        self.transform = transform

        # Load labels
        csv_path = os.path.join(data_dir, 'labels.csv')
        self.samples = []
        with open(csv_path, 'r') as f:
            reader = csv.DictReader(f)
            for row in reader:
                self.samples.append({
                    'filename': row['filename'],
                    'offset': float(row['offset']),
                    'angle': float(row['angle']),
                    'confidence': float(row['confidence']),
                    'detected': int(row['detected']),
                })

        # Split train/val
        random.seed(42)
        random.shuffle(self.samples)
        split_idx = int(len(self.samples) * train_ratio)
        if split == 'train':
            self.samples = self.samples[:split_idx]
        else:
            self.samples = self.samples[split_idx:]

        print(f"[Dataset] {split}: {len(self.samples)} samples from {data_dir}")

    def __len__(self):
        return len(self.samples)

    def __getitem__(self, idx):
        sample = self.samples[idx]
        img_path = os.path.join(self.frames_dir, sample['filename'])

        # Load image
        img = PILImage.open(img_path).convert('RGB')
        if self.transform:
            img = self.transform(img)

        # Labels: offset, angle, detected (as float)
        label = torch.tensor([
            sample['offset'],
            sample['angle'],
            float(sample['detected'])
        ], dtype=torch.float32)

        return img, label


class LineFollowerNet(nn.Module):
    """MobileNet-v2 backbone + regression head for line detection."""

    def __init__(self, pretrained=True):
        super().__init__()

        # Load MobileNet-v2 backbone
        self.backbone = models.mobilenet_v2(pretrained=pretrained)

        # Replace classifier with our regression head
        num_features = self.backbone.classifier[1].in_features  # 1280
        self.backbone.classifier = nn.Sequential(
            nn.Dropout(0.3),
            nn.Linear(num_features, 128),
            nn.ReLU(inplace=True),
            nn.Dropout(0.2),
            nn.Linear(128, 3),  # offset, angle, confidence
        )

    def forward(self, x):
        return self.backbone(x)


def train(args):
    device = torch.device('cuda' if torch.cuda.is_available() else 'cpu')
    print(f"\n{'='*50}")
    print(f"  MobileNet-v2 Line Follower Training")
    print(f"  Device: {device}")
    print(f"  Data: {args.data}")
    print(f"  Epochs: {args.epochs}")
    print(f"  LR: {args.lr}")
    print(f"{'='*50}\n")

    # Data augmentation
    train_transform = transforms.Compose([
        transforms.RandomHorizontalFlip(p=0.5),
        transforms.ColorJitter(brightness=0.3, contrast=0.3, saturation=0.2),
        transforms.RandomRotation(10),
        transforms.RandomAffine(degrees=0, translate=(0.1, 0.05)),
        transforms.ToTensor(),
        transforms.Normalize(mean=[0.485, 0.456, 0.406],
                             std=[0.229, 0.224, 0.225]),
    ])

    val_transform = transforms.Compose([
        transforms.ToTensor(),
        transforms.Normalize(mean=[0.485, 0.456, 0.406],
                             std=[0.229, 0.224, 0.225]),
    ])

    # Datasets
    train_dataset = LineDataset(args.data, transform=train_transform, split='train')
    val_dataset = LineDataset(args.data, transform=val_transform, split='val')

    if len(train_dataset) < 10:
        print("ERROR: Not enough training data! Need at least 100 frames.")
        print("Run: rosrun line_follower collect_data.py")
        sys.exit(1)

    train_loader = DataLoader(train_dataset, batch_size=args.batch_size,
                              shuffle=True, num_workers=2, pin_memory=True)
    val_loader = DataLoader(val_dataset, batch_size=args.batch_size,
                            shuffle=False, num_workers=2, pin_memory=True)

    # Model
    model = LineFollowerNet(pretrained=True).to(device)
    print(f"[Model] Parameters: {sum(p.numel() for p in model.parameters()):,}")

    # Loss & Optimizer
    criterion = nn.MSELoss()
    optimizer = optim.Adam(model.parameters(), lr=args.lr, weight_decay=1e-5)
    scheduler = optim.lr_scheduler.ReduceLROnPlateau(optimizer, patience=5, factor=0.5)

    # Training loop
    best_val_loss = float('inf')
    save_dir = os.path.join(os.path.dirname(args.data), 'models')
    os.makedirs(save_dir, exist_ok=True)

    for epoch in range(args.epochs):
        # Train
        model.train()
        train_loss = 0.0
        for batch_idx, (images, labels) in enumerate(train_loader):
            images, labels = images.to(device), labels.to(device)

            optimizer.zero_grad()
            outputs = model(images)
            loss = criterion(outputs, labels)
            loss.backward()
            optimizer.step()

            train_loss += loss.item()

        train_loss /= len(train_loader)

        # Validate
        model.eval()
        val_loss = 0.0
        offset_errors = []
        with torch.no_grad():
            for images, labels in val_loader:
                images, labels = images.to(device), labels.to(device)
                outputs = model(images)
                loss = criterion(outputs, labels)
                val_loss += loss.item()

                # Track offset accuracy
                offset_err = torch.abs(outputs[:, 0] - labels[:, 0]).mean().item()
                offset_errors.append(offset_err)

        val_loss /= len(val_loader)
        avg_offset_err = np.mean(offset_errors)
        scheduler.step(val_loss)

        lr = optimizer.param_groups[0]['lr']
        print(f"Epoch {epoch+1:3d}/{args.epochs} | "
              f"Train: {train_loss:.4f} | Val: {val_loss:.4f} | "
              f"Offset Err: {avg_offset_err:.3f} | LR: {lr:.6f}")

        # Save best model
        if val_loss < best_val_loss:
            best_val_loss = val_loss
            torch.save(model.state_dict(),
                       os.path.join(save_dir, 'mobilenet_v2_line_best.pth'))
            print(f"  >>> Saved best model (val_loss={val_loss:.4f})")

    # Save final model
    torch.save(model.state_dict(),
               os.path.join(save_dir, 'mobilenet_v2_line_final.pth'))

    # Export to ONNX
    print("\n[Export] Converting to ONNX...")
    model.eval()
    dummy_input = torch.randn(1, 3, 224, 224).to(device)
    onnx_path = os.path.join(save_dir, 'mobilenet_v2_line.onnx')
    torch.onnx.export(
        model, dummy_input, onnx_path,
        input_names=['image'],
        output_names=['prediction'],
        dynamic_axes={'image': {0: 'batch'}, 'prediction': {0: 'batch'}},
        opset_version=11
    )
    print(f"[Export] ONNX saved: {onnx_path}")
    print(f"[Export] Size: {os.path.getsize(onnx_path) / 1024 / 1024:.1f} MB")

    print(f"\n{'='*50}")
    print(f"  Training Complete!")
    print(f"  Best Val Loss: {best_val_loss:.4f}")
    print(f"  Models saved in: {save_dir}")
    print(f"{'='*50}")
    print(f"\nNext: Convert to TensorRT:")
    print(f"  /usr/src/tensorrt/bin/trtexec --onnx={onnx_path} --saveEngine={save_dir}/mobilenet_v2_line.trt --fp16")


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Train MobileNet-v2 Line Follower')
    parser.add_argument('--data', type=str,
                        default='/home/wheeltec/ros/line-follower/data',
                        help='Path to data directory')
    parser.add_argument('--epochs', type=int, default=50)
    parser.add_argument('--batch_size', type=int, default=16)
    parser.add_argument('--lr', type=float, default=0.0001)
    args = parser.parse_args()

    train(args)
