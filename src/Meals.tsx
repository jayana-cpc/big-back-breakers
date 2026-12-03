import { useEffect, useState, type FormEvent } from 'react';
import { extractRecipe } from './chat';
import { sourceLink } from './source-link';
import { ingredientLines, shoppingList, type Recipe } from './meal-data';

const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
type Meal = { kind: 'recipe' | 'restaurant'; value: string };
type MealState = { recipes: Recipe[]; selected: string[]; checked: string[]; week: Record<string, Meal> };
const initialState: MealState = { recipes: [], selected: [], checked: [], week: {} };
const storageKey = 'bbb-meals-v1';

function loadState(): MealState {
  try {
    const stored = localStorage.getItem(storageKey);
    return stored ? { ...initialState, ...JSON.parse(stored) } : initialState;
  } catch {
    return initialState;
  }
}

function readAudio(file: File): Promise<{ base64: string; type: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('The audio file could not be read.'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      resolve({ base64: result.split(',')[1] ?? '', type: file.type });
    };
    reader.readAsDataURL(file);
  });
}

export default function Meals() {
  const [state, setState] = useState(loadState);
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [caption, setCaption] = useState('');
  const [lines, setLines] = useState('');
  const [audio, setAudio] = useState<File>();
  const [editing, setEditing] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [storageError, setStorageError] = useState(false);
  const ingredients = ingredientLines(lines);
  const list = shoppingList(state.recipes.filter((recipe) => state.selected.includes(recipe.id)));

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }, [state]);

  async function importIngredients() {
    if (audio && !caption.trim() && audio.size > 6_000_000) {
      setNotice('Choose an audio file up to 6 MB.');
      return;
    }
    setBusy(true);
    setNotice('');
    try {
      const recipe = await extractRecipe({ url: url.trim(), caption: caption.trim(), audio: audio && !caption.trim() ? await readAudio(audio) : undefined });
      setTitle(recipe.title || title);
      setLines(recipe.ingredients.join('\n'));
      setNotice('Review the imported ingredients below, then save the recipe.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'The import failed. You can enter the ingredients below.');
    } finally {
      setBusy(false);
    }
  }

  function clearDraft() {
    setTitle('');
    setUrl('');
    setCaption('');
    setLines('');
    setAudio(undefined);
    setEditing(undefined);
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (!title.trim() || !ingredients.length) return;
    const id = editing ?? crypto.randomUUID();
    const recipe = { id, title: title.trim(), url: url.trim(), ingredients };
    setState((old) => ({
      ...old,
      recipes: editing ? old.recipes.map((entry) => entry.id === id ? recipe : entry) : [...old.recipes, recipe],
      selected: old.selected.includes(id) ? old.selected : [...old.selected, id],
    }));
    clearDraft();
    setNotice('Recipe saved and added to your shopping list.');
  }

  function changeMeal(day: string, meal: Meal) {
    setState((old) => ({ ...old, week: { ...old.week, [day]: meal } }));
  }

  return (
    <section className="meal-tools" aria-label="Recipes, shopping and weekly plan">
      <section className="chat meal-panel" id="recipes">
        <h2>Save a recipe</h2>
        <p>Import a recipe page, paste a video caption or transcript, or upload recipe audio for transcription. You can also enter the ingredients yourself.</p>
        <p className="note">Caption and audio extraction sends the content to the AI service.</p>
        <form className="meal-form" onSubmit={save}>
          <label>Recipe link <input type="url" value={url} onChange={(event) => setUrl(event.target.value)} maxLength={2000} /></label>
          <label>Caption or transcript <textarea value={caption} onChange={(event) => setCaption(event.target.value)} maxLength={16000} /></label>
          <label>Recipe audio <input key={editing ?? (audio ? 'audio-selected' : 'audio-empty')} type="file" accept="audio/mpeg,audio/mp4,audio/wav,audio/webm" onChange={(event) => setAudio(event.target.files?.[0])} /></label>
          {audio && <span>{audio.name}</span>}
          <button type="button" className="send" disabled={busy || !(url.trim() || caption.trim() || audio)} onClick={() => void importIngredients()}>{busy ? 'Importing…' : 'Extract ingredients'}</button>
          <label>Recipe name <input required value={title} onChange={(event) => setTitle(event.target.value)} maxLength={160} /></label>
          <label>Ingredients, one per line <textarea required rows={5} value={lines} onChange={(event) => setLines(event.target.value)} maxLength={16000} /></label>
          <button className="send" type="submit" disabled={busy || !title.trim() || !ingredients.length}>{editing ? 'Save changes' : 'Save recipe'}</button>
        </form>
        {notice && <p role="status">{notice}</p>}
        {storageError && <p role="alert">Browser storage is unavailable. Changes may be lost when you close this page.</p>}
        {state.recipes.map((recipe) => (
          <div className="saved-recipe" key={recipe.id}>
            <label><input type="checkbox" checked={state.selected.includes(recipe.id)} onChange={(event) => {
              const checked = event.target.checked;
              setState((old) => ({ ...old, selected: checked ? [...old.selected, recipe.id] : old.selected.filter((id) => id !== recipe.id) }));
            }} /> {recipe.title} in shopping list</label>
            {sourceLink(recipe.url) && <a href={sourceLink(recipe.url)} target="_blank" rel="noreferrer">Source ↗</a>}
            <button type="button" disabled={busy} onClick={() => {
              clearDraft();
              setEditing(recipe.id);
              setTitle(recipe.title);
              setUrl(recipe.url);
              setLines(recipe.ingredients.join('\n'));
              setNotice('');
            }}>Edit</button>
          </div>
        ))}
        <p className="note">Recipes, shopping lists, and your meal plan are saved in this browser.</p>
      </section>

      <section className="chat meal-panel">
        <h2>Shopping list</h2>
        {list.length === 0 && <p>Select saved recipes to create a shopping list.</p>}
        {list.map((entry) => (
          <label className="shopping-item" key={entry.key}>
            <input type="checkbox" checked={state.checked.includes(entry.key)} onChange={(event) => {
              const checked = event.target.checked;
              setState((old) => ({ ...old, checked: checked ? [...old.checked, entry.key] : old.checked.filter((key) => key !== entry.key) }));
            }} />
            <span>{entry.ingredient}<small>{entry.recipes.join(', ')}</small></span>
          </label>
        ))}
        {list.some((entry) => entry.recipes.length > 1) && <p className="note">An ingredient shared by multiple recipes is shown once. Check each recipe for the total amount needed.</p>}
      </section>

      <section className="chat meal-panel">
        <h2>Weekly meal plan</h2>
        {days.map((day) => {
          const meal = state.week[day] ?? { kind: 'recipe', value: '' };
          return (
            <div className="plan-row" key={day}>
              <strong>{day}</strong>
              <select aria-label={`${day} meal type`} value={meal.kind} onChange={(event) => changeMeal(day, { kind: event.target.value === 'restaurant' ? 'restaurant' : 'recipe', value: '' })}>
                <option value="recipe">Cook</option>
                <option value="restaurant">Eat out</option>
              </select>
              {meal.kind === 'recipe'
                ? <select aria-label={`${day} recipe`} value={meal.value} onChange={(event) => changeMeal(day, { ...meal, value: event.target.value })}>
                  <option value="">Select a recipe</option>
                  {state.recipes.map((recipe) => <option key={recipe.id} value={recipe.id}>{recipe.title}</option>)}
                </select>
                : <input aria-label={`${day} restaurant`} placeholder="Restaurant name" value={meal.value} maxLength={160} onChange={(event) => changeMeal(day, { ...meal, value: event.target.value })} />}
            </div>
          );
        })}
      </section>
    </section>
  );
}
