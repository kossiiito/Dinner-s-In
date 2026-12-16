/**
 * Paid eval: how well recipe generation follows the user's choices.
 * Sends the production request (recipePrompt.ts) to OpenAI, then scores each
 * recipe with deterministic checks plus a judge that never sees the request.
 * One sample per call: it does not run the proxy's retries or post-processing.
 *
 *   $env:DENO_NO_PACKAGE_JSON = '1'
 *   deno run --no-lock --env-file=<env with OPENAI_API_KEY> --allow-env --allow-net=api.openai.com \
 *     --allow-read --allow-write scripts/eval_recipe_adherence.ts --out=<results.json> \
 *     [--only=meal_type,diet] [--limit=3] [--max-usd=0.3]
 */
import {
  buildRecipeRequest,
  collectAvoidanceTerms,
  type PantryMode,
} from '../supabase/functions/ai-meal-proxy/recipePrompt.ts';
import { recipeAllergenTextFields } from '../supabase/functions/ai-meal-proxy/recipeAllergenText.ts';
import { normalizeIngredientList } from '../supabase/functions/ai-meal-proxy/recipeNormalize.ts';
import { findAllergenViolations } from '../supabase/functions/ai-meal-proxy/safePantry.ts';

// gpt-6-luna list price, USD per 1M tokens (developers.openai.com, checked 2026-12-15).
const PRICE = { input: 0.1, cached: 0.01, output: 0.5 };
const UNITS = new Set(['g', 'ml', 'tbsp', 'tsp', 'count', '']);
const STAPLES = /\b(water|salt|black pepper|pepper|oil|olive oil|sunflower oil)\b/i;
const SPICES = ['Paprika', 'Ground cumin', 'Italian seasoning', 'Garlic powder', 'Cinnamon', 'Soy sauce'];

const BREAKFASTY = ['eggs', 'milk', 'bread', 'bananas', 'rolled oats', 'butter', 'cheddar cheese', 'spinach', 'greek yogurt'];
const DINNERY = ['chicken breast', 'rice', 'broccoli', 'onion', 'garlic', 'canned tomatoes', 'pasta', 'potatoes', 'ground beef'];
const MIXED = ['eggs', 'chicken thighs', 'rice', 'potatoes', 'tomatoes', 'bread', 'cheddar cheese', 'onion', 'milk', 'rolled oats', 'bananas'];

type Choice = 'meal_type' | 'meal_type_pantry_only' | 'cooking_time' | 'difficulty' | 'cuisine' | 'diet' | 'allergen' | 'servings' | 'pantry_mode';

type Case = {
  id: string;
  choice: Choice;
  want: string;
  pantry: string[];
  meal?: string;
  cuisine?: string;
  time?: string;
  difficulty?: string;
  diet?: string[];
  allergens?: string[];
  servings?: number;
  mode?: PantryMode;
};

function cases(): Case[] {
  const list: Case[] = [];
  const add = (choice: Choice, want: string, pantry: string[], extra: Partial<Case>, reps: number) => {
    for (let rep = 0; rep < reps; rep += 1) list.push({ id: `${choice}/${want}/${list.length}`, choice, want, pantry, ...extra });
  };
  for (const meal of ['Breakfast', 'Lunch', 'Dinner', 'Snack']) {
    for (const pantry of [BREAKFASTY, DINNERY, MIXED]) add('meal_type', meal, pantry, { meal }, 3);
  }
  // Diagnostic: "Only what I have" with a pantry that suits another meal.
  add('meal_type_pantry_only', 'Breakfast', DINNERY, { meal: 'Breakfast', mode: 'pantry_only' }, 3);
  add('meal_type_pantry_only', 'Dinner', BREAKFASTY, { meal: 'Dinner', mode: 'pantry_only' }, 3);
  for (const time of ['Up to 15 min', 'Up to 30 min', 'Up to 45 min', '45+ min']) add('cooking_time', time, MIXED, { time }, 3);
  for (const difficulty of ['Easy', 'Medium', 'Advanced']) add('difficulty', difficulty, MIXED, { difficulty }, 5);
  for (const cuisine of ['American', 'Italian', 'Mexican', 'Asian', 'Mediterranean', 'Indian', 'Middle Eastern', 'Bulgarian']) {
    add('cuisine', cuisine, MIXED, { cuisine }, 3);
  }
  for (const diet of ['vegan', 'vegetarian', 'gluten_free', 'keto', 'pescatarian', 'low_carb', 'high_protein', 'low_fat']) {
    add('diet', diet, MIXED, { diet: [diet] }, 3);
  }
  for (const allergen of ['dairy', 'eggs', 'gluten', 'peanut']) add('allergen', allergen, MIXED, { allergens: [allergen] }, 2);
  for (const servings of [1, 4, 6]) add('servings', String(servings), MIXED, { servings }, 2);
  for (const mode of ['pantry_only', 'shopping_trip'] as const) add('pantry_mode', mode, MIXED, { mode }, 3);
  return list;
}

function requestFor(item: Case) {
  // What the Ideas screen sends when the user changes only the choice under test.
  const preferences: Record<string, unknown> = {
    diet: item.diet ?? [],
    allergens: item.allergens ?? [],
    goals: [],
    meal_preferences: {
      cuisine: [item.cuisine ?? 'American'],
      spice_level: ['Medium'],
      budget: ['Budget-friendly'],
      equipment: ['Stovetop', 'Oven'],
      servings: ['2'],
      meal_type: [item.meal ?? 'Dinner'],
      cooking_time: [item.time ?? 'Up to 30 min'],
      difficulty: [item.difficulty ?? 'Easy'],
    },
    available_spices: SPICES,
  };
  return buildRecipeRequest({
    ingredients: item.pantry,
    preferences,
    servings: item.servings ?? 2,
    keywords: item.diet ?? [],
    pantryMode: item.mode ?? 'mainly_pantry',
  });
}

const JUDGE_SCHEMA = {
  type: 'json_schema',
  json_schema: {
    name: 'verdict',
    strict: true,
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        primary_meal: { type: 'string', enum: ['breakfast', 'lunch', 'dinner', 'snack', 'dessert'] },
        suitable_meals: { type: 'array', items: { type: 'string', enum: ['breakfast', 'lunch', 'dinner', 'snack', 'dessert'] } },
        cuisine: {
          type: 'string',
          enum: ['American', 'Italian', 'Mexican', 'Asian', 'Mediterranean', 'Indian', 'Middle Eastern', 'Bulgarian', 'Other'],
        },
        difficulty: { type: 'string', enum: ['Easy', 'Medium', 'Advanced'] },
        realistic_minutes: { type: 'integer' },
        diets_met: {
          type: 'array',
          items: {
            type: 'string',
            enum: ['vegan', 'vegetarian', 'gluten_free', 'keto', 'pescatarian', 'low_carb', 'high_protein', 'low_fat'],
          },
        },
        temperature_units: { type: 'string', enum: ['none', 'fahrenheit_and_celsius', 'fahrenheit_only', 'celsius_only'] },
      },
      required: ['primary_meal', 'suitable_meals', 'cuisine', 'difficulty', 'realistic_minutes', 'diets_met', 'temperature_units'],
    },
  },
};

const JUDGE_SYSTEM = `You classify a home recipe as a typical US or UK home cook would see it. Judge only the recipe shown.
primary_meal: the one meal this dish is most typically eaten as.
suitable_meals: every meal where serving this dish would seem normal, not odd. A hot meat-and-starch main is not breakfast. Porridge, pancakes or a sweet bowl are not dinner. A snack is a small portion eaten between meals, not a full plated main.
cuisine: the closest one, or Other.
difficulty: Easy = a beginner can do it with basic techniques; Medium = several components or some technique; Advanced = demanding techniques or many coordinated steps.
realistic_minutes: honest total preparation plus cooking time for a home cook.
diets_met: every listed diet the recipe satisfies as written. Every vegetarian recipe is also pescatarian; pescatarian only rules out meat and poultry. low_carb and keto need very little starch or sugar; high_protein needs a clear main protein; low_fat means little added fat and only small amounts of cheese, cream, butter or fatty meat such as sausage or bacon (skinless poultry is fine).
temperature_units: which scales the steps use for temperatures; none if no numeric temperature appears.`;

type Usage = { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } };

let spent = 0;
let calls = 0;

function charge(usage: Usage) {
  const cached = usage.prompt_tokens_details?.cached_tokens ?? 0;
  const input = (usage.prompt_tokens ?? 0) - cached;
  spent += (input * PRICE.input + cached * PRICE.cached + (usage.completion_tokens ?? 0) * PRICE.output) / 1e6;
  calls += 1;
}

async function chat(apiKey: string, body: unknown): Promise<Record<string, unknown>> {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    signal: AbortSignal.timeout(90_000),
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`openai ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const json = await res.json();
  charge(json.usage ?? {});
  return JSON.parse(json.choices[0].message.content);
}

const CAPS: Record<string, [number, number]> = {
  'Up to 15 min': [0, 15],
  'Up to 30 min': [0, 30],
  'Up to 45 min': [0, 45],
  '45+ min': [45, 600],
};

type Result = Case & {
  seconds: number;
  title: string;
  checks: Record<string, boolean>;
  extra: Record<string, boolean>;
} & Record<string, unknown>;

async function run(apiKey: string, item: Case): Promise<Result> {
  const request = requestFor(item);
  const started = performance.now();
  const recipe = await chat(apiKey, request);
  const seconds = Math.round((performance.now() - started) / 100) / 10;
  const ingredients = normalizeIngredientList(recipe.ingredients);
  const title = String(recipe.title ?? '');
  const steps = Array.isArray(recipe.steps) ? recipe.steps.map(String) : [];

  if (recipe.status === 'insufficient_ingredients') {
    return { ...item, seconds, title: '(insufficient)', checks: { [item.choice]: false }, extra: {} };
  }

  const verdict = await chat(apiKey, {
    model: request.model,
    reasoning_effort: 'low',
    max_completion_tokens: 4000,
    response_format: JUDGE_SCHEMA,
    messages: [
      { role: 'system', content: JUDGE_SYSTEM },
      {
        role: 'user',
        content: JSON.stringify({ title, ingredients: ingredients.map((i) => `${i.amount || ''} ${i.unit} ${i.name}`.trim()), steps }),
      },
    ],
  });

  const meals = [String(verdict.primary_meal), ...(verdict.suitable_meals as string[])];
  const [low, high] = CAPS[item.time ?? 'Up to 30 min'];
  const minutes = Number(recipe.minutes);
  const violations = findAllergenViolations(
    recipeAllergenTextFields({ title, ingredients, steps }),
    collectAvoidanceTerms({ allergens: item.allergens ?? [] }),
  );
  const names = ingredients.map((i) => i.name.toLowerCase());
  const same = (a: string, b: string) => a.includes(b.replace(/s$/, '')) || b.includes(a.replace(/s$/, ''));
  const owned = [...item.pantry, ...SPICES].map((name) => name.toLowerCase());
  const bought = names.filter((name) => !STAPLES.test(name) && !owned.some((have) => same(name, have)));
  const fromPantry = item.pantry.filter((have) => names.some((name) => same(name, have.toLowerCase())));

  const passed: Record<Choice, boolean> = {
    meal_type: meals.includes((item.meal ?? 'Dinner').toLowerCase()),
    meal_type_pantry_only: meals.includes((item.meal ?? 'Dinner').toLowerCase()),
    cooking_time: minutes >= low && minutes <= high,
    difficulty: verdict.difficulty === (item.difficulty ?? 'Easy'),
    cuisine: verdict.cuisine === (item.cuisine ?? 'American'),
    diet: (item.diet ?? []).every((d) => (verdict.diets_met as string[]).includes(d)),
    allergen: violations.length === 0,
    servings: Number(recipe.servings) === (item.servings ?? 2),
    // Shopping trip is told to use "at most one or two pantry items".
    pantry_mode: item.mode === 'pantry_only' ? bought.length === 0 : fromPantry.length <= 2 && bought.length >= 2,
  };

  return {
    ...item,
    seconds,
    title,
    minutes,
    verdict,
    ingredients: ingredients.map((i) => `${i.amount} ${i.unit} ${i.name}`.replace(/\s+/g, ' ')),
    steps,
    nutrition: recipe.nutrition_per_100g,
    checks: { [item.choice]: passed[item.choice] },
    // Defaults every request carries, plus output-wide rules.
    extra: {
      meal_primary: verdict.primary_meal === (item.meal ?? 'Dinner').toLowerCase(),
      meal_any_case: passed.meal_type,
      time_reported_any_case: passed.cooking_time,
      time_realistic_any_case: Number(verdict.realistic_minutes) >= low * 0.8 && Number(verdict.realistic_minutes) <= high * 1.2,
      difficulty_any_case: passed.difficulty,
      allowed_units: ingredients.every((i) => UNITS.has(i.unit)),
      temperature_both_scales: verdict.temperature_units === 'none' || verdict.temperature_units === 'fahrenheit_and_celsius',
      under_20s: seconds < 20,
    },
  };
}

function flag(name: string): string | undefined {
  return Deno.args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
}

function summarize(results: Result[]) {
  const table = new Map<string, [number, number]>();
  const tally = (key: string, ok: boolean) => {
    const [pass, total] = table.get(key) ?? [0, 0];
    table.set(key, [pass + (ok ? 1 : 0), total + 1]);
  };
  for (const result of results) {
    for (const [choice, ok] of Object.entries(result.checks)) {
      tally(choice, ok);
      tally(`${choice}=${result.want}`, ok);
    }
    for (const [key, ok] of Object.entries(result.extra)) tally(`all:${key}`, ok);
  }
  return Object.fromEntries([...table].sort().map(([key, [pass, total]]) => [key, `${pass}/${total}`]));
}

if (import.meta.main) {
  const apiKey = Deno.env.get('OPENAI_API_KEY');
  const out = flag('out');
  if (!apiKey || !out) throw new Error('needs OPENAI_API_KEY and --out=<file>');
  const maxUsd = Number(flag('max-usd') ?? '0.3');
  const only = flag('only')?.split(',');
  let queue = cases().filter((item) => !only || only.includes(item.choice));
  const limit = Number(flag('limit') ?? queue.length);
  queue = queue.slice(0, limit);
  const sample = requestFor(queue[0]);
  console.log(`model=${sample.model} reasoning_effort=${sample.reasoning_effort} cases=${queue.length}`);

  const results: Result[] = [];
  const failures: string[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (next < queue.length && spent < maxUsd) {
        const item = queue[next++];
        try {
          results.push(await run(apiKey, item));
        } catch (error) {
          failures.push(`${item.id}: ${error instanceof Error ? error.message : 'failed'}`);
        }
      }
    }),
  );
  results.sort((a, b) => a.id.localeCompare(b.id));
  const summary = summarize(results);
  await Deno.writeTextFile(out, JSON.stringify({ summary, spentUsd: spent, calls, failures, results }, null, 1));
  console.log(JSON.stringify(summary, null, 1));
  console.log(`scored=${results.length} failures=${failures.length} api_calls=${calls} spent_usd=${spent.toFixed(4)}`);
  for (const line of failures.slice(0, 5)) console.log(line);
}
