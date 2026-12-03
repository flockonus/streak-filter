/** An envelope, 1em square, drawn in the current text colour. Decorative: label its control. */
export function MailIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="1.75" y="3.25" width="12.5" height="9.5" rx="1.5" />
      <path d="m2.25 4.25 5.75 4.5 5.75-4.5" />
    </svg>
  );
}
