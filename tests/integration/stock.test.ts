/* eslint-disable @typescript-eslint/no-explicit-any -- replies are checked by the assertions */
import { randomUUID } from "node:crypto";
import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  type Dishes,
  line,
  type Line,
  newRestaurant,
  openKitchen,
  order,
  quote,
  retire,
  tableCode,
  type TestRestaurant,
} from "./booking-support";
import { hire, newPerson, newVisitor, openDatabase, type Person, rpc } from "./support";

let db: Client;
let place: TestRestaurant;
let dishes: Dishes;
let manager: Person;
let keeper: Person;
let server: Person;
let kitchen: Person;
let paris: Person;

beforeAll(async () => {
  db = await openDatabase();
  place = await newRestaurant(db, { T1: [1, 4] }, { hours: [0, 1440] });
  dishes = await openKitchen(db, place);
  [manager, keeper, server, kitchen, paris] = (await Promise.all(
    ["manager", "keeper", "server", "kitchen", "paris"].map(newPerson),
  )) as [Person, Person, Person, Person, Person];
  await hire(db, manager, "manager", place.slug);
  await hire(db, keeper, "inventory", place.slug);
  await hire(db, server, "server", place.slug);
  await hire(db, kitchen, "kitchen", place.slug);
  await hire(db, paris, "manager", "paris");
});
afterAll(async () => {
  await retire(db);
  await db.end();
});

const stock = async (who = keeper) =>
  (await rpc("get_stock", who.token, { p_location_id: place.id })).body as any;
const balance = async (id: string) =>
  (await stock()).ingredients.find((item: any) => item.id === id).balance as number;
const adjust = (
  id: string,
  kind: "waste" | "count",
  quantity: number,
  more: Record<string, unknown> = {},
  who = keeper,
) =>
  rpc("adjust_stock", who.token, {
    p_ingredient_id: id,
    p_kind: kind,
    p_quantity: quantity,
    p_unit: "g",
    p_reason: "Checked",
    p_key: randomUUID(),
    ...more,
  });
const saveIngredient = (more: Record<string, unknown> = {}, who = keeper) =>
  rpc("save_ingredient", who.token, {
    p_location_id: place.id,
    p_ingredient_id: null,
    p_version: null,
    p_name: `Item ${randomUUID().slice(0, 8)}`,
    p_unit: "g",
    p_threshold: 100,
    p_archived: false,
    ...more,
  });
/** A new ingredient with this much of it. */
async function item(amount: number, unit = "g") {
  const id = (await saveIngredient({ p_unit: unit })).body as string;
  if (amount) expect((await adjust(id, "count", amount, { p_unit: unit })).status).toBe(204);
  return id;
}
const entry = (ingredientId: string, quantity: number, unit = "g") => ({
  ingredientId,
  quantity,
  unit,
});
async function recipe(dish: string, lines: unknown[], who = keeper) {
  const { number } = (await stock()).dishes.find((row: any) => row.id === dish);
  return rpc("save_recipe", who.token, {
    p_location_id: place.id,
    p_item_id: dish,
    p_number: number,
    p_lines: lines,
  });
}
async function send(lines: Line[], key: string = randomUUID()) {
  const { body } = await rpc("quote_till_order", server.token, {
    p_location_id: place.id,
    p_lines: lines,
  });
  return rpc("send_till_order", server.token, {
    p_location_id: place.id,
    p_bill_id: null,
    p_table_id: null,
    p_guests: null,
    p_name: null,
    p_ready_minutes: 10,
    p_lines: lines,
    p_quote: body.quote,
    p_note: null,
    p_key: key,
  });
}
const orderOf = async (bill: string) =>
  (await rpc("get_bill", server.token, { p_bill_id: bill })).body.orders[0].id as string;
const set = (who: Person, id: string, version: number, status: string, reason?: string) =>
  rpc("set_order_status", who.token, {
    p_order_id: id,
    p_version: version,
    p_status: status,
    p_reason: reason ?? null,
  });
const movements = async (id: string) =>
  (
    await rpc("list_movements", keeper.token, {
      p_location_id: place.id,
      p_ingredient_id: id,
      p_before: null,
    })
  ).body as any[];
const placeOrder = async (lines: Line[]) =>
  (
    await order(place.id, lines, {
      p_table: await tableCode(db, place.tables.T1!),
      p_email: null,
    })
  ).body;

/** Every balance equals the sum of its ledger, and each line continues from the one before. */
async function reconcile() {
  const { rows } = await db.query(
    `select i.name from app.ingredients i left join app.stock_movements m on m.ingredient_id = i.id
     group by i.id having i.balance <> coalesce(sum(m.quantity), 0)
     union all
     select 'line ' || id from (select id, balance_after - quantity as before,
       coalesce(lag(balance_after) over (partition by ingredient_id order by id), 0) as last
       from app.stock_movements) x where before <> last`,
  );
  expect(rows).toEqual([]);
}

describe("the ledger", () => {
  test("a count and waste are recorded as differences, once for each key", async () => {
    const id = await item(500);
    const key = randomUUID();
    const replies = await Promise.all(
      [1, 2, 3].map(() => adjust(id, "waste", 0.12, { p_unit: "kg", p_key: key })),
    );
    expect(replies.map((reply) => reply.status)).toEqual([204, 204, 204]);
    expect(await balance(id)).toBe(380);
    expect((await adjust(id, "waste", 100, { p_key: key })).body.code).toBe("not_allowed");
    expect((await adjust(id, "count", 400.5)).status).toBe(204);
    expect((await movements(id)).map((row) => [row.kind, row.quantity, row.balance])).toEqual([
      ["count", 20.5, 400.5],
      ["waste", -120, 380],
      ["count", 500, 500],
    ]);
    await reconcile();
  });

  test("wrong amounts, units and reasons are refused", async () => {
    const id = await item(500);
    const eggs = await item(12, "each");
    for (const [target, kind, amount, more, field] of [
      [id, "waste", -5, {}, "quantity"],
      [id, "waste", 0, {}, "quantity"],
      [id, "waste", 501, {}, "quantity"],
      [id, "waste", 5, { p_unit: "ml" }, "quantity"],
      [id, "waste", 5, { p_unit: "l" }, "quantity"],
      [id, "waste", 5, { p_unit: "each" }, "quantity"],
      [id, "waste", 0.0005, {}, "quantity"],
      [id, "count", -1, {}, "quantity"],
      [id, "count", 10_000_001, {}, "quantity"],
      [id, "count", 5, { p_reason: " " }, "reason"],
      [eggs, "waste", 1.5, { p_unit: "each" }, "quantity"],
      [eggs, "waste", 1, { p_unit: "kg" }, "quantity"],
    ] as const) {
      const { status, body } = await adjust(target, kind, amount, more);
      expect([status, Object.keys(JSON.parse(body.details).fieldErrors)]).toEqual([400, [field]]);
    }
    expect(await balance(id)).toBe(500);
    expect(await balance(eggs)).toBe(12);
  });

  test("nobody can edit the ledger or a recipe, not even the table owner", async () => {
    const id = await item(5);
    await recipe(dishes.odd, [entry(id, 1)]);
    for (const sql of [
      `update app.stock_movements set quantity = 9 where ingredient_id = '${id}'`,
      `delete from app.stock_movements where ingredient_id = '${id}'`,
      "truncate app.stock_movements",
      `update app.recipe_lines set quantity = 9 where ingredient_id = '${id}'`,
      `update app.ingredients set balance = -1 where id = '${id}'`,
    ]) {
      await expect(db.query(sql)).rejects.toThrow();
    }
    await recipe(dishes.odd, []);
  });

  test("an ingredient keeps its unit once used, and stays while a dish needs it", async () => {
    const id = await item(5);
    const row = (await stock()).ingredients.find((each: any) => each.id === id);
    const again = (more: Record<string, unknown>) =>
      saveIngredient({ p_ingredient_id: id, p_version: row.version, p_name: row.name, ...more });
    expect((await again({ p_unit: "ml" })).body.code).toBe("not_allowed");
    expect((await again({ p_version: row.version - 1 })).body.code).toBe("changed_elsewhere");
    expect((await saveIngredient({ p_name: row.name.toUpperCase() })).body.code).toBe("invalid");
    await recipe(dishes.odd, [entry(id, 1)]);
    expect((await again({ p_archived: true })).body.code).toBe("not_allowed");
    await recipe(dishes.odd, []);
    expect((await again({ p_archived: true })).status).toBe(200);
    expect((await recipe(dishes.odd, [entry(id, 1)])).body.code).toBe("invalid");
  });
});

describe("orders and stock", () => {
  test("accepting takes the recipe once, and later recipe changes leave it alone", async () => {
    const beef = await item(2000);
    const salt = await item(50);
    expect((await recipe(dishes.plain, [entry(beef, 0.25, "kg"), entry(salt, 2)])).status).toBe(
      204,
    );
    const placed = await placeOrder([line(dishes.plain, 2), line(dishes.plain, 1, [], "Rare")]);
    // Placing an order takes nothing. Accepting it does.
    expect(await balance(beef)).toBe(2000);
    const replies = await Promise.all([1, 2, 3].map(() => set(server, placed.id, 1, "accepted")));
    expect(replies.map((reply) => reply.status).sort()).toEqual([204, 409, 409]);
    expect([await balance(beef), await balance(salt)]).toEqual([1250, 44]);

    expect((await recipe(dishes.plain, [entry(beef, 300)])).status).toBe(204);
    // Cancelled before cooking: exactly what was taken goes back, not what the new recipe says.
    expect((await set(manager, placed.id, 2, "cancelled", "Guest left")).status).toBe(204);
    expect([await balance(beef), await balance(salt)]).toEqual([2000, 50]);
    const { rows } = await db.query(
      `select distinct r.number from app.order_items i join app.recipes r on r.id = i.recipe_id
       where i.order_id = $1`,
      [placed.id],
    );
    expect(rows).toEqual([{ number: 1 }]);
    await reconcile();
  });

  test("a repeated till order takes stock once", async () => {
    const beef = await item(1000);
    await recipe(dishes.plain, [entry(beef, 100)]);
    const key = randomUUID();
    const replies = await Promise.all([1, 2, 3].map(() => send([line(dishes.plain)], key)));
    expect(new Set(replies.map((reply) => reply.body)).size).toBe(1);
    expect(await balance(beef)).toBe(900);
  });

  test("once cooking has begun a cancelled order becomes waste", async () => {
    const beef = await item(1000);
    await recipe(dishes.plain, [entry(beef, 100)]);
    const id = await orderOf((await send([line(dishes.plain)])).body);
    await set(kitchen, id, 2, "preparing");
    expect((await set(manager, id, 3, "cancelled", "Dropped")).status).toBe(204);
    expect(await balance(beef)).toBe(900);
    const row = (await stock()).ingredients.find((each: any) => each.id === beef);
    expect([row.sold, row.wasted]).toEqual([0, 100]);
    expect((await movements(beef)).map((each) => each.kind)).toEqual([
      "waste",
      "return",
      "sale",
      "count",
    ]);
    await reconcile();
  });

  test("eight orders for three portions: three succeed and nothing goes below zero", async () => {
    const fish = await item(650);
    const lemon = await item(10_000);
    await recipe(dishes.odd, [entry(fish, 200), entry(lemon, 10)]);
    const placed = await Promise.all(
      Array.from({ length: 8 }, () => placeOrder([line(dishes.odd)])),
    );
    const replies = await Promise.all(placed.map(({ id }) => set(server, id, 1, "accepted")));
    expect(replies.filter((reply) => reply.status === 204)).toHaveLength(3);
    const refused = replies.filter((reply) => reply.status === 409);
    expect(refused).toHaveLength(5);
    expect(refused[0]!.body.code).toBe("out_of_stock");
    expect(refused[0]!.body.message).toMatch(/^Not enough Item .*: 200 g needed, 50 g left\.$/);
    // A refused order took nothing of its other ingredients and can still be answered.
    expect([await balance(fish), await balance(lemon)]).toEqual([50, 9970]);
    const { rows } = await db.query(
      `select count(*) filter (where status = 'placed')::int open, count(k.order_id)::int tickets
       from app.orders o left join app.kitchen_tickets k on k.order_id = o.id where o.id = any ($1)`,
      [placed.map(({ id }) => id)],
    );
    expect(rows).toEqual([{ open: 5, tickets: 3 }]);
    await reconcile();
    await recipe(dishes.odd, []);
  });

  test("two dishes that share an ingredient in opposite order do not block each other", async () => {
    const one = await item(100_000);
    const two = await item(100_000);
    await recipe(dishes.plain, [entry(one, 1), entry(two, 1)]);
    await recipe(dishes.odd, [entry(two, 1), entry(one, 1)]);
    const replies = await Promise.all(
      Array.from({ length: 10 }, (_, n) => send([line(n % 2 ? dishes.plain : dishes.odd)])),
    );
    expect(replies.every((reply) => reply.status === 200)).toBe(true);
    expect([await balance(one), await balance(two)]).toEqual([99_990, 99_990]);
    await recipe(dishes.odd, []);
  });

  test("a dish without enough stock shows as sold out until a delivery comes", async () => {
    const leek = await item(350);
    await recipe(dishes.plain, [entry(leek, 100)]);
    const asked = (quantity: number) => quote(place.id, [line(dishes.plain, quantity)]);
    expect((await asked(3)).body.problems).toEqual([]);
    expect((await asked(4)).body.problems).toMatchObject([{ reason: "not_enough" }]);
    const soldOut = async () =>
      (await rpc("order_menu", null, { p_location_id: place.id })).body.soldOut;
    expect(await soldOut()).toEqual([]);
    await adjust(leek, "waste", 300);
    expect((await asked(1)).body.problems).toMatchObject([{ reason: "sold_out" }]);
    expect(await soldOut()).toEqual(["A01"]);
    expect(
      (await rpc("get_till_menu", server.token, { p_location_id: place.id })).body.soldOut,
    ).toEqual(["A01"]);
    await adjust(leek, "count", 1000);
    expect(await soldOut()).toEqual([]);
    expect((await stock()).dishes.find((row: any) => row.code === "A01").portions).toBe(10);
  });

  test("a change to one ingredient looks only at the dishes that use it", async () => {
    const leek = await item(350);
    await recipe(dishes.plain, [entry(leek, 100)]);
    // Counted by the database. Once it was every dish of every restaurant.
    await db.query("set track_functions = 'all'");
    await db.query("begin");
    await db.query("select private.move_stock($1, 'waste', -10, 'Spilled')", [leek]);
    const { rows } = await db.query(
      "select calls::int from pg_stat_xact_user_functions where funcname = 'portions_left'",
    );
    await db.query("rollback");
    expect(rows).toEqual([{ calls: 1 }]);
  });

  test("recipes refuse unknown, repeated, foreign and empty amounts, and old versions", async () => {
    const id = await item(5);
    const { rows } = await db.query(
      `select i.id from app.ingredients i join app.locations l on l.id = i.location_id
       where l.slug = 'paris' limit 1`,
    );
    for (const lines of [
      [entry(randomUUID(), 1)],
      [entry("nonsense", 1)],
      [entry(rows[0].id, 1)],
      [entry(id, 1), entry(id, 2)],
      [entry(id, 0)],
      [entry(id, -1)],
      [entry(id, 1, "ml")],
      [{ ingredientId: id, quantity: "1", unit: "g" }],
      "nonsense",
      [7],
    ]) {
      expect((await recipe(dishes.plain, lines as unknown[])).body.code).toBe("invalid");
    }
    const old = await rpc("save_recipe", keeper.token, {
      p_location_id: place.id,
      p_item_id: dishes.plain,
      p_number: 0,
      p_lines: [],
    });
    expect(old.body.code).toBe("changed_elsewhere");
  });
});

describe("suppliers and purchases", () => {
  let supplier: string;
  const saveSupplier = (more: Record<string, unknown> = {}, who = keeper) =>
    rpc("save_supplier", who.token, {
      p_location_id: place.id,
      p_supplier_id: null,
      p_version: null,
      p_name: "Test farm",
      p_email: "farm@example.invalid",
      p_phone: null,
      p_note: null,
      p_active: true,
      ...more,
    });
  const savePurchase = (lines: unknown, more: Record<string, unknown> = {}, who = keeper) =>
    rpc("save_purchase", who.token, {
      p_location_id: place.id,
      p_purchase_id: null,
      p_version: null,
      p_supplier_id: supplier,
      p_expected_on: null,
      p_note: null,
      p_lines: lines,
      ...more,
    });
  const purchase = async (id: string) =>
    (await rpc("get_purchases", keeper.token, { p_location_id: place.id })).body.purchases.find(
      (row: any) => row.id === id,
    );
  const status = async (id: string, to: string, who = keeper) =>
    rpc("set_purchase_status", who.token, {
      p_purchase_id: id,
      p_version: (await purchase(id)).version,
      p_status: to,
    });
  const receive = (id: string, lines: unknown, key: string = randomUUID(), who = keeper) =>
    rpc("receive_purchase", who.token, {
      p_purchase_id: id,
      p_lines: lines,
      p_note: null,
      p_key: key,
    });
  beforeAll(async () => {
    supplier = (await saveSupplier()).body;
  });

  test("a purchase comes in two deliveries, each counted once and never too much", async () => {
    const flour = await item(100);
    const eggs = await item(0, "each");
    const made = await savePurchase([
      { ...entry(flour, 5, "kg"), price: 1250 },
      { ...entry(eggs, 60, "each"), price: null },
    ]);
    expect(made.status).toBe(200);
    const id = made.body as string;
    const [first, second] = (await purchase(id)).lines;
    expect([first.quantity, first.price, second.price]).toEqual([5000, 1250, null]);
    expect((await receive(id, [{ lineId: first.id, quantity: 1 }])).body.code).toBe("not_allowed");
    expect((await status(id, "ordered")).status).toBe(204);
    // Nothing is in stock until it arrives.
    expect((await stock()).ingredients.find((row: any) => row.id === flour)).toMatchObject({
      balance: 100,
      coming: 5000,
    });

    const key = randomUUID();
    const part = [{ lineId: first.id, quantity: 2000 }];
    const replies = await Promise.all([1, 2, 3, 4].map(() => receive(id, part, key)));
    expect(replies.map((reply) => reply.status)).toEqual([204, 204, 204, 204]);
    expect(await balance(flour)).toBe(2100);
    expect((await receive(id, [{ lineId: first.id, quantity: 5 }], key)).body.code).toBe(
      "not_allowed",
    );
    expect((await receive(id, [{ lineId: first.id, quantity: 3001 }])).body.code).toBe("invalid");
    // Two people book the rest at the same time. Only one of them can.
    const rest = [
      { lineId: first.id, quantity: 3000 },
      { lineId: second.id, quantity: 60 },
    ];
    const both = await Promise.all([receive(id, rest), receive(id, rest)]);
    expect(both.map((reply) => reply.status).sort()).toEqual([204, 409]);
    expect([await balance(flour), await balance(eggs)]).toEqual([5100, 60]);
    const done = await purchase(id);
    expect([done.status, done.receipts.length]).toEqual(["received", 2]);
    expect((await movements(eggs))[0]).toMatchObject({ kind: "receipt", purchase: done.reference });
    await reconcile();
  });

  test("a draft can be edited, an order cannot, and the missing rest can be written off", async () => {
    const id = await item(0);
    const made = (await savePurchase([{ ...entry(id, 10), price: null }])).body as string;
    const edit = async () =>
      savePurchase([{ ...entry(id, 20), price: 5 }], {
        p_purchase_id: made,
        p_version: (await purchase(made)).version,
      });
    expect((await edit()).status).toBe(200);
    expect((await purchase(made)).lines).toMatchObject([{ quantity: 20, price: 5 }]);
    await status(made, "ordered");
    expect((await edit()).body.code).toBe("not_allowed");
    const [{ id: lineId }] = (await purchase(made)).lines;
    await receive(made, [{ lineId, quantity: 15 }]);
    expect((await status(made, "cancelled")).status).toBe(204);
    expect((await purchase(made)).status).toBe("received");
    expect((await receive(made, [{ lineId, quantity: 5 }])).body.code).toBe("not_allowed");
    expect(await balance(id)).toBe(15);
  });

  test("wrong purchases and suppliers are refused", async () => {
    const id = await item(0);
    const good = { ...entry(id, 10), price: null };
    for (const [lines, more, field] of [
      [[], {}, "lines"],
      [[{ ...good, quantity: 0 }], {}, "quantity0"],
      [[good, good], {}, "ingredient0"],
      [[{ ...good, price: -1 }], {}, "price0"],
      [[{ ...good, price: 1.5 }], {}, "price0"],
      [[good], { p_supplier_id: randomUUID() }, "supplier"],
      [[good], { p_expected_on: "2020-01-01" }, "expectedOn"],
    ] as const) {
      const { body } = await savePurchase(lines, more);
      expect(Object.keys(JSON.parse(body.details).fieldErrors)).toContain(field);
    }
    expect((await saveSupplier({ p_email: "nonsense" })).body.code).toBe("invalid");
    const made = (await savePurchase([good])).body as string;
    await status(made, "ordered");
    for (const lines of [
      [],
      null,
      [{ lineId: randomUUID(), quantity: 1 }],
      [{ lineId: (await purchase(made)).lines[0].id, quantity: -1 }],
      [{ lineId: (await purchase(made)).lines[0].id, quantity: "1" }],
    ]) {
      expect((await receive(made, lines)).body.code).toBe("invalid");
    }
    expect(await balance(id)).toBe(0);
  });

  test("other roles and other restaurants are kept out", async () => {
    const id = await item(10);
    const made = (await savePurchase([{ ...entry(id, 10), price: null }])).body as string;
    await status(made, "ordered");
    const [{ id: lineId }] = (await purchase(made)).lines;
    const tries = (who: Person) => [
      rpc("get_stock", who.token, { p_location_id: place.id }),
      rpc("get_purchases", who.token, { p_location_id: place.id }),
      rpc("list_movements", who.token, {
        p_location_id: place.id,
        p_ingredient_id: null,
        p_before: null,
      }),
      adjust(id, "waste", 1, {}, who),
      saveIngredient({}, who),
      recipe(dishes.plain, [], who),
      saveSupplier({}, who),
      savePurchase([entry(id, 1)], {}, who),
      status(made, "cancelled", who),
      receive(made, [{ lineId, quantity: 1 }], randomUUID(), who),
    ];
    for (const [who, expected] of [
      [paris, 404],
      [server, 403],
      [kitchen, 403],
    ] as const) {
      const replies = await Promise.all(tries(who));
      expect(replies.map((reply) => reply.status)).toEqual(replies.map(() => expected));
    }
    expect((await rpc("get_stock", null, { p_location_id: place.id })).status).toBe(401);
    // Stock staff see order numbers, never the guests behind them.
    expect(
      (await rpc("list_orders", keeper.token, { p_location_id: place.id, p_date: null })).status,
    ).toBe(403);
    // A Paris supplier cannot be used here, and its name does not leak.
    const { rows } = await db.query(
      `select s.id from app.suppliers s join app.locations l on l.id = s.location_id
       where l.slug = 'paris' limit 1`,
    );
    expect(
      (await savePurchase([{ ...entry(id, 1), price: null }], { p_supplier_id: rows[0].id })).body
        .code,
    ).toBe("invalid");
    expect(await balance(id)).toBe(10);
  });
});

test("every dish of the sample restaurants has a recipe, and a demo gets its own stock", async () => {
  const { rows } = await db.query(
    `select count(*)::int missing from app.menu_items m join app.organizations o on o.id = m.org_id
     where o.slug = 'maison-ember' and m.on_menu and m.recipe_id is null
       and m.location_id in (select id from app.locations where slug in ('london', 'paris', 'amsterdam'))`,
  );
  expect(rows[0].missing).toBe(0);
  const visitor = await newVisitor();
  expect((await rpc("start_demo", visitor.token, {})).status).toBe(200);
  const access = (await rpc("my_access", visitor.token)).body;
  const mine = access.find((branch: any) => branch.slug === "london").location_id;
  const seen = (await rpc("get_stock", visitor.token, { p_location_id: mine })).body;
  expect(seen.ingredients.length).toBeGreaterThan(25);
  expect(seen.ingredients.some((row: any) => row.low)).toBe(true);
  expect(seen.ingredients.some((row: any) => row.sold > 0)).toBe(true);
  expect(seen.dishes.every((row: any) => row.number === 1)).toBe(true);
  await reconcile();
  expect((await rpc("end_demo", visitor.token)).status).toBe(204);
  const left = await db.query(
    "select count(*)::int n from app.ingredients where location_id = $1",
    [mine],
  );
  expect(left.rows[0].n).toBe(0);
});
