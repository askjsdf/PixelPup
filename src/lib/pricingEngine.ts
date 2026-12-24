import {
  AddonSelection,
  BoxColorId,
  BoxTierId,
  OrderSnapshot,
  PetProfile,
  PricingBreakdown,
  StyleSlug,
} from "@/types/studio";
import { TIER_SPECS } from "./brandData";

export const FREE_SHIPPING_THRESHOLD_USD = 99;
export const STANDARD_DDP_SHIPPING_USD = 9.95;

export const ADDON_PRICES = {
  secondPet: 15,
  extraStickers: 12,
  priorityCrafting: 14.99,
} as const;

export function calculatePricing(params: {
  tierId: BoxTierId;
  addons: AddonSelection;
  promoCode: string | null;
  pricingRegime?: "launch_standard" | "q4_cbp_shield";
}): PricingBreakdown {
  const { tierId, addons, promoCode, pricingRegime = "launch_standard" } = params;
  const spec = TIER_SPECS[tierId];
  const basePriceUsd =
    pricingRegime === "q4_cbp_shield" ? spec.shieldPriceUsd : spec.priceUsd;

  let addonsUsd = 0;
  let extraBomUsd = 0;
  let extraWeightKg = 0;
  if (addons.secondPet) {
    addonsUsd += ADDON_PRICES.secondPet;
    extraBomUsd += 1.24; // +¥9 extra bandana / 2nd pet print
    extraWeightKg += 0.035;
  }
  if (addons.extraStickers) {
    addonsUsd += ADDON_PRICES.extraStickers;
    extraBomUsd += 0.85;
    extraWeightKg += 0.025;
  }
  if (addons.priorityCrafting) {
    addonsUsd += ADDON_PRICES.priorityCrafting;
    extraBomUsd += 1.5;
  }

  // P3 Rule: Free shipping threshold is evaluated on PRE-DISCOUNT subtotal
  // so applying WELCOME10 never punishes the buyer by taking away Free Shipping.
  const preDiscountSubtotalUsd = Number((basePriceUsd + addonsUsd).toFixed(2));
  const freeShippingUnlocked = preDiscountSubtotalUsd >= FREE_SHIPPING_THRESHOLD_USD;
  const shippingUsd = freeShippingUnlocked ? 0 : STANDARD_DDP_SHIPPING_USD;
  const amountToFreeShippingUsd = freeShippingUnlocked
    ? 0
    : Number((FREE_SHIPPING_THRESHOLD_USD - preDiscountSubtotalUsd).toFixed(2));

  const validPromo = promoCode && promoCode.trim().toUpperCase() === "WELCOME10";
  const promoDiscountUsd = validPromo
    ? Number((preDiscountSubtotalUsd * 0.1).toFixed(2))
    : 0;

  const totalUsd = Number(
    (preDiscountSubtotalUsd - promoDiscountUsd + shippingUsd).toFixed(2)
  );

  // Real R8 Round 2 Unit Economics preview for Chairman's Order Inspector
  const bomUsd = spec.bomUsd + extraBomUsd;
  const ddpUsd = spec.ddpUsd;
  const paymentFeeUsd = totalUsd * 0.045 + 0.3;
  const aiPrepressUsd = 2.23;
  const afterSalesReserveUsd = totalUsd * 0.04;
  const estimatedUnitCostUsd = Number(
    (bomUsd + ddpUsd + paymentFeeUsd + aiPrepressUsd + afterSalesReserveUsd).toFixed(2)
  );
  const estimatedGrossProfitUsd = Number((totalUsd - estimatedUnitCostUsd).toFixed(2));
  const estimatedGrossMarginPct =
    totalUsd > 0 ? Number(((estimatedGrossProfitUsd / totalUsd) * 100).toFixed(1)) : 0;

  return {
    tierId,
    tierName: spec.name,
    basePriceUsd,
    addonsUsd: Number(addonsUsd.toFixed(2)),
    preDiscountSubtotalUsd,
    promoCode: validPromo ? "WELCOME10" : null,
    promoDiscountUsd,
    shippingUsd,
    freeShippingUnlocked,
    amountToFreeShippingUsd,
    dutiesUsd: 0,
    totalUsd,
    estimatedWeightKg: Number((spec.weightKg + extraWeightKg).toFixed(3)),
    boxDimensionsCm: spec.dimensionsCm,
    estimatedUnitCostUsd,
    estimatedGrossProfitUsd,
    estimatedGrossMarginPct,
  };
}

export function buildOrderSnapshot(params: {
  petProfile: PetProfile;
  tierId: BoxTierId;
  boxColor: BoxColorId;
  styleSlug: StyleSlug;
  paletteId: string;
  addons: AddonSelection;
  pricing: PricingBreakdown;
  customerEmail: string;
  shippingAddress: OrderSnapshot["shippingAddress"];
  paymentMethod: OrderSnapshot["paymentRouting"]["method"];
}): OrderSnapshot {
  const now = new Date();
  const orderNumber = `PP-${now.getFullYear()}${String(now.getMonth() + 1).padStart(
    2,
    "0"
  )}${String(now.getDate()).padStart(2, "0")}-${Math.floor(1000 + Math.random() * 9000)}`;

  const editWindowEnds = new Date(now.getTime() + 12 * 3600 * 1000);
  const spec = TIER_SPECS[params.tierId];
  const petClean = (params.petProfile.petName || "PUP").toUpperCase().replace(/[^A-Z0-9]/g, "");

  // Lightweight deterministic proof hash for anti-chargeback audit trail
  const rawSig = `${orderNumber}|${petClean}|${params.styleSlug}|${params.tierId}|${params.pricing.totalUsd}`;
  let h = 2166136261;
  for (let i = 0; i < rawSig.length; i++) {
    h ^= rawSig.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const designProofHash = `sha256_demo_${(h >>> 0).toString(16).padStart(8, "0")}_${orderNumber.slice(-4)}`;

  const mainFiles: Array<{ sku: string; filename: string; dpi: number; bleedMm: number }> = [
    {
      sku: "PP-PILLOW-30CM",
      filename: `${orderNumber}_01_shaped_pillow_300dpi_srgb.png`,
      dpi: 300,
      bleedMm: 18,
    },
    {
      sku: "PP-TOTE-10OZ",
      filename: `${orderNumber}_02_canvas_tote_300dpi_srgb.png`,
      dpi: 300,
      bleedMm: 15,
    },
  ];
  if (spec.itemIds.includes("bandana")) {
    mainFiles.push({
      sku: "PP-BANDANA-OS",
      filename: `${orderNumber}_03_pet_bandana_300dpi_srgb.png`,
      dpi: 300,
      bleedMm: 15,
    });
  }
  if (spec.itemIds.includes("blanket")) {
    mainFiles.push({
      sku: "PP-BLANKET-40X50",
      filename: `${orderNumber}_04_flannel_blanket_300dpi_srgb.png`,
      dpi: 300,
      bleedMm: 25,
    });
  }

  const auxFiles: Array<{ sku: string; filename: string; dpi: number; notes: string }> = [
    {
      sku: "PP-CHARM-3MM",
      filename: `${orderNumber}_aux_acrylic_keychain_double_uv.png`,
      dpi: 300,
      notes: "3mm 高透双面夹层UV + 金色龙虾扣 + 防刮保护膜提醒",
    },
    {
      sku: "PP-CARD-A6",
      filename: `${orderNumber}_aux_card_stickers_lid_sticker.pdf`,
      dpi: 300,
      notes: `300g铜版纸双面（背面印寄语）+ 6张防水模切贴纸 + 盒盖内侧名字贴 [${petClean}]`,
    },
  ];
  if (spec.itemIds.includes("suncatcher")) {
    auxFiles.push({
      sku: "PP-MEMORIAL-SUN",
      filename: `${orderNumber}_aux_window_suncatcher_5mm_uv.png`,
      dpi: 300,
      notes: "5mm 透光彩绘亚克力窗挂件(严控≤110g) + 半透明硫酸纸缓释卡",
    });
  }

  const checklistZh = [
    `【扫码核验防错装】母单号 ${orderNumber} · 宠物名 ${petClean} (${params.petProfile.breedId})`,
    `选配外盒：pixelpup ${params.boxColor.toUpperCase()} 特硬 E 瓦飞机盒 (${spec.dimensionsCm}) + 品牌雪梨纸`,
    `主厂件核对（${mainFiles.length} 件）：核验 URN 枕芯标 + FTC 100% Poly/Cotton 水洗标 + Made in China`,
    `辅厂件核对（${auxFiles.length} 件）：核验盒盖内侧名字贴 + 贺卡背面寄语无错字 + Not a Toy 标签`,
    `称重复核：毛重严控 ≤ ${params.pricing.estimatedWeightKg}kg，出库实拍 QC 照片上传系统后交云途 /8000 DDP 揽收`,
  ];

  return {
    orderNumber,
    createdAt: now.toISOString(),
    providerMode:
      process.env.NEXT_PUBLIC_AI_MODE === "live" ? "live" : "mock",
    designProofHash,
    customerEmail: params.customerEmail,
    shippingAddress: params.shippingAddress,
    paymentRouting: {
      method: params.paymentMethod,
      paypalDailyCapGuardActive: true,
      customsInvoiceRule: "19 U.S.C. § 1401a Separated Shipping",
    },
    antiChargebackProof: {
      spellCheckConfirmed: `${params.petProfile.petName.toUpperCase()} · EST. ${params.petProfile.estYear}`,
      termsAcceptedAt: now.toISOString(),
      freeEditWindowEndsAt: editWindowEnds.toISOString(),
      ddpDeliveryPromise: "10-14 Days Tracked US DDP (Duties Included, Zero Surprise Fees)",
    },
    petProfile: {
      petName: params.petProfile.petName,
      estYear: params.petProfile.estYear,
      breedId: params.petProfile.breedId,
      mustKeepTraits: params.petProfile.mustKeepTraits,
      customCardMessage: params.petProfile.customCardMessage,
      isDemoPet: params.petProfile.isDemoPet,
    },
    boxConfig: {
      tier: params.tierId,
      boxColor: params.boxColor,
      styleSlug: params.styleSlug,
      paletteId: params.paletteId,
      addons: params.addons,
      includedItems: spec.itemIds,
    },
    pricing: params.pricing,
    factoryProductionManifest: {
      mainFactoryGuangdongSublimation: {
        factoryType: "东莞/广州热升华软织物主厂（2-4天交期）",
        colorProfile: "sRGB IEC61966-2.1 (Plush Gamma +10%)",
        urnLawLabelRequired: true,
        files: mainFiles,
      },
      auxFactoryShenzhenUV: {
        factoryType: "深圳龙岗/宝安 UV 亚克力+快印辅厂（1-2天交期）",
        files: auxFiles,
      },
      shenzhen3PLKittingHub: {
        boxDimensionsCm: spec.dimensionsCm,
        targetWeightKg: params.pricing.estimatedWeightKg,
        qrAntiMixupCode: `QR:${orderNumber}:${petClean}`,
        ddpCarrier: "YunExpress /8000 US DDP",
        checklistZh,
      },
    },
  };
}
