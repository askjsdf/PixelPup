// Captain's stitched outline follows the 1024 × 1536 portrait, with allowance for
// the seam around the tilted ears, tucked paws and the tip of the tail.
export const CAPTAIN_START = [361, 8] as const;
export const CAPTAIN_CURVES = [
  [452, 16, 511, 64, 585, 108],
  [642, 144, 610, 203, 642, 263],
  [654, 298, 678, 348, 715, 355],
  [789, 365, 834, 384, 880, 470],
  [942, 564, 953, 631, 862, 708],
  [799, 766, 704, 737, 691, 773],
  [680, 811, 738, 869, 802, 943],
  [856, 1005, 852, 1090, 894, 1184],
  [911, 1223, 939, 1236, 977, 1261],
  [1074, 1320, 1082, 1504, 955, 1544],
  [875, 1577, 792, 1566, 732, 1541],
  [668, 1514, 595, 1586, 515, 1518],
  [485, 1493, 480, 1560, 426, 1563],
  [339, 1575, 320, 1532, 270, 1541],
  [156, 1565, 3, 1507, 79, 1388],
  [115, 1332, 13, 1248, 107, 1151],
  [147, 1106, 38, 987, 36, 865],
  [37, 753, -1, 665, 38, 570],
  [60, 517, -6, 481, 50, 391],
  [75, 321, 110, 307, 195, 238],
  [237, 202, 224, 191, 253, 132],
  [274, 83, 330, 2, 361, 8],
] as const;
export const CAPTAIN_SEAM = "M" + CAPTAIN_START.join(" ") +
  CAPTAIN_CURVES.map(curve => "C" + curve.join(" ")).join("") + "Z";

// Pair the smiling face from happy.webp with small cream bones on the fabric.
export const HAPPY_MASK =
  "M220 236Q176 230 174 176Q198 136 272 127Q304 126 324 148L353 202L424 204Q471 115 514 159Q621 163 599 227L568 259L580 337Q570 408 521 444Q484 509 427 503Q392 584 339 509L302 480Q242 466 184 413L194 319Z";
export const BONE =
  "M-9 -3C-13 -12 -21 -6 -17 0C-21 6 -13 12 -9 3H9C13 12 21 6 17 0C21 -6 13 -12 9 -3Z";
export const PRINT_COVERAGE = 0.84;
