"use client";

import { useState } from "react";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { useLoad } from "@/components/shared/use-load";
import { addDays, formatDate, localAt, localToday } from "@/features/reservations/request";
import {
  type Channel,
  CHANNELS,
  getOffers,
  getVoucher,
  issueVoucher,
  type Offer,
  type Offers,
  saveOffer,
  setVoucher,
  type Voucher,
} from "@/lib/api/offers";
import { formatMinor, toPrice } from "@/lib/money";
import { CONTROL, describe, Field, Panel, QuietButton, Saved } from "./controls";
import { Drawer } from "./drawer";
import { can, NotForRole, useWorkspace } from "./workspace";

export function OffersPage() {
  const { branch } = useWorkspace();
  if (!can(branch, "vouchers.write")) {
    return (
      <NotForRole title="Offers and vouchers" who="Only owners and managers can change them." />
    );
  }
  return <Both key={branch.location_id} />;
}

type Opened = { kind: "offer" | "voucher"; id: string | null };
const CHANNEL_NAMES: Record<Channel, string> = {
  online: "Pickup orders",
  table: "Orders at the table",
  staff: "The till",
};

function Both() {
  const { branch, version } = useWorkspace();
  const { data, error } = useLoad(`${version}`, async () => ({
    ...(await getOffers(branch.location_id)),
    now: Date.now(),
  }));
  const [opened, setOpened] = useState<Opened | null>(null);
  const [said, setSaid] = useState("");
  const close = (text?: string) => {
    setOpened(null);
    if (text) setSaid(text);
  };
  const offer = data?.offers.find((item) => item.id === opened?.id) ?? null;
  const voucher = data?.vouchers.find((item) => item.id === opened?.id) ?? null;
  return (
    <>
      <h1 className="text-2xl font-bold">Offers and vouchers, {branch.city}</h1>
      <Saved>{said}</Saved>
      <ErrorNote error={error} />
      {!data && !error && <p role="status">Loading the offers</p>}
      {data && (
        <div className="grid items-start gap-6 xl:grid-cols-2">
          <Panel title="Offers">
            <p className="mt-1">
              A code that takes a percentage off chosen dishes. One order uses one offer.
            </p>
            <OfferList
              data={data}
              now={data.now}
              onOpen={(id) => setOpened({ kind: "offer", id })}
            />
            <QuietButton onClick={() => setOpened({ kind: "offer", id: null })} className="mt-3">
              New offer
            </QuietButton>
          </Panel>
          <Panel title="Vouchers">
            <p className="mt-1">
              A voucher holds an amount of money and works in every restaurant with the same
              currency. These are the ones issued in {branch.city}.
            </p>
            <VoucherList
              vouchers={data.vouchers}
              onOpen={(id) => setOpened({ kind: "voucher", id })}
            />
            <QuietButton onClick={() => setOpened({ kind: "voucher", id: null })} className="mt-3">
              New voucher
            </QuietButton>
          </Panel>
        </div>
      )}
      {opened?.kind === "offer" && data && (
        <Drawer title={offer ? `Offer ${offer.code}` : "New offer"} onClose={() => close()}>
          <OfferForm key={offer?.version} offer={offer} dishes={data.dishes} onSaved={close} />
        </Drawer>
      )}
      {opened?.kind === "voucher" && (
        <Drawer
          title={voucher ? `Voucher ending in ${voucher.lastFour}` : "New voucher"}
          onClose={() => close()}
        >
          {voucher ? (
            <VoucherView voucher={voucher} onSaved={close} />
          ) : (
            <VoucherForm onDone={() => close()} />
          )}
        </Drawer>
      )}
    </>
  );
}

/** An end is midnight after the last day, so the day before it is shown. */
const lastDay = (endsAt: string, timeZone: string) =>
  localAt(new Date(Date.parse(endsAt) - 1).toISOString(), timeZone).date;

function OfferList({
  data,
  now,
  onOpen,
}: {
  data: Offers;
  now: number;
  onOpen: (id: string) => void;
}) {
  const { branch } = useWorkspace();
  if (data.offers.length === 0) return <p className="mt-2 text-stone">No offers yet.</p>;
  return (
    <ul className="mt-2">
      {data.offers.map((offer) => {
        const when = !offer.active
          ? "Switched off"
          : Date.parse(offer.endsAt) <= now
            ? "Ended"
            : Date.parse(offer.startsAt) > now
              ? `Starts ${formatDate(localAt(offer.startsAt, branch.time_zone).date)}`
              : `Until ${formatDate(lastDay(offer.endsAt, branch.time_zone))}`;
        return (
          <li key={offer.id} className="border-b border-hairline py-2 last:border-0">
            <div className="flex flex-wrap items-center justify-between gap-x-5">
              <button
                type="button"
                onClick={() => onOpen(offer.id)}
                className="link min-h-11 text-left font-semibold"
              >
                {offer.code}, {offer.rate / 100}% off
              </button>
              <p>{when}</p>
            </div>
            <p>{offer.name}</p>
            <p className="text-stone">
              Used {offer.uses} {offer.uses === 1 ? "time" : "times"}
              {offer.maxUses !== null && ` of ${offer.maxUses}`},{" "}
              {formatMinor(offer.given, branch.currency)} taken off in total
            </p>
          </li>
        );
      })}
    </ul>
  );
}

function OfferForm({
  offer,
  dishes,
  onSaved,
}: {
  offer: Offer | null;
  dishes: Offers["dishes"];
  onSaved: (text: string) => void;
}) {
  const { branch, change } = useWorkspace();
  const { run, busy, error } = useAction();
  const errors = error?.fieldErrors ?? {};
  const [some, setSome] = useState((offer?.dishes.length ?? 0) > 0);
  const [none, setNone] = useState(false);
  const [today] = useState(() => localToday(branch.time_zone, new Date()));
  const whole = (text: string) => (/^\d{1,6}$/.test(text) ? Number(text) : 0);
  const box = "size-5 shrink-0 accent-charcoal";
  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const text = (name: string) => String(form.get(name) ?? "").trim();
        const picked = some ? form.getAll("dish").map(String) : [];
        setNone(some && picked.length === 0);
        if (some && picked.length === 0) return;
        const done = await run(() =>
          change(() =>
            saveOffer(branch.location_id, offer, {
              code: text("code"),
              name: text("name"),
              rate: whole(text("rate")) * 100,
              channels: form.getAll("channel").map(String),
              dishes: picked,
              firstDay: text("first"),
              lastDay: text("last"),
              maxUses: text("uses") ? whole(text("uses")) : null,
              listed: form.has("listed"),
              active: !form.has("off"),
            }),
          ),
        );
        if (done) onSaved(`Offer ${text("code").toUpperCase()} saved.`);
      }}
    >
      {offer && offer.uses > 0 && (
        <p className="border-l-3 border-ember pl-3">
          Orders that already used it keep the price they had.
        </p>
      )}
      <Field id="code" label="Code" help="4 to 20 letters and digits." error={errors.code}>
        <input
          {...describe("code", errors.code, true)}
          name="code"
          maxLength={20}
          autoComplete="off"
          defaultValue={offer?.code}
          className={CONTROL}
        />
      </Field>
      <Field id="name" label="What guests read" error={errors.name}>
        <input
          {...describe("name", errors.name)}
          name="name"
          maxLength={80}
          autoComplete="off"
          defaultValue={offer?.name}
          className={CONTROL}
        />
      </Field>
      <Field id="rate" label="Percent off" error={errors.rate}>
        <input
          {...describe("rate", errors.rate)}
          name="rate"
          inputMode="numeric"
          maxLength={2}
          defaultValue={offer ? offer.rate / 100 : 10}
          className={CONTROL}
        />
      </Field>
      <fieldset>
        <legend className="font-semibold">Where it works</legend>
        {CHANNELS.map((channel) => (
          <label key={channel} className="flex min-h-11 items-center gap-3">
            <input
              type="checkbox"
              name="channel"
              value={channel}
              defaultChecked={offer ? offer.channels.includes(channel) : channel === "online"}
              className={box}
            />
            {CHANNEL_NAMES[channel]}
          </label>
        ))}
        {errors.channels && (
          <p role="alert" className="font-semibold text-ember">
            {errors.channels}
          </p>
        )}
      </fieldset>
      <fieldset>
        <legend className="font-semibold">Which dishes</legend>
        <label className="flex min-h-11 items-center gap-3">
          <input
            type="radio"
            name="which"
            checked={!some}
            onChange={() => setSome(false)}
            className={box}
          />
          Every dish
        </label>
        <label className="flex min-h-11 items-center gap-3">
          <input
            type="radio"
            name="which"
            checked={some}
            onChange={() => setSome(true)}
            className={box}
          />
          Only these
        </label>
        {some && (
          <div className="grid border-l-3 border-brass pl-4 sm:grid-cols-2 sm:gap-x-4">
            {dishes.map((dish) => (
              <label key={dish.id} className="flex min-h-11 items-center gap-3">
                <input
                  type="checkbox"
                  name="dish"
                  value={dish.id}
                  defaultChecked={offer?.dishes.includes(dish.id)}
                  className={box}
                />
                <span className="min-w-0">{dish.name}</span>
              </label>
            ))}
          </div>
        )}
        {(none || errors.dishes) && (
          <p role="alert" className="font-semibold text-ember">
            {none ? "Choose at least one dish." : errors.dishes}
          </p>
        )}
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="first" label="First day" error={errors.firstDay}>
          <input
            {...describe("first", errors.firstDay)}
            name="first"
            type="date"
            defaultValue={offer ? localAt(offer.startsAt, branch.time_zone).date : today}
            className={CONTROL}
          />
        </Field>
        <Field id="last" label="Last day" error={errors.lastDay}>
          <input
            {...describe("last", errors.lastDay)}
            name="last"
            type="date"
            defaultValue={offer ? lastDay(offer.endsAt, branch.time_zone) : addDays(today, 30)}
            className={CONTROL}
          />
        </Field>
      </div>
      <Field
        id="uses"
        label="How many orders may use it, optional"
        help="Leave it empty for no limit."
        error={errors.maxUses}
      >
        <input
          {...describe("uses", errors.maxUses, true)}
          name="uses"
          inputMode="numeric"
          maxLength={6}
          defaultValue={offer?.maxUses ?? ""}
          className={CONTROL}
        />
      </Field>
      <div>
        <label className="flex min-h-11 items-center gap-3">
          <input
            type="checkbox"
            name="listed"
            defaultChecked={offer?.listed ?? false}
            className={box}
          />
          Show it to guests while they order
        </label>
        {offer && (
          <label className="flex min-h-11 items-center gap-3">
            <input type="checkbox" name="off" defaultChecked={!offer.active} className={box} />
            Switched off
          </label>
        )}
      </div>
      <ErrorNote error={error?.code === "invalid" && Object.keys(errors).length ? null : error} />
      <button type="submit" disabled={busy} className="button-ember">
        Save the offer
      </button>
    </form>
  );
}

function voucherState(voucher: Voucher): string {
  if (!voucher.active) return "Withdrawn";
  if (voucher.expired) return "Expired";
  return voucher.balance === 0 ? "Used up" : "Works";
}

function VoucherList({
  vouchers,
  onOpen,
}: {
  vouchers: readonly Voucher[];
  onOpen: (id: string) => void;
}) {
  if (vouchers.length === 0) return <p className="mt-2 text-stone">No vouchers yet.</p>;
  return (
    <ul className="mt-2">
      {vouchers.map((voucher) => (
        <li
          key={voucher.id}
          className="flex flex-wrap items-center justify-between gap-x-5 border-b border-hairline py-1.5 last:border-0"
        >
          <button
            type="button"
            onClick={() => onOpen(voucher.id)}
            className="link min-h-11 text-left font-semibold"
          >
            Ending in {voucher.lastFour}
          </button>
          <p>
            <span className="tabular-nums">
              {formatMinor(voucher.balance, voucher.currency)} of{" "}
              {formatMinor(voucher.value, voucher.currency)}
            </span>
            . {voucherState(voucher)}
          </p>
        </li>
      ))}
    </ul>
  );
}

function VoucherForm({ onDone }: { onDone: () => void }) {
  const { branch, change } = useWorkspace();
  const { run, busy, error } = useAction();
  const errors = error?.fieldErrors ?? {};
  // The same request shows the same voucher, so a lost answer never makes a second one.
  const [key] = useState(() => crypto.randomUUID());
  const [code, setCode] = useState("");
  const [today] = useState(() => localToday(branch.time_zone, new Date()));
  if (code) {
    return (
      <div role="status">
        <p>The voucher is ready. Copy its code now, because it is shown only once.</p>
        <p className="mt-4 border-y-2 border-brass py-4 text-2xl font-bold tracking-wide tabular-nums">
          {code.match(/.{4}/g)?.join("-")}
        </p>
        <p className="mt-4">
          Whoever has the code can use the voucher. It is a sample and has no real value.
        </p>
        <button type="button" onClick={onDone} className="button-ember mt-5">
          I have copied it
        </button>
      </div>
    );
  }
  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        void run(() =>
          change(async () => {
            const made = await issueVoucher(
              branch.location_id,
              {
                amount: toPrice(String(form.get("amount"))) ?? 0,
                lastDay: String(form.get("last")),
                note: String(form.get("note")),
              },
              key,
            );
            setCode(made.code);
          }),
        );
      }}
    >
      <Field
        id="amount"
        label={`Amount, ${branch.currency === "GBP" ? "£" : "€"}`}
        error={errors.amount}
      >
        <input
          {...describe("amount", errors.amount)}
          name="amount"
          inputMode="decimal"
          autoComplete="off"
          className={CONTROL}
        />
      </Field>
      <Field id="last" label="Last day" error={errors.lastDay}>
        <input
          {...describe("last", errors.lastDay)}
          name="last"
          type="date"
          defaultValue={addDays(today, 365)}
          className={CONTROL}
        />
      </Field>
      <Field
        id="note"
        label="Note for staff, optional"
        help="Leave out names and other personal details."
        error={errors.note}
      >
        <input
          {...describe("note", errors.note, true)}
          name="note"
          maxLength={200}
          autoComplete="off"
          className={CONTROL}
        />
      </Field>
      <ErrorNote error={error?.code === "invalid" && Object.keys(errors).length ? null : error} />
      <button type="submit" disabled={busy} className="button-ember">
        Issue the voucher
      </button>
    </form>
  );
}

const MOVES = { issue: "Issued", redeem: "Used", reversal: "Put back" };

function VoucherView({ voucher, onSaved }: { voucher: Voucher; onSaved: (text: string) => void }) {
  const { branch, change } = useWorkspace();
  const { data, error: loadError } = useLoad(voucher.id, () => getVoucher(voucher.id));
  const { run, busy, error } = useAction();
  const money = (amount: number) => formatMinor(amount, voucher.currency);
  return (
    <>
      <p>
        <strong className="tabular-nums">{money(voucher.balance)}</strong> left of{" "}
        {money(voucher.value)}. {voucherState(voucher)}, last day{" "}
        {formatDate(lastDay(voucher.expiresAt, branch.time_zone))}.
      </p>
      {voucher.note && <p className="mt-1">{voucher.note}</p>}
      <h3 className="mt-6 border-b border-charcoal pb-1 font-semibold">Every change</h3>
      <ErrorNote error={loadError} />
      {!data && !loadError && <p role="status">Loading the changes</p>}
      <ul>
        {data?.map((move) => {
          const at = localAt(move.at, branch.time_zone);
          return (
            <li key={move.id} className="border-b border-hairline py-2">
              <p className="flex justify-between gap-4">
                <span>
                  {MOVES[move.kind]} in {move.city}
                  {move.order && `, order ${move.order}`}
                </span>
                <span className="shrink-0 tabular-nums">
                  {move.amount < 0 ? "−" : "+"}
                  {money(Math.abs(move.amount))}
                </span>
              </p>
              <p className="text-stone">
                {formatDate(at.date)}, {at.time}. {money(move.balance)} left after it.
              </p>
            </li>
          );
        })}
      </ul>
      <div className="mt-5">
        <QuietButton
          disabled={busy}
          onClick={async () => {
            const done = await run(() => change(() => setVoucher(voucher, !voucher.active)));
            if (done) {
              onSaved(
                `Voucher ending in ${voucher.lastFour} ${voucher.active ? "withdrawn" : "works again"}.`,
              );
            }
          }}
        >
          {voucher.active ? "Withdraw the voucher" : "Let it work again"}
        </QuietButton>
        <ErrorNote error={error} />
      </div>
    </>
  );
}
