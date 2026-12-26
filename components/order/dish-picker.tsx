"use client";

import { useRef, useState } from "react";
import { useLanguage } from "@/components/shared/language";
import { allergenText, type MenuItem } from "@/features/menus/menu";
import {
  addLine,
  choiceRule,
  countDishes,
  MAX_EACH,
  MAX_LINES,
  missingChoices,
  type OrderLine,
} from "@/features/ordering/order";
import type { OrderMenu } from "@/lib/api/orders";
import { setCart } from "@/lib/cart";
import { formatMinor } from "@/lib/money";
import { t } from "@/lib/words";

export function DishPicker({
  menu,
  cart,
  lines,
}: {
  menu: OrderMenu;
  cart: string;
  lines: readonly OrderLine[];
}) {
  useLanguage();
  const [said, setSaid] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  function add(dish: MenuItem, options: string[], quantity: number, note: string) {
    if (lines.length >= MAX_LINES) {
      setSaid(
        t("An order holds up to {maxLines} different dishes. Remove one first.", {
          maxLines: MAX_LINES,
        }),
      );
      return;
    }
    const added = { itemId: dish.id ?? "", options, quantity, note };
    const key = crypto.randomUUID();
    setCart(cart, (current) => addLine(current, added, key));
    setSaid(t("{name} added.", { name: t(dish.name) }));
    setOpen(null);
  }

  return (
    <>
      <nav aria-label={t("Menu sections")} className="mt-6 border-b border-stone">
        <ul className="flex flex-wrap gap-x-6">
          {menu.sections.map((section) => (
            <li key={section.id}>
              <a href={`#${section.id}`} className="link block py-2.5">
                {t(section.title)}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <p role="status" className="sr-only">
        {said}
      </p>
      {menu.sections.map((section) => (
        <section
          key={section.id}
          id={section.id}
          aria-labelledby={`${section.id}-title`}
          className="pt-9"
        >
          <h2 id={`${section.id}-title`} className="type-heading">
            {t(section.title)}
          </h2>
          <ul className="mt-2">
            {section.items.map((dish) => (
              <Dish
                key={dish.code}
                dish={dish}
                menu={menu}
                inOrder={countDishes(lines.filter((line) => line.itemId === dish.id))}
                open={open === dish.code}
                onToggle={() => setOpen(open === dish.code ? null : dish.code)}
                onAdd={(options, quantity, note) => add(dish, options, quantity, note)}
              />
            ))}
          </ul>
        </section>
      ))}
      <p className="mt-10 max-w-[60ch]">
        {t(
          "Dishes, prices and allergens are sample data. Tell staff about an allergy before you order; cross-contact cannot be ruled out.",
        )}
      </p>
    </>
  );
}

function Dish({
  dish,
  menu,
  inOrder,
  open,
  onToggle,
  onAdd,
}: {
  dish: MenuItem;
  menu: OrderMenu;
  inOrder: number;
  open: boolean;
  onToggle: () => void;
  onAdd: (options: string[], quantity: number, note: string) => void;
}) {
  useLanguage();
  const soldOut = menu.soldOut.includes(dish.code);
  const toggle = useRef<HTMLButtonElement>(null);
  const button =
    "min-h-11 rounded-control border border-charcoal bg-bone px-5 font-semibold hover:bg-charcoal hover:text-bone";
  return (
    <li className="border-b border-crease py-4">
      <div className="flex items-baseline justify-between gap-6">
        <h3 className={`type-dish ${soldOut ? "text-ink-soft" : ""}`}>{t(dish.name)}</h3>
        <p className="shrink-0 font-semibold tabular-nums">
          {dish.price !== null && formatMinor(dish.price, menu.currency)}
        </p>
      </div>
      <div className="mt-1 flex items-end justify-between gap-6">
        <div className="min-w-0 text-ink-soft">
          <p>{t(dish.description)}</p>
          <p className="text-sm">{allergenText(dish)}</p>
          {inOrder > 0 && (
            <p className="mt-1 font-semibold text-charcoal">
              {t("{inOrder} in your order", { inOrder })}
            </p>
          )}
        </div>
        {soldOut ? (
          <p className="shrink-0 font-semibold text-ink-soft">{t("Sold out")}</p>
        ) : dish.choices.length > 0 ? (
          <button
            ref={toggle}
            type="button"
            aria-expanded={open}
            aria-label={t("Choose for {name}", { name: t(dish.name) })}
            onClick={onToggle}
            className={`${button} shrink-0`}
          >
            {t("Choose")}
          </button>
        ) : (
          <button
            type="button"
            aria-label={t("Add {name}", { name: t(dish.name) })}
            onClick={() => onAdd([], 1, "")}
            className={`${button} shrink-0`}
          >
            {t("Add")}
          </button>
        )}
      </div>
      {open && !soldOut && (
        <Choices
          dish={dish}
          menu={menu}
          onAdd={(options, quantity, note) => {
            onAdd(options, quantity, note);
            toggle.current?.focus();
          }}
        />
      )}
    </li>
  );
}

export function Choices({
  dish,
  menu,
  onAdd,
  submit = t("Add to your order"),
}: {
  dish: MenuItem;
  menu: OrderMenu;
  submit?: string;
  onAdd: (options: string[], quantity: number, note: string) => void;
}) {
  useLanguage();
  const [missing, setMissing] = useState<Record<string, string>>({});
  return (
    <form
      noValidate
      aria-label={t(dish.name)}
      className="mt-5 grid gap-6 border-l-2 border-brass pl-5"
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        const picked = new Set(dish.choices.flatMap((choice) => data.getAll(choice.name)));
        const options = dish.choices.flatMap((choice) =>
          choice.options.flatMap((option) =>
            option.id && picked.has(option.id) ? [option.id] : [],
          ),
        );
        const problems = missingChoices(dish, options);
        setMissing(problems);
        const first = dish.choices.find((choice) => problems[choice.name]);
        if (first) {
          form.querySelector<HTMLElement>(`[name="${CSS.escape(first.name)}"]`)?.focus();
          return;
        }
        onAdd(options, Number(data.get("quantity")), String(data.get("note")).trim());
      }}
    >
      {dish.choices.map((choice) => {
        const problem = missing[choice.name];
        const help = `${dish.code}-${choice.name}-problem`.replace(/\W+/g, "-");
        return (
          <fieldset key={choice.name} aria-describedby={problem ? help : undefined}>
            <legend>
              <span className="font-semibold">{t(choice.name)}</span>, {choiceRule(choice)}
            </legend>
            {choice.options.map((option) => (
              <label key={option.id} className="flex min-h-11 items-center gap-3">
                <input
                  type={choice.max === 1 && choice.min === 1 ? "radio" : "checkbox"}
                  name={choice.name}
                  value={option.id ?? ""}
                  className="size-5 shrink-0 accent-charcoal"
                />
                <span>
                  {t(option.name)}
                  {option.price > 0 &&
                    t(", {price} more", { price: formatMinor(option.price, menu.currency) })}
                </span>
              </label>
            ))}
            {problem && (
              <p id={help} className="font-semibold text-ember-deep">
                {problem}
              </p>
            )}
          </fieldset>
        );
      })}
      <div className="grid gap-5 sm:grid-cols-[7rem_1fr]">
        <div>
          <label htmlFor={`${dish.code}-quantity`} className="mb-2 block font-semibold">
            {t("Quantity")}
          </label>
          <select id={`${dish.code}-quantity`} name="quantity" className="field">
            {Array.from({ length: MAX_EACH }, (_, i) => i + 1).map((count) => (
              <option key={count}>{count}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${dish.code}-note`} className="mb-2 block font-semibold">
            {t("Note for the kitchen, optional")}
          </label>
          <input id={`${dish.code}-note`} name="note" maxLength={120} className="field" />
        </div>
      </div>
      <button type="submit" className="button-ember justify-self-start">
        {submit}
      </button>
    </form>
  );
}
