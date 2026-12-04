import { useRef, useState, type FormEvent } from 'react';
import type { Intent, PickResult } from '../../functions/rank.js';
import { pickRestaurant } from '../chat';
import { RestaurantCard } from './RestaurantCard';

const budgets = [['', 'Any'], ['999', 'Under $10'], ['1499', 'Under $15'], ['1999', 'Under $20']];
const cravings = [
  ['', 'Anything'], ['flavor:spicy', 'Spicy'], ['flavor:savory', 'Savory'],
  ['flavor:sweet', 'Sweet'], ['flavor:light', 'Light'],
  ['category:thai', 'Thai'], ['category:chinese', 'Chinese'], ['category:korean', 'Korean'],
  ['category:mexican', 'Mexican'], ['category:pizza', 'Pizza'], ['category:burgers', 'Burgers'],
  ['category:froyo', 'Frozen yogurt'],
];
const areas = [['', 'Any'], ['southside', 'Southside'], ['northside', 'Northside'], ['downtown', 'Downtown']];

type Decision = { intent: Intent; result: PickResult; accepted: boolean };

export function QuickPick() {
  const [budget, setBudget] = useState('');
  const [craving, setCraving] = useState('');
  const [area, setArea] = useState('');
  const [decision, setDecision] = useState<Decision>();
  const [history, setHistory] = useState<Decision[]>([]);
  const [alternatives, setAlternatives] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);

  async function choose(intent: Intent, previous?: Decision) {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    setError('');
    try {
      const result = await pickRestaurant(intent);
      setDecision({ intent, result, accepted: false });
      setHistory(previous ? [...history, previous] : []);
      setAlternatives(false);
    } catch {
      setError('Couldn’t load a pick. Try again shortly.');
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }

  function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const [kind, tag] = craving.split(':');
    void choose({
      maxPriceCents: budget ? Number(budget) : null,
      categories: kind === 'category' ? [tag] : [],
      flavorTags: kind === 'flavor' ? [tag] : [],
      requiredDietTags: [],
      area: area || null,
      areaRequired: Boolean(area),
      excludedRestaurantIds: [],
      mode: submitter?.getAttribute('value') === 'surprise' ? 'surprise' : 'ranked',
    });
  }

  function undo() {
    setError('');
    setAlternatives(false);
    if (decision?.accepted) {
      setDecision({ ...decision, accepted: false });
      return;
    }
    setDecision(history.at(-1));
    setHistory(history.slice(0, -1));
  }

  function reset() {
    setBudget('');
    setCraving('');
    setArea('');
    setDecision(undefined);
    setHistory([]);
    setAlternatives(false);
    setError('');
  }

  function useSuggestion(intent: Intent) {
    setBudget(intent.maxPriceCents === null ? '' : String(intent.maxPriceCents));
    setCraving(intent.categories.length ? `category:${intent.categories[0] === 'frozen yogurt' ? 'froyo' : intent.categories[0]}`
      : intent.flavorTags.length ? `flavor:${intent.flavorTags[0]}` : '');
    setArea(intent.area ?? '');
    void choose(intent);
  }

  const [primary, ...others] = decision?.result.recommendations ?? [];
  return (
    <section className="quick-pick" aria-labelledby="quick-pick-heading">
      <h2 id="quick-pick-heading">Quick pick</h2>
      <form className="pick-form" onSubmit={start}>
        <fieldset disabled={loading} className="pick-filters">
          <label>Budget<select value={budget} onChange={(event) => setBudget(event.target.value)}>
            {budgets.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          <label>Craving<select value={craving} onChange={(event) => setCraving(event.target.value)}>
            {cravings.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          <label>Area<select value={area} onChange={(event) => setArea(event.target.value)}>
            {areas.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
        </fieldset>
        <div className="pick-actions">
          <button className="send" type="submit" disabled={loading}>Pick for me</button>
          <button className="secondary" type="submit" value="surprise" disabled={loading}>Surprise me</button>
          {(decision || budget || craving || area) &&
            <button className="secondary" type="button" disabled={loading} onClick={reset}>Reset</button>}
        </div>
      </form>
      <div className="pick-status" role="status">
        {loading ? 'Finding your pick…' : decision?.accepted ? `You picked ${primary?.name}.`
          : primary ? `Our pick is ${primary.name}.` : decision?.result.reply}
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      {!primary && !!decision?.result.suggestions?.length && (
        <div className="pick-actions" aria-label="Available filter changes">
          {decision.result.suggestions.map(({ label, intent }) => (
            <button className="secondary" type="button" key={label} disabled={loading}
              onClick={() => useSuggestion(intent)}>Try {label.toLowerCase()}</button>
          ))}
        </div>
      )}
      {primary && decision && (
        <>
          <RestaurantCard restaurant={primary} primary accepted={decision.accepted} />
          <div className="pick-actions pick-feedback">
            {!decision.accepted && <>
              <button className="send" type="button" disabled={loading}
                onClick={() => setDecision({ ...decision, accepted: true })}>I’m down</button>
              <button className="secondary" type="button" disabled={loading} onClick={() => void choose({
                ...decision.intent,
                excludedRestaurantIds: [...decision.intent.excludedRestaurantIds, primary.id],
              }, decision)}>Not feeling it</button>
              {others.length > 0 && <button className="secondary" type="button" disabled={loading}
                aria-expanded={alternatives} onClick={() => setAlternatives(!alternatives)}>
                {alternatives ? 'Hide alternatives' : 'Show alternatives'}
              </button>}
            </>}
          </div>
          {alternatives && !decision.accepted && (
            <div className="recommendations pick-alternatives">
              {others.map((restaurant) => <RestaurantCard key={restaurant.id} restaurant={restaurant} />)}
            </div>
          )}
        </>
      )}
      {(history.length > 0 || decision?.accepted) &&
        <button className="secondary pick-undo" type="button" disabled={loading} onClick={undo}>Undo</button>}
    </section>
  );
}
