"use client";

import React, { useState } from "react";
import {
  X,
  Lock,
  CheckCircle2,
  Zap,
  ChevronDown,
  ChevronUp,
  CreditCard,
  ShieldCheck,
} from "lucide-react";
import { buildOrderSnapshot, calculatePricing } from "@/lib/pricingEngine";
import { OrderSnapshot } from "@/types/studio";
import { useStudioStore } from "@/store/useStudioStore";
import { analytics } from "@/lib/analytics";

export function DemoCheckoutModal() {
  const open = useStudioStore((s) => s.checkoutModalOpen);
  const setOpen = useStudioStore((s) => s.setCheckoutModalOpen);
  const completedOrder = useStudioStore((s) => s.completedOrder);
  const setCompletedOrder = useStudioStore((s) => s.setCompletedOrder);

  const petProfile = useStudioStore((s) => s.petProfile);
  const tierId = useStudioStore((s) => s.tierId);
  const boxColor = useStudioStore((s) => s.boxColor);
  const activeStyleSlug = useStudioStore((s) => s.activeStyleSlug);
  const activePaletteId = useStudioStore((s) => s.activePaletteId);
  const addons = useStudioStore((s) => s.addons);
  const promoCode = useStudioStore((s) => s.promoCode);
  const setPromoCode = useStudioStore((s) => s.setPromoCode);
  const pricingRegime = useStudioStore((s) => s.pricingRegime);
  const capturedEmail = useStudioStore((s) => s.capturedEmail);

  const [email, setEmail] = useState(capturedEmail || "");
  const [fullName, setFullName] = useState("");
  const [street, setStreet] = useState("");
  const [city, setCity] = useState("");
  const [stateCode, setStateCode] = useState("CA");
  const [zip, setZip] = useState("");
  const [promoInput, setPromoInput] = useState(promoCode || "");
  const [payMethod, setPayMethod] =
    useState<OrderSnapshot["paymentRouting"]["method"]>("pingpong_card");
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [inspectorTab, setInspectorTab] = useState<"ue" | "factory" | "json">("factory");

  if (!open) return null;

  const pricing = calculatePricing({ tierId, addons, promoCode, pricingRegime });

  const handleAutoFillUS = () => {
    setEmail(capturedEmail || "sarah.miller@example.com");
    setFullName("Sarah Miller");
    setStreet("1428 Wicker Park Ave, Apt 3B");
    setCity("Austin");
    setStateCode("TX");
    setZip("78704");
  };

  const handlePlaceDemoOrder = (e: React.FormEvent) => {
    e.preventDefault();
    const order = buildOrderSnapshot({
      petProfile,
      tierId,
      boxColor,
      styleSlug: activeStyleSlug,
      paletteId: activePaletteId,
      addons,
      pricing,
      customerEmail: email.trim() || "demo@pixelpup.studio",
      shippingAddress: {
        fullName: fullName.trim() || "Sarah Miller",
        street: street.trim() || "1428 Wicker Park Ave",
        city: city.trim() || "Austin",
        state: stateCode.trim() || "TX",
        zip: zip.trim() || "78704",
        country: "US",
      },
      paymentMethod: payMethod,
    });
    analytics.track("demo_order_placed", {
      orderNumber: order.orderNumber,
      tier: tierId,
      totalUsd: order.pricing.totalUsd,
      grossMarginPct: order.pricing.estimatedGrossMarginPct,
    });
    setCompletedOrder(order);
  };

  const handleCloseAll = () => {
    setCompletedOrder(null);
    setOpen(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#272D37]/80 p-3 backdrop-blur-xs sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="pixelpup Demo Checkout"
    >
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
        {/* ORDER CONFIRMED + CHAIRMAN FACTORY INSPECTOR */}
        {completedOrder ? (
          <div>
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#5DA34E]/15 text-[#5DA34E]">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <div>
                  <div className="font-mono text-xs font-bold text-[#5DA34E]">
                    DEMO ORDER CONFIRMED · {completedOrder.orderNumber}
                  </div>
                  <h2 className="font-display text-2xl font-bold text-[#272D37]">
                    {completedOrder.petProfile.petName}&apos;s Studio Box Is Queued!
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCloseAll}
                className="rounded-lg p-1.5 text-[#525965] hover:bg-[#EFECE6]"
                aria-label="Close confirmation"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 grid gap-3 rounded-xl bg-[#F8F7F4] p-4 text-xs sm:grid-cols-3">
              <div>
                <div className="text-[#525965]">12h Free Edit Window</div>
                <div className="mt-0.5 font-bold text-[#272D37]">Active until +12h</div>
              </div>
              <div>
                <div className="text-[#525965]">US Tracked DDP Delivery</div>
                <div className="mt-0.5 font-bold text-[#272D37]">10–14 Days ($0 Duties)</div>
              </div>
              <div>
                <div className="text-[#525965]">Anti-Chargeback Proof</div>
                <div className="mt-0.5 truncate font-mono font-semibold text-[#25AAB8]">
                  {completedOrder.designProofHash}
                </div>
              </div>
            </div>

            {/* Chairman's OrderSnapshot & Factory Print Job Inspector */}
            <div className="mt-5 overflow-hidden rounded-xl border-2 border-[#272D37]">
              <button
                type="button"
                onClick={() => setInspectorOpen(!inspectorOpen)}
                className="flex w-full items-center justify-between bg-[#272D37] px-4 py-3 text-left text-xs font-bold text-white"
              >
                <span>
                  CEO / Chairman Inspector: OrderSnapshot &amp; Automated Guangdong/Shenzhen Factory Print Package
                </span>
                {inspectorOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>

              {inspectorOpen && (
                <div className="p-4">
                  <div className="mb-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setInspectorTab("factory")}
                      className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                        inspectorTab === "factory"
                          ? "bg-[#DB4B3D] text-white"
                          : "bg-[#EFECE6] text-[#272D37]"
                      }`}
                    >
                      广深莞双厂 + 深圳云仓拣货单
                    </button>
                    <button
                      type="button"
                      onClick={() => setInspectorTab("ue")}
                      className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                        inspectorTab === "ue"
                          ? "bg-[#DB4B3D] text-white"
                          : "bg-[#EFECE6] text-[#272D37]"
                      }`}
                    >
                      本单实时毛利 &amp; 抗拒付存证
                    </button>
                    <button
                      type="button"
                      onClick={() => setInspectorTab("json")}
                      className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                        inspectorTab === "json"
                          ? "bg-[#DB4B3D] text-white"
                          : "bg-[#EFECE6] text-[#272D37]"
                      }`}
                    >
                      Raw OrderSnapshot JSON
                    </button>
                  </div>

                  {inspectorTab === "factory" && (
                    <div className="space-y-3 text-xs">
                      <div className="rounded-lg bg-[#F8F7F4] p-3">
                        <div className="font-bold text-[#272D37]">
                          1. 主厂包（{completedOrder.factoryProductionManifest.mainFactoryGuangdongSublimation.factoryType}）
                        </div>
                        <ul className="mt-1.5 space-y-1 font-mono text-[11px] text-[#525965]">
                          {completedOrder.factoryProductionManifest.mainFactoryGuangdongSublimation.files.map((f) => (
                            <li key={f.sku}>
                              • {f.filename} ({f.dpi} DPI · bleed {f.bleedMm}mm)
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div className="rounded-lg bg-[#F8F7F4] p-3">
                        <div className="font-bold text-[#272D37]">
                          2. 辅厂包（{completedOrder.factoryProductionManifest.auxFactoryShenzhenUV.factoryType}）
                        </div>
                        <ul className="mt-1.5 space-y-1 text-[11px] text-[#525965]">
                          {completedOrder.factoryProductionManifest.auxFactoryShenzhenUV.files.map((f) => (
                            <li key={f.sku}>
                              <span className="font-mono">{f.filename}</span> — {f.notes}
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div className="rounded-lg border border-[#25AAB8]/30 bg-[#25AAB8]/8 p-3">
                        <div className="font-bold text-[#272D37]">
                          3. 深圳坂田/宝安云仓 PDA 防错核验单（{completedOrder.factoryProductionManifest.shenzhen3PLKittingHub.qrAntiMixupCode}）
                        </div>
                        <ul className="mt-1.5 space-y-1 text-[11px] text-[#272D37]">
                          {completedOrder.factoryProductionManifest.shenzhen3PLKittingHub.checklistZh.map((c, i) => (
                            <li key={i}>{c}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  )}

                  {inspectorTab === "ue" && (
                    <div className="grid gap-3 text-xs sm:grid-cols-3">
                      <div className="rounded-lg bg-[#F8F7F4] p-3">
                        <div className="text-[#525965]">本单实收总价</div>
                        <div className="mt-1 font-display text-xl font-bold tabular-nums text-[#272D37]">
                          ${completedOrder.pricing.totalUsd.toFixed(2)}
                        </div>
                        <div className="text-[11px] text-[#525965]">
                          19 U.S.C. § 1401a 分列运费合规
                        </div>
                      </div>
                      <div className="rounded-lg bg-[#5DA34E]/10 p-3">
                        <div className="text-[#3D7A31]">预估单盒毛利（扣 2026 DDP+税）</div>
                        <div className="mt-1 font-display text-xl font-bold tabular-nums text-[#3D7A31]">
                          ${completedOrder.pricing.estimatedGrossProfitUsd.toFixed(2)} ({completedOrder.pricing.estimatedGrossMarginPct}%)
                        </div>
                        <div className="text-[11px] text-[#3D7A31]">
                          变动成本合计 ${completedOrder.pricing.estimatedUnitCostUsd.toFixed(2)}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[#F8F7F4] p-3">
                        <div className="text-[#525965]">收款路由与抗拒付</div>
                        <div className="mt-1 font-mono text-xs font-bold text-[#272D37]">
                          {completedOrder.paymentRouting.method}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#525965]">
                          拼写核验：{completedOrder.antiChargebackProof.spellCheckConfirmed}
                        </div>
                      </div>
                    </div>
                  )}

                  {inspectorTab === "json" && (
                    <pre className="max-h-64 overflow-auto rounded-lg bg-[#1A1F27] p-3 font-mono text-[11px] text-[#E6EDF3]">
                      {JSON.stringify(completedOrder, null, 2)}
                    </pre>
                  )}
                </div>
              )}
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={handleCloseAll}
                className="rounded-xl bg-[#272D37] px-6 py-3 text-sm font-bold text-white hover:bg-[#1A1F27]"
              >
                Done &amp; Return to Studio
              </button>
            </div>
          </div>
        ) : (
          /* DEMO CHECKOUT FORM */
          <form onSubmit={handlePlaceDemoOrder}>
            <div className="flex items-start justify-between gap-4 border-b border-[#272D37]/10 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-[#272D37] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                    DEMO MODE · NO REAL CHARGE
                  </span>
                  <button
                    type="button"
                    onClick={handleAutoFillUS}
                    className="inline-flex items-center gap-1 rounded bg-[#25AAB8]/15 px-2.5 py-0.5 text-xs font-bold text-[#1A7D87] hover:bg-[#25AAB8]/25"
                  >
                    <Zap className="h-3 w-3" />
                    Auto-Fill US Demo Address
                  </button>
                </div>
                <h2 className="mt-2 font-display text-xl font-bold text-[#272D37]">
                  Express US Checkout — {pricing.tierName}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1.5 text-[#525965] hover:bg-[#EFECE6]"
                aria-label="Close checkout"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 grid gap-6 md:grid-cols-12">
              {/* Left Shipping & Payment Routing */}
              <div className="space-y-4 md:col-span-7">
                <div>
                  <label className="block text-xs font-bold text-[#272D37]">
                    Contact Email (for QC photo &amp; tracking updates)
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="mt-1 w-full rounded-xl border border-[#272D37]/20 px-3.5 py-2.5 text-sm"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="col-span-2">
                    <label className="block text-xs font-bold text-[#272D37]">
                      Full Name (US Shipping)
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Sarah Miller"
                      className="mt-1 w-full rounded-xl border border-[#272D37]/20 px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div className="col-span-2">
                    <input
                      type="text"
                      required
                      value={street}
                      onChange={(e) => setStreet(e.target.value)}
                      placeholder="Street Address & Apt"
                      className="w-full rounded-xl border border-[#272D37]/20 px-3.5 py-2 text-sm"
                    />
                  </div>
                  <input
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="City"
                    className="rounded-xl border border-[#272D37]/20 px-3.5 py-2 text-sm"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      maxLength={2}
                      value={stateCode}
                      onChange={(e) => setStateCode(e.target.value.toUpperCase())}
                      placeholder="TX"
                      className="rounded-xl border border-[#272D37]/20 px-3 py-2 font-mono text-sm uppercase"
                    />
                    <input
                      type="text"
                      required
                      value={zip}
                      onChange={(e) => setZip(e.target.value)}
                      placeholder="ZIP"
                      className="rounded-xl border border-[#272D37]/20 px-3 py-2 font-mono text-sm"
                    />
                  </div>
                </div>

                {/* Payment Method Routing (R6 Anti-Freeze Default: PingPong Card / Apple Pay) */}
                <div>
                  <div className="mb-2 flex items-center justify-between text-xs font-bold text-[#272D37]">
                    <span>Payment Method (Zero 2% Platform Fee Direct API)</span>
                    <span className="font-mono text-[10px] text-[#5DA34E]">PCI-DSS SAQ-A</span>
                  </div>
                  <div className="space-y-2">
                    <label
                      className={`flex cursor-pointer items-center justify-between rounded-xl border p-3 text-xs ${
                        payMethod === "pingpong_card"
                          ? "border-[#DB4B3D] bg-[#DB4B3D]/5"
                          : "border-[#272D37]/15"
                      }`}
                    >
                      <span className="flex items-center gap-2 font-bold text-[#272D37]">
                        <input
                          type="radio"
                          checked={payMethod === "pingpong_card"}
                          onChange={() => setPayMethod("pingpong_card")}
                          className="accent-[#DB4B3D]"
                        />
                        <CreditCard className="h-4 w-4 text-[#DB4B3D]" />
                        Credit / Debit Card (PingPong Hosted)
                      </span>
                      <span className="font-mono text-[10px] text-[#525965]">Visa · MC · Amex</span>
                    </label>
                    <label
                      className={`flex cursor-pointer items-center justify-between rounded-xl border p-3 text-xs ${
                        payMethod === "apple_pay"
                          ? "border-[#DB4B3D] bg-[#DB4B3D]/5"
                          : "border-[#272D37]/15"
                      }`}
                    >
                      <span className="flex items-center gap-2 font-bold text-[#272D37]">
                        <input
                          type="radio"
                          checked={payMethod === "apple_pay"}
                          onChange={() => setPayMethod("apple_pay")}
                          className="accent-[#DB4B3D]"
                        />
                        Apple Pay Express
                      </span>
                      <span className="font-mono text-[10px] text-[#525965]">1-Tap Mobile</span>
                    </label>
                    <label
                      className={`flex cursor-pointer items-center justify-between rounded-xl border p-3 text-xs ${
                        payMethod === "paypal"
                          ? "border-[#DB4B3D] bg-[#DB4B3D]/5"
                          : "border-[#272D37]/15"
                      }`}
                    >
                      <span className="flex items-center gap-2 font-bold text-[#272D37]">
                        <input
                          type="radio"
                          checked={payMethod === "paypal"}
                          onChange={() => setPayMethod("paypal")}
                          className="accent-[#DB4B3D]"
                        />
                        PayPal
                      </span>
                      <span className="font-mono text-[10px] text-[#25AAB8]">
                        Daily Cap Guarded ≤40%
                      </span>
                    </label>
                  </div>
                </div>
              </div>

              {/* Right Separated Tax-Safe Invoice Summary */}
              <div className="flex flex-col justify-between rounded-2xl border border-[#272D37]/12 bg-[#F8F7F4] p-4 md:col-span-5">
                <div>
                  <div className="font-display text-sm font-bold text-[#272D37]">
                    Order Summary
                  </div>
                  <div className="mt-3 flex gap-2">
                    <input
                      type="text"
                      placeholder="Promo (WELCOME10)"
                      value={promoInput}
                      onChange={(e) => setPromoInput(e.target.value)}
                      className="min-w-0 flex-1 rounded-lg border border-[#272D37]/20 bg-white px-2.5 py-1.5 font-mono text-xs uppercase"
                    />
                    <button
                      type="button"
                      onClick={() => setPromoCode(promoInput.trim() || null)}
                      className="rounded-lg bg-[#272D37] px-3 py-1.5 text-xs font-bold text-white"
                    >
                      Apply
                    </button>
                  </div>

                  <dl className="mt-4 space-y-2 border-t border-[#272D37]/10 pt-3 text-xs">
                    <div className="flex justify-between text-[#525965]">
                      <dt>{pricing.tierName}</dt>
                      <dd className="font-mono font-semibold text-[#272D37]">
                        ${pricing.basePriceUsd.toFixed(2)}
                      </dd>
                    </div>
                    {pricing.addonsUsd > 0 && (
                      <div className="flex justify-between text-[#525965]">
                        <dt>Selected Add-ons</dt>
                        <dd className="font-mono font-semibold text-[#272D37]">
                          +${pricing.addonsUsd.toFixed(2)}
                        </dd>
                      </div>
                    )}
                    {pricing.promoDiscountUsd > 0 && (
                      <div className="flex justify-between text-[#5DA34E]">
                        <dt>Promo ({pricing.promoCode})</dt>
                        <dd className="font-mono font-bold">
                          -${pricing.promoDiscountUsd.toFixed(2)}
                        </dd>
                      </div>
                    )}
                    <div className="flex justify-between text-[#525965]">
                      <dt>Tracked US DDP Shipping</dt>
                      <dd className="font-mono font-semibold text-[#272D37]">
                        {pricing.freeShippingUnlocked
                          ? "FREE"
                          : `$${pricing.shippingUsd.toFixed(2)}`}
                      </dd>
                    </div>
                    <div className="flex justify-between text-[#5DA34E]">
                      <dt>US Import Duties &amp; Customs</dt>
                      <dd className="font-mono font-bold">$0.00 (Included)</dd>
                    </div>
                    <div className="flex justify-between border-t border-[#272D37]/15 pt-2.5 text-base font-bold text-[#272D37]">
                      <dt>Total</dt>
                      <dd className="font-display tabular-nums">${pricing.totalUsd.toFixed(2)}</dd>
                    </div>
                  </dl>
                </div>

                <div className="mt-5">
                  <button
                    type="submit"
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#DB4B3D] py-3.5 text-sm font-bold text-white shadow-sm hover:bg-[#BF3B2E]"
                  >
                    <Lock className="h-4 w-4" />
                    <span>Place Demo Order — ${pricing.totalUsd.toFixed(2)}</span>
                  </button>
                  <p className="mt-2 flex items-center justify-center gap-1 text-[11px] text-[#525965]">
                    <ShieldCheck className="h-3.5 w-3.5 text-[#5DA34E]" />
                    Instant OrderSnapshot &amp; Factory Print Job preview
                  </p>
                </div>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
