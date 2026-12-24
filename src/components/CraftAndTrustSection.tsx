"use client";

import React from "react";
import { Check, X, ShieldCheck, Truck, Sparkles, Box } from "lucide-react";
import { BREED_PRESETS, GIFT_ITEMS_META } from "@/lib/brandData";
import { BreedId } from "@/types/studio";
import { useStudioStore } from "@/store/useStudioStore";
import { PixelPupLogo } from "./PixelPupLogo";

const BENCHMARK_CARDS: Array<{
  title: string;
  breedId: BreedId;
  caption: string;
  img: string;
}> = [
  {
    title: "Dachshund Studio Edition",
    breedId: "dachshund",
    caption: "Cohesive portrait gift box tailored for long-haired & dapple doxies.",
    img: "/demo/dachshund-box.png",
  },
  {
    title: "Exact Heterochromia & Markings",
    breedId: "border-collie",
    caption: "Side-by-side detail check: asymmetric blazes & two-tone eyes locked in.",
    img: "/demo/border-collie-real.jpg",
  },
  {
    title: "High-Contrast Snowy Coats",
    breedId: "westie",
    caption: "Deep slate & teal palettes so white Westies pop crisply on every fabric.",
    img: "/demo/westie-ref.jpg",
  },
  {
    title: "Gentle Always By Your Side Box",
    breedId: "goldendoodle",
    caption: "Warm keepsake comfort with translucent vellum card—never uncanny realism.",
    img: "/demo/memorial-ref.jpg",
  },
];

export function CraftAndTrustSection() {
  const initDemoDog = useStudioStore((s) => s.initDemoDog);

  const handleLoadBenchmark = async (breedId: BreedId) => {
    const el = document.getElementById("studio");
    if (el) el.scrollIntoView({ behavior: "smooth" });
    await initDemoDog(breedId, true);
  };

  return (
    <>
      {/* What's Inside the Box */}
      <section id="whats-inside" className="border-b border-[#272D37]/10 bg-[#F8F7F4] py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="max-w-2xl">
            <h2 className="font-display text-2xl font-bold text-[#272D37] sm:text-3xl">
              Every Piece Built for Daily Life — Zero Dust Collectors
            </h2>
            <p className="mt-2 text-sm text-[#525965] sm:text-base">
              We eliminated rigid pet clothes, fragile ceramic mugs, and uncanny 3D plushies. Every piece in a pixelpup box uses zero-sizing, soft high-fidelity materials printed from one unified artwork.
            </p>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {(["pillow", "tote", "bandana", "blanket", "keychain", "suncatcher"] as const).map(
              (id) => {
                const item = GIFT_ITEMS_META[id];
                return (
                  <div
                    key={id}
                    className="rounded-2xl border border-[#272D37]/10 bg-white p-5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-base font-bold text-[#272D37]">
                        {item.name}
                      </h3>
                      {id === "blanket" && (
                        <span className="rounded bg-[#DB4B3D] px-2 py-0.5 text-[10px] font-bold text-white">
                          Deluxe
                        </span>
                      )}
                      {id === "suncatcher" && (
                        <span className="rounded bg-[#D78AB8]/25 px-2 py-0.5 text-[10px] font-bold text-[#6D4C60]">
                          Memorial
                        </span>
                      )}
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-[#25AAB8]">
                      {item.material}
                    </p>
                    <p className="mt-2 text-xs leading-relaxed text-[#525965]">
                      {item.highlight}
                    </p>
                  </div>
                );
              }
            )}
          </div>
        </div>
      </section>

      {/* Honest Craft Benchmarks (Zero Fabricated Reviews — P2 Spec) */}
      <section className="border-b border-[#272D37]/10 bg-white py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-bold text-[#272D37] sm:text-3xl">
                Founding Studio Craft Benchmarks
              </h2>
              <p className="mt-1 text-sm text-[#525965]">
                Tap any breed benchmark to load its live 3D unboxing box in our studio above.
              </p>
            </div>
            <span className="rounded-full bg-[#EFECE6] px-3 py-1 font-mono text-xs font-semibold text-[#272D37]">
              5 Flagship Breeds · All Dogs &amp; Cats Supported
            </span>
          </div>

          <div className="mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {BENCHMARK_CARDS.map((card) => (
              <button
                key={card.title}
                type="button"
                onClick={() => void handleLoadBenchmark(card.breedId)}
                className="group overflow-hidden rounded-2xl border border-[#272D37]/12 bg-[#F8F7F4] text-left transition-colors hover:border-[#DB4B3D]"
              >
                <div className="aspect-[4/3] overflow-hidden bg-[#EFECE6]">
                  <img
                    src={card.img}
                    alt={card.title}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-bold text-[#272D37]">
                      {card.title}
                    </h3>
                    <span className="font-mono text-[10px] font-bold text-[#DB4B3D]">
                      Try 3D
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#525965]">{card.caption}</p>
                  <div className="mt-2 font-mono text-[10px] text-[#25AAB8]">
                    {BREED_PRESETS[card.breedId].insideJokeTag}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Why pixelpup Comparison Table */}
      <section id="why-pixelpup" className="border-b border-[#272D37]/10 bg-[#EFECE6] py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <h2 className="font-display text-2xl font-bold text-[#272D37] sm:text-3xl">
            Why Pet Parents Choose pixelpup Over Blind Custom Orders
          </h2>

          <div className="mt-6 overflow-x-auto rounded-2xl border border-[#272D37]/12 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#272D37]/12 bg-[#F8F7F4] text-xs font-bold text-[#272D37]">
                <tr>
                  <th className="px-5 py-3.5">Experience Factor</th>
                  <th className="bg-[#272D37] px-5 py-3.5 text-white">pixelpup Studio Box</th>
                  <th className="px-5 py-3.5">Etsy Custom Sellers</th>
                  <th className="px-5 py-3.5">3D Plush Clones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#272D37]/10 text-xs sm:text-sm">
                <tr>
                  <td className="px-5 py-3.5 font-semibold text-[#272D37]">Preview Before Buying</td>
                  <td className="bg-[#25AAB8]/8 px-5 py-3.5 font-bold text-[#272D37]">
                    <span className="inline-flex items-center gap-1.5 text-[#1A7D87]">
                      <Check className="h-4 w-4" /> Free Live 3D Unboxing
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-[#525965]">Pay first, wait 3–7d for proof</td>
                  <td className="px-5 py-3.5 text-[#525965]">
                    <span className="inline-flex items-center gap-1 text-[#DB4B3D]">
                      <X className="h-4 w-4" /> Blind pay ($248+)
                    </span>
                  </td>
                </tr>
                <tr>
                  <td className="px-5 py-3.5 font-semibold text-[#272D37]">What You Receive</td>
                  <td className="bg-[#25AAB8]/8 px-5 py-3.5 font-bold text-[#272D37]">
                    Curated 5–6 Piece Gift Box ($79–$119)
                  </td>
                  <td className="px-5 py-3.5 text-[#525965]">Single mug or unframed print</td>
                  <td className="px-5 py-3.5 text-[#525965]">1 plush ($248–$300)</td>
                </tr>
                <tr>
                  <td className="px-5 py-3.5 font-semibold text-[#272D37]">Delivery Speed to US</td>
                  <td className="bg-[#25AAB8]/8 px-5 py-3.5 font-bold text-[#272D37]">
                    10–14 Days Tracked DDP ($0 Duties)
                  </td>
                  <td className="px-5 py-3.5 text-[#525965]">3–6 Weeks typical</td>
                  <td className="px-5 py-3.5 text-[#525965]">8–12 Weeks</td>
                </tr>
                <tr>
                  <td className="px-5 py-3.5 font-semibold text-[#272D37]">Art Transparency</td>
                  <td className="bg-[#25AAB8]/8 px-5 py-3.5 font-bold text-[#272D37]">
                    Honest Digital Design Studio · True Vector Type
                  </td>
                  <td className="px-5 py-3.5 text-[#525965]">Risk of undisclosed AI resellers</td>
                  <td className="px-5 py-3.5 text-[#525965]">Hit-or-miss uncanny valley</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Transparent Shipping & Guarantee */}
      <section id="shipping-promise" className="bg-white py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="grid gap-6 md:grid-cols-3">
            <div className="rounded-2xl border border-[#272D37]/12 bg-[#F8F7F4] p-6">
              <Sparkles className="h-6 w-6 text-[#25AAB8]" />
              <h3 className="mt-3 font-display text-lg font-bold text-[#272D37]">
                12-Hour Free Edit Window
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#525965]">
                Spotted a typo in your pup&apos;s name or want to swap the photo? Reply within 12 hours of ordering for a free tweak or full cancellation before studio printing begins.
              </p>
            </div>
            <div className="rounded-2xl border border-[#272D37]/12 bg-[#F8F7F4] p-6">
              <Truck className="h-6 w-6 text-[#5DA34E]" />
              <h3 className="mt-3 font-display text-lg font-bold text-[#272D37]">
                10–14 Day Duty-Free US DDP
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#525965]">
                Designed in-house and crafted with vetted global printing partners. We email a real QC photo of your open box before dispatch. All US customs duties are prepaid—$0 owed at your door.
              </p>
            </div>
            <div className="rounded-2xl border border-[#272D37]/12 bg-[#F8F7F4] p-6">
              <ShieldCheck className="h-6 w-6 text-[#DB4B3D]" />
              <h3 className="mt-3 font-display text-lg font-bold text-[#272D37]">
                30-Day No-Return Remake
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#525965]">
                If any item arrives damaged, misprinted, or misses a locked detail, send us one photo within 30 days—we remake and reship free with zero return shipping hassle.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Official pixelpup Slate Navy Footer */}
      <footer className="bg-[#272D37] py-10 text-white">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-6 px-4 sm:flex-row sm:items-center sm:px-6">
          <div>
            <PixelPupLogo theme="dark" variant="stacked" height={42} />
            <p className="mt-3 max-w-md text-xs text-white/70">
              Custom Pet Portrait Design Studio &amp; Curated Gift Boxes. Built for every quirk, every side-eye, and every coat color.
            </p>
          </div>
          <div className="flex flex-col items-start gap-2 text-xs text-white/70 sm:items-end">
            <div className="inline-flex items-center gap-1.5 font-mono text-[#25AAB8]">
              <Box className="h-3.5 w-3.5" />
              <span>AI Pipeline Status: Mock Studio Ready (Live AI Plug-in Tomorrow)</span>
            </div>
            <div>© {new Date().getFullYear()} pixelpup Studio · All US Duties Prepaid (DDP)</div>
          </div>
        </div>
      </footer>
    </>
  );
}
