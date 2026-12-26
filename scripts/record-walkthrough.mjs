// Films the running site: real pages, a real local database, nothing staged. Needs the local backend,
// freshly reset, a build made by scripts/test-backend-ui.mjs, and ffmpeg.
// Usage: node scripts/record-walkthrough.mjs <folder> <house|phone>
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const [folder, film] = process.argv.slice(2);
const FILMS = {
  house: {
    play: house,
    first: "/admin/access/",
    poster: 27,
    viewport: { width: 1280, height: 720 },
  },
  phone: {
    play: phone,
    poster: 1.5,
    first: `/reservations/?location=paris&guests=2&date=${openDate()}`,
    viewport: { width: 390, height: 844 },
  },
};
if (!folder || !FILMS[film]) throw new Error("Pass a folder and the name of a film");
mkdirSync(folder, { recursive: true });
const { play, first, poster, viewport } = FILMS[film];

const origin = `http://127.0.0.1:4173${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}`;
const server = spawn(process.execPath, ["scripts/serve-export.mjs", "--port", "4173"]);
const frames = mkdtempSync(join(tmpdir(), "film-"));
const shots = [];
const captions = [];
let browser;
let page;
const wait = (seconds) => page.waitForTimeout(seconds * 1000);
const now = () => Date.now() / 1000;

try {
  await new Promise((ready, fail) => {
    server.stdout.once("data", ready);
    server.once("exit", (code) => fail(new Error(`Local server stopped with code ${code}`)));
  });
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1.5 });
  page = await context.newPage();
  page.setDefaultTimeout(10_000);
  // Shows where the pointer is, because a film of a page does not.
  await page.addInitScript(() => {
    addEventListener("DOMContentLoaded", () => {
      const dot = document.createElement("div");
      dot.ariaHidden = "true";
      Object.assign(dot.style, {
        position: "fixed",
        zIndex: "9999",
        left: "-40px",
        top: "0",
        width: "22px",
        height: "22px",
        margin: "-11px",
        borderRadius: "50%",
        background: "rgb(154 72 45 / 45%)",
        border: "2px solid #fcf8f1",
        pointerEvents: "none",
      });
      document.documentElement.append(dot);
      addEventListener(
        "mousemove",
        ({ clientX, clientY }) =>
          Object.assign(dot.style, { left: `${clientX}px`, top: `${clientY}px` }),
        true,
      );
    });
  });
  const client = await context.newCDPSession(page);
  client.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    const file = join(frames, `${String(shots.length).padStart(5, "0")}.jpg`);
    writeFileSync(file, Buffer.from(data, "base64"));
    shots.push({ file, at: metadata.timestamp });
    void client.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });
  await page.goto(`${origin}${first}`);
  await page.evaluate(() => document.fonts.ready);
  await client.send("Page.startScreencast", { format: "jpeg", quality: 92 });
  await play();
  await wait(1);
  const end = now();
  await client.send("Page.stopScreencast");

  const start = shots[0].at;
  const list = shots.map(({ file, at }, i) => {
    const length = Math.max((shots[i + 1]?.at ?? end) - at, 0.001);
    return `file '${file}'\nduration ${length.toFixed(4)}`;
  });
  writeFileSync(join(frames, "list.txt"), `${list.join("\n")}\nfile '${shots.at(-1).file}'\n`);
  const even = `${Math.round(viewport.width * 0.75) * 2}:${Math.round(viewport.height * 0.75) * 2}`;
  const out = join(folder, `${film}.mp4`);
  execFileSync("ffmpeg", [
    ...["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", join(frames, "list.txt")],
    ...["-vf", `fps=25,scale=${even}:flags=lanczos`, "-c:v", "libx264", "-preset", "slow"],
    ...["-crf", "25", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-map_metadata", "-1", out],
  ]);
  // The picture before the film starts. Not every moment says enough.
  execFileSync("ffmpeg", [
    ...["-y", "-loglevel", "error", "-ss", String(poster), "-i", out, "-frames:v", "1"],
    ...["-quality", "80", join(folder, `${film}.webp`)],
  ]);
  const clock = (seconds) => new Date(seconds * 1000).toISOString().slice(11, 23);
  writeFileSync(
    join(folder, `${film}.vtt`),
    `WEBVTT\n\n${captions
      .map(({ text, at }, i) => {
        const until = captions[i + 1]?.at ?? end;
        return `${clock(Math.max(at - start, 0))} --> ${clock(until - start)}\n${text}\n`;
      })
      .join("\n")}`,
  );
  console.log(`${film}: ${Math.round(end - start)} seconds, ${shots.length} pictures`);
} finally {
  await browser?.close();
  server.kill();
  rmSync(frames, { recursive: true });
}

/** A line under the film from now on. */
function say(text) {
  captions.push({ text, at: now() });
}
async function click(target, pause = 0.7) {
  const item = target.first();
  await item.waitFor();
  await item.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "smooth" }));
  await wait(0.6);
  const box = await item.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 18 });
  await wait(0.25);
  await item.click();
  await wait(pause);
}
async function type(target, text) {
  await click(target, 0.1);
  await target.pressSequentially(text, { delay: 35 });
}
async function look(target, pause = 1.5) {
  await target.first().waitFor();
  await target
    .first()
    .evaluate((node) => node.scrollIntoView({ block: "center", behavior: "smooth" }));
  await wait(pause);
}
function button(name) {
  return page.getByRole("button", { name });
}
async function section(name) {
  const menu = page.getByText("Staff sections", { exact: true });
  if (await menu.isVisible()) await click(menu, 0.2);
  await click(page.getByRole("link", { name, exact: true }), 1);
}

async function house() {
  await wait(1);
  say("The software for the staff. A visitor can start a private demo with invented data.");
  await wait(1);
  await click(button("Start a private demo"), 0.2);
  await page.getByText("Open today").waitFor();
  await wait(2.5);

  await section("Reservations");
  say("Bookings for the week. Two guests can never get the same table.");
  await click(button("week"), 2);
  await section("Floor");
  say("The floor shows which table is taken, and when.");
  await wait(3);

  await section("Till");
  say("A server opens a table at the till and enters the dishes.");
  await click(button(/^T1 /));
  await click(button(/^Hearth bread/), 0.3);
  await click(button(/^Hearth bread/), 0.3);
  await click(button(/^Ember-roasted beetroot/), 0.5);
  await click(button("Send 3 dishes to the kitchen"), 0.2);
  await page.getByText("3 dishes sent to the kitchen.").waitFor();
  await wait(1);

  await section("Kitchen");
  say("The kitchen sees the ticket, cooks and calls it ready.");
  await wait(1);
  await click(button(/^Start cooking/), 1.2);
  await click(button(/^Ready, Table F2/), 1);
  await click(button(/^Served, Table F2/), 1.2);

  await section("Till");
  say("The cashier splits or takes the payment. It is simulated: no money moves.");
  await click(button(/^F2 /));
  await click(button(/^Record £.* by card$/), 1);
  await click(button("Close the bill"), 0.3);
  await look(page.getByRole("heading", { name: "Receipt, Table F2" }), 2);

  await section("Stock");
  say("Cooking used up ingredients. The stock is a list of movements that nobody can rewrite.");
  await wait(1);
  await click(button("Beef ribeye"), 2.5);
  await page.keyboard.press("Escape");

  await section("Reports");
  say("Reports are counted from the same bookings, orders and payments.");
  await page.getByRole("heading", { name: "Money taken by day" }).waitFor();
  await wait(1.5);
  await look(page.getByRole("heading", { name: "Money taken by day" }), 2);
  await look(page.getByRole("heading", { name: /[Dd]ishes/ }), 2);

  await section("Overview");
  say("Every role sees only its own work. As a cook, the reports and guests are gone.");
  await wait(0.5);
  await look(button("Switch role"), 0.5);
  await page.getByLabel(/^See .* as/).selectOption("kitchen");
  await click(button("Switch role"), 1);
  await wait(2);
  await page.goto(`${origin}/admin/analytics/`);
  say("The database refuses too, not only the page.");
  await wait(3);
  say("Independent concept by Sikder Creative Agency.");
  await wait(1.5);
}

async function phone() {
  say("Booking a table on a phone.");
  await wait(1.5);
  await click(page.getByRole("radio", { name: "19:00" }), 0.5);
  await click(button("Continue with 19:00"), 0.8);
  say("The details are invented. This restaurant is fictional.");
  await type(page.getByLabel("Name", { exact: true }), "Ines Moreau");
  await type(page.getByLabel("Email"), "ines.moreau@example.invalid");
  await click(page.getByLabel(/^These details are invented/), 0.4);
  await click(button("Review the booking"), 1.5);
  await click(button("Book this table"), 0.2);
  await page.getByRole("heading", { name: "Your table is booked" }).waitFor();
  await page.evaluate(() => (document.querySelector("#link").value = "Private link, hidden here"));
  say("The table is really reserved in the database. A private link opens this page again.");
  await wait(2);
  await click(button("Change date, time or guests"), 0.8);
  await click(page.getByRole("radio", { name: "20:00" }), 1.5);

  await page.goto(`${origin}/order/?location=london`);
  say("Ordering for pickup. The server checks every price.");
  await click(button("Add Hearth bread"), 0.4);
  await click(button("Add Ember-roasted beetroot"), 0.4);
  await click(page.getByRole("link", { name: /^Your order/ }), 1.5);
  await click(page.getByRole("link", { name: /^Continue with/ }), 2);

  await page.evaluate(() => scrollTo({ top: 0, behavior: "smooth" }));
  await wait(0.6);
  say("The site also speaks Dutch. The translation is a draft.");
  await click(button("Open navigation"), 0.6);
  await click(page.getByRole("button", { name: "Nederlands" }), 2);
}

/** The next Thursday that is at least two days away. All three restaurants are open then. */
function openDate() {
  const day = new Date(Date.now() + 2 * 86_400_000);
  while (day.getUTCDay() !== 4) day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}
