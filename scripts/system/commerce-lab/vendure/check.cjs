// Never import the candidate framework from the storefront. Its only home is a disposable sandbox.
const assert = require("node:assert/strict");
const { createRequire } = require("node:module");
const { randomUUID } = require("node:crypto");
const { join } = require("node:path");
const { test } = require("node:test");
const root = process.env.PP_DATA_DIR;
assert.equal(process.env.PP_TEST, "1");
assert.match(root ?? "", /^\/tmp\/pixelpup-commerce-[a-zA-Z0-9]+$/);
process.chdir(root);
assert.equal(process.env.VENDURE_DISABLE_TELEMETRY, "1");
const local = createRequire(join(root, "package.json"));
const c = local("@vendure/core");
const { testConfig } = local("@vendure/testing");
const createBridge = require("./bridge.cjs");
const timers = require("../timing.cjs")("Vendure 3.9.0 + PixelPup");
const { pool } = require("../../../../src/server/system/db.ts");

function plugin(bridge, events) {
  const handler = new c.PaymentMethodHandler({
    code: "pp-simulation", args: {},
    description: [{ languageCode: "en", value: "Isolated practice payment" }],
    async createPayment(ctx, order, amount) {
      const reason = await bridge.review(ctx, order, amount);
      events.push(["authorize", reason]);
      if (reason) return { amount, state: "Declined", errorMessage: reason };
      return { amount, state: "Settled", transactionId: randomUUID() };
    },
    async settlePayment() { return { success: true }; },
    async createRefund(ctx, input, amount) {
      assert.equal(amount, 800);
      return { state: "Settled", transactionId: randomUUID() };
    },
  });
  const guard = {
    async onTransitionStart(from, to, { ctx, order }) {
      if (to !== "ArrangingPayment") return;
      const reason = await bridge.review(ctx, order, order.totalWithTax);
      events.push(["arrange", reason]);
      if (reason) return "PixelPup: " + reason;
    },
  };
  class ProofPlugin {}
  c.VendurePlugin({
    compatibility: "3.9.0",
    configuration(config) {
      config.orderOptions.process.push(guard);
      config.paymentOptions.paymentMethodHandlers.push(handler);
      config.customFields.OrderLine.push({ name: "proofRef", type: "string", nullable: true, internal: true });
      return config;
    },
  })(ProofPlugin);
  return { handler, ProofPlugin };
}

test("Vendure 3.9.0 • isolated Core order and simulated payment", async (t) => {
  assert.equal(local("@vendure/core/package.json").version, "3.9.0");
  assert.equal(local("@vendure/testing/package.json").version, "3.9.0");
  t.after(() => pool.end());
  const bridge = await createBridge();
  const events = [];
  const { handler, ProofPlugin } = plugin(bridge, events);
  const config = c.mergeConfig(testConfig, {
    dbConnectionOptions: { synchronize: true },
    apiOptions: { port: 0, hostname: "127.0.0.1", cors: false },
    authOptions: { superadminCredentials: { identifier: "admin", password: randomUUID() } },
    plugins: [ProofPlugin],
  });
  const app = await c.bootstrap(config, { nestApplicationOptions: { abortOnError: false } });
  t.after(() => app.close());
  assert.equal(app.getHttpServer().address().address, "127.0.0.1");
  await app.get(c.Populator).populateInitialData({
    defaultLanguage: "en", defaultZone: "USA", countries: [{ code: "US", name: "USA", zone: "USA" }],
    // Fixed test price only. Vendure rounds 7900 * 5.06% to the 400-cent fixture.
    taxRates: [{ name: "Demo", percentage: 5.06 }], shippingMethods: [{ name: "Ground", price: 995 }],
    paymentMethods: [{ name: "Practice", handler: { code: handler.code, arguments: [] } }], collections: [],
  });
  const connection = app.get(c.TransactionalConnection);
  const contexts = app.get(c.RequestContextService);
  const adminUser = await connection.rawConnection.getRepository(c.User).findOneOrFail({
    where: { identifier: "admin" }, relations: { roles: { channels: true } },
  });
  const admin = await contexts.create({ apiType: "admin", user: adminUser });
  const customer = await app.get(c.CustomerService).create(admin, {
    firstName: "Sample", lastName: "Buyer", emailAddress: bridge.buyer.email,
  }, randomUUID());
  const secondBuyer = await app.get(c.CustomerService).create(admin, {
    firstName: "Another", lastName: "Buyer", emailAddress: randomUUID() + "@example.test",
  }, randomUUID());
  const otherShop = await contexts.create({ apiType: "shop", user: secondBuyer.user });
  const shop = await contexts.create({ apiType: "shop", user: customer.user });
  bridge.bindShopUser(customer);
  const translations = [{ languageCode: "en", name: "Core", slug: "core", description: "Sample" }];
  const products = app.get(c.ProductService);
  const variants = app.get(c.ProductVariantService);
  const product = await products.create(admin, { enabled: true, translations });
  const tax = (await app.get(c.TaxCategoryService).findAll(admin)).items.find((item) => item.name === "Demo");
  const [variant] = await variants.create(admin, [{
    enabled: true, productId: product.id, sku: "core", price: 7900, stockOnHand: 40, taxCategoryId: tax.id, translations,
  }]);
  const orders = app.get(c.OrderService);
  async function cart() {
    const order = await orders.create(shop, customer.user.id);
    await assert.rejects(bridge.sign(order.id, otherShop.activeUserId, true), /bound buyer/);
    await assert.rejects(bridge.sign(order.id, shop.activeUserId, false), /acceptance/);
    const ref = await bridge.sign(order.id, shop.activeUserId, true);
    const added = await orders.addItemToOrder(shop, order.id, variant.id, 1, { proofRef: ref });
    assert.equal(added.lines.length, 1);
    assert.equal(added.lines[0].customFields.proofRef, ref);
    await orders.setShippingAddress(shop, order.id, {
      fullName: "Test Buyer", streetLine1: "11 Demo Dr", countryCode: "US", postalCode: "90210",
    });
    const [method] = await orders.getEligibleShippingMethods(shop, order.id);
    const priced = await orders.setShippingMethod(shop, order.id, [method.id]);
    assert.equal(priced.totalWithTax, 9295);
    const arrange = (actor = shop) => orders.transitionToState(actor, order.id, "ArrangingPayment");
    const pay = (actor = shop) => connection.withTransaction(actor, (ctx) =>
      orders.addPaymentToOrder(ctx, order.id, { method: "practice", metadata: {} }));
    return { key: order.id, lineId: added.lines[0].id, ref, arrange, pay };
  }

  for (const fault of ["faces", "owner", "expired", "signature", "quote", "supply"]) {
    for (const phase of ["arrange", "authorize"]) {
      await t.test(phase + " rejects " + fault, async () => {
        const item = await cart();
        if (phase === "authorize") assert.equal((await item.arrange()).state, "ArrangingPayment");
        if (fault === "supply") await bridge.supply(false);
        else if (fault !== "owner") await bridge.corrupt(item.ref, fault);
        const actor = fault === "owner" ? otherShop : shop;
        const result = await (phase === "authorize" ? item.pay(actor) : item.arrange(actor));
        assert.ok(result.errorCode);
        assert.deepEqual(events.at(-1), [phase, fault]);
        const attempts = await orders.getOrderPayments(admin, item.key);
        assert.equal(attempts.filter((p) => p.state === "Settled").length, 0);
        if (fault === "supply") await bridge.supply(true);
      });
    }
  }
  await bridge.verify(0);

  for (let count = 1; count <= 3; count++) {
    await t.test("Five operations, round " + count, async () => {
      const measure = timers.round();
      const pending = await cart();
      assert.equal((await pending.arrange()).state, "ArrangingPayment");
      await measure("stop", async () => {
        await bridge.supply(false);
        await variants.update(admin, [{ id: variant.id, enabled: false }]);
        await products.update(admin, { id: product.id, enabled: false });
        assert.equal((await variants.findOne(admin, variant.id)).enabled, false);
        assert.ok((await pending.pay()).errorCode);
        assert.ok(!(await orders.getOrderPayments(admin, pending.key)).some((p) => p.state === "Settled"));
      });
      await measure("publish", async () => {
        await bridge.supply(true);
        await variants.update(admin, [{ id: variant.id, enabled: true }]);
        await products.update(admin, { id: product.id, enabled: true });
        assert.equal((await variants.findOne(admin, variant.id)).enabled, true);
        assert.equal((await products.findOne(admin, product.id)).enabled, true);
      });
      const item = await cart();
      assert.equal((await item.arrange()).state, "ArrangingPayment");
      assert.equal((await item.pay()).state, "PaymentSettled");
      assert.deepEqual(events.slice(-2), [["arrange", null], ["authorize", null]]);
      const [payment] = await orders.getOrderPayments(admin, item.key);
      for (const created of [true, false, false]) assert.equal(await bridge.confirm(item.ref, payment), created);
      await bridge.verify(count);
      await bridge.packs(item.ref);

      const ship = () => orders.createFulfillment(admin, {
        lines: [{ orderLineId: item.lineId, quantity: 1 }],
        handler: { code: "manual-fulfillment", arguments: [
          { name: "method", value: "Sample" }, { name: "trackingCode", value: randomUUID() },
        ] },
      });
      const pkg = await ship();
      for (const state of ["Shipped", "Delivered"])
        assert.equal((await orders.transitionFulfillmentToState(admin, pkg.id, state)).state, state);
      await measure("lookup", async () => {
        const order = await orders.findOne(admin, item.key);
        assert.equal(order.state, "Delivered");
        assert.equal(order.totalWithTax, 9295);
        assert.equal(order.lines[0].customFields.proofRef, item.ref);
      });
      const before = bridge.shares(item.ref);
      await measure("refund", async () => {
        const refund = await orders.refundOrder(admin, {
          paymentId: payment.id, amount: before["keychain-1"], shipping: 0, reason: "keychain-1",
        });
        assert.equal(refund.state, "Settled");
        assert.equal(refund.total, 800);
        assert.deepEqual(bridge.shares(item.ref), before);
        assert.equal((await orders.findOne(admin, item.key)).lines[0].quantity, 1);
      });
      await measure("reissue", async () => {
        const duplicate = await ship();
        assert.equal(duplicate.errorCode, "ITEMS_ALREADY_FULFILLED_ERROR");
        // PixelPup can generate a single replacement pack, not a second native shipment.
        await bridge.packs(item.ref, ["tote-1"]);
        await bridge.verify(count);
        return false;
      });
    });
  }
  timers.report();
});
