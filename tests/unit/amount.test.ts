import { expect, test } from "vitest";
import { formatAmount, toAmount } from "@/features/stock/amount";

test("amounts are shown in the unit people use", () => {
  expect(formatAmount(1500, "g")).toBe("1.5 kg");
  expect(formatAmount(999.5, "g")).toBe("999.5 g");
  expect(formatAmount(-2000, "ml")).toBe("-2 l");
  expect(formatAmount(1200, "each")).toBe("1,200");
});

test("typed amounts are read exactly or refused", () => {
  expect(["250", " 0.25 ", "0,125", "0"].map(toAmount)).toEqual([250, 0.25, 0.125, 0]);
  for (const text of ["", "-1", "1.2345", "1e3", "one", "1.", ".5", "123456789"]) {
    expect(toAmount(text)).toBe(-1);
  }
});
