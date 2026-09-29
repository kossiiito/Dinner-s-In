type PantryIconProps = {
  className?: string;
};

export function PantryIcon({ className = 'h-14 w-14' }: PantryIconProps) {
  return (
    <svg
      viewBox="0 0 72 72"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Honey jar */}
      <rect
        x="6"
        y="28"
        width="20"
        height="28"
        rx="4"
        stroke="#B8923A"
        strokeWidth="1.75"
        fill="#D4A85318"
      />
      <path
        d="M6 36h20"
        stroke="#B8923A"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <ellipse
        cx="16"
        cy="24"
        rx="7"
        ry="3.5"
        stroke="#B8923A"
        strokeWidth="1.75"
        fill="#E8C97A22"
      />
      <path
        d="M13 24h6"
        stroke="#B8923A"
        strokeWidth="1.25"
        strokeLinecap="round"
      />

      {/* Flour bag */}
      <path
        d="M32 22c0-3 2-5 5-5s5 2 5 5v4h-10v-4Z"
        stroke="#8B7355"
        strokeWidth="1.75"
        fill="#F5F3EE33"
      />
      <rect
        x="30"
        y="26"
        width="14"
        height="30"
        rx="3"
        stroke="#8B7355"
        strokeWidth="1.75"
        fill="#E8E4DC22"
      />
      <path
        d="M33 34h8M33 40h8M33 46h5"
        stroke="#8B7355"
        strokeWidth="1.25"
        strokeLinecap="round"
        opacity="0.6"
      />

      {/* Spice jar */}
      <rect
        x="50"
        y="32"
        width="16"
        height="24"
        rx="3"
        stroke="#6B6B6B"
        strokeWidth="1.75"
        fill="#C8C8C818"
      />
      <rect
        x="52"
        y="28"
        width="12"
        height="5"
        rx="1.5"
        stroke="#6B6B6B"
        strokeWidth="1.5"
        fill="#A0A0A022"
      />
      <circle cx="58" cy="44" r="3" stroke="#41766a" strokeWidth="1.25" fill="#7fbfad22" />
    </svg>
  );
}
