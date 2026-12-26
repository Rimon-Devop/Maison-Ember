import { describe, expect, test } from "vitest";
import { orderSteps } from "@/components/dashboard/order-words";
import type { MenuItem } from "@/features/menus/menu";
import {
  addLine,
  choiceRule,
  countDishes,
  missingChoices,
  orderPath,
  ratePercent,
  setQuantity,
} from "@/features/ordering/order";
import { ORDER_STATUS } from "@/lib/api/orders";
import { codeInAddress } from "@/lib/table-code";

const dish = { itemId: "a", options: ["x"], quantity: 1, note: "" };

describe("the guest's list", () => {
  test("the same dish with the same choices becomes one line, and others stay apart", () => {
    let lines = addLine([], dish, "1");
    lines = addLine(lines, { ...dish, quantity: 2 }, "2");
    lines = addLine(lines, { ...dish, options: ["y"] }, "3");
    lines = addLine(lines, { ...dish, note: "No salt" }, "4");
    expect(lines.map((line) => [line.key, line.quantity])).toEqual([
      ["1", 3],
      ["3", 1],
      ["4", 1],
    ]);
    expect(countDishes(lines)).toBe(5);
  });
  test("a quantity stays between one and twenty, and zero removes the line", () => {
    const lines = addLine([], { ...dish, quantity: 19 }, "1");
    expect(addLine(lines, { ...dish, quantity: 5 }, "2")[0]?.quantity).toBe(20);
    expect(setQuantity(lines, "1", 0)).toEqual([]);
  });
});

describe("choices", () => {
  const option = (id: string) => ({ id, name: id, price: 0 });
  const steak = {
    choices: [
      { name: "Side", min: 1, max: 1, options: [option("a"), option("b")] },
      { name: "Extras", min: 0, max: 2, options: [option("c"), option("d"), option("e")] },
    ],
  } as MenuItem;
  test("missing and excess choices are named", () => {
    expect(missingChoices(steak, [])).toEqual({ Side: "Choose one." });
    expect(missingChoices(steak, ["a", "c", "d"])).toEqual({});
    expect(missingChoices(steak, ["a", "c", "d", "e"])).toEqual({ Extras: "Choose 2 at most." });
  });
  test("rules read as words", () => {
    expect(choiceRule({ min: 1, max: 1 })).toBe("choose one");
    expect(choiceRule({ min: 0, max: 1 })).toBe("optional");
    expect(choiceRule({ min: 0, max: 3 })).toBe("up to 3, optional");
    expect(choiceRule({ min: 1, max: 2 })).toBe("choose 1 to 2");
  });
});

test("staff steps follow the way the order is taken", () => {
  expect(orderSteps({ status: "ready", mode: "pickup" })[0]?.to).toBe("collected");
  expect(orderSteps({ status: "ready", mode: "dine_in" })[0]?.to).toBe("served");
  // Closing the bill finishes an order, so nothing is left to press after it reached the guest.
  for (const status of ORDER_STATUS) {
    const over = ["served", "collected", "completed", "rejected", "cancelled"].includes(status);
    expect(orderSteps({ status, mode: "pickup" }).length > 0, status).toBe(!over);
  }
  expect(orderPath("dine_in").at(-1)?.status).toBe("served");
});

test("a table code is read only in its exact form", () => {
  const code = "0".repeat(32) + "A".repeat(43);
  expect(codeInAddress(`#table=${code}`)).toBe(code);
  expect(codeInAddress("#table=short")).toBe("");
  expect(codeInAddress("#your-order")).toBeNull();
  expect(codeInAddress("")).toBeNull();
});

test("a tax rate reads as a percentage", () => {
  expect([ratePercent(2000), ratePercent(550), ratePercent(0)]).toEqual(["20%", "5.5%", "0%"]);
});
