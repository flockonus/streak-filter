/** An "i" in a circle, 1em square, drawn in the current text colour. Decorative: label its control. */
export function InfoIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="8" cy="8" r="6.75" />
      <path d="M8 7.25v4" />
      <circle cx="8" cy="4.75" r="0.5" fill="currentColor" strokeWidth="0.75" />
    </svg>
  );
}
