import {
  BoxColorId,
  BoxTierId,
  BreedId,
  BreedPreset,
  GiftItemId,
  PaletteOption,
  StyleRecipe,
} from "@/types/studio";

// Official pixelpup Brand VI Palette (from pixelpup-品牌vi手册-20230425.pdf A1-17 & A2-02)
export const PIXELPUP_VI = {
  coral: "#DB4B3D", // PANTONE 7625C
  teal: "#25AAB8", // PANTONE 7710C
  slate: "#272D37", // PANTONE 433C
  meadow: "#5DA34E", // PANTONE 7489C
  mustard: "#DAD667", // PANTONE 585C
  lilac: "#D78AB8", // PANTONE 673C
  neutralGray: "#B3B3B3",
  paper: "#F8F7F4",
  linen: "#EFECE6",
} as const;

export const BOX_COLORS: Record<
  BoxColorId,
  { id: BoxColorId; name: string; hex: string; interiorHex: string; ribbonHex: string; textOnLid: string }
> = {
  slate: {
    id: "slate",
    name: "Studio Slate",
    hex: "#272D37",
    interiorHex: "#313844",
    ribbonHex: "#DB4B3D",
    textOnLid: "#FFFFFF",
  },
  coral: {
    id: "coral",
    name: "Pixel Coral",
    hex: "#DB4B3D",
    interiorHex: "#C63E31",
    ribbonHex: "#272D37",
    textOnLid: "#FFFFFF",
  },
  blush: {
    id: "blush",
    name: "Soft Blush",
    hex: "#EDB5AC",
    interiorHex: "#E0A298",
    ribbonHex: "#8D485F",
    textOnLid: "#272D37",
  },
  oat: {
    id: "oat",
    name: "Gallery Oat",
    hex: "#EAE2D6",
    interiorHex: "#F4EFE6",
    ribbonHex: "#25AAB8",
    textOnLid: "#272D37",
  },
};

export const ART_PALETTES: PaletteOption[] = [
  {
    id: "slate-coral",
    name: "Slate & Coral",
    bgHex: "#272D37",
    accentHex: "#DB4B3D",
    textHex: "#FFFFFF",
    safeForWhiteDogs: true,
  },
  {
    id: "pixel-teal",
    name: "Pixel Teal",
    bgHex: "#1E7F8A",
    accentHex: "#DAD667",
    textHex: "#FFFFFF",
    safeForWhiteDogs: true,
  },
  {
    id: "terracotta-pop",
    name: "Coral Pop",
    bgHex: "#DB4B3D",
    accentHex: "#FFF5E8",
    textHex: "#FFFFFF",
    safeForWhiteDogs: true,
  },
  {
    id: "meadow-forest",
    name: "Meadow Green",
    bgHex: "#2E5B3C",
    accentHex: "#DAD667",
    textHex: "#FFFFFF",
    safeForWhiteDogs: true,
  },
  {
    id: "soft-lilac",
    name: "Warm Lilac",
    bgHex: "#6D4C60",
    accentHex: "#F6DCEB",
    textHex: "#FFFFFF",
    safeForWhiteDogs: true,
  },
];

// 3 Original, Copyright-Safe, Anti-AI-Slop Studio Styles
export const INITIAL_STYLE_RECIPES: StyleRecipe[] = [
  {
    id: "style_modern_editorial",
    slug: "modern-editorial",
    name: "Modern Editorial",
    tagline: "Crisp designer vector strokes, magazine-cover finish",
    description:
      "Bold architectural lines and rich matte color blocks built specifically for plush sublimation—zero muddy AI blur.",
    bestFor: "All breeds · Sharpest plush print fidelity",
    badge: "Most Popular",
    isActive: true,
    requiresEmailUnlock: false,
    sortOrder: 1,
    modelProvider: "nano-banana-3",
    promptTemplate:
      "Modern flat editorial designer portrait of {{breed}} {{must_keep_traits}}, bold clean 2mm charcoal outline, matte mid-century color blocking, transparent RGBA background, no text",
    svgFrameType: "editorial-arch",
    defaultPaletteId: "slate-coral",
    sublimationContrastBoost: 1.1,
  },
  {
    id: "style_storybook_gouache",
    slug: "storybook-gouache",
    name: "Storybook Gouache",
    tagline: "Warm painted storybook charm with soft brush edges",
    description:
      "Cozy picture-book warmth and expressive eyes with subtle matte gouache grain—original studio art, never generic filters.",
    bestFor: "Fluffy coats · Gentle keepsake & gifting",
    badge: "Warm & Cozy",
    isActive: true,
    requiresEmailUnlock: true,
    sortOrder: 2,
    modelProvider: "flux-kontext-pro",
    promptTemplate:
      "Original warm storybook gouache illustration of {{breed}} {{must_keep_traits}}, soft hand-brushed pigment texture, expressive soul-filled eyes, transparent RGBA cutout, no text",
    svgFrameType: "gouache-cloud",
    defaultPaletteId: "pixel-teal",
    sublimationContrastBoost: 1.08,
  },
  {
    id: "style_varsity_vintage",
    slug: "varsity-vintage",
    name: "Varsity Vintage",
    tagline: "Collegiate arched crest · [NAME] · EST. 20XX",
    description:
      "Retro collegiate emblem with true vector arched typography and halftone club badge—instant TikTok showstopper.",
    bestFor: "Totes, blankets & proud dog-parent flexing",
    badge: "Viral Favorite",
    isActive: true,
    requiresEmailUnlock: true,
    sortOrder: 3,
    modelProvider: "seedream-4.5",
    promptTemplate:
      "Retro 1990s varsity club mascot illustration of {{breed}} {{must_keep_traits}}, bold screen-print shadows, crisp isolated silhouette on transparent RGBA background, no text",
    svgFrameType: "varsity-crest",
    defaultPaletteId: "terracotta-pop",
    sublimationContrastBoost: 1.12,
  },
];

export const BREED_PRESETS: Record<BreedId, BreedPreset> = {
  dachshund: {
    id: "dachshund",
    name: "Dachshund",
    demoDogName: "Barnaby",
    demoEstYear: "2022",
    insideJokeTag: "Side-Eye & Blanket Thief",
    headlineHook: "Long boy attitude, zero generic brown-wiener clichés.",
    lidMessage: "Official Blanket Thief · Made for Barnaby's Human",
    defaultCardMessage:
      "Here's to endless burrowing, judgmental side-eye, and the longest little shadow in the house.",
    defaultPaletteId: "terracotta-pop",
    defaultTraits: ["side-eye", "velvet-ears"],
    photoRefUrl: "/demo/dachshund-box.png",
    featuredInHero: true,
    traits: [
      {
        id: "side-eye",
        label: "Classic Side-Eye",
        loadingPhrase: "Capturing that judgmental doxie side-eye...",
        promptSnippet: "signature playful dachshund side-eye glance",
      },
      {
        id: "long-haired",
        label: "Long-Haired / Feathered Ears",
        loadingPhrase: "Tracing feathered long-haired ear wisps...",
        promptSnippet: "silky feathered long-haired dachshund ears",
      },
      {
        id: "dapple",
        label: "Dapple / Piebald Markings",
        loadingPhrase: "Locking unique dapple coat spots...",
        promptSnippet: "exact asymmetric dapple mottled coat pattern",
      },
      {
        id: "velvet-ears",
        label: "Velvet Floppy Ears",
        loadingPhrase: "Sculpting velvety floppy ear silhouette...",
        promptSnippet: "long velvety drooping dachshund ears",
      },
      {
        id: "cream-coat",
        label: "Cream / Shaded Red Coat",
        loadingPhrase: "Balancing warm cream & shaded red fur tones...",
        promptSnippet: "warm cream shaded dachshund fur tone with dark nose",
      },
    ],
  },
  "border-collie": {
    id: "border-collie",
    name: "Border Collie",
    demoDogName: "Captain",
    demoEstYear: "2021",
    insideJokeTag: "Captain’s Collie Stare",
    headlineHook: "One look and we’re off on another walk.",
    lidMessage: "Every adventure starts with a wag.",
    defaultCardMessage:
      "For the one who sits on the edge of the couch so the dog can have the middle.",
    defaultPaletteId: "slate-coral",
    defaultTraits: [],
    photoRefUrl: "/captain/photo.webp",
    featuredInHero: true,
    traits: [
      {
        id: "heterochromia",
        label: "Heterochromia (Two-Tone Eyes)",
        loadingPhrase: "Locking Skye's mismatched ice-blue & amber eyes...",
        promptSnippet: "distinct heterochromia one ice-blue eye and one warm brown eye",
      },
      {
        id: "asymmetric-blaze",
        label: "Asymmetric Face Blaze",
        loadingPhrase: "Preserving exact asymmetric black-and-white blaze...",
        promptSnippet: "strictly preserve asymmetric black and white facial blaze markings",
      },
      {
        id: "tipped-ears",
        label: "Half-Tipped / One-Up Ear",
        loadingPhrase: "Matching signature half-tipped ear posture...",
        promptSnippet: "characteristic half-tipped alert border collie ears",
      },
      {
        id: "blue-merle",
        label: "Blue / Red Merle Freckles",
        loadingPhrase: "Mapping merle speckles without smoothing...",
        promptSnippet: "detailed blue merle speckled coat and nose freckles",
      },
      {
        id: "collie-smile",
        label: "Goofy Collie Grin",
        loadingPhrase: "Adding that unmistakable joyful collie grin...",
        promptSnippet: "happy bright-eyed herding dog smile with soft pink tongue",
      },
    ],
  },
  goldendoodle: {
    id: "goldendoodle",
    name: "Goldendoodle",
    demoDogName: "Bowie",
    demoEstYear: "2023",
    insideJokeTag: "Sits Like a Human · Skinwalker",
    headlineHook: "No two doodles look alike—we capture your exact curls.",
    lidMessage: "Still Looking for the Zipper · Bowie's Box",
    defaultCardMessage:
      "Pretty sure there's a tiny human inside those curls. Thanks for being the best velcro shadow.",
    defaultPaletteId: "pixel-teal",
    defaultTraits: ["teddy-curls", "hooman-eyes"],
    photoRefUrl: "/demo/hero-box-ref.jpg",
    featuredInHero: true,
    traits: [
      {
        id: "teddy-curls",
        label: "Teddy-Bear Fluff Curls",
        loadingPhrase: "Texturing bouncy teddy-bear doodle curls...",
        promptSnippet: "fluffy layered teddy-bear goldendoodle curls around muzzle",
      },
      {
        id: "hooman-eyes",
        label: "Expressive 'Hooman' Eyes",
        loadingPhrase: "Capturing those uncanny expressive doodle eyes...",
        promptSnippet: "warm expressive human-like eyes clearly visible under fluffy brow",
      },
      {
        id: "apricot-cream",
        label: "Apricot / Parti Coat",
        loadingPhrase: "Matching warm apricot & cream curl shading...",
        promptSnippet: "warm honey apricot wavy goldendoodle fur with lighter chest",
      },
      {
        id: "fresh-groom",
        label: "Fresh Grooming Cut",
        loadingPhrase: "Styling rounded salon-fresh teddy snout...",
        promptSnippet: "neat rounded teddy bear face groom cut",
      },
      {
        id: "white-chest",
        label: "White Chest Tuxedo Patch",
        loadingPhrase: "Locking Bowie's white chest patch...",
        promptSnippet: "soft white chest patch and chin fluff",
      },
    ],
  },
  corgi: {
    id: "corgi",
    name: "Corgi",
    demoDogName: "Mochi",
    demoEstYear: "2022",
    insideJokeTag: "Civilized Loaf & Corgi Glitter",
    headlineHook: "Short legs, royal attitude, every tri-color mark intact.",
    lidMessage: "Powered by Corgi Glitter · Mochi's Studio Box",
    defaultCardMessage:
      "Short legs, giant bossy personality, and fur on everything we own—wouldn't trade it for the world.",
    defaultPaletteId: "meadow-forest",
    defaultTraits: ["radar-ears", "tri-color"],
    photoRefUrl: "/demo/shaped-pillow.jpg",
    featuredInHero: false,
    traits: [
      {
        id: "radar-ears",
        label: "Giant Radar Ears",
        loadingPhrase: "Framing oversized satellite corgi ears...",
        promptSnippet: "large upright rounded pembroke corgi ears",
      },
      {
        id: "tri-color",
        label: "Tri-Color / Eyebrow Pips",
        loadingPhrase: "Locking tan eyebrow pips & tri-color ruff...",
        promptSnippet: "black tan and white tricolor corgi with tan eyebrow dots",
      },
      {
        id: "white-ruff",
        label: "Fluffy White Neck Ruff",
        loadingPhrase: "Puffing up Mochi's signature marshmallow ruff...",
        promptSnippet: "thick fluffy white chest mane and cheek tufts",
      },
      {
        id: "big-grin",
        label: "Happy Loaf Smile",
        loadingPhrase: "Drawing that iconic joyful corgi loaf grin...",
        promptSnippet: "cheerful smiling corgi expression with pink tongue peek",
      },
      {
        id: "cardigan-tail",
        label: "Full Fox Tail (Cardigan)",
        loadingPhrase: "Keeping full foxy cardigan tail silhouette...",
        promptSnippet: "cardigan welsh corgi markings",
      },
    ],
  },
  westie: {
    id: "westie",
    name: "Westie",
    demoDogName: "Archie",
    demoEstYear: "2020",
    insideJokeTag: "100% Pure Westitude",
    headlineHook: "High-contrast studio palettes so white fur pops crisply.",
    lidMessage: "Small Dog, Maximum Westitude · Archie's Box",
    defaultCardMessage:
      "Snowy chrysanthemum face, dark button eyes, and the boldest little spirit in the neighborhood.",
    defaultPaletteId: "slate-coral",
    defaultTraits: ["chrysanthemum-face", "button-eyes"],
    photoRefUrl: "/demo/westie-ref.jpg",
    featuredInHero: false,
    traits: [
      {
        id: "chrysanthemum-face",
        label: "Chrysanthemum Fluff Face",
        loadingPhrase: "Shaping classic round chrysanthemum westie face...",
        promptSnippet: "fluffy round white westie terrier face with soft warm-ivory shading never pure flat white",
      },
      {
        id: "button-eyes",
        label: "Dark Coal Button Eyes & Nose",
        loadingPhrase: "Sharpening dark button eyes against snowy coat...",
        promptSnippet: "glossy jet-black button eyes and black nose with high contrast",
      },
      {
        id: "pointy-ears",
        label: "Perky Pointed Ears",
        loadingPhrase: "Defining crisp pointed terrier ear tips...",
        promptSnippet: "small sharp upright pointed westie ears",
      },
      {
        id: "head-tilt",
        label: "Curious Terrier Head Tilt",
        loadingPhrase: "Adding Archie's signature curious head tilt...",
        promptSnippet: "adorable slight head tilt with alert expression",
      },
    ],
  },
  other: {
    id: "other",
    name: "Other Dog / Cat",
    demoDogName: "Luna",
    demoEstYear: "2022",
    insideJokeTag: "Every Coat · Dogs & Cats Welcome",
    headlineHook: "Mixed rescues, purebred cats & one-of-a-kind companions.",
    lidMessage: "One of a Kind · Made for Luna's Human",
    defaultCardMessage:
      "Every unique marking, every quirk, captured in one keepsake box made just for you.",
    defaultPaletteId: "slate-coral",
    defaultTraits: ["unique-markings", "expressive-eyes"],
    photoRefUrl: "/demo/side-by-side-ref.png",
    featuredInHero: false,
    traits: [
      {
        id: "unique-markings",
        label: "Unique Spot / Ear Notch",
        loadingPhrase: "Locking unique markings & ear details...",
        promptSnippet: "preserve every asymmetric patch, spot, or ear notch exactly",
      },
      {
        id: "expressive-eyes",
        label: "Exact Eye Color & Glint",
        loadingPhrase: "Matching exact eye color and catchlight...",
        promptSnippet: "match exact iris color and warm life-like catchlight",
      },
      {
        id: "snaggletooth",
        label: "Cute Underbite / Tongue Out",
        loadingPhrase: "Keeping that adorable tongue-out quirk...",
        promptSnippet: "preserve subtle underbite or playful tongue tip",
      },
      {
        id: "whiskers",
        label: "Prominent Whiskers / Fluffy Ruff",
        loadingPhrase: "Detailing whiskers and cheek fluff...",
        promptSnippet: "clean crisp whisker strokes and soft neck ruff",
      },
    ],
  },
};

export interface GiftItemMeta {
  id: GiftItemId;
  name: string;
  shortLabel: string;
  material: string;
  dimensions: string;
  highlight: string;
  tiers: BoxTierId[];
}

export const GIFT_ITEMS_META: Record<GiftItemId, GiftItemMeta> = {
  pillow: {
    id: "pillow",
    name: "Contour Shaped Plush Pillow",
    shortLabel: "Shaped pillow",
    material: "Ultra-soft short plush · URN-certified PP fill",
    dimensions: "12 in (30cm) · Micro-vacuum flat pack",
    highlight: "Die-cut to your pup's exact ear & face silhouette—100% print fidelity, zero uncanny valley.",
    tiers: ["core", "memorial", "deluxe"],
  },
  tote: {
    id: "tote",
    name: "10oz Heavy Canvas Tote Bag",
    shortLabel: "Canvas tote",
    material: "10oz cotton-feel canvas · Contrast Pixelpup handles",
    dimensions: "13.5 × 15 in (34×38cm)",
    highlight: "Inspired by our official pixelpup tote VI—built for coffee runs, vet visits & daily walks.",
    tiers: ["core", "memorial", "deluxe"],
  },
  bandana: {
    id: "bandana",
    name: "One-Size Tie-On Pet Bandana",
    shortLabel: "Dog bandana",
    material: "100% breathable poly-cotton · Full-bleed print",
    dimensions: "Tie-on adjustable · Zero sizing guesswork",
    highlight: "Soft tie-on fit for 10lb to 75lb pups—plus tap 'Try on Pup' to preview it right on your dog.",
    tiers: ["core", "deluxe"],
  },
  suncatcher: {
    id: "suncatcher",
    name: "Stained-Glass Acrylic Window Suncatcher",
    shortLabel: "Window suncatcher",
    material: "5mm optical-grade acrylic · Beechwood stand + chain",
    dimensions: "4.7 × 4 in (12×10cm)",
    highlight: "Catches morning sun at their favorite window—warm daily comfort without creepy realism.",
    tiers: ["memorial"],
  },
  keychain: {
    id: "keychain",
    name: "Double-Sided Acrylic Bag Charm",
    shortLabel: "Acrylic charm",
    material: "3mm crystal acrylic · Gold lobster clasp",
    dimensions: "2.4 in (6cm) · Front & back print",
    highlight: "Clips right onto your canvas tote or car keys so your pup tags along everywhere.",
    tiers: ["core", "memorial", "deluxe"],
  },
  card: {
    id: "card",
    name: "Custom Keepsake Card & 6 Waterproof Stickers",
    shortLabel: "Card & stickers",
    material: "300gsm matte art stock + die-cut vinyl stickers",
    dimensions: "A6 folded card · Flip in 3D to read your note",
    highlight: "Your custom portrait on the front, your personal message printed on the back + 6 laptop/bottle stickers.",
    tiers: ["core", "memorial", "deluxe"],
  },
  blanket: {
    id: "blanket",
    name: "40×50\" Plush Flannel Throw Blanket",
    shortLabel: "Flannel blanket",
    material: "250gsm cozy anti-pill flannel · Full-bleed print",
    dimensions: "40 × 50 in (100×127cm)",
    highlight: "Deluxe exclusive ($45 standalone value)—officially claimed by every dachshund & couch pup.",
    tiers: ["deluxe"],
  },
};

export interface TierSpec {
  id: BoxTierId;
  name: string;
  subtitle: string;
  priceUsd: number;
  shieldPriceUsd: number;
  badge?: string;
  itemIds: GiftItemId[];
  weightKg: number;
  dimensionsCm: string;
  bomUsd: number;
  ddpUsd: number;
  callout: string;
}

export const TIER_SPECS: Record<BoxTierId, TierSpec> = {
  core: {
    id: "core",
    name: "Core Studio Box",
    subtitle: "5 custom everyday pieces · For you & your pup",
    priceUsd: 79,
    shieldPriceUsd: 89,
    itemIds: ["pillow", "tote", "bandana", "keychain", "card"],
    weightKg: 0.545,
    dimensionsCm: "28×20×7.5cm",
    bomUsd: 10.0,
    ddpUsd: 12.0,
    callout: "5 pieces · +$9.95 tracked DDP shipping (Free over $99)",
  },
  memorial: {
    id: "memorial",
    name: "Always By Your Side Box",
    subtitle: "Gentle memorial keepsake · Vellum tissue + Window Suncatcher",
    priceUsd: 89,
    shieldPriceUsd: 99,
    badge: "Warm Keepsake",
    itemIds: ["pillow", "tote", "suncatcher", "keychain", "card"],
    weightKg: 0.62,
    dimensionsCm: "28×20×7.5cm",
    bomUsd: 11.24,
    ddpUsd: 12.0,
    callout: "Includes translucent vellum card: 'Open whenever your heart is ready.'",
  },
  deluxe: {
    id: "deluxe",
    name: "Deluxe Heirloom Box",
    subtitle: "6 pieces · Adds 40×50\" Flannel Blanket + FREE DDP Shipping",
    priceUsd: 119,
    shieldPriceUsd: 129,
    badge: "Best Value · Free Shipping",
    itemIds: ["blanket", "pillow", "tote", "bandana", "keychain", "card"],
    weightKg: 0.959,
    dimensionsCm: "30×22×8.5cm",
    bomUsd: 14.41,
    ddpUsd: 16.69,
    callout: "Only +$30.05 net over Core+Shipping to unlock FREE shipping + $45 Blanket",
  },
};

export const MEMORIAL_VELLUM_COPY =
  "Open when you’re ready. {NAME} will always be part of your family.";

export const CARD_MESSAGE_TEMPLATES = [
  {
    label: "Birthday",
    text: "Happy birthday! I asked {NAME} what you’d like. We agreed on more {NAME}.",
  },
  {
    label: "Just because",
    text: "For every time you’ve said “just one more photo” of {NAME}. I get it.",
  },
  {
    label: "In memory",
    text: "Thinking of you and {NAME}. May these keepsakes bring a little warmth on the quiet days.",
  },
];
