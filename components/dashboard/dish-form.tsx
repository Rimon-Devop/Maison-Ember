"use client";

import { useState } from "react";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { DIETS, type Diet, type MenuChoice, type MenuItem } from "@/features/menus/menu";
import { fromPrice, toPrice } from "@/lib/money";
import { CONTROL, describe, Field, QuietButton } from "./controls";

/** The 14 allergens UK and EU law names, with cereals listed one by one. */
const ALLERGENS = [
  "barley",
  "celery",
  "crustaceans",
  "egg",
  "fish",
  "lupin",
  "milk",
  "molluscs",
  "mustard",
  "nuts",
  "oats",
  "peanuts",
  "rye",
  "sesame",
  "soya",
  "sulphites",
  "wheat",
];
const DIET_NAMES: Record<Diet, string> = {
  vegetarian: "Vegetarian",
  vegan: "Vegan",
  pescatarian: "Pescatarian",
};

export const NEW_DISH: MenuItem = {
  id: null,
  code: "",
  name: "",
  description: "",
  price: null,
  diet: null,
  allergens: [],
  allergensVerified: false,
  photo: null,
  choices: [],
};

export function DishForm({
  dish,
  sections,
  sectionId,
  currency,
  onSave,
  onClose,
  onRemove,
}: {
  dish: MenuItem;
  sections: readonly { id: string; title: string }[];
  sectionId: string;
  currency: "GBP" | "EUR";
  onSave: (dish: MenuItem, sectionId: string) => Promise<void>;
  onClose: () => void;
  onRemove?: () => Promise<void>;
}) {
  const [value, setValue] = useState(dish);
  const [section, setSection] = useState(sectionId);
  const [price, setPrice] = useState(fromPrice(dish.price));
  const [removing, setRemoving] = useState(false);
  const { run, busy, error } = useAction();
  // The server names a problem by its place in the menu. Only the last part matters here.
  const errors = Object.fromEntries(
    Object.entries(error?.fieldErrors ?? {}).map(([key, text]) => [key.split(".").at(-1), text]),
  );
  const set = (change: Partial<MenuItem>) => setValue({ ...value, ...change });
  const setChoice = (index: number, change: Partial<MenuChoice>) =>
    set({ choices: value.choices.map((c, i) => (i === index ? { ...c, ...change } : c)) });
  const sign = currency === "GBP" ? "£" : "€";

  return (
    <form
      noValidate
      aria-label={dish.name ? `Edit ${dish.name}` : "Add a dish"}
      className="grid gap-5 border-l-3 border-charcoal bg-paper px-4 py-5"
      onSubmit={(event) => {
        event.preventDefault();
        void run(() => onSave({ ...value, price: toPrice(price) }, section));
      }}
    >
      <div className="grid gap-5 sm:grid-cols-[2fr_1fr_1fr]">
        <Field id="dish-name" label="Name" error={errors.name}>
          <input
            {...describe("dish-name", errors.name)}
            value={value.name}
            maxLength={80}
            onChange={(event) => set({ name: event.target.value })}
            className={CONTROL}
          />
        </Field>
        <Field id="dish-price" label={`Price, ${sign}`} error={errors.price}>
          <input
            {...describe("dish-price", errors.price)}
            value={price}
            inputMode="decimal"
            onChange={(event) => setPrice(event.target.value)}
            className={CONTROL}
          />
        </Field>
        <Field id="dish-code" label="Kitchen code" error={errors.code}>
          <input
            {...describe("dish-code", errors.code)}
            value={value.code}
            maxLength={6}
            onChange={(event) => set({ code: event.target.value.toUpperCase() })}
            className={CONTROL}
          />
        </Field>
      </div>
      <Field id="dish-description" label="Description" error={errors.description}>
        <input
          {...describe("dish-description", errors.description)}
          value={value.description}
          maxLength={200}
          onChange={(event) => set({ description: event.target.value })}
          className={CONTROL}
        />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="dish-section" label="Section">
          <select
            id="dish-section"
            value={section}
            onChange={(event) => setSection(event.target.value)}
            className={CONTROL}
          >
            {sections.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </select>
        </Field>
        <Field id="dish-diet" label="Diet" error={errors.diet}>
          <select
            {...describe("dish-diet", errors.diet)}
            value={value.diet ?? ""}
            onChange={(event) =>
              set({ diet: DIETS.find((diet) => diet === event.target.value) ?? null })
            }
            className={CONTROL}
          >
            <option value="">None stated</option>
            {DIETS.map((diet) => (
              <option key={diet} value={diet}>
                {DIET_NAMES[diet]}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <fieldset aria-describedby={errors.allergens ? "dish-allergens-error" : undefined}>
        <legend className="font-semibold">Allergens in this dish</legend>
        <div className="mt-1 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5">
          {ALLERGENS.map((allergen) => (
            <label key={allergen} className="flex min-h-11 items-center gap-2.5">
              <input
                type="checkbox"
                checked={value.allergens.includes(allergen)}
                onChange={(event) =>
                  set({
                    // Any change has to be checked again.
                    allergensVerified: false,
                    allergens: event.target.checked
                      ? [...value.allergens, allergen]
                      : value.allergens.filter((item) => item !== allergen),
                  })
                }
                className="size-5 accent-charcoal"
              />
              {allergen}
            </label>
          ))}
        </div>
        <label className="mt-2 flex min-h-11 items-center gap-2.5 font-semibold">
          <input
            type="checkbox"
            checked={value.allergensVerified}
            onChange={(event) => set({ allergensVerified: event.target.checked })}
            className="size-5 accent-charcoal"
          />
          I checked this list against the recipe
        </label>
        <p className="text-stone">
          Until someone does, guests read &ldquo;Allergens not verified, ask staff&rdquo;.
        </p>
        {errors.allergens && (
          <p id="dish-allergens-error" className="mt-1 font-semibold text-ember">
            {errors.allergens}
          </p>
        )}
      </fieldset>

      <section aria-labelledby="dish-choices">
        <h4 id="dish-choices" className="font-semibold">
          Choices, such as a side or a sauce
        </h4>
        {value.choices.map((choice, index) => (
          <ChoiceFields
            key={index}
            number={index + 1}
            choice={choice}
            sign={sign}
            onChange={(change) => setChoice(index, change)}
            onRemove={() => set({ choices: value.choices.filter((_, i) => i !== index) })}
          />
        ))}
        {errors.choices && <p className="mt-2 font-semibold text-ember">{errors.choices}</p>}
        {value.choices.length < 6 && (
          <button
            type="button"
            className="link min-h-11"
            onClick={() =>
              set({
                choices: [
                  ...value.choices,
                  { name: "", min: 0, max: 1, options: [{ id: null, name: "", price: 0 }] },
                ],
              })
            }
          >
            Add a choice
          </button>
        )}
      </section>

      <ErrorNote error={error?.code === "invalid" && Object.keys(errors).length ? null : error} />
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <button type="submit" disabled={busy} className="button-ember">
          Save to the draft
        </button>
        <button type="button" className="link min-h-11" onClick={onClose}>
          Close without saving
        </button>
        {onRemove &&
          (removing ? (
            <button
              type="button"
              disabled={busy}
              className="link min-h-11 font-semibold text-ember"
              onClick={() => void run(onRemove)}
            >
              Yes, take {dish.name} off the draft
            </button>
          ) : (
            <button type="button" className="link min-h-11" onClick={() => setRemoving(true)}>
              Remove this dish
            </button>
          ))}
      </div>
    </form>
  );
}

function ChoiceFields({
  number,
  choice,
  sign,
  onChange,
  onRemove,
}: {
  number: number;
  choice: MenuChoice;
  sign: string;
  onChange: (change: Partial<MenuChoice>) => void;
  onRemove: () => void;
}) {
  const [prices, setPrices] = useState(() => choice.options.map((o) => fromPrice(o.price)));
  const setOptions = (options: MenuChoice["options"]) =>
    onChange({
      options,
      max: Math.max(1, Math.min(choice.max, options.length)),
      min: Math.min(choice.min, options.length),
    });
  const id = `choice-${number}`;
  const counts = choice.options.map((_, index) => index + 1);
  return (
    <div className="mt-3 grid gap-3 border border-hairline bg-white p-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <Field id={`${id}-name`} label={`Choice ${number}, name`}>
          <input
            id={`${id}-name`}
            value={choice.name}
            maxLength={60}
            onChange={(event) => onChange({ name: event.target.value })}
            className={CONTROL}
          />
        </Field>
        <Field id={`${id}-min`} label="Guests must pick at least">
          <select
            id={`${id}-min`}
            value={choice.min}
            onChange={(event) => {
              const min = Number(event.target.value);
              onChange({ min, max: Math.max(min, choice.max) });
            }}
            className={CONTROL}
          >
            {[0, ...counts].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </Field>
        <Field id={`${id}-max`} label="Guests may pick up to">
          <select
            id={`${id}-max`}
            value={choice.max}
            onChange={(event) => {
              const max = Number(event.target.value);
              onChange({ max, min: Math.min(max, choice.min) });
            }}
            className={CONTROL}
          >
            {counts.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </Field>
      </div>
      {choice.options.map((option, index) => (
        <div key={index} className="grid grid-cols-[minmax(0,1fr)_6rem] items-end gap-3">
          <Field id={`${id}-option-${index}`} label={`Option ${index + 1}`}>
            <input
              id={`${id}-option-${index}`}
              value={option.name}
              maxLength={60}
              onChange={(event) =>
                setOptions(
                  choice.options.map((o, i) =>
                    i === index ? { ...o, name: event.target.value } : o,
                  ),
                )
              }
              className={CONTROL}
            />
          </Field>
          <Field id={`${id}-price-${index}`} label={`Extra, ${sign}`}>
            <input
              id={`${id}-price-${index}`}
              value={prices[index] ?? "0.00"}
              inputMode="decimal"
              onChange={(event) => {
                const text = event.target.value;
                setPrices(
                  choice.options.map((_, i) => (i === index ? text : (prices[i] ?? "0.00"))),
                );
                setOptions(
                  choice.options.map((o, i) =>
                    i === index ? { ...o, price: toPrice(text) ?? -1 } : o,
                  ),
                );
              }}
              className={CONTROL}
            />
          </Field>
        </div>
      ))}
      <p className="flex flex-wrap gap-x-5">
        {choice.options.length < 12 && (
          <button
            type="button"
            className="link min-h-11"
            onClick={() => setOptions([...choice.options, { id: null, name: "", price: 0 }])}
          >
            Add an option
          </button>
        )}
        {choice.options.length > 1 && (
          <button
            type="button"
            className="link min-h-11"
            onClick={() => setOptions(choice.options.slice(0, -1))}
          >
            Remove the last option
          </button>
        )}
        <QuietButton onClick={onRemove}>Remove choice {number}</QuietButton>
      </p>
    </div>
  );
}
