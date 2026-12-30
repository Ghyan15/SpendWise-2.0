import { useState } from 'react';

/**
 * Approved SpendWise Glass Brain lightbulb brand mark.
 * Uses the standalone transparent artwork extracted from the approved brand board
 * with a clean aspect ratio, zero layout shift, and a minimal fallback if loading fails.
 */
export function BrandMark({
  size = 32,
  className = '',
  eager = false,
}: {
  size?: number;
  className?: string;
  eager?: boolean;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <span
        aria-hidden="true"
        className={`inline-flex items-center justify-center rounded-2xl bg-gradient-to-br from-[#9B75F3] to-[#5B31BF] text-white font-extrabold shrink-0 select-none ${className}`}
        style={{ width: size, height: size, fontSize: Math.max(11, Math.round(size * 0.44)) }}
      >
        ₹
      </span>
    );
  }

  return (
    <img
      src="/assets/spendwise-logo-mark.png"
      alt=""
      width={size}
      height={size}
      aria-hidden="true"
      draggable={false}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => setFailed(true)}
      className={`object-contain shrink-0 select-none ${className}`}
      style={{ width: size, height: size }}
    />
  );
}
