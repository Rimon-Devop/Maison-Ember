"use client";

import { useState } from "react";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { useLoad } from "@/components/shared/use-load";
import { useTick } from "@/components/shared/use-tick";
import { formatDate, localAt } from "@/features/reservations/request";
import {
  getNotifications,
  MESSAGE_STATUSES,
  type MessageStatus,
  type Notification,
  type Notifications,
  PAGE_SIZE,
  retryNotification,
  setFailing,
} from "@/lib/api/notifications";
import { CONTROL, Panel, QuietButton, Saved } from "./controls";
import { Drawer } from "./drawer";
import { MESSAGE_STATUS_NAMES, MESSAGE_TOPICS } from "./message-words";
import { can, NotForRole, useWorkspace } from "./workspace";

export function NotificationsPage() {
  const { branch } = useWorkspace();
  if (!can(branch, "guest_contact.read")) {
    return <NotForRole title="Messages to guests" who="Only owners and managers can see them." />;
  }
  return <Messages key={branch.location_id} />;
}

function useWhen() {
  const { branch } = useWorkspace();
  return (instant: string) => {
    const at = localAt(instant, branch.time_zone);
    return `${formatDate(at.date)}, ${at.time}`;
  };
}

function Messages() {
  const { branch, version } = useWorkspace();
  const tick = useTick();
  const [status, setStatus] = useState<MessageStatus | null>(null);
  const { data, error } = useLoad(`${version} ${tick} ${status}`, () =>
    getNotifications(branch.location_id, status, null),
  );
  const [opened, setOpened] = useState<Notification | null>(null);
  const [said, setSaid] = useState("");
  return (
    <>
      <h1 className="text-2xl font-bold">Messages to guests, {branch.city}</h1>
      <p className="mt-2 max-w-[65ch]">
        What this restaurant would send by email: confirmations, reminders and a summary for
        managers every morning at 8:00. The messages are written and kept here. Nothing is sent.
      </p>
      <Saved>{said}</Saved>
      <ErrorNote error={error} />
      {!data && !error && <p role="status">Loading the messages</p>}
      {data && (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
          <Panel title="Messages">
            <label htmlFor="status" className="mt-2 mb-1.5 block font-semibold">
              Show
            </label>
            <select
              id="status"
              value={status ?? ""}
              onChange={(event) => setStatus((event.target.value || null) as MessageStatus | null)}
              className={`${CONTROL} max-w-[22rem]`}
            >
              <option value="">All messages</option>
              {MESSAGE_STATUSES.map((name) => (
                <option key={name} value={name}>
                  {MESSAGE_STATUS_NAMES[name]} ({data.counts[name]})
                </option>
              ))}
            </select>
            <List key={status} data={data} status={status} onOpen={setOpened} />
          </Panel>
          {data.demo && can(branch, "branch.write") && <Failing data={data} onSaid={setSaid} />}
        </div>
      )}
      {opened && (
        <Drawer
          title={MESSAGE_TOPICS[opened.topic] ?? opened.topic}
          onClose={() => setOpened(null)}
        >
          <Detail
            message={opened}
            onSaved={(text) => {
              setOpened(null);
              setSaid(text);
            }}
          />
        </Drawer>
      )}
    </>
  );
}

function List({
  data,
  status,
  onOpen,
}: {
  data: Notifications;
  status: MessageStatus | null;
  onOpen: (message: Notification) => void;
}) {
  const { branch } = useWorkspace();
  const when = useWhen();
  const { run, busy, error } = useAction();
  const [older, setOlder] = useState<Notification[]>([]);
  const [end, setEnd] = useState(data.messages.length < PAGE_SIZE);
  const last = data.messages.at(-1)?.id ?? 0;
  const rows = [...data.messages, ...older.filter((row) => row.id < last)];
  if (rows.length === 0) return <p className="mt-3 text-stone">None.</p>;
  return (
    <>
      <ul className="mt-2">
        {rows.map((message) => (
          <li
            key={message.id}
            className="grid gap-x-5 border-b border-hairline py-2 last:border-0 sm:grid-cols-[minmax(0,1fr)_auto]"
          >
            <div className="min-w-0">
              <button
                type="button"
                onClick={() => onOpen(message)}
                className="link min-h-11 text-left font-semibold"
              >
                {MESSAGE_TOPICS[message.topic] ?? message.topic}
              </button>
              <p className="break-words text-stone">
                {message.subject ?? message.reason ?? "Written when it is due"}
              </p>
            </div>
            <p className="sm:text-right">
              <span className={`font-semibold ${message.status === "failed" ? "text-ember" : ""}`}>
                {MESSAGE_STATUS_NAMES[message.status]}
              </span>
              <span className="ml-3 text-stone sm:ml-0 sm:block">
                {when(message.nextAt ?? message.plannedAt)}
              </span>
            </p>
          </li>
        ))}
      </ul>
      <ErrorNote error={error} />
      {!end && (
        <QuietButton
          disabled={busy}
          className="mt-4"
          onClick={() =>
            void run(async () => {
              const next = await getNotifications(
                branch.location_id,
                status,
                rows.at(-1)?.id ?? null,
              );
              setOlder([...older, ...next.messages]);
              setEnd(next.messages.length < PAGE_SIZE);
            })
          }
        >
          Show older messages
        </QuietButton>
      )}
    </>
  );
}

const OUTCOMES = {
  captured: "Written and kept",
  skipped: "Not needed any more",
  failed: "Attempt failed",
  retried: "Tried again by staff",
} as const;

function Detail({ message, onSaved }: { message: Notification; onSaved: (text: string) => void }) {
  const { branch, change } = useWorkspace();
  const when = useWhen();
  const { run, busy, error } = useAction();
  return (
    <>
      <p>
        <strong className="font-semibold">{MESSAGE_STATUS_NAMES[message.status]}</strong>
        {message.nextAt && `. Next attempt ${when(message.nextAt)}`}
        {message.reason && `. ${message.reason}`}
      </p>
      {message.subject && (
        <article className="mt-5 border border-hairline bg-paper px-4 py-4">
          <p className="text-stone">
            {message.to && `To ${message.to}. `}
            {message.language === "nl" ? "In Dutch, a draft translation." : "In English."}
          </p>
          <h3 className="mt-3 text-lg font-semibold" lang={message.language ?? undefined}>
            {message.subject}
          </h3>
          <p className="mt-2 whitespace-pre-line" lang={message.language ?? undefined}>
            {message.body}
          </p>
        </article>
      )}
      <h3 className="mt-6 border-b border-charcoal pb-1 font-semibold">What happened</h3>
      <ul>
        <li className="border-b border-hairline py-2">
          Planned
          <span className="block text-stone">{when(message.plannedAt)}</span>
        </li>
        {message.log.map((entry) => (
          <li key={entry.at + entry.outcome} className="border-b border-hairline py-2">
            {OUTCOMES[entry.outcome]}
            <span className="block text-stone">
              {when(entry.at)}
              {entry.reason && `: ${entry.reason}`}
            </span>
          </li>
        ))}
      </ul>
      {message.status === "failed" && can(branch, "branch.write") && (
        <div className="mt-6 grid gap-4">
          <p>
            Four attempts failed. If you try again, the message is checked first, so an outdated one
            is not written.
          </p>
          <ErrorNote error={error} />
          <button
            type="button"
            disabled={busy}
            className="button-ember"
            onClick={async () => {
              let status = "queued" as MessageStatus;
              const done = await run(() =>
                change(async () => {
                  status = await retryNotification(branch.location_id, message.id);
                }),
              );
              if (!done) return;
              onSaved(
                status === "captured"
                  ? "The message is written and kept."
                  : status === "skipped"
                    ? "The message is not needed any more."
                    : "That failed again. The next attempt follows in about a minute.",
              );
            }}
          >
            Try again
          </button>
        </div>
      )}
    </>
  );
}

/** Only in a private demo, so a visitor can see attempts and failures. */
function Failing({ data, onSaid }: { data: Notifications; onSaid: (text: string) => void }) {
  const { branch, change } = useWorkspace();
  const { run, busy, error } = useAction();
  return (
    <Panel title="Test a failure">
      <p className="mt-1">
        A mail service can be down. The message is then tried again after about 1, 5 and 25 minutes.
        After four attempts it waits for you.
      </p>
      <label className="mt-3 flex min-h-11 items-start gap-3 py-2">
        <input
          type="checkbox"
          checked={data.failing}
          disabled={busy}
          onChange={async (event) => {
            const failing = event.target.checked;
            const done = await run(() => change(() => setFailing(branch.location_id, failing)));
            if (done) {
              onSaid(failing ? "New messages now fail in this demo." : "Messages work again.");
            }
          }}
          className="mt-1 size-5 shrink-0 accent-charcoal"
        />
        <span>The simulated mail service does not answer</span>
      </label>
      <ErrorNote error={error} />
    </Panel>
  );
}
