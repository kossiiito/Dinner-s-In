type FoodIconProps = {
  className?: string;
};

export function EggIcon({ className = 'h-5 w-5' }: FoodIconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 3C8.5 3 6 8 6 13a6 6 0 0 0 12 0c0-5-2.5-10-6-10Z"
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <path
        d="M10 10c1 1 3 1 4 0"
        stroke="currentColor"
        strokeWidth="1"
        strokeLinecap="round"
        opacity="0.4"
      />
    </svg>
  );
}

export function TomatoIcon({ className = 'h-5 w-5' }: FoodIconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="12" cy="13" r="7" stroke="currentColor" strokeWidth="1.75" />
      <path
        d="M10 6c0-1 1-2 2-2s2 1 2 2"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <path d="M12 6V4" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <path d="M9 4l1.5 2M15 4l-1.5 2" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
    </svg>
  );
}

export function OnionIcon({ className = 'h-5 w-5' }: FoodIconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <ellipse cx="12" cy="14" rx="7" ry="6" stroke="currentColor" strokeWidth="1.75" />
      <path d="M12 8V5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <path d="M9 5h6" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <path
        d="M8 14h8M9 11h6M9 17h6"
        stroke="currentColor"
        strokeWidth="1"
        strokeLinecap="round"
        opacity="0.45"
      />
    </svg>
  );
}

export function CheeseIcon({ className = 'h-5 w-5' }: FoodIconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M4 18L14 6l6 6-10 10H4v-4Z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <circle cx="10" cy="13" r="1" fill="currentColor" />
      <circle cx="14" cy="16" r="1" fill="currentColor" />
      <circle cx="16" cy="12" r="1" fill="currentColor" />
      <circle cx="12" cy="15" r="0.75" fill="currentColor" opacity="0.6" />
    </svg>
  );
}

export function ChickenIcon({ className = 'h-5 w-5' }: FoodIconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M8 20c-2 0-3-2-2-4l3-8c1-2 4-3 6-2s3 4 2 6l-3 5c-1 2-3 3-6 3Z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <circle cx="15" cy="9" r="1.5" fill="currentColor" />
      <path
        d="M18 7l2-2"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function RiceIcon({ className = 'h-5 w-5' }: FoodIconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M4 14h16" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <path d="M6 14c0-4 2-6 6-6s6 2 6 6" stroke="currentColor" strokeWidth="1.75" />
      <path d="M18 8l2-3M20 10l2-1" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <path
        d="M8 12h1M11 11h1M14 12h1"
        stroke="currentColor"
        strokeWidth="1"
        strokeLinecap="round"
        opacity="0.5"
      />
    </svg>
  );
}
