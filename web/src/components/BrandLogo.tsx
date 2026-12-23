// The Bikzen mark. The image follows the app theme, see --brand-logo in index.css.
export function BrandLogo({ className, label }: { className: string; label?: string }) {
  const a11y = label ? { role: "img", "aria-label": label } : { "aria-hidden": true };
  return <span {...a11y} className={`inline-block shrink-0 bg-(image:--brand-logo) bg-contain bg-center bg-no-repeat ${className}`} />;
}
