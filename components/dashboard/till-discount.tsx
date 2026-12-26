"use client";

import { useState } from "react";
import type { Discount } from "@/lib/api/till";
import { CONTROL, describe, Field, QuietButton } from "./controls";
import { can, useWorkspace } from "./workspace";

export const NO_DISCOUNT: Discount = { code: "", rate: null, reason: "" };

/** An offer's code, or a manager's own discount. The two never work together. */
export function TillDiscount({
  value,
  problem,
  locked,
  onChange,
}: {
  value: Discount;
  problem: string | null;
  locked: boolean;
  onChange: (value: Discount) => void;
}) {
  const { branch } = useWorkspace();
  const manager = can(branch, "branch.write");
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [percent, setPercent] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<{ percent?: string; reason?: string }>({});
  if ((value.code && !problem) || value.rate !== null) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <p>
          {value.rate === null
            ? `Offer ${value.code.toUpperCase()}`
            : `${value.rate / 100}% off: ${value.reason}`}
        </p>
        <button
          type="button"
          disabled={locked}
          onClick={() => onChange(NO_DISCOUNT)}
          className="link min-h-11"
        >
          Remove it
        </button>
      </div>
    );
  }
  if (!open && !problem) {
    return (
      <QuietButton disabled={locked} onClick={() => setOpen(true)} className="justify-self-start">
        {manager ? "Offer or discount" : "Offer code"}
      </QuietButton>
    );
  }
  const useCode = () => onChange({ ...NO_DISCOUNT, code: code.trim() });
  const give = () => {
    const rate = /^\d{1,3}$/.test(percent.trim()) ? Number(percent) : 0;
    const found = {
      ...((rate < 1 || rate > 100) && { percent: "Enter 1 to 100 percent." }),
      ...(!reason.trim() && { reason: "Give a reason. It is on the record." }),
    };
    setErrors(found);
    if (Object.keys(found).length === 0) {
      onChange({ code: "", rate: rate * 100, reason: reason.trim() });
    }
  };
  const enter = (action: () => void) => (event: React.KeyboardEvent) => {
    // These fields must not send the order.
    if (event.key !== "Enter") return;
    event.preventDefault();
    action();
  };
  return (
    <div className="grid gap-4 border-l-3 border-brass pl-4">
      <Field id="till-offer" label="Offer code" error={problem ?? undefined}>
        <div className="flex gap-2">
          <input
            {...describe("till-offer", problem ?? undefined)}
            value={code}
            maxLength={40}
            autoComplete="off"
            onChange={(event) => setCode(event.target.value)}
            onKeyDown={enter(useCode)}
            className={CONTROL}
          />
          <QuietButton onClick={useCode} className="shrink-0">
            Use it
          </QuietButton>
        </div>
      </Field>
      {manager && (
        <>
          <Field
            id="till-percent"
            label="Or your own discount, percent off this order"
            error={errors.percent}
          >
            <input
              {...describe("till-percent", errors.percent)}
              value={percent}
              inputMode="numeric"
              maxLength={3}
              autoComplete="off"
              onChange={(event) => setPercent(event.target.value)}
              onKeyDown={enter(give)}
              className={CONTROL}
            />
          </Field>
          <Field id="till-reason" label="Reason for the discount" error={errors.reason}>
            <input
              {...describe("till-reason", errors.reason)}
              value={reason}
              maxLength={200}
              autoComplete="off"
              onChange={(event) => setReason(event.target.value)}
              onKeyDown={enter(give)}
              className={CONTROL}
            />
          </Field>
          <QuietButton onClick={give}>Give this discount</QuietButton>
        </>
      )}
    </div>
  );
}
