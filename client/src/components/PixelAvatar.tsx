import { useEffect, useRef } from 'react';
import type { JobId } from '@game/shared';
import { PIXEL_GRID_SIZE, drawJobPixelArt } from '../lib/pixelAvatar';

interface PixelAvatarProps {
  readonly job: JobId;
  readonly size?: number;
  readonly className?: string;
}

export function PixelAvatar({ job, size = 80, className = '' }: PixelAvatarProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawJobPixelArt(ctx, job, 4);
  }, [job]);

  return (
    <canvas
      ref={canvasRef}
      width={PIXEL_GRID_SIZE * 4}
      height={PIXEL_GRID_SIZE * 4}
      style={{ width: size, height: size }}
      className={`pixelated select-none ${className}`}
      aria-label={job}
    />
  );
}
