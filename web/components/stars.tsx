import { Icon } from "./icon";

export function Stars({ rating }: { rating: number }) {
  return <span className="stars" role="img" aria-label={`${rating} out of 5 stars`}>{[1, 2, 3, 4, 5].map((n) => <Icon key={n} name="star" className={n <= Math.round(rating) ? "on" : ""} />)}</span>;
}
