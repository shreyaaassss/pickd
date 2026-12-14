import type { Reviews } from "@/lib/types";
import { ReviewBox } from "./review-box";
import { Stars } from "./stars";

export const countOf = (n: number) => `${n} ${n === 1 ? "review" : "reviews"}`;

export function ReviewSection({ slug, name, reviews: { average, total, list } }: { slug: string; name: string; reviews: Reviews }) {
  return (
    <section className="wrap reviews" id="reviews" aria-labelledby="reviewsTitle">
      <h2 id="reviewsTitle">Reviews</h2>
      {total ? <p className="review-sum"><b>{average.toFixed(1)}</b><Stars rating={average} /><span>{countOf(total)}</span></p>
        : <p className="review-none">No reviews yet. Only people who bought this tee can review it.</p>}
      <ReviewBox key={slug} slug={slug} name={name} />
      {!!list.length && (
        <ul className="review-list">
          {list.map((r) => (
            <li key={r.id}>
              <Stars rating={r.rating} />
              {r.body && <p className="review-body">{r.body}</p>}
              <p className="review-by"><b>{r.name}</b> · Verified buyer · Size {r.size}</p>
              <p className="review-by"><span className="brand-tag">{r.brand}</span> {r.date}</p>
            </li>
          ))}
        </ul>
      )}
      {total > list.length && <p className="review-none">Showing the latest {list.length}.</p>}
    </section>
  );
}
