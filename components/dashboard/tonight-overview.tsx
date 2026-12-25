import Link from "next/link";
import { Wordmark } from "@/components/brand/wordmark";
import { BOOKINGS, SAMPLE_NOW, TABLES, summarize } from "@/features/demo/tonight";
import { formatMinute } from "@/features/reservations/request";
import { TableViews } from "./table-views";

const MODULES: [string, string[]][] = [
  ["Operations", ["Reservations", "Floor plan", "Waitlist", "Events", "Orders", "POS", "Kitchen"]],
  ["Menu and content", ["Menu", "Website"]],
  ["Inventory", ["Stock", "Suppliers"]],
  ["Guests", ["Guest list", "Vouchers and offers"]],
  ["Reports", ["Analytics", "Payments"]],
  ["Administration", ["Locations", "Staff and roles", "Notifications", "Audit"]],
];

function ModuleList() {
  return (
    <>
      <p
        aria-current="page"
        className="rounded-control bg-charcoal px-3 py-2 font-semibold text-white"
      >
        Tonight
      </p>
      <p className="mt-4 text-stone">Planned, not built yet:</p>
      {MODULES.map(([group, items]) => (
        <div key={group} className="mt-4">
          <h2 className="font-semibold">{group}</h2>
          <ul className="mt-1 text-stone">
            {items.map((item) => (
              <li key={item} className="py-0.5">
                {item}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}

export function TonightOverview() {
  const totals = summarize(BOOKINGS, TABLES);
  const arrivals = BOOKINGS.filter((booking) => booking.status === "confirmed")
    .toSorted((a, b) => a.start - b.start)
    .slice(0, 4);

  return (
    <div className="surface-staff min-h-svh text-base lg:grid lg:grid-cols-[14rem_1fr] lg:text-[0.9375rem]">
      <a
        href="#main"
        className="sr-only z-30 bg-white px-4 py-3 focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <aside className="hidden border-r border-hairline bg-white px-4 py-5 lg:block">
        <Link href="/" className="inline-block py-1">
          <Wordmark className="h-6 w-auto" />
        </Link>
        <nav aria-label="Staff" className="mt-5">
          <ModuleList />
        </nav>
      </aside>

      <div className="min-w-0">
        <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b border-hairline bg-white px-4 py-3 md:px-7">
          <Link href="/" className="py-2 lg:hidden">
            <Wordmark className="h-6 w-auto" />
          </Link>
          <p>
            <strong className="font-semibold">London, Ember House</strong>
            <span className="ml-3 hidden sm:inline">
              Thursday 14 January 2027, {formatMinute(SAMPLE_NOW)} local
            </span>
          </p>
          <details className="w-full lg:hidden">
            <summary className="flex min-h-11 items-center font-semibold underline underline-offset-4">
              Staff sections
            </summary>
            <nav aria-label="Staff" className="pb-3">
              <ModuleList />
            </nav>
          </details>
        </header>

        <main id="main" tabIndex={-1} className="px-4 py-6 outline-none md:px-7">
          <p className="mb-5 border-l-3 border-ember pl-4">
            Design prototype with invented data. It is not connected to any restaurant.{" "}
            <Link href="/admin/access/" className="link">
              Open staff access
            </Link>
          </p>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h1 className="text-2xl font-bold">Tonight</h1>
            <div className="flex flex-wrap items-center gap-2.5">
              <StaffButton>Block a table</StaffButton>
              <StaffButton>Add reservation</StaffButton>
            </div>
          </div>
          <p className="mt-2 text-lg font-semibold">
            {totals.reservations} reservations for {totals.guests} guests. {totals.seated} seated,{" "}
            {totals.toArrive} still to arrive. {totals.blocked} tables blocked.
          </p>
          <p id="actions-help" className="mt-1 text-stone">
            Actions are switched off until reservations are connected.
          </p>

          <div className="mt-5 flex flex-col gap-5">
            {/* On a phone the next arrivals matter more than the full table list. */}
            <div className="max-md:order-2">
              <TableViews />
            </div>
            <div className="grid gap-5 xl:grid-cols-[3fr_2fr]">
              <section
                aria-labelledby="arrivals"
                className="border border-hairline bg-white px-4 py-3.5"
              >
                <h2 id="arrivals" className="text-lg font-semibold">
                  Arriving next
                </h2>
                <ul>
                  {arrivals.map((booking) => (
                    <li
                      key={booking.guest}
                      className="flex items-center gap-4 border-b border-hairline py-2.5 last:border-0"
                    >
                      <span className="w-12 font-semibold tabular-nums">
                        {formatMinute(booking.start)}
                      </span>
                      <span className="flex-1">
                        {booking.guest},{" "}
                        {booking.party === 1 ? "1 guest" : `${booking.party} guests`}, table{" "}
                        {booking.table}
                      </span>
                      <StaffButton label={`Seat ${booking.guest}`}>Seat</StaffButton>
                    </li>
                  ))}
                </ul>
              </section>
              <section
                aria-labelledby="attention"
                className="border border-hairline bg-white px-4 py-3.5"
              >
                <h2 id="attention" className="text-lg font-semibold">
                  Needs attention
                </h2>
                <ul>
                  <li className="border-b border-hairline py-3">
                    Sea bass is below its reorder level.
                  </li>
                  <li className="border-b border-hairline py-3">
                    1 private dining inquiry is waiting.
                  </li>
                  <li className="py-3">2 parties are on the waitlist.</li>
                </ul>
              </section>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

function StaffButton({ children, label }: { children: string; label?: string }) {
  return (
    <button
      type="button"
      disabled
      aria-label={label}
      aria-describedby="actions-help"
      className="min-h-11 rounded-control border border-stone px-4 text-stone"
    >
      {children}
    </button>
  );
}
