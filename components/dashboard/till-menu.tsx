"use client";

import { useState } from "react";
import { Choices } from "@/components/order/dish-picker";
import type { MenuItem } from "@/features/menus/menu";
import { addLine, countDishes, MAX_LINES, type OrderLine } from "@/features/ordering/order";
import type { OrderMenu } from "@/lib/api/orders";
import { setCart } from "@/lib/cart";
import { formatMinor } from "@/lib/money";
import { Drawer } from "./drawer";

/** One tap adds a dish. A dish with choices asks for them first. */
export function TillMenu({
  menu,
  cart,
  lines,
  onSaid,
}: {
  menu: OrderMenu;
  cart: string;
  lines: readonly OrderLine[];
  onSaid: (text: string) => void;
}) {
  const [chosen, setChosen] = useState(menu.sections[0]?.id);
  const [asks, setAsks] = useState<MenuItem | null>(null);
  const section = menu.sections.find((item) => item.id === chosen) ?? menu.sections[0];

  function add(dish: MenuItem, options: string[], quantity: number, note: string) {
    setAsks(null);
    if (lines.length >= MAX_LINES) {
      onSaid(`An order holds up to ${MAX_LINES} lines. Send it, then start another.`);
      return;
    }
    const key = crypto.randomUUID();
    setCart(cart, (current) =>
      addLine(current, { itemId: dish.id ?? "", options, quantity, note }, key),
    );
    onSaid(`${dish.name} added.`);
  }

  return (
    <section aria-label="Menu">
      <div role="group" aria-label="Menu sections" className="flex flex-wrap gap-2">
        {menu.sections.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={item.id === section?.id}
            onClick={() => setChosen(item.id)}
            className="min-h-12 rounded-control border border-stone bg-white px-4 font-semibold aria-pressed:border-charcoal aria-pressed:bg-charcoal aria-pressed:text-white"
          >
            {item.title}
          </button>
        ))}
      </div>
      <ul className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-[repeat(auto-fill,minmax(10rem,1fr))]">
        {section?.items.map((dish) => {
          const soldOut = menu.soldOut.includes(dish.code);
          const count = countDishes(lines.filter((line) => line.itemId === dish.id));
          return (
            <li key={dish.code}>
              <button
                type="button"
                disabled={soldOut}
                aria-haspopup={dish.choices.length > 0 ? "dialog" : undefined}
                onClick={() => (dish.choices.length > 0 ? setAsks(dish) : add(dish, [], 1, ""))}
                className="flex h-full min-h-24 w-full flex-col justify-between gap-2 rounded-control border border-stone bg-white px-3 py-2.5 text-left hover:border-charcoal disabled:border-hairline disabled:bg-paper disabled:text-stone"
              >
                <span className="font-semibold">{dish.name}</span>
                <span className="flex w-full flex-wrap justify-between gap-x-2">
                  <span className="tabular-nums">
                    {soldOut
                      ? "Sold out"
                      : dish.price !== null && formatMinor(dish.price, menu.currency)}
                  </span>
                  {count > 0 && <strong>{count} added</strong>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {menu.sections.length === 0 && <p className="mt-3">This restaurant has no published menu.</p>}
      {asks && (
        <Drawer title={asks.name} onClose={() => setAsks(null)}>
          <Choices
            dish={asks}
            menu={menu}
            submit="Add"
            onAdd={(options, quantity, note) => add(asks, options, quantity, note)}
          />
        </Drawer>
      )}
    </section>
  );
}
