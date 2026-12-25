"use client";

import { useState } from "react";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { useLoad } from "@/components/shared/use-load";
import { formatDate, guestCount, localAt } from "@/features/reservations/request";
import {
  type Inquiry,
  listInquiries,
  listMessages,
  type Message,
  setMessageStatus,
  type Stage,
  STAGES,
  updateInquiry,
} from "@/lib/api/staff-bookings";
import { formatMinor, fromPrice, toPrice } from "@/lib/money";
import { ContactLines } from "./booking-detail";
import { CONTROL, describe, Field, QuietButton } from "./controls";
import { can, NotForRole, useWorkspace } from "./workspace";

const STAGE_NAMES: Record<Stage, string> = {
  new: "New",
  contacted: "Contacted",
  quoted: "Quoted",
  accepted: "Accepted",
  declined: "Declined",
  closed: "Closed",
};

export function EventsPage() {
  const { branch } = useWorkspace();
  if (!can(branch, "events.write")) {
    return <NotForRole title="Inquiries" who="Your role does not include guest inquiries." />;
  }
  return <Events key={branch.location_id} />;
}

function Events() {
  const { branch, version } = useWorkspace();
  const [stage, setStage] = useState<Stage | "open">("open");
  const { data, error } = useLoad(`${branch.location_id} ${version}`, () =>
    Promise.all([listInquiries(branch.location_id), listMessages(branch.location_id)]),
  );
  const [inquiries, messages] = data ?? [];
  const shown = inquiries?.filter((inquiry) =>
    stage === "open" ? !["declined", "closed"].includes(inquiry.stage) : inquiry.stage === stage,
  );
  return (
    <>
      <h1 className="text-2xl font-bold">Inquiries, {branch.city}</h1>
      <div className="mt-5 grid gap-8">
        <ErrorNote error={error} />
        {!data && !error && <p role="status">Loading the inquiries</p>}
        {shown && (
          <section aria-labelledby="dining">
            <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
              <div>
                <h2 id="dining" className="text-lg font-semibold">
                  Private dining
                </h2>
                <p className="max-w-[60ch] text-stone">
                  No stage here books a table. Once an evening is agreed, add the booking or block
                  the tables yourself.
                </p>
              </div>
              <div>
                <label htmlFor="stage" className="mb-1.5 block font-semibold">
                  Show
                </label>
                <select
                  id="stage"
                  value={stage}
                  onChange={(event) => setStage(event.target.value as Stage | "open")}
                  className={CONTROL}
                >
                  <option value="open">Everything still open</option>
                  {STAGES.map((item) => (
                    <option key={item} value={item}>
                      {STAGE_NAMES[item]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {shown.length === 0 && <p className="mt-3">No inquiries here.</p>}
            {shown.length > 0 && (
              <ul aria-label="Inquiries" className="mt-3 border border-hairline bg-white">
                {shown.map((inquiry) => (
                  <InquiryRow key={`${inquiry.id} ${inquiry.version}`} inquiry={inquiry} />
                ))}
              </ul>
            )}
          </section>
        )}
        {messages && (
          <section aria-labelledby="messages">
            <h2 id="messages" className="text-lg font-semibold">
              Messages
            </h2>
            {messages.length === 0 && <p className="mt-1">No messages yet.</p>}
            {messages.length > 0 && (
              <ul aria-label="Messages" className="mt-3 border border-hairline bg-white">
                {messages.map((message) => (
                  <MessageRow key={`${message.id} ${message.version}`} message={message} />
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
    </>
  );
}

function InquiryRow({ inquiry }: { inquiry: Inquiry }) {
  const { branch, change } = useWorkspace();
  const { run, busy, error } = useAction();
  const errors = error?.fieldErrors ?? {};
  const quotes = can(branch, "events.quote");
  const money = (minor: number) => formatMinor(minor, inquiry.currency, branch.locale);
  const id = inquiry.id;
  return (
    <li className="grid gap-x-10 gap-y-4 border-b border-hairline px-4 py-4 last:border-0 md:px-5 lg:grid-cols-[1fr_20rem]">
      <div className="min-w-0">
        <h3 className="text-lg font-semibold break-words">
          {inquiry.contact.name}, {inquiry.format}
        </h3>
        <p>
          {guestCount(inquiry.guests)}, {formatDate(inquiry.date)}
          {inquiry.budget !== null && `, budget ${money(inquiry.budget)}`}
          {inquiry.quote !== null && `, quoted ${money(inquiry.quote)}`}
        </p>
        <ContactLines contact={inquiry.contact} />
        {inquiry.details && (
          <p className="mt-2 max-w-[65ch] break-words whitespace-pre-line">{inquiry.details}</p>
        )}
        {inquiry.events.length > 0 && (
          <ol className="mt-3" aria-label="History">
            {inquiry.events.map((event) => (
              <li key={event.id} className="border-t border-hairline py-1.5">
                {STAGE_NAMES[event.stage]}
                {event.note && `: ${event.note}`}
                <span className="block text-stone">
                  {event.actor}, {formatDate(localAt(event.at, branch.time_zone).date)}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
      <form
        noValidate
        aria-label={`Update ${inquiry.contact.name}`}
        className="grid content-start gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          void run(() =>
            change(() =>
              updateInquiry(
                inquiry,
                String(form.get("stage")) as Stage,
                quotes ? toPrice(String(form.get("quote"))) : inquiry.quote,
                String(form.get("note")),
              ),
            ),
          );
        }}
      >
        <Field id={`stage-${id}`} label="Stage" error={errors.stage}>
          <select
            {...describe(`stage-${id}`, errors.stage)}
            name="stage"
            defaultValue={inquiry.stage}
            className={CONTROL}
          >
            {STAGES.filter(
              (stage) =>
                quotes || stage === inquiry.stage || !["quoted", "accepted"].includes(stage),
            ).map((stage) => (
              <option key={stage} value={stage}>
                {STAGE_NAMES[stage]}
              </option>
            ))}
          </select>
        </Field>
        {quotes ? (
          <Field
            id={`quote-${id}`}
            label={`Quote in ${inquiry.currency === "GBP" ? "pounds" : "euros"}`}
            error={errors.quote}
          >
            <input
              {...describe(`quote-${id}`, errors.quote)}
              name="quote"
              inputMode="decimal"
              defaultValue={fromPrice(inquiry.quote)}
              className={CONTROL}
            />
          </Field>
        ) : (
          <p className="text-stone">Managers and owners add the quote.</p>
        )}
        <Field id={`note-${id}`} label="Note for the team, optional" error={errors.note}>
          <textarea
            {...describe(`note-${id}`, errors.note)}
            name="note"
            rows={2}
            maxLength={500}
            className={CONTROL}
          />
        </Field>
        <ErrorNote error={error?.code === "invalid" ? null : error} />
        <QuietButton type="submit" disabled={busy} className="justify-self-start">
          Save
        </QuietButton>
      </form>
    </li>
  );
}

const MESSAGE_STATUS: Record<Message["status"], string> = {
  new: "New",
  answered: "Answered",
  closed: "Closed",
};

function MessageRow({ message }: { message: Message }) {
  const { branch, change } = useWorkspace();
  const { run, busy, error } = useAction();
  return (
    <li className="grid gap-x-10 gap-y-3 border-b border-hairline px-4 py-4 last:border-0 md:px-5 lg:grid-cols-[1fr_20rem]">
      <div className="min-w-0">
        <h3 className="font-semibold break-words">
          {message.contact.name}
          {message.forGroup && ", to any restaurant"}
        </h3>
        <p className="max-w-[65ch] break-words whitespace-pre-line">{message.message}</p>
        <ContactLines contact={message.contact} />
        <p className="text-stone">
          {formatDate(localAt(message.createdAt, branch.time_zone).date)}
        </p>
      </div>
      <div className="grid content-start gap-3">
        <label htmlFor={`message-${message.id}`} className="font-semibold">
          Status
        </label>
        <select
          id={`message-${message.id}`}
          value={message.status}
          disabled={busy}
          onChange={(event) => {
            const status = event.target.value as Message["status"];
            void run(() => change(() => setMessageStatus(branch.location_id, message, status)));
          }}
          className={CONTROL}
        >
          {(Object.keys(MESSAGE_STATUS) as Message["status"][]).map((status) => (
            <option key={status} value={status}>
              {MESSAGE_STATUS[status]}
            </option>
          ))}
        </select>
        <ErrorNote error={error} />
      </div>
    </li>
  );
}
