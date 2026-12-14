// The Beluga logo: "beluga" in Fredoka SemiBold (outlined in the SVG, so it never waits on a font) where the l rises
// into a beluga's tail fluke, diving. Rules for using it: docs/BRAND.md.
export function Wordmark({
  className = 'h-7',
  variant = 'dark',
}: {
  className?: string;
  /** dark: for the app's dark background. ink: for white paper (printed reports). */
  variant?: 'dark' | 'ink';
}) {
  return (
    <img
      src={variant === 'ink' ? '/brand/beluga-logo-ink.svg' : '/brand/beluga-logo.svg'}
      alt="Beluga"
      className={`w-auto shrink-0 ${className}`}
    />
  );
}
