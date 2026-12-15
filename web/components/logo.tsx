/** The pickd wordmark, black on light backgrounds and white on dark ones. */
export function Logo({ base }: { base: "black" | "white" }) {
  // eslint-disable-next-line @next/next/no-img-element -- an SVG gains nothing from next/image
  return <img src={`/logo/pickd-logo-${base}.svg`} alt="pickd" />;
}
