import Meals from './Meals';
import { sourceLink } from './source-link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { catalogPrompts } from './catalog-search';
import { ask, browseCatalog, type Message, type Recommendation } from './chat';
import './style.css';

type Turn = { question: string; reply: string; recommendations: Recommendation[] };
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

function Restaurant({ restaurant }: { restaurant: Recommendation }) {
  const source = sourceLink(restaurant.sourceUrl);
  const mapQuery = encodeURIComponent([restaurant.name, restaurant.address ?? 'Berkeley, CA'].join(' '));
  const maps = `https://www.google.com/maps/search/?api=1&query=${mapQuery}`;
  return (
    <article className="restaurant">
      {restaurant.neighborhood && <div className="neighborhood">{restaurant.neighborhood}</div>}
      <h3>{restaurant.name}</h3>
      {restaurant.address && <p>{restaurant.address}</p>}
      {restaurant.item && <p>{restaurant.item.name}</p>}
      {typeof restaurant.item?.priceCents === 'number' && (
        <p className="price">{currency.format(restaurant.item.priceCents / 100)}</p>
      )}
      {(restaurant.item?.tags ?? restaurant.categories)?.length ? <p className="tags">{(restaurant.item?.tags ?? restaurant.categories)?.join(' · ')}</p> : null}
      {restaurant.verifiedOn && <p className="tags">Menu checked {restaurant.verifiedOn}</p>}
      {restaurant.sourceDate && <p className="tags">Listing dated {restaurant.sourceDate}. Confirm before visiting.</p>}
      <p><a href={maps} target="_blank" rel="noreferrer">Find on Maps ↗</a></p>
      {source && <a href={source} target="_blank" rel="noreferrer">{restaurant.sourceDate ? 'Listing source' : 'Menu source'} ↗</a>}
    </article>
  );
}

function App() {
  const [draft, setDraft] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const busy = useRef(false);

  useEffect(() => {
    if (turns.length || pending || error) end.current?.scrollIntoView({ block: 'nearest' });
  }, [turns, pending, error]);

  async function send(input: string, catalogOnly = false) {
    const question = input.trim();
    if (!question || busy.current) return;
    busy.current = true;
    setDraft('');
    setError('');
    setPending(question);
    const history: Message[] = turns.slice(-5).flatMap((turn) => [
      { role: 'user', content: turn.question },
      { role: 'assistant', content: [turn.reply, ...turn.recommendations.map(({ name, item }) => item ? `${name}: ${item.name}` : name)].join('\n').slice(0, 3000) },
    ]);

    try {
      const result = catalogOnly
        ? await browseCatalog(question)
        : await ask([...history, { role: 'user', content: question }]);
      setTurns([...turns, { question, ...result }]);
    } catch (failure) {
      const code = (failure as { code?: string })?.code;
      const message = (failure as { message?: string })?.message;
      setError(code === 'functions/resource-exhausted' || code === 'functions/unavailable'
        ? message || 'Chat is temporarily unavailable.'
        : 'Couldn’t connect to chat. Try again shortly.');
      setDraft(question);
    } finally {
      busy.current = false;
      setPending('');
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void send(draft);
  }

  return (
    <main>
      <header className="masthead">
        <span className="brand">Big Back Breakers</span>
        <a href="#recipes">Recipes &amp; meal plan</a>
      </header>

      <section className="intro">
        <h1>What should<br />we eat<span>?</span></h1>
        <p>Find a Berkeley restaurant for whatever you’re craving.</p>
      </section>

      <section className="chat" aria-label="Restaurant chat">
        {turns.length === 0 && !pending && (
          <div className="examples">
            {catalogPrompts.map((example) => (
              <button type="button" key={example} onClick={() => void send(example, true)}>{example} <span aria-hidden="true">↗</span></button>
            ))}
          </div>
        )}
        <div className="conversation" aria-live="polite">
          {turns.map((turn, index) => (
            <div className="turn" key={index}>
              <p className="question">{turn.question}</p>
              <p className="answer">{turn.reply}</p>
              {!!turn.recommendations.length && (
                <div className="recommendations">
                  {turn.recommendations.map((restaurant) => <Restaurant key={restaurant.id} restaurant={restaurant} />)}
                </div>
              )}
            </div>
          ))}
          {pending && <div className="turn"><p className="question">{pending}</p><p role="status">Looking through the catalog…</p></div>}
          {error && <p className="error" role="alert">{error}</p>}
          <div ref={end} />
        </div>
        <form onSubmit={submit}>
          <input aria-label="Your restaurant question" placeholder="Ask for a restaurant recommendation…" value={draft}
            maxLength={800} onChange={(event) => setDraft(event.target.value)} disabled={!!pending} />
          <button className="send" type="submit" disabled={!!pending || !draft.trim()}>Send <span aria-hidden="true">↑</span></button>
        </form>
        <p className="note">Recommendations use a curated catalog. Menus and prices can change.</p>
      </section>
      <Meals />
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
