import type { Recommendation } from '../chat';
import { sourceLink } from '../source-link';

const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export function RestaurantCard({ restaurant, primary = false, accepted = false }: {
  restaurant: Recommendation; primary?: boolean; accepted?: boolean;
}) {
  const source = sourceLink(restaurant.sourceUrl);
  const mapQuery = encodeURIComponent([restaurant.name, restaurant.address ?? 'Berkeley, CA'].join(' '));
  const maps = accepted
    ? `https://www.google.com/maps/dir/?api=1&destination=${mapQuery}`
    : `https://www.google.com/maps/search/?api=1&query=${mapQuery}`;
  return (
    <article className={primary ? "restaurant primary-pick" : "restaurant"}>
      {primary && <div className="pick-label">Our pick</div>}
      {restaurant.neighborhood && <div className="neighborhood">{restaurant.neighborhood}</div>}
      <h3>{restaurant.name}</h3>
      {restaurant.address && <p>{restaurant.address}</p>}
      {restaurant.item && <p>{restaurant.item.name}</p>}
      {typeof restaurant.item?.priceCents === 'number' && (
        <p className="price">{currency.format(restaurant.item.priceCents / 100)} <span className="tags">before taxes and fees</span></p>
      )}
      {(restaurant.item?.tags ?? restaurant.categories)?.length ? <p className="tags">{(restaurant.item?.tags ?? restaurant.categories)?.join(' · ')}</p> : null}
      {restaurant.verifiedOn && <p className="tags">Menu checked {restaurant.verifiedOn}</p>}
      {restaurant.reason && <p>{restaurant.reason}</p>}
      {restaurant.notes && <p className="tags">{restaurant.notes}</p>}
      {restaurant.publishedHours && <p className="tags">Published hours: {restaurant.publishedHours.text}{' '}
        <a href={sourceLink(restaurant.publishedHours.sourceUrl) ?? undefined} target="_blank" rel="noreferrer">Hours source</a>
        {' '}· Checked {restaurant.publishedHours.checkedOn} · Pacific time. Confirm before visiting.</p>}
      {restaurant.reason && !restaurant.item && !restaurant.sourceDate && <p className="tags">Listing lead · Confirm details before visiting.</p>}
      {restaurant.sourceDate && !restaurant.item && <p className="tags">Listing lead · Listed {restaurant.sourceDate}. Confirm before visiting.</p>}
      <p><a href={maps} target="_blank" rel="noreferrer">{accepted ? 'Get directions' : 'Find on Maps'}</a></p>
      {source && <a href={source} target="_blank" rel="noreferrer">{restaurant.item ? 'Menu source' : 'Listing source'}</a>}
    </article>
  );
}

