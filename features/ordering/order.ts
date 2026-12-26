import type { MenuItem } from "@/features/menus/menu";
import type { OrderStatus } from "@/lib/api/orders";
import { currentLocale, msg, t } from "@/lib/words";

/** A line of the guest's own list. It holds no price, because only the server knows it. */
export interface OrderLine {
  key: string;
  itemId: string;
  /** IDs of the chosen options, in menu order. */
  options: string[];
  quantity: number;
  note: string;
}
export const MAX_LINES = 30;
export const MAX_EACH = 20;

/** The same dish with the same choices and note becomes one line. */
export function addLine(
  lines: readonly OrderLine[],
  added: Omit<OrderLine, "key">,
  key: string,
): OrderLine[] {
  const same = lines.find(
    (line) =>
      line.itemId === added.itemId &&
      line.note === added.note &&
      line.options.join() === added.options.join(),
  );
  if (!same) return [...lines, { ...added, key }];
  return setQuantity(lines, same.key, same.quantity + added.quantity);
}

/** Zero removes the line. */
export const setQuantity = (lines: readonly OrderLine[], key: string, quantity: number) =>
  quantity < 1
    ? lines.filter((line) => line.key !== key)
    : lines.map((line) =>
        line.key === key ? { ...line, quantity: Math.min(quantity, MAX_EACH) } : line,
      );

export const countDishes = (lines: readonly OrderLine[]) =>
  lines.reduce((sum, line) => sum + line.quantity, 0);

export const dishCount = (count: number) =>
  count === 1 ? t("1 dish") : t("{n} dishes", { n: count });

/** What is still missing in the choices of a dish, by choice name. */
export function missingChoices(dish: MenuItem, picked: readonly string[]): Record<string, string> {
  const missing: Record<string, string> = {};
  for (const choice of dish.choices) {
    const count = choice.options.filter((option) => option.id && picked.includes(option.id)).length;
    if (count < choice.min) {
      missing[choice.name] =
        choice.min === 1 ? t("Choose one.") : t("Choose {n}.", { n: choice.min });
    } else if (count > choice.max) {
      missing[choice.name] = t("Choose {n} at most.", { n: choice.max });
    }
  }
  return missing;
}

/** How a choice is explained next to its name. */
export const choiceRule = ({ min, max }: { min: number; max: number }) =>
  min === max
    ? min === 1
      ? t("choose one")
      : t("choose {n}", { n: min })
    : min === 0
      ? max === 1
        ? t("optional")
        : t("up to {n}, optional", { n: max })
      : t("choose {min} to {max}", { min, max });

/** The steps an order goes through, for the line on the guest's page. */
export function orderPath(mode: "pickup" | "dine_in"): { status: OrderStatus; label: string }[] {
  return [
    { status: "placed", label: msg("Sent") },
    { status: "accepted", label: msg("Accepted") },
    { status: "preparing", label: msg("Cooking") },
    { status: "ready", label: msg("Ready") },
    mode === "pickup"
      ? { status: "collected", label: msg("Collected") }
      : { status: "served", label: msg("Served") },
  ];
}

const ENDED: readonly OrderStatus[] = ["completed", "rejected", "cancelled"];
export const isOver = (status: OrderStatus) => ENDED.includes(status);

/** 2000 becomes 20%, and 550 becomes 5.5%. */
export const ratePercent = (rate: number) => `${(rate / 100).toLocaleString(currentLocale())}%`;
