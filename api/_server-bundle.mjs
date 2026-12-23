// server.ts
import express from "express";
import http from "node:http";
import dotenv from "dotenv";
import path2 from "node:path";
import fs2 from "node:fs";

// server/store.ts
import crypto7 from "node:crypto";

// server/playerStore.ts
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

// src/lib/ratingsEngine.ts
var PLAYER_ROLES = [
  "Batter",
  "Wicketkeeper Batter",
  "Batting All-rounder",
  "Bowling All-rounder",
  "Fast Bowler",
  "Spin Bowler"
];
var CRICKET_COUNTRIES = [
  "India",
  "Australia",
  "England",
  "Pakistan",
  "South Africa",
  "New Zealand",
  "West Indies",
  "Sri Lanka",
  "Bangladesh",
  "Afghanistan",
  "Ireland",
  "Zimbabwe",
  "Netherlands",
  "Scotland",
  "Namibia",
  "Nepal",
  "United States",
  "UAE"
];
var DEFAULT_ROLE_WEIGHTS = {
  Batter: {
    batting: 0.78,
    bowling: 0.04,
    fielding: 0.09,
    wicketkeeping: 0,
    fitnessAndMental: 0.09
  },
  "Wicketkeeper Batter": {
    batting: 0.62,
    bowling: 0,
    fielding: 0.06,
    wicketkeeping: 0.24,
    fitnessAndMental: 0.08
  },
  "Batting All-rounder": {
    batting: 0.54,
    bowling: 0.3,
    fielding: 0.08,
    wicketkeeping: 0,
    fitnessAndMental: 0.08
  },
  "Bowling All-rounder": {
    batting: 0.32,
    bowling: 0.52,
    fielding: 0.08,
    wicketkeeping: 0,
    fitnessAndMental: 0.08
  },
  "Fast Bowler": {
    batting: 0.07,
    bowling: 0.77,
    fielding: 0.07,
    wicketkeeping: 0,
    fitnessAndMental: 0.09
  },
  "Spin Bowler": {
    batting: 0.08,
    bowling: 0.76,
    fielding: 0.07,
    wicketkeeping: 0,
    fitnessAndMental: 0.09
  }
};
function clampRating(value, fallback = 0) {
  if (typeof value !== "number" || Number.isNaN(value)) return fallback;
  return Math.max(0, Math.min(100, Math.round(value)));
}
function calculateAge(dateOfBirth) {
  const parsed = new Date(dateOfBirth);
  if (Number.isNaN(parsed.getTime())) return 0;
  const now = /* @__PURE__ */ new Date();
  let age = now.getUTCFullYear() - parsed.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - parsed.getUTCMonth();
  if (monthDiff < 0 || monthDiff === 0 && now.getUTCDate() < parsed.getUTCDate()) {
    age -= 1;
  }
  return Math.max(0, age);
}
function computeAgeCategory(age) {
  if (age <= 21) return "Emerging Prospect";
  if (age <= 25) return "Developing";
  if (age <= 31) return "Prime";
  if (age <= 35) return "Veteran";
  return "Senior Campaigner";
}
function computeDefaultAttributesForRole(role) {
  const isBatter = role === "Batter" || role === "Wicketkeeper Batter";
  const isKeeper = role === "Wicketkeeper Batter";
  const isPace = role === "Fast Bowler" || role === "Bowling All-rounder";
  const isSpin = role === "Spin Bowler";
  return {
    battingSkill: isBatter ? 72 : role === "Batting All-rounder" ? 68 : role === "Bowling All-rounder" ? 52 : 28,
    powerHitting: isBatter ? 68 : role.includes("All-rounder") ? 64 : 30,
    battingConsistency: isBatter ? 70 : role.includes("All-rounder") ? 60 : 28,
    timing: isBatter ? 72 : role.includes("All-rounder") ? 62 : 28,
    againstPace: isBatter ? 70 : role.includes("All-rounder") ? 60 : 28,
    againstSpin: isBatter ? 68 : role.includes("All-rounder") ? 58 : 26,
    finishingAbility: isBatter ? 65 : role.includes("All-rounder") ? 62 : 30,
    runningBetweenWickets: 66,
    bowlingSkill: isPace || isSpin ? 74 : role === "Batting All-rounder" ? 58 : 20,
    paceOrSpinQuality: isPace || isSpin ? 72 : role.includes("All-rounder") ? 60 : 20,
    bowlingAccuracy: isPace || isSpin ? 70 : role.includes("All-rounder") ? 60 : 22,
    swing: isPace ? 64 : 18,
    seam: isPace ? 65 : 18,
    variations: isSpin ? 74 : isPace ? 60 : role.includes("All-rounder") ? 56 : 20,
    yorkerAbility: isPace ? 64 : 22,
    deathBowling: isPace ? 64 : isSpin ? 58 : 20,
    powerplayBowling: isPace ? 66 : isSpin ? 56 : 20,
    economyControl: isPace || isSpin ? 68 : role.includes("All-rounder") ? 58 : 24,
    wicketTakingAbility: isPace || isSpin ? 72 : role.includes("All-rounder") ? 60 : 20,
    fieldingSkill: 65,
    catching: 66,
    groundFielding: 65,
    throwingAccuracy: 64,
    wicketkeepingSkill: isKeeper ? 76 : 15,
    fitness: 72,
    stamina: 70,
    experience: 55,
    pressureHandling: 62,
    leadership: 50
  };
}
function normalizeAttributes(input, role) {
  const defaults = computeDefaultAttributesForRole(role);
  const src = input ?? {};
  return {
    battingSkill: clampRating(src.battingSkill, defaults.battingSkill),
    powerHitting: clampRating(src.powerHitting, defaults.powerHitting),
    battingConsistency: clampRating(src.battingConsistency, defaults.battingConsistency),
    timing: clampRating(src.timing, defaults.timing),
    againstPace: clampRating(src.againstPace, defaults.againstPace),
    againstSpin: clampRating(src.againstSpin, defaults.againstSpin),
    finishingAbility: clampRating(src.finishingAbility, defaults.finishingAbility),
    runningBetweenWickets: clampRating(src.runningBetweenWickets, defaults.runningBetweenWickets),
    bowlingSkill: clampRating(src.bowlingSkill, defaults.bowlingSkill),
    paceOrSpinQuality: clampRating(src.paceOrSpinQuality, defaults.paceOrSpinQuality),
    bowlingAccuracy: clampRating(src.bowlingAccuracy, defaults.bowlingAccuracy),
    swing: clampRating(src.swing, defaults.swing),
    seam: clampRating(src.seam, defaults.seam),
    variations: clampRating(src.variations, defaults.variations),
    yorkerAbility: clampRating(src.yorkerAbility, defaults.yorkerAbility),
    deathBowling: clampRating(src.deathBowling, defaults.deathBowling),
    powerplayBowling: clampRating(src.powerplayBowling, defaults.powerplayBowling),
    economyControl: clampRating(src.economyControl, defaults.economyControl),
    wicketTakingAbility: clampRating(src.wicketTakingAbility, defaults.wicketTakingAbility),
    fieldingSkill: clampRating(src.fieldingSkill, defaults.fieldingSkill),
    catching: clampRating(src.catching, defaults.catching),
    groundFielding: clampRating(src.groundFielding, defaults.groundFielding),
    throwingAccuracy: clampRating(src.throwingAccuracy, defaults.throwingAccuracy),
    wicketkeepingSkill: clampRating(src.wicketkeepingSkill, defaults.wicketkeepingSkill),
    fitness: clampRating(src.fitness, defaults.fitness),
    stamina: clampRating(src.stamina, defaults.stamina),
    experience: clampRating(src.experience, defaults.experience),
    pressureHandling: clampRating(src.pressureHandling, defaults.pressureHandling),
    leadership: clampRating(src.leadership, defaults.leadership)
  };
}
function calculatePlayerRatings(role, rawAttrs, config) {
  const warnings = [];
  const version = config?.versionTag ?? "v1.0";
  const weights = config?.roleWeights?.[role] ?? DEFAULT_ROLE_WEIGHTS[role];
  const attrs = normalizeAttributes(rawAttrs, role);
  if (role === "Batter" || role === "Wicketkeeper Batter" || role === "Batting All-rounder") {
    const coreBatKeys = [
      "battingSkill",
      "battingConsistency",
      "powerHitting",
      "timing",
      "againstPace",
      "againstSpin"
    ];
    const missing = coreBatKeys.filter((k) => typeof rawAttrs[k] !== "number" || rawAttrs[k] <= 0);
    if (missing.length > 0) {
      warnings.push(`Missing or zeroed batting attributes: ${missing.join(", ")}`);
    }
  }
  if (role === "Fast Bowler" || role === "Spin Bowler" || role === "Bowling All-rounder") {
    const coreBowlKeys = [
      "bowlingSkill",
      "paceOrSpinQuality",
      "bowlingAccuracy",
      "economyControl",
      "wicketTakingAbility"
    ];
    const missing = coreBowlKeys.filter((k) => typeof rawAttrs[k] !== "number" || rawAttrs[k] <= 0);
    if (missing.length > 0) {
      warnings.push(`Missing or zeroed bowling attributes: ${missing.join(", ")}`);
    }
  }
  if (role === "Wicketkeeper Batter" && (typeof rawAttrs.wicketkeepingSkill !== "number" || rawAttrs.wicketkeepingSkill <= 0)) {
    warnings.push("Wicketkeeping skill is missing or zeroed for a Wicketkeeper Batter.");
  }
  const battingRating = clampRating(
    attrs.battingSkill * 0.24 + attrs.battingConsistency * 0.17 + attrs.timing * 0.16 + attrs.powerHitting * 0.14 + attrs.againstPace * 0.11 + attrs.againstSpin * 0.1 + attrs.finishingAbility * 0.05 + attrs.runningBetweenWickets * 0.03
  );
  let bowlingScore;
  if (role === "Spin Bowler") {
    bowlingScore = attrs.bowlingSkill * 0.24 + attrs.paceOrSpinQuality * 0.18 + attrs.bowlingAccuracy * 0.18 + attrs.variations * 0.16 + attrs.wicketTakingAbility * 0.12 + attrs.economyControl * 0.12;
  } else {
    bowlingScore = attrs.bowlingSkill * 0.22 + attrs.paceOrSpinQuality * 0.16 + attrs.bowlingAccuracy * 0.16 + attrs.wicketTakingAbility * 0.13 + attrs.economyControl * 0.11 + attrs.swing * 0.06 + attrs.seam * 0.06 + attrs.yorkerAbility * 0.05 + attrs.deathBowling * 0.03 + attrs.powerplayBowling * 0.02;
  }
  const bowlingRating = clampRating(bowlingScore);
  const fieldingRating = clampRating(
    attrs.fieldingSkill * 0.34 + attrs.catching * 0.28 + attrs.groundFielding * 0.22 + attrs.throwingAccuracy * 0.16
  );
  const fitnessRating = clampRating(
    attrs.fitness * 0.55 + attrs.stamina * 0.45
  );
  const mentalScore = attrs.pressureHandling * 0.45 + attrs.experience * 0.35 + attrs.leadership * 0.2;
  const fitnessAndMental = fitnessRating * 0.55 + mentalScore * 0.45;
  const weightSum = weights.batting + weights.bowling + weights.fielding + weights.wicketkeeping + weights.fitnessAndMental;
  const normFactor = weightSum > 0 ? 1 / weightSum : 1;
  const overallRaw = (battingRating * weights.batting + bowlingRating * weights.bowling + fieldingRating * weights.fielding + attrs.wicketkeepingSkill * weights.wicketkeeping + fitnessAndMental * weights.fitnessAndMental) * normFactor;
  const overallRating = clampRating(overallRaw);
  return {
    overallRating,
    battingRating,
    bowlingRating,
    fieldingRating,
    fitnessRating,
    ratingVersion: version,
    warnings
  };
}

// src/lib/csvUtils.ts
var CSV_TEMPLATE_HEADERS = [
  "full_name",
  "display_name",
  "date_of_birth",
  "nationality",
  "country_of_origin",
  "primary_role",
  "secondary_role",
  "batting_hand",
  "bowling_arm",
  "bowling_style",
  "base_price_amount",
  "base_price_currency",
  "player_tier",
  "overseas_classification",
  "potential",
  "current_form",
  "batting_skill",
  "power_hitting",
  "batting_consistency",
  "timing",
  "against_pace",
  "against_spin",
  "finishing_ability",
  "bowling_skill",
  "pace_or_spin_quality",
  "bowling_accuracy",
  "variations",
  "economy_control",
  "wicket_taking_ability",
  "fielding_skill",
  "catching",
  "wicketkeeping_skill",
  "fitness",
  "stamina",
  "experience",
  "pressure_handling"
];
function parseCsvText(csvText) {
  const rows = [];
  let currentRow = [];
  let currentField = "";
  let inQuotes = false;
  const text = csvText.replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      currentRow.push(currentField.trim());
      currentField = "";
    } else if (ch === "\r" && next === "\n") {
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = "";
      i++;
    } else if (ch === "\n" || ch === "\r") {
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = "";
    } else {
      currentField += ch;
    }
  }
  currentRow.push(currentField.trim());
  if (currentRow.some((cell) => cell.length > 0)) {
    rows.push(currentRow);
  }
  if (rows.length === 0) {
    return { headers: [], rows: [] };
  }
  const [headers, ...dataRows] = rows;
  return { headers, rows: dataRows };
}
function sanitizeCsvCell(value) {
  const raw = value === null || value === void 0 ? "" : String(value);
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}
function buildCsvDocument(headers, rows) {
  const lines = [headers.map((h) => sanitizeCsvCell(h)).join(",")];
  for (const row of rows) {
    lines.push(row.map((cell) => sanitizeCsvCell(cell)).join(","));
  }
  return lines.join("\r\n");
}
function generateSamplePlayerCsv() {
  const sampleRows = [
    [
      "Vikramaditya Deshmukh",
      "V. Deshmukh",
      "1998-06-14",
      "India",
      "India",
      "Batter",
      "Middle-Order Enforcer",
      "Right-handed",
      "Right-arm",
      "Right-arm off-break",
      "500000",
      "USD",
      "Rare",
      "Domestic",
      "88",
      "82",
      "86",
      "81",
      "84",
      "87",
      "82",
      "85",
      "78",
      "28",
      "25",
      "30",
      "26",
      "30",
      "24",
      "79",
      "80",
      "15",
      "84",
      "81",
      "72",
      "80"
    ],
    [
      "Lachlan Vance",
      "L. Vance",
      "2001-11-02",
      "Australia",
      "Australia",
      "Fast Bowler",
      "Death-Over Specialist",
      "Left-handed",
      "Left-arm",
      "Left-arm fast",
      "400000",
      "USD",
      "Uncommon",
      "Overseas",
      "89",
      "78",
      "32",
      "36",
      "29",
      "30",
      "31",
      "26",
      "34",
      "84",
      "86",
      "79",
      "75",
      "78",
      "85",
      "74",
      "73",
      "12",
      "86",
      "84",
      "61",
      "76"
    ]
  ];
  return buildCsvDocument([...CSV_TEMPLATE_HEADERS], sampleRows);
}

// src/lib/auctionRules.ts
var NEUTRAL_FRANCHISE_POOL = [
  { code: "HBL", name: "Harbour Blues", city: "Sydney", accentHex: "#1E40AF" },
  { code: "OBT", name: "Outback Thunder", city: "Adelaide", accentHex: "#D4AF37" },
  { code: "RKN", name: "Royal Knights", city: "Mumbai", accentHex: "#0B1B33" },
  { code: "EMS", name: "Emerald Strikers", city: "Melbourne", accentHex: "#16A34A" },
  { code: "GLN", name: "Golden Lions", city: "Johannesburg", accentHex: "#B45309" },
  { code: "CCAP", name: "Coastal Capitals", city: "Chennai", accentHex: "#2563EB" },
  { code: "HMR", name: "Highland Mariners", city: "Auckland", accentHex: "#0F766E" },
  { code: "CPN", name: "Crown Pioneers", city: "Manchester", accentHex: "#7C2D12" },
  { code: "DLR", name: "Deccan Lancers", city: "Hyderabad", accentHex: "#EA580C" },
  { code: "GRV", name: "Gujarat Titans XI", city: "Ahmedabad", accentHex: "#0E7490" },
  { code: "LGS", name: "Lucknow Guardians", city: "Lucknow", accentHex: "#0284C7" },
  { code: "RJR", name: "Rajputana Royals", city: "Jaipur", accentHex: "#BE185D" },
  { code: "PJK", name: "Punjab Warriors", city: "Chandigarh", accentHex: "#DC2626" },
  { code: "BGC", name: "Bengal Challengers", city: "Kolkata", accentHex: "#6D28D9" },
  { code: "DCR", name: "Capital Daredevils", city: "Delhi", accentHex: "#1D4ED8" },
  { code: "SGB", name: "Southern Blazers", city: "Bengaluru", accentHex: "#991B1B" }
];
var DEFAULT_BID_INCREMENT_TIERS = [
  { upToAmount: 5e5, increment: 5e4 },
  { upToAmount: 15e5, increment: 1e5 },
  { upToAmount: 3e6, increment: 2e5 },
  { upToAmount: null, increment: 25e4 }
];
var INR_BID_INCREMENT_TIERS = [
  { upToAmount: 1e7, increment: 1e6 },
  { upToAmount: 2e7, increment: 2e6 },
  { upToAmount: 5e7, increment: 25e5 },
  { upToAmount: null, increment: 5e6 }
];
var SUPPORTED_AUCTION_CURRENCIES = [
  { code: "INR", symbol: "\u20B9", label: "INR (\u20B9 \xB7 Crores/Lakhs)", defaultPurse: 12e8, minReserve: 3e6 },
  { code: "USD", symbol: "$", label: "USD ($ \xB7 US Dollar)", defaultPurse: 12e6, minReserve: 2e5 },
  { code: "AUD", symbol: "A$", label: "AUD (A$ \xB7 Australian Dollar)", defaultPurse: 45e5, minReserve: 15e4 },
  { code: "GBP", symbol: "\xA3", label: "GBP (\xA3 \xB7 British Pound)", defaultPurse: 42e5, minReserve: 15e4 },
  { code: "EUR", symbol: "\u20AC", label: "EUR (\u20AC \xB7 Euro)", defaultPurse: 6e6, minReserve: 15e4 },
  { code: "AED", symbol: "AED ", label: "AED (UAE Dirham)", defaultPurse: 75e5, minReserve: 175e3 },
  { code: "ZAR", symbol: "R", label: "ZAR (R \xB7 South African Rand)", defaultPurse: 52e5, minReserve: 15e4 },
  { code: "PKR", symbol: "Rs ", label: "PKR (Rs \xB7 Pakistani Rupee)", defaultPurse: 45e5, minReserve: 15e4 }
];
function isSupportedAuctionCurrency(code) {
  return typeof code === "string" && SUPPORTED_AUCTION_CURRENCIES.some((c) => c.code === code.trim().toUpperCase());
}
function normalizeAuctionCurrency(code, fallback = "USD") {
  if (!code) return fallback;
  const upper = code.trim().toUpperCase();
  return isSupportedAuctionCurrency(upper) ? upper : fallback;
}
function getCurrencyMeta(currency) {
  const code = normalizeAuctionCurrency(currency);
  return SUPPORTED_AUCTION_CURRENCIES.find((c) => c.code === code) ?? SUPPORTED_AUCTION_CURRENCIES[1];
}
function getDefaultBidIncrementTiers(currency) {
  return normalizeAuctionCurrency(currency) === "INR" ? INR_BID_INCREMENT_TIERS : DEFAULT_BID_INCREMENT_TIERS;
}
function scaleBasePriceForCurrency(rawBaseAmount, sourceCurrency, targetCurrency) {
  const target = normalizeAuctionCurrency(targetCurrency);
  const source = (sourceCurrency || "USD").trim().toUpperCase();
  if (target === "INR" && source !== "INR") {
    return Math.max(2e6, Math.round(rawBaseAmount * 10));
  }
  if (target !== "INR" && source === "INR") {
    return Math.max(1e5, Math.round(rawBaseAmount / 10));
  }
  return Math.max(target === "INR" ? 2e6 : 1e5, Math.round(rawBaseAmount));
}
var PACING_PRESET_TEMPLATES = {
  Quick: {
    preset: "Quick",
    legacySpeed: "Fast",
    label: "Quick Auction (1m / lot)",
    description: "Brisk tactical tempo for sprint challenges and quick sessions with deliberate multi-second AI pauses.",
    targetLotSeconds: 60,
    stageDurations: {
      introductionSeconds: 4,
      ownerEvaluationSeconds: 6,
      openingBiddingSeconds: 10,
      competitiveBiddingSeconds: 30,
      finalCallStageSeconds: 10
    },
    bidResponseSeconds: 14,
    finalCallResponseSeconds: 5,
    antiSnipingSeconds: 4,
    allowEarlyConclusion: true,
    acceleratedFactor: 0.7,
    aiDelayScale: 0.35
  },
  Standard: {
    preset: "Standard",
    legacySpeed: "Normal",
    label: "Standard Auction (5m / lot)",
    description: "Balanced franchise pacing with generous evaluation windows and measured AI counter-bidding.",
    targetLotSeconds: 300,
    stageDurations: {
      introductionSeconds: 20,
      ownerEvaluationSeconds: 40,
      openingBiddingSeconds: 45,
      competitiveBiddingSeconds: 135,
      finalCallStageSeconds: 60
    },
    bidResponseSeconds: 30,
    finalCallResponseSeconds: 10,
    antiSnipingSeconds: 8,
    allowEarlyConclusion: true,
    acceleratedFactor: 0.6,
    aiDelayScale: 0.85
  },
  Extended: {
    preset: "Extended",
    legacySpeed: "Tactical",
    label: "Extended Pro Auction (15m / lot)",
    description: "Authentic franchise table pacing: 15-minute player lot horizon, 45-second bid response window, and full AI deliberation.",
    targetLotSeconds: 900,
    stageDurations: {
      introductionSeconds: 60,
      ownerEvaluationSeconds: 120,
      openingBiddingSeconds: 120,
      competitiveBiddingSeconds: 420,
      finalCallStageSeconds: 180
    },
    bidResponseSeconds: 45,
    finalCallResponseSeconds: 15,
    antiSnipingSeconds: 10,
    allowEarlyConclusion: true,
    acceleratedFactor: 0.6,
    aiDelayScale: 1
  },
  Custom: {
    preset: "Custom",
    legacySpeed: "Tactical",
    label: "Custom Pacing",
    description: "Configurable 10\u201320 minute lot duration, custom stage timing, and custom bid response windows.",
    targetLotSeconds: 720,
    stageDurations: {
      introductionSeconds: 45,
      ownerEvaluationSeconds: 90,
      openingBiddingSeconds: 95,
      competitiveBiddingSeconds: 340,
      finalCallStageSeconds: 150
    },
    bidResponseSeconds: 40,
    finalCallResponseSeconds: 15,
    antiSnipingSeconds: 10,
    allowEarlyConclusion: true,
    acceleratedFactor: 0.6,
    aiDelayScale: 1
  }
};
function speedToPacingPreset(speed) {
  if (!speed) return "Extended";
  if (speed === "Quick" || speed === "Fast") return "Quick";
  if (speed === "Standard" || speed === "Normal") return "Standard";
  if (speed === "Custom") return "Custom";
  return "Extended";
}
function pacingPresetToLegacySpeed(preset) {
  return PACING_PRESET_TEMPLATES[preset]?.legacySpeed ?? "Tactical";
}
var SPEED_TIMER_PRESETS = {
  Fast: { bidTimerSeconds: 14, finalCallSeconds: 5, antiSnipingSeconds: 4, aiThinkMs: 4200 },
  Normal: { bidTimerSeconds: 30, finalCallSeconds: 10, antiSnipingSeconds: 8, aiThinkMs: 9e3 },
  Tactical: { bidTimerSeconds: 45, finalCallSeconds: 15, antiSnipingSeconds: 10, aiThinkMs: 12e3 }
};
var LEAGUE_AUCTION_PRESETS = {
  IPL: {
    leagueCode: "IPL",
    leagueName: "Indian Premier League",
    currency: "INR",
    defaultPurse: 12e8,
    minReservePerSlot: 3e6,
    defaultOverseasCap: 8,
    defaultFranchiseCount: 10
  },
  WPL: {
    leagueCode: "WPL",
    leagueName: "Women's Premier League",
    currency: "USD",
    defaultPurse: 6e6,
    minReservePerSlot: 15e4,
    defaultOverseasCap: 6,
    defaultFranchiseCount: 5
  },
  PSL: {
    leagueCode: "PSL",
    leagueName: "Pakistan Super League",
    currency: "USD",
    defaultPurse: 45e5,
    minReservePerSlot: 15e4,
    defaultOverseasCap: 6,
    defaultFranchiseCount: 6
  },
  BBL: {
    leagueCode: "BBL",
    leagueName: "Big Bash League",
    currency: "AUD",
    defaultPurse: 45e5,
    minReservePerSlot: 15e4,
    defaultOverseasCap: 3,
    defaultFranchiseCount: 8
  },
  SA20: {
    leagueCode: "SA20",
    leagueName: "SA20 Championship",
    currency: "USD",
    defaultPurse: 52e5,
    minReservePerSlot: 15e4,
    defaultOverseasCap: 7,
    defaultFranchiseCount: 6
  },
  CPL: {
    leagueCode: "CPL",
    leagueName: "Caribbean Premier League",
    currency: "USD",
    defaultPurse: 38e5,
    minReservePerSlot: 12e4,
    defaultOverseasCap: 5,
    defaultFranchiseCount: 6
  },
  ILT20: {
    leagueCode: "ILT20",
    leagueName: "International League T20",
    currency: "USD",
    defaultPurse: 75e5,
    minReservePerSlot: 175e3,
    defaultOverseasCap: 9,
    defaultFranchiseCount: 6
  },
  THE_HUNDRED: {
    leagueCode: "THE_HUNDRED",
    leagueName: "The Hundred",
    currency: "GBP",
    defaultPurse: 42e5,
    minReservePerSlot: 15e4,
    defaultOverseasCap: 3,
    defaultFranchiseCount: 8
  },
  BPL: {
    leagueCode: "BPL",
    leagueName: "Bangladesh Premier League",
    currency: "USD",
    defaultPurse: 36e5,
    minReservePerSlot: 12e4,
    defaultOverseasCap: 4,
    defaultFranchiseCount: 7
  },
  LPL: {
    leagueCode: "LPL",
    leagueName: "Lanka Premier League",
    currency: "USD",
    defaultPurse: 34e5,
    minReservePerSlot: 12e4,
    defaultOverseasCap: 6,
    defaultFranchiseCount: 5
  },
  MLC: {
    leagueCode: "MLC",
    leagueName: "Major League Cricket",
    currency: "USD",
    defaultPurse: 5e6,
    minReservePerSlot: 15e4,
    defaultOverseasCap: 6,
    defaultFranchiseCount: 6
  },
  AUS: {
    leagueCode: "AUS",
    leagueName: "Southern Bash Championship",
    currency: "AUD",
    defaultPurse: 45e5,
    minReservePerSlot: 15e4,
    defaultOverseasCap: 3,
    defaultFranchiseCount: 4
  },
  IND: {
    leagueCode: "IND",
    leagueName: "Premier Heritage League",
    currency: "USD",
    defaultPurse: 65e5,
    minReservePerSlot: 2e5,
    defaultOverseasCap: 4,
    defaultFranchiseCount: 6
  },
  PAK: {
    leagueCode: "PAK",
    leagueName: "Crescent Super League",
    currency: "USD",
    defaultPurse: 4e6,
    minReservePerSlot: 15e4,
    defaultOverseasCap: 3,
    defaultFranchiseCount: 4
  },
  ZAF: {
    leagueCode: "ZAF",
    leagueName: "Cape Diamond Twenty",
    currency: "USD",
    defaultPurse: 48e5,
    minReservePerSlot: 15e4,
    defaultOverseasCap: 4,
    defaultFranchiseCount: 4
  },
  WI: {
    leagueCode: "WI",
    leagueName: "Caribbean Isles Trophy",
    currency: "USD",
    defaultPurse: 36e5,
    minReservePerSlot: 12e4,
    defaultOverseasCap: 3,
    defaultFranchiseCount: 4
  },
  ENG: {
    leagueCode: "ENG",
    leagueName: "Albion 100-Ball Series",
    currency: "GBP",
    defaultPurse: 42e5,
    minReservePerSlot: 15e4,
    defaultOverseasCap: 3,
    defaultFranchiseCount: 4
  }
};
function buildAuctionRules(params) {
  const preset = LEAGUE_AUCTION_PRESETS[params.leagueCode] ?? LEAGUE_AUCTION_PRESETS.AUS;
  const resolvedPacingPreset = params.pacingPreset ?? speedToPacingPreset(params.speedPreset);
  const pacingTemplate = PACING_PRESET_TEMPLATES[resolvedPacingPreset] ?? PACING_PRESET_TEMPLATES.Extended;
  const speed = SPEED_TIMER_PRESETS[params.speedPreset] ?? SPEED_TIMER_PRESETS.Tactical;
  const targetLotSeconds = Math.max(
    45,
    Math.min(1800, Math.round(params.customPacing?.targetLotSeconds ?? pacingTemplate.targetLotSeconds))
  );
  const bidResponseSeconds = Math.max(
    8,
    Math.min(120, Math.round(params.customPacing?.bidResponseSeconds ?? params.customBidTimerSeconds ?? pacingTemplate.bidResponseSeconds))
  );
  const finalCallResponseSeconds = Math.max(
    4,
    Math.min(45, Math.round(params.customPacing?.finalCallResponseSeconds ?? pacingTemplate.finalCallResponseSeconds))
  );
  const antiSnipingSeconds = Math.max(
    3,
    Math.min(30, Math.round(params.customPacing?.antiSnipingSeconds ?? pacingTemplate.antiSnipingSeconds))
  );
  const baseTotal = Math.max(1, pacingTemplate.targetLotSeconds);
  const ratio = targetLotSeconds / baseTotal;
  const stageDurations = {
    introductionSeconds: Math.max(
      3,
      Math.round(params.customPacing?.stageDurations?.introductionSeconds ?? pacingTemplate.stageDurations.introductionSeconds * ratio)
    ),
    ownerEvaluationSeconds: Math.max(
      4,
      Math.round(params.customPacing?.stageDurations?.ownerEvaluationSeconds ?? pacingTemplate.stageDurations.ownerEvaluationSeconds * ratio)
    ),
    openingBiddingSeconds: Math.max(
      6,
      Math.round(params.customPacing?.stageDurations?.openingBiddingSeconds ?? pacingTemplate.stageDurations.openingBiddingSeconds * ratio)
    ),
    competitiveBiddingSeconds: Math.max(
      12,
      Math.round(
        params.customPacing?.stageDurations?.competitiveBiddingSeconds ?? pacingTemplate.stageDurations.competitiveBiddingSeconds * ratio
      )
    ),
    finalCallStageSeconds: Math.max(
      6,
      Math.round(params.customPacing?.stageDurations?.finalCallStageSeconds ?? pacingTemplate.stageDurations.finalCallStageSeconds * ratio)
    )
  };
  const formatDefaults = params.auctionFormat === "mega" ? { minSquad: 3, maxSquad: 8, purseFactor: 1.25, franchises: Math.min(20, Math.max(4, preset.defaultFranchiseCount)) } : params.auctionFormat === "mini" ? { minSquad: 2, maxSquad: 5, purseFactor: 0.85, franchises: Math.min(20, Math.max(4, preset.defaultFranchiseCount >= 10 ? preset.defaultFranchiseCount : 4)) } : { minSquad: 2, maxSquad: 6, purseFactor: 1, franchises: preset.defaultFranchiseCount };
  const resolvedCurrency = params.customCurrency ? normalizeAuctionCurrency(params.customCurrency, normalizeAuctionCurrency(preset.currency)) : normalizeAuctionCurrency(preset.currency);
  const currencyMeta = getCurrencyMeta(resolvedCurrency);
  const basePurseForCurrency = resolvedCurrency === preset.currency ? preset.defaultPurse : resolvedCurrency === "INR" ? Math.max(currencyMeta.defaultPurse, Math.round(preset.defaultPurse * 100)) : preset.currency === "INR" ? Math.max(currencyMeta.defaultPurse, Math.round(preset.defaultPurse / 100)) : preset.defaultPurse;
  const minReserveForCurrency = resolvedCurrency === preset.currency ? preset.minReservePerSlot : currencyMeta.minReserve;
  const startingPurse = Math.max(
    5e5,
    Math.min(
      5e10,
      Math.round(params.customPurse ?? basePurseForCurrency * formatDefaults.purseFactor)
    )
  );
  const minSquadSize = Math.max(1, Math.min(18, params.customMinSquad ?? formatDefaults.minSquad));
  const maxSquadSize = Math.max(minSquadSize, Math.min(25, params.customMaxSquad ?? formatDefaults.maxSquad));
  return {
    id: params.id ?? `rules-${params.leagueCode.toLowerCase()}-${params.auctionFormat}`,
    name: params.name,
    auctionFormat: params.auctionFormat,
    leagueCode: preset.leagueCode,
    leagueName: preset.leagueName,
    seasonLabel: params.seasonLabel || "Season I",
    currency: resolvedCurrency,
    startingPurse,
    minReservePerEmptySlot: minReserveForCurrency,
    minSquadSize,
    maxSquadSize,
    maxOverseas: Math.max(1, Math.min(maxSquadSize, params.customMaxOverseas ?? preset.defaultOverseasCap)),
    franchiseCount: Math.max(2, Math.min(20, params.customFranchiseCount ?? formatDefaults.franchises)),
    bidTimerSeconds: bidResponseSeconds || speed.bidTimerSeconds,
    antiSnipingSeconds,
    allowUnsoldReentry: params.allowUnsoldReentry ?? true,
    allowAcceleratedRound: params.allowAcceleratedRound ?? true,
    minRoleRequirements: params.minRoleRequirements ?? {},
    bidIncrementTiers: getDefaultBidIncrementTiers(resolvedCurrency),
    pacingPreset: resolvedPacingPreset,
    pacingConfig: {
      targetLotSeconds,
      stageDurations,
      bidResponseSeconds,
      finalCallResponseSeconds,
      antiSnipingSeconds,
      allowEarlyConclusion: params.customPacing?.allowEarlyConclusion ?? pacingTemplate.allowEarlyConclusion,
      acceleratedFactor: pacingTemplate.acceleratedFactor,
      aiDelayScale: pacingTemplate.aiDelayScale
    }
  };
}
function getIncrementForBid(currentBid, tiers) {
  for (const tier of tiers) {
    if (tier.upToAmount === null || currentBid < tier.upToAmount) {
      return tier.increment;
    }
  }
  return 25e4;
}
function getNextValidBidAmount(lot, tiers) {
  if (!lot.highestFranchiseId || lot.currentBid <= 0) {
    return lot.basePrice;
  }
  return lot.currentBid + getIncrementForBid(lot.currentBid, tiers);
}
function computeMaxAllowedBid(franchise, player, rules) {
  if (franchise.squadCount >= rules.maxSquadSize) {
    return {
      maxBid: 0,
      blockedReason: `Squad is already at maximum capacity (${rules.maxSquadSize} players).`
    };
  }
  if (player.market.overseasClassification === "Overseas" && franchise.overseasCount >= rules.maxOverseas) {
    return {
      maxBid: 0,
      blockedReason: `Overseas quota reached (${franchise.overseasCount}/${rules.maxOverseas}).`
    };
  }
  if (franchise.acquiredPlayerIds.includes(player.id)) {
    return {
      maxBid: 0,
      blockedReason: "Player is already assigned to this franchise."
    };
  }
  const remainingSlotsAfterThis = Math.max(0, rules.minSquadSize - (franchise.squadCount + 1));
  const mandatoryReserve = remainingSlotsAfterThis * rules.minReservePerEmptySlot;
  const maxBid = Math.max(0, franchise.remainingPurse - mandatoryReserve);
  return { maxBid, blockedReason: null };
}
function evaluateBidValidation(params) {
  const { franchise, lot, bidAmount, rules, nowMs, deadlineMs } = params;
  if (lot.status !== "active" && lot.status !== "final_call") {
    return { ok: false, reason: "This player lot is no longer accepting bids." };
  }
  if (deadlineMs !== null && nowMs > deadlineMs) {
    return { ok: false, reason: "Bidding timer has expired for this lot." };
  }
  if (lot.highestFranchiseId === franchise.id) {
    return { ok: false, reason: "Your franchise already holds the highest bid." };
  }
  if (lot.passedFranchiseIds.includes(franchise.id)) {
    return { ok: false, reason: "Your franchise has withdrawn from this lot." };
  }
  const eligibility = computeMaxAllowedBid(franchise, lot.player, rules);
  if (eligibility.blockedReason) {
    return { ok: false, reason: eligibility.blockedReason };
  }
  const minNextBid = getNextValidBidAmount(lot, rules.bidIncrementTiers);
  if (bidAmount < minNextBid) {
    return {
      ok: false,
      reason: `Bid must be at least ${formatAuctionMoney(minNextBid, rules.currency)}.`
    };
  }
  if (bidAmount > franchise.remainingPurse) {
    return {
      ok: false,
      reason: `Insufficient purse (${formatAuctionMoney(franchise.remainingPurse, rules.currency)} remaining).`
    };
  }
  if (bidAmount > eligibility.maxBid) {
    return {
      ok: false,
      reason: `Bid exceeds safe purse ceiling (${formatAuctionMoney(eligibility.maxBid, rules.currency)} max while reserving minimum squad slots).`
    };
  }
  return { ok: true };
}
function formatAuctionMoney(amount, currency = "USD") {
  const code = (currency || "USD").trim().toUpperCase();
  const meta = getCurrencyMeta(code);
  const symbol = meta.symbol;
  if (code === "INR") {
    if (amount >= 1e7) {
      const cr = amount / 1e7;
      return `${symbol}${cr.toFixed(2).replace(/\.00$/, "")} Cr`;
    }
    if (amount >= 1e5) {
      const lk = amount / 1e5;
      return `${symbol}${amount % 1e5 === 0 ? lk.toFixed(0) : lk.toFixed(1)} L`;
    }
    return `${symbol}${Math.round(amount).toLocaleString("en-IN")}`;
  }
  if (amount >= 1e6) {
    return `${symbol}${(amount / 1e6).toFixed(2)}M`;
  }
  if (amount >= 1e3) {
    return `${symbol}${Math.round(amount / 1e3)}K`;
  }
  return `${symbol}${Math.round(amount).toLocaleString()}`;
}
function evaluateChallengeObjectives(challenge, franchise, purchasedPlayers) {
  const results = challenge.objectives.map((obj) => {
    let actualValue = 0;
    let passed = false;
    switch (obj.type) {
      case "min_squad_size": {
        actualValue = franchise.squadCount;
        passed = actualValue >= obj.targetValue;
        break;
      }
      case "max_spend_pct": {
        const pct = Math.round(franchise.totalSpent / Math.max(1, franchise.initialPurse) * 100);
        actualValue = pct;
        passed = franchise.squadCount >= challenge.minSquadSize && pct <= obj.targetValue;
        break;
      }
      case "min_remaining_purse": {
        actualValue = franchise.remainingPurse;
        passed = franchise.remainingPurse >= obj.targetValue;
        break;
      }
      case "min_domestic_players": {
        actualValue = purchasedPlayers.filter((p) => p.market.overseasClassification === "Domestic").length;
        passed = actualValue >= obj.targetValue;
        break;
      }
      case "min_role_count": {
        const role = obj.roleFilter;
        actualValue = role ? purchasedPlayers.filter((p) => p.primaryRole === role).length : 0;
        passed = actualValue >= obj.targetValue;
        break;
      }
      case "min_tier_count": {
        const tier = obj.tierFilter;
        actualValue = tier ? purchasedPlayers.filter((p) => p.market.playerTier === tier).length : 0;
        passed = actualValue >= obj.targetValue;
        break;
      }
      case "elite_under_budget_pct": {
        const cap = Math.round(challenge.startingPurse * obj.targetValue / 100);
        const eliteUnderCap = purchasedPlayers.filter((p, idx) => {
          if (p.market.playerTier !== "Elite" && p.market.playerTier !== "Rare") return false;
          const purchase = franchise.recentPurchases.find((rp) => rp.playerId === p.id);
          return purchase ? purchase.price <= cap : idx >= 0;
        }).length;
        actualValue = eliteUnderCap;
        passed = eliteUnderCap >= 1;
        break;
      }
      case "min_avg_ovr": {
        if (purchasedPlayers.length === 0) {
          actualValue = 0;
          passed = false;
        } else {
          const sum = purchasedPlayers.reduce((acc, p) => acc + p.ratings.overallRating, 0);
          actualValue = Math.round(sum / purchasedPlayers.length);
          passed = actualValue >= obj.targetValue;
        }
        break;
      }
    }
    return {
      objectiveId: obj.id,
      label: obj.label,
      passed,
      actualValue,
      targetValue: obj.targetValue
    };
  });
  return {
    passedAll: results.length > 0 && results.every((r) => r.passed),
    results
  };
}

// server/supabaseClient.ts
var PROJECT_REF_RE = /^[a-z0-9-]+$/i;
function resolveSupabaseUrl() {
  const candidates = [
    process.env.NEXT_PUBLIC_OG_SUPABASE_URL,
    process.env.OG_SUPABASE_URL,
    process.env.SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.VITE_SUPABASE_URL
  ];
  for (const raw of candidates) {
    const trimmed = raw?.trim();
    if (trimmed && /^https?:\/\//i.test(trimmed)) {
      return trimmed.replace(/\/+$/, "");
    }
  }
  const projectRef = process.env.OG_SUPABASE_PROJECT_REF?.trim();
  if (projectRef && PROJECT_REF_RE.test(projectRef)) {
    return `https://${projectRef}.supabase.co`;
  }
  return null;
}
function resolveSupabaseServiceKey() {
  const candidates = [
    process.env.OG_SUPABASE_SERVICE_ROLE_KEY,
    process.env.OG_SUPABASE_SECRET_KEY,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    process.env.SUPABASE_SECRET_KEY
  ];
  for (const raw of candidates) {
    const trimmed = raw?.trim();
    if (trimmed) return trimmed;
  }
  return null;
}
function resolveSupabaseJwtSecret() {
  const candidates = [
    process.env.OG_SUPABASE_JWT_SECRET,
    process.env.SUPABASE_JWT_SECRET
  ];
  for (const raw of candidates) {
    const trimmed = raw?.trim();
    if (trimmed) return trimmed;
  }
  return null;
}
function getSupabaseConfig() {
  const url = resolveSupabaseUrl();
  const serviceRoleKey = resolveSupabaseServiceKey();
  if (!url || !serviceRoleKey) return null;
  return { url, serviceRoleKey };
}
function isSupabaseConfigured() {
  return getSupabaseConfig() !== null;
}
async function supabaseRest(pathAndQuery, options) {
  const cfg = getSupabaseConfig();
  if (!cfg) {
    throw new Error("SUPABASE_NOT_CONFIGURED");
  }
  const endpoint = `${cfg.url}/rest/v1/${pathAndQuery.replace(/^\/+/, "")}`;
  const headers = {
    apikey: cfg.serviceRoleKey,
    Authorization: `Bearer ${cfg.serviceRoleKey}`,
    Accept: "application/json",
    ...options?.body !== void 0 ? { "Content-Type": "application/json" } : {},
    ...options?.prefer ? { Prefer: options.prefer } : {},
    ...options?.headers ?? {}
  };
  const res = await fetch(endpoint, {
    method: options?.method ?? "GET",
    headers,
    body: options?.body !== void 0 ? JSON.stringify(options.body) : void 0
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Supabase REST ${res.status} on ${pathAndQuery}: ${errText || res.statusText}`);
  }
  if (res.status === 204) {
    return void 0;
  }
  const text = await res.text();
  if (!text) {
    return void 0;
  }
  return JSON.parse(text);
}
async function supabaseFetchAll(table, select = "*", pageSize = 1e3) {
  const results = [];
  let offset = 0;
  while (true) {
    const end = offset + pageSize - 1;
    const batch = await supabaseRest(
      `${encodeURIComponent(table)}?select=${encodeURIComponent(select)}`,
      {
        method: "GET",
        headers: {
          Range: `${offset}-${end}`,
          "Range-Unit": "items"
        }
      }
    );
    if (!Array.isArray(batch) || batch.length === 0) break;
    results.push(...batch);
    if (batch.length < pageSize) break;
    offset += pageSize;
  }
  return results;
}
async function supabaseUpsertBatched(table, rows, onConflict, batchSize = 100) {
  if (rows.length === 0) return;
  for (let i = 0; i < rows.length; i += batchSize) {
    const chunk = rows.slice(i, i + batchSize);
    await supabaseRest(
      `${encodeURIComponent(table)}?on_conflict=${encodeURIComponent(onConflict)}`,
      {
        method: "POST",
        prefer: "resolution=merge-duplicates,return=minimal",
        body: chunk
      }
    );
  }
}
async function supabaseDeleteById(table, idColumn, id) {
  await supabaseRest(
    `${encodeURIComponent(table)}?${encodeURIComponent(idColumn)}=eq.${encodeURIComponent(id)}`,
    {
      method: "DELETE",
      prefer: "return=minimal"
    }
  );
}

// server/playerStore.ts
var UPLOAD_ROOT = process.env.VERCEL ? path.join("/tmp", "uploads", "player-photos") : path.resolve("uploads", "player-photos");
var LOCAL_STORE_FILE = process.env.VERCEL ? path.join("/tmp", "caa-player-store.json") : path.resolve("data", "player-store.json");
var PlayerDatabaseStore = class {
  constructor() {
    this.players = /* @__PURE__ */ new Map();
    this.batches = /* @__PURE__ */ new Map();
    this.draftEntries = /* @__PURE__ */ new Map();
    this.revisions = [];
    this.importJobs = [];
    this.sequenceCounter = 1e3;
    this.ratingConfig = {
      versionTag: "v1.0",
      roleWeights: JSON.parse(JSON.stringify(DEFAULT_ROLE_WEIGHTS)),
      updatedByEmail: null,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.lastHydratedAt = 0;
    this.hydrationPromise = null;
    this.lastSupabaseError = null;
    this.hasLoadedSupabaseRows = false;
    if (!this.tryLoadFromLocalFile()) {
      this.seedDemoStarterRoster();
    }
  }
  getLastPersistenceError() {
    return this.lastSupabaseError;
  }
  recalcSequenceCounter() {
    let maxSeq = 1e3;
    for (const p of this.players.values()) {
      const m = /^CAA-(\d+)$/.exec(p.playerCode || "");
      if (m) {
        const n = Number(m[1]);
        if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
      }
    }
    this.sequenceCounter = Math.max(this.sequenceCounter, maxSeq);
  }
  tryLoadFromLocalFile() {
    if (isSupabaseConfigured()) return false;
    try {
      if (!fs.existsSync(LOCAL_STORE_FILE)) return false;
      const raw = fs.readFileSync(LOCAL_STORE_FILE, "utf8");
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed.players) || parsed.players.length === 0) return false;
      this.players.clear();
      for (const p of parsed.players) {
        if (p && p.id) this.players.set(p.id, p);
      }
      if (Array.isArray(parsed.importJobs)) {
        this.importJobs = parsed.importJobs;
      }
      if (typeof parsed.sequenceCounter === "number" && parsed.sequenceCounter > this.sequenceCounter) {
        this.sequenceCounter = parsed.sequenceCounter;
      }
      this.recalcSequenceCounter();
      return true;
    } catch {
      return false;
    }
  }
  saveToLocalFile() {
    try {
      const dir = path.dirname(LOCAL_STORE_FILE);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const tmpPath = `${LOCAL_STORE_FILE}.tmp`;
      const payload = JSON.stringify({
        players: Array.from(this.players.values()),
        importJobs: this.importJobs.slice(0, 50),
        sequenceCounter: this.sequenceCounter,
        savedAt: (/* @__PURE__ */ new Date()).toISOString()
      });
      fs.writeFileSync(tmpPath, payload, "utf8");
      fs.renameSync(tmpPath, LOCAL_STORE_FILE);
      return true;
    } catch {
      return false;
    }
  }
  toSupabasePlayerRow(p) {
    return {
      id: p.id,
      player_code: p.playerCode,
      full_name: p.fullName,
      display_name: p.displayName,
      photo_url: p.photoUrl ?? null,
      date_of_birth: p.dateOfBirth,
      nationality: p.nationality,
      country_of_origin: p.countryOfOrigin,
      primary_role: p.primaryRole,
      secondary_role: p.secondaryRole ?? null,
      batting_hand: p.battingHand,
      bowling_arm: p.bowlingArm,
      bowling_style: p.bowlingStyle || "None",
      description: p.description ?? "",
      biography: p.biography ?? "",
      is_active: Boolean(p.isActive),
      publication_status: p.publicationStatus,
      is_demo_sample: Boolean(p.isDemoSample),
      admin_notes: p.adminNotes ?? "",
      rating_version: p.ratings.ratingVersion || "v1.0",
      overall_rating: p.ratings.overallRating,
      batting_rating: p.ratings.battingRating,
      bowling_rating: p.ratings.bowlingRating,
      fielding_rating: p.ratings.fieldingRating,
      fitness_rating: p.ratings.fitnessRating,
      published_at: p.publishedAt ?? null,
      created_at: p.createdAt,
      updated_at: p.updatedAt
    };
  }
  toSupabaseAttributesRow(p) {
    const a = p.attributes;
    return {
      player_id: p.id,
      batting_skill: a.battingSkill,
      power_hitting: a.powerHitting,
      batting_consistency: a.battingConsistency,
      timing: a.timing,
      against_pace: a.againstPace,
      against_spin: a.againstSpin,
      finishing_ability: a.finishingAbility,
      running_between_wickets: a.runningBetweenWickets,
      bowling_skill: a.bowlingSkill,
      pace_or_spin_quality: a.paceOrSpinQuality,
      bowling_accuracy: a.bowlingAccuracy,
      swing: a.swing,
      seam: a.seam,
      variations: a.variations,
      yorker_ability: a.yorkerAbility,
      death_bowling: a.deathBowling,
      powerplay_bowling: a.powerplayBowling,
      economy_control: a.economyControl,
      wicket_taking_ability: a.wicketTakingAbility,
      fielding_skill: a.fieldingSkill,
      catching: a.catching,
      ground_fielding: a.groundFielding,
      throwing_accuracy: a.throwingAccuracy,
      wicketkeeping_skill: a.wicketkeepingSkill,
      fitness: a.fitness,
      stamina: a.stamina,
      experience: a.experience,
      pressure_handling: a.pressureHandling,
      leadership: a.leadership
    };
  }
  toSupabaseMarketRow(p) {
    const m = p.market;
    return {
      player_id: p.id,
      base_price_amount: m.basePriceAmount,
      base_price_currency: (m.basePriceCurrency || "USD").toUpperCase(),
      estimated_market_value: m.estimatedMarketValue,
      reserve_price: m.reservePrice ?? null,
      expected_auction_demand: m.expectedAuctionDemand,
      player_tier: m.playerTier,
      auction_available: Boolean(p.publicationStatus === "published" && m.auctionAvailable),
      preferred_formats: Array.isArray(m.preferredFormats) && m.preferredFormats.length > 0 ? m.preferredFormats : ["T20"],
      overseas_classification: m.overseasClassification,
      contract_eligibility_note: m.contractEligibilityNote ?? ""
    };
  }
  toSupabaseFormRow(p) {
    const f = p.form;
    return {
      player_id: p.id,
      current_form: f.currentForm,
      recent_performance: f.recentPerformance,
      potential: f.potential,
      injury_risk: f.injuryRisk,
      fitness_condition: f.fitnessCondition,
      age_category: f.ageCategory,
      experience_level: f.experienceLevel,
      development_trajectory: f.developmentTrajectory,
      career_matches: f.careerMatches,
      career_runs: f.careerRuns,
      career_wickets: f.careerWickets,
      career_strike_rate: f.careerStrikeRate,
      career_economy: f.careerEconomy
    };
  }
  async ensureHydrated(force = false) {
    if (!isSupabaseConfigured()) return;
    const ttlMs = 3e4;
    if (!force && this.lastHydratedAt > 0 && Date.now() - this.lastHydratedAt < ttlMs) {
      return;
    }
    if (this.hydrationPromise) {
      return this.hydrationPromise;
    }
    this.hydrationPromise = (async () => {
      try {
        const [playerRows, attrRows, marketRows, formRows, jobRows] = await Promise.all([
          supabaseFetchAll("players", "*"),
          supabaseFetchAll("player_attributes", "*"),
          supabaseFetchAll("player_market_profiles", "*"),
          supabaseFetchAll("player_form_profiles", "*"),
          supabaseFetchAll("player_import_jobs", "*").catch(() => [])
        ]);
        this.lastSupabaseError = null;
        this.lastHydratedAt = Date.now();
        if (playerRows.length > 0 || this.hasLoadedSupabaseRows) {
          this.hasLoadedSupabaseRows = playerRows.length > 0 || this.hasLoadedSupabaseRows;
          const attrsById = new Map(attrRows.map((r) => [String(r.player_id), r]));
          const marketById = new Map(marketRows.map((r) => [String(r.player_id), r]));
          const formById = new Map(formRows.map((r) => [String(r.player_id), r]));
          this.players.clear();
          for (const row of playerRows) {
            const id = String(row.id);
            const a = attrsById.get(id) ?? {};
            const m = marketById.get(id) ?? {};
            const f = formById.get(id) ?? {};
            const dob = String(row.date_of_birth ?? "1998-01-01").slice(0, 10);
            const role = row.primary_role || "Batter";
            const attributes = normalizeAttributes(
              {
                battingSkill: Number(a.batting_skill),
                powerHitting: Number(a.power_hitting),
                battingConsistency: Number(a.batting_consistency),
                timing: Number(a.timing),
                againstPace: Number(a.against_pace),
                againstSpin: Number(a.against_spin),
                finishingAbility: Number(a.finishing_ability),
                runningBetweenWickets: Number(a.running_between_wickets),
                bowlingSkill: Number(a.bowling_skill),
                paceOrSpinQuality: Number(a.pace_or_spin_quality),
                bowlingAccuracy: Number(a.bowling_accuracy),
                swing: Number(a.swing),
                seam: Number(a.seam),
                variations: Number(a.variations),
                yorkerAbility: Number(a.yorker_ability),
                deathBowling: Number(a.death_bowling),
                powerplayBowling: Number(a.powerplay_bowling),
                economyControl: Number(a.economy_control),
                wicketTakingAbility: Number(a.wicket_taking_ability),
                fieldingSkill: Number(a.fielding_skill),
                catching: Number(a.catching),
                groundFielding: Number(a.ground_fielding),
                throwingAccuracy: Number(a.throwing_accuracy),
                wicketkeepingSkill: Number(a.wicketkeeping_skill),
                fitness: Number(a.fitness),
                stamina: Number(a.stamina),
                experience: Number(a.experience),
                pressureHandling: Number(a.pressure_handling),
                leadership: Number(a.leadership)
              },
              role
            );
            const age = calculateAge(dob);
            const computed = calculatePlayerRatings(role, attributes, this.ratingConfig);
            const record = {
              id,
              playerCode: String(row.player_code ?? `CAA-${id.slice(0, 4).toUpperCase()}`),
              fullName: String(row.full_name ?? ""),
              displayName: String(row.display_name ?? row.full_name ?? ""),
              photoUrl: row.photo_url ? String(row.photo_url) : null,
              dateOfBirth: dob,
              age,
              nationality: String(row.nationality ?? "India"),
              countryOfOrigin: String(row.country_of_origin ?? row.nationality ?? "India"),
              primaryRole: role,
              secondaryRole: row.secondary_role ? String(row.secondary_role) : null,
              battingHand: row.batting_hand || "Right-handed",
              bowlingArm: row.bowling_arm || "None",
              bowlingStyle: String(row.bowling_style ?? "None"),
              description: String(row.description ?? ""),
              biography: String(row.biography ?? ""),
              isActive: Boolean(row.is_active ?? true),
              publicationStatus: row.publication_status || "draft",
              isDemoSample: Boolean(row.is_demo_sample ?? false),
              adminNotes: String(row.admin_notes ?? ""),
              ratings: {
                overallRating: Number.isFinite(Number(row.overall_rating)) && Number(row.overall_rating) > 0 ? Number(row.overall_rating) : computed.overallRating,
                battingRating: Number.isFinite(Number(row.batting_rating)) ? Number(row.batting_rating) : computed.battingRating,
                bowlingRating: Number.isFinite(Number(row.bowling_rating)) ? Number(row.bowling_rating) : computed.bowlingRating,
                fieldingRating: Number.isFinite(Number(row.fielding_rating)) ? Number(row.fielding_rating) : computed.fieldingRating,
                fitnessRating: Number.isFinite(Number(row.fitness_rating)) ? Number(row.fitness_rating) : computed.fitnessRating,
                ratingVersion: String(row.rating_version ?? computed.ratingVersion),
                warnings: computed.warnings
              },
              attributes,
              market: {
                basePriceAmount: Number(m.base_price_amount ?? 2e5),
                basePriceCurrency: String(m.base_price_currency ?? "USD"),
                estimatedMarketValue: Number(m.estimated_market_value ?? m.base_price_amount ?? 4e5),
                reservePrice: m.reserve_price !== null && m.reserve_price !== void 0 ? Number(m.reserve_price) : null,
                expectedAuctionDemand: m.expected_auction_demand || "Moderate",
                playerTier: m.player_tier || "Standard",
                auctionAvailable: Boolean(m.auction_available ?? false),
                preferredFormats: Array.isArray(m.preferred_formats) ? m.preferred_formats : ["T20"],
                overseasClassification: m.overseas_classification || "Domestic",
                contractEligibilityNote: String(m.contract_eligibility_note ?? "")
              },
              form: {
                currentForm: Number(f.current_form ?? 60),
                recentPerformance: Number(f.recent_performance ?? 60),
                potential: Number(f.potential ?? 70),
                injuryRisk: f.injury_risk || "Low",
                fitnessCondition: f.fitness_condition || "Match Fit",
                ageCategory: String(f.age_category ?? computeAgeCategory(age)),
                experienceLevel: String(f.experience_level ?? "Franchise Regular"),
                developmentTrajectory: String(f.development_trajectory ?? "Steady"),
                careerMatches: Number(f.career_matches ?? 0),
                careerRuns: Number(f.career_runs ?? 0),
                careerWickets: Number(f.career_wickets ?? 0),
                careerStrikeRate: Number(f.career_strike_rate ?? 0),
                careerEconomy: Number(f.career_economy ?? 0)
              },
              eligibleLeagues: ["AUS", "IND", "IPL"],
              seasonOverrides: [],
              createdByEmail: null,
              updatedByEmail: null,
              publishedAt: row.published_at ? String(row.published_at) : null,
              createdAt: String(row.created_at ?? (/* @__PURE__ */ new Date()).toISOString()),
              updatedAt: String(row.updated_at ?? (/* @__PURE__ */ new Date()).toISOString())
            };
            this.players.set(id, record);
          }
          this.recalcSequenceCounter();
        }
        if (jobRows.length > 0) {
          this.importJobs = jobRows.map((j) => ({
            id: String(j.id),
            actorEmail: String(j.actor_email ?? "admin@local"),
            batchId: j.batch_id ? String(j.batch_id) : null,
            fileName: String(j.file_name ?? "import.csv"),
            totalRows: Number(j.total_rows ?? 0),
            createdCount: Number(j.created_count ?? 0),
            duplicateCount: Number(j.duplicate_count ?? 0),
            errorCount: Number(j.error_count ?? 0),
            createdAt: String(j.created_at ?? (/* @__PURE__ */ new Date()).toISOString())
          })).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        }
      } catch (err) {
        this.lastSupabaseError = err instanceof Error ? err.message : String(err);
        console.error("[playerStore] Supabase hydration failed:", this.lastSupabaseError);
      } finally {
        this.hydrationPromise = null;
      }
    })();
    return this.hydrationPromise;
  }
  async syncPlayersToSupabase(players, job) {
    if (!isSupabaseConfigured()) {
      const savedLocal = this.saveToLocalFile();
      return {
        mode: savedLocal ? "local-file" : "memory",
        saved: savedLocal,
        count: players.length,
        error: "Supabase environment variables (NEXT_PUBLIC_OG_SUPABASE_URL / OG_SUPABASE_SERVICE_ROLE_KEY or OG_SUPABASE_SECRET_KEY) are not configured on this server."
      };
    }
    try {
      if (players.length > 0) {
        await supabaseUpsertBatched(
          "players",
          players.map((p) => this.toSupabasePlayerRow(p)),
          "id",
          100
        );
        await Promise.all([
          supabaseUpsertBatched(
            "player_attributes",
            players.map((p) => this.toSupabaseAttributesRow(p)),
            "player_id",
            100
          ),
          supabaseUpsertBatched(
            "player_market_profiles",
            players.map((p) => this.toSupabaseMarketRow(p)),
            "player_id",
            100
          ),
          supabaseUpsertBatched(
            "player_form_profiles",
            players.map((p) => this.toSupabaseFormRow(p)),
            "player_id",
            100
          )
        ]);
      }
      if (job) {
        await supabaseRest("player_import_jobs", {
          method: "POST",
          prefer: "return=minimal",
          body: {
            id: job.id,
            actor_email: job.actorEmail,
            batch_id: null,
            file_name: job.fileName,
            total_rows: job.totalRows,
            created_count: job.createdCount,
            duplicate_count: job.duplicateCount,
            error_count: job.errorCount,
            status: job.errorCount > 0 && job.createdCount === 0 ? "failed" : "completed",
            created_at: job.createdAt
          }
        }).catch((err) => {
          console.warn("[playerStore] Warning saving player_import_jobs row:", err);
        });
      }
      this.hasLoadedSupabaseRows = true;
      this.lastHydratedAt = Date.now();
      this.lastSupabaseError = null;
      return {
        mode: "supabase",
        saved: true,
        count: players.length
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.lastSupabaseError = message;
      console.error("[playerStore] Supabase sync failed:", message);
      return {
        mode: "supabase",
        saved: false,
        count: 0,
        error: message
      };
    }
  }
  async deletePlayerFromSupabase(id) {
    if (!isSupabaseConfigured()) {
      const savedLocal = this.saveToLocalFile();
      return {
        mode: savedLocal ? "local-file" : "memory",
        saved: savedLocal,
        count: 1
      };
    }
    try {
      await supabaseDeleteById("players", "id", id);
      this.lastHydratedAt = Date.now();
      this.lastSupabaseError = null;
      return { mode: "supabase", saved: true, count: 1 };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.lastSupabaseError = message;
      console.error("[playerStore] Supabase delete failed:", message);
      return { mode: "supabase", saved: false, count: 0, error: message };
    }
  }
  getPlayersByIds(ids) {
    const out = [];
    for (const id of ids) {
      const p = this.players.get(id);
      if (p) out.push(p);
    }
    return out;
  }
  getAllPlayers() {
    return Array.from(this.players.values());
  }
  hasSupabaseRows() {
    return this.hasLoadedSupabaseRows;
  }
  nextPlayerCode() {
    this.sequenceCounter += 1;
    return `CAA-${this.sequenceCounter}`;
  }
  nextBatchCode() {
    const num = this.batches.size + 1;
    return `BATCH-${String(num).padStart(3, "0")}`;
  }
  ensureUploadDir() {
    if (!fs.existsSync(UPLOAD_ROOT)) {
      fs.mkdirSync(UPLOAD_ROOT, { recursive: true });
    }
  }
  savePlayerPhoto(base64DataUrl) {
    if (typeof base64DataUrl !== "string") {
      throw new Error("INVALID_IMAGE_DATA");
    }
    const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(
      base64DataUrl.trim()
    );
    if (!match) {
      throw new Error("UNSUPPORTED_IMAGE_FORMAT");
    }
    const mimeType = match[1];
    const buffer = Buffer.from(match[2], "base64");
    if (buffer.length === 0 || buffer.length > 2 * 1024 * 1024) {
      throw new Error("IMAGE_SIZE_LIMIT");
    }
    const isPng = buffer.length >= 8 && buffer[0] === 137 && buffer[1] === 80 && buffer[2] === 78 && buffer[3] === 71;
    const isJpeg = buffer.length >= 3 && buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255;
    const isWebp = buffer.length >= 12 && buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP";
    if (mimeType === "image/png" && !isPng || mimeType === "image/jpeg" && !isJpeg || mimeType === "image/webp" && !isWebp) {
      throw new Error("INVALID_IMAGE_SIGNATURE");
    }
    const ext = mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : "jpg";
    const filename = `player_${crypto.randomUUID()}.${ext}`;
    this.ensureUploadDir();
    const resolved = path.resolve(UPLOAD_ROOT, filename);
    if (!resolved.startsWith(UPLOAD_ROOT + path.sep)) {
      throw new Error("INVALID_UPLOAD_PATH");
    }
    fs.writeFileSync(resolved, buffer);
    return {
      photoUrl: `/api/uploads/player-photos/${filename}`,
      byteSize: buffer.length,
      mimeType
    };
  }
  resolvePhotoFile(filename) {
    if (!/^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp)$/.test(filename)) {
      return null;
    }
    const resolved = path.resolve(UPLOAD_ROOT, filename);
    if (!resolved.startsWith(UPLOAD_ROOT + path.sep)) {
      return null;
    }
    if (!fs.existsSync(resolved)) {
      return null;
    }
    return resolved;
  }
  recordRevision(entry) {
    this.revisions.unshift({
      ...entry,
      id: crypto.randomUUID(),
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    });
    if (this.revisions.length > 800) {
      this.revisions.length = 800;
    }
  }
  hasDuplicateIdentity(fullName, dateOfBirth, nationality, excludeId) {
    const normName = fullName.trim().toLowerCase();
    const normNat = nationality.trim().toLowerCase();
    const normDob = dateOfBirth.trim();
    for (const p of this.players.values()) {
      if (excludeId && p.id === excludeId) continue;
      if (p.fullName.trim().toLowerCase() === normName && p.dateOfBirth === normDob && p.nationality.trim().toLowerCase() === normNat) {
        return true;
      }
    }
    return false;
  }
  buildPlayerRecord(input, existing, actorEmail) {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const age = calculateAge(input.dateOfBirth);
    const attributes = normalizeAttributes(input.attributes, input.primaryRole);
    const ratings = calculatePlayerRatings(input.primaryRole, input.attributes ?? attributes, this.ratingConfig);
    const status = input.publicationStatus ?? existing?.publicationStatus ?? "draft";
    const market = {
      basePriceAmount: Math.max(0, Number(input.market?.basePriceAmount ?? existing?.market.basePriceAmount ?? 2e5)),
      basePriceCurrency: input.market?.basePriceCurrency ?? existing?.market.basePriceCurrency ?? "USD",
      estimatedMarketValue: Math.max(
        0,
        Number(input.market?.estimatedMarketValue ?? existing?.market.estimatedMarketValue ?? 4e5)
      ),
      reservePrice: input.market?.reservePrice !== void 0 ? input.market.reservePrice : existing?.market.reservePrice ?? null,
      expectedAuctionDemand: input.market?.expectedAuctionDemand ?? existing?.market.expectedAuctionDemand ?? "Moderate",
      playerTier: input.market?.playerTier ?? existing?.market.playerTier ?? "Standard",
      auctionAvailable: status === "published" ? Boolean(input.market?.auctionAvailable ?? existing?.market.auctionAvailable ?? false) : false,
      preferredFormats: input.market?.preferredFormats && input.market.preferredFormats.length > 0 ? input.market.preferredFormats : existing?.market.preferredFormats ?? ["T20"],
      overseasClassification: input.market?.overseasClassification ?? existing?.market.overseasClassification ?? "Domestic",
      contractEligibilityNote: input.market?.contractEligibilityNote ?? existing?.market.contractEligibilityNote ?? ""
    };
    const form = {
      currentForm: Math.max(0, Math.min(100, Math.round(Number(input.form?.currentForm ?? existing?.form.currentForm ?? 65)))),
      recentPerformance: Math.max(
        0,
        Math.min(100, Math.round(Number(input.form?.recentPerformance ?? existing?.form.recentPerformance ?? 64)))
      ),
      potential: Math.max(0, Math.min(100, Math.round(Number(input.form?.potential ?? existing?.form.potential ?? 75)))),
      injuryRisk: input.form?.injuryRisk ?? existing?.form.injuryRisk ?? "Low",
      fitnessCondition: input.form?.fitnessCondition ?? existing?.form.fitnessCondition ?? "Match Fit",
      ageCategory: computeAgeCategory(age),
      experienceLevel: input.form?.experienceLevel ?? existing?.form.experienceLevel ?? (attributes.experience >= 80 ? "International Veteran" : attributes.experience >= 60 ? "Franchise Regular" : "Emerging Prospect"),
      developmentTrajectory: input.form?.developmentTrajectory ?? existing?.form.developmentTrajectory ?? (age <= 24 ? "Ascending" : age <= 31 ? "Peak Window" : "Experienced Anchor"),
      careerMatches: Math.max(0, Math.round(Number(input.form?.careerMatches ?? existing?.form.careerMatches ?? 0))),
      careerRuns: Math.max(0, Math.round(Number(input.form?.careerRuns ?? existing?.form.careerRuns ?? 0))),
      careerWickets: Math.max(0, Math.round(Number(input.form?.careerWickets ?? existing?.form.careerWickets ?? 0))),
      careerStrikeRate: Math.max(0, Number(input.form?.careerStrikeRate ?? existing?.form.careerStrikeRate ?? 0)),
      careerEconomy: Math.max(0, Number(input.form?.careerEconomy ?? existing?.form.careerEconomy ?? 0))
    };
    const publishedAt = status === "published" ? existing?.publishedAt ?? now : existing?.publishedAt ?? null;
    return {
      id: existing?.id ?? crypto.randomUUID(),
      playerCode: existing?.playerCode ?? this.nextPlayerCode(),
      fullName: input.fullName.trim(),
      displayName: input.displayName.trim(),
      photoUrl: input.photoUrl !== void 0 ? input.photoUrl : existing?.photoUrl ?? null,
      dateOfBirth: input.dateOfBirth,
      age,
      nationality: input.nationality.trim(),
      countryOfOrigin: input.countryOfOrigin.trim(),
      primaryRole: input.primaryRole,
      secondaryRole: input.secondaryRole !== void 0 ? input.secondaryRole : existing?.secondaryRole ?? null,
      battingHand: input.battingHand,
      bowlingArm: input.bowlingArm,
      bowlingStyle: input.bowlingStyle,
      description: (input.description ?? existing?.description ?? "").trim(),
      biography: (input.biography ?? existing?.biography ?? "").trim(),
      isActive: input.isActive !== void 0 ? input.isActive : existing?.isActive ?? true,
      publicationStatus: status,
      isDemoSample: existing?.isDemoSample ?? false,
      adminNotes: (input.adminNotes ?? existing?.adminNotes ?? "").trim(),
      ratings,
      attributes,
      market,
      form,
      eligibleLeagues: input.eligibleLeagues ?? existing?.eligibleLeagues ?? ["AUS", "IND"],
      seasonOverrides: input.seasonOverrides ?? existing?.seasonOverrides ?? [],
      createdByEmail: existing?.createdByEmail ?? actorEmail ?? null,
      updatedByEmail: actorEmail ?? existing?.updatedByEmail ?? null,
      publishedAt,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now
    };
  }
  // ---- Rating Configuration ----
  getRatingConfig() {
    return this.ratingConfig;
  }
  updateRatingConfig(roleWeights, actor) {
    const currentNum = Number.parseFloat(this.ratingConfig.versionTag.replace(/^v/, "")) || 1;
    const nextVersion = `v${(currentNum + 0.1).toFixed(1)}`;
    this.ratingConfig = {
      versionTag: nextVersion,
      roleWeights,
      updatedByEmail: actor.email,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    for (const [id, player] of this.players.entries()) {
      const updatedRatings = calculatePlayerRatings(
        player.primaryRole,
        player.attributes,
        this.ratingConfig
      );
      this.players.set(id, {
        ...player,
        ratings: updatedRatings,
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    return this.ratingConfig;
  }
  // ---- Admin Player Queries & Mutations ----
  getSummaryCounts() {
    let total = 0;
    let published = 0;
    let draft = 0;
    let pendingReview = 0;
    let approved = 0;
    let rejected = 0;
    let archived = 0;
    for (const p of this.players.values()) {
      total += 1;
      if (p.publicationStatus === "published") published += 1;
      else if (p.publicationStatus === "draft") draft += 1;
      else if (p.publicationStatus === "pending_review") pendingReview += 1;
      else if (p.publicationStatus === "approved") approved += 1;
      else if (p.publicationStatus === "rejected") rejected += 1;
      else if (p.publicationStatus === "archived") archived += 1;
    }
    return {
      total,
      published,
      draft,
      pendingReview,
      approved,
      rejected,
      archived,
      totalDraftBatches: this.batches.size
    };
  }
  queryAdminPlayers(filters) {
    const search = filters.search?.trim().toLowerCase() ?? "";
    const page = Math.max(1, filters.page ?? 1);
    const pageSize = Math.max(1, Math.min(50, filters.pageSize ?? 12));
    const filtered = Array.from(this.players.values()).filter((p) => {
      if (search) {
        const hay = `${p.fullName} ${p.displayName} ${p.playerCode} ${p.nationality}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      if (filters.country && filters.country !== "all" && p.nationality !== filters.country) {
        return false;
      }
      if (filters.role && filters.role !== "all" && p.primaryRole !== filters.role) {
        return false;
      }
      if (filters.tier && filters.tier !== "all" && p.market.playerTier !== filters.tier) {
        return false;
      }
      if (filters.status && filters.status !== "all" && p.publicationStatus !== filters.status) {
        return false;
      }
      if (filters.minRating !== void 0 && p.ratings.overallRating < filters.minRating) {
        return false;
      }
      if (filters.maxRating !== void 0 && p.ratings.overallRating > filters.maxRating) {
        return false;
      }
      return true;
    });
    const sortBy = filters.sortBy ?? "updatedAt";
    const dir = filters.sortDir === "asc" ? 1 : -1;
    filtered.sort((a, b) => {
      if (sortBy === "overallRating") return (a.ratings.overallRating - b.ratings.overallRating) * dir;
      if (sortBy === "basePrice") return (a.market.basePriceAmount - b.market.basePriceAmount) * dir;
      if (sortBy === "age") return (a.age - b.age) * dir;
      if (sortBy === "fullName") return a.fullName.localeCompare(b.fullName) * dir;
      return a.updatedAt.localeCompare(b.updatedAt) * dir;
    });
    const totalItems = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const safePage = Math.min(page, totalPages);
    const offset = (safePage - 1) * pageSize;
    return {
      items: filtered.slice(offset, offset + pageSize),
      pagination: {
        page: safePage,
        pageSize,
        totalItems,
        totalPages
      },
      counts: this.getSummaryCounts()
    };
  }
  getPlayerDetail(id) {
    const player = this.players.get(id);
    if (!player) return null;
    const revisions = this.revisions.filter((r) => r.playerId === id).slice(0, 30);
    return { player, revisions };
  }
  createPlayer(payload, actor) {
    if (this.hasDuplicateIdentity(payload.fullName, payload.dateOfBirth, payload.nationality)) {
      throw new Error("DUPLICATE_PLAYER_IDENTITY");
    }
    const created = this.buildPlayerRecord(payload, void 0, actor.email);
    this.players.set(created.id, created);
    this.recordRevision({
      playerId: created.id,
      batchId: null,
      actorEmail: actor.email,
      action: "PLAYER_CREATED",
      previousStatus: null,
      newStatus: created.publicationStatus,
      summary: `Created ${created.fullName} (${created.primaryRole}) as ${created.publicationStatus}.`
    });
    return created;
  }
  updatePlayer(id, payload, actor) {
    const existing = this.players.get(id);
    if (!existing) return null;
    const nextFullName = payload.fullName ?? existing.fullName;
    const nextDob = payload.dateOfBirth ?? existing.dateOfBirth;
    const nextNat = payload.nationality ?? existing.nationality;
    if (this.hasDuplicateIdentity(nextFullName, nextDob, nextNat, id)) {
      throw new Error("DUPLICATE_PLAYER_IDENTITY");
    }
    const merged = {
      fullName: nextFullName,
      displayName: payload.displayName ?? existing.displayName,
      photoUrl: payload.photoUrl !== void 0 ? payload.photoUrl : existing.photoUrl,
      dateOfBirth: nextDob,
      nationality: nextNat,
      countryOfOrigin: payload.countryOfOrigin ?? existing.countryOfOrigin,
      primaryRole: payload.primaryRole ?? existing.primaryRole,
      secondaryRole: payload.secondaryRole !== void 0 ? payload.secondaryRole : existing.secondaryRole,
      battingHand: payload.battingHand ?? existing.battingHand,
      bowlingArm: payload.bowlingArm ?? existing.bowlingArm,
      bowlingStyle: payload.bowlingStyle ?? existing.bowlingStyle,
      description: payload.description ?? existing.description,
      biography: payload.biography ?? existing.biography,
      isActive: payload.isActive !== void 0 ? payload.isActive : existing.isActive,
      publicationStatus: payload.publicationStatus ?? existing.publicationStatus,
      adminNotes: payload.adminNotes ?? existing.adminNotes,
      attributes: payload.attributes ? { ...existing.attributes, ...payload.attributes } : existing.attributes,
      market: payload.market ? { ...existing.market, ...payload.market } : existing.market,
      form: payload.form ? { ...existing.form, ...payload.form } : existing.form,
      eligibleLeagues: payload.eligibleLeagues ?? existing.eligibleLeagues,
      seasonOverrides: payload.seasonOverrides ?? existing.seasonOverrides
    };
    const updated = this.buildPlayerRecord(merged, existing, actor.email);
    this.players.set(id, updated);
    for (const [entryId, entry] of this.draftEntries.entries()) {
      if (entry.playerId === id && entry.draftStatus !== updated.publicationStatus) {
        this.draftEntries.set(entryId, {
          ...entry,
          draftStatus: updated.publicationStatus,
          updatedAt: updated.updatedAt
        });
      }
    }
    this.recordRevision({
      playerId: id,
      batchId: null,
      actorEmail: actor.email,
      action: existing.publicationStatus !== updated.publicationStatus ? "PLAYER_STATUS_CHANGED" : "PLAYER_UPDATED",
      previousStatus: existing.publicationStatus,
      newStatus: updated.publicationStatus,
      summary: existing.publicationStatus !== updated.publicationStatus ? `Updated ${updated.fullName} status from ${existing.publicationStatus} to ${updated.publicationStatus}.` : `Updated profile & attributes for ${updated.fullName} (OVR ${updated.ratings.overallRating}).`
    });
    return updated;
  }
  duplicatePlayer(id, actor) {
    const existing = this.players.get(id);
    if (!existing) return null;
    const copyName = `${existing.fullName} (Copy)`;
    const copyDisplay = `${existing.displayName} (Copy)`;
    const duplicated = this.buildPlayerRecord(
      {
        ...existing,
        fullName: copyName,
        displayName: copyDisplay,
        publicationStatus: "draft",
        isActive: true,
        adminNotes: `Duplicated from ${existing.playerCode}. ${existing.adminNotes}`.trim()
      },
      void 0,
      actor.email
    );
    duplicated.isDemoSample = false;
    this.players.set(duplicated.id, duplicated);
    this.recordRevision({
      playerId: duplicated.id,
      batchId: null,
      actorEmail: actor.email,
      action: "PLAYER_DUPLICATED",
      previousStatus: null,
      newStatus: "draft",
      summary: `Duplicated ${existing.playerCode} into draft ${duplicated.playerCode}.`
    });
    return duplicated;
  }
  bulkUpdateStatus(playerIds, targetStatus, actor) {
    let updatedCount = 0;
    for (const id of playerIds) {
      const existing = this.players.get(id);
      if (!existing) continue;
      if (existing.publicationStatus === targetStatus) continue;
      const updated = this.updatePlayer(
        id,
        {
          publicationStatus: targetStatus,
          isActive: targetStatus === "archived" ? false : true
        },
        actor
      );
      if (updated) updatedCount += 1;
    }
    return updatedCount;
  }
  deletePlayer(id) {
    const existing = this.players.get(id);
    if (!existing) return null;
    this.players.delete(id);
    for (const [entryId, entry] of this.draftEntries.entries()) {
      if (entry.playerId === id) {
        this.draftEntries.delete(entryId);
      }
    }
    return existing;
  }
  // ---- Draft Batch Management ----
  buildBatchView(raw) {
    const entries = Array.from(this.draftEntries.values()).filter((e) => e.batchId === raw.id);
    const counts = {
      total: entries.length,
      draft: 0,
      pendingReview: 0,
      approved: 0,
      rejected: 0,
      published: 0,
      archived: 0
    };
    for (const e of entries) {
      if (e.draftStatus === "draft") counts.draft += 1;
      else if (e.draftStatus === "pending_review") counts.pendingReview += 1;
      else if (e.draftStatus === "approved") counts.approved += 1;
      else if (e.draftStatus === "rejected") counts.rejected += 1;
      else if (e.draftStatus === "published") counts.published += 1;
      else if (e.draftStatus === "archived") counts.archived += 1;
    }
    return { ...raw, counts };
  }
  listDraftBatches() {
    return Array.from(this.batches.values()).map((b) => this.buildBatchView(b)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  getDraftBatchDetail(batchId) {
    const raw = this.batches.get(batchId);
    if (!raw) return null;
    const entries = Array.from(this.draftEntries.values()).filter((e) => e.batchId === batchId).map((e) => ({
      ...e,
      player: this.players.get(e.playerId)
    })).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return {
      batch: this.buildBatchView(raw),
      entries
    };
  }
  createDraftBatch(input, actor) {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const raw = {
      id: crypto.randomUUID(),
      batchCode: this.nextBatchCode(),
      batchName: input.batchName.trim(),
      description: (input.description ?? "").trim(),
      associatedLeague: (input.associatedLeague ?? "Global").trim(),
      associatedSeason: (input.associatedSeason ?? "Season I").trim(),
      status: "draft",
      createdByEmail: actor.email,
      createdAt: now,
      updatedAt: now
    };
    this.batches.set(raw.id, raw);
    return this.buildBatchView(raw);
  }
  updateDraftBatch(batchId, patch) {
    const existing = this.batches.get(batchId);
    if (!existing) return null;
    const updated = {
      ...existing,
      batchName: patch.batchName !== void 0 ? patch.batchName.trim() : existing.batchName,
      description: patch.description !== void 0 ? patch.description.trim() : existing.description,
      associatedLeague: patch.associatedLeague !== void 0 ? patch.associatedLeague.trim() : existing.associatedLeague,
      associatedSeason: patch.associatedSeason !== void 0 ? patch.associatedSeason.trim() : existing.associatedSeason,
      status: patch.status ?? existing.status,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.batches.set(batchId, updated);
    return this.buildBatchView(updated);
  }
  addPlayersToBatch(batchId, playerIds, actor) {
    const batch = this.batches.get(batchId);
    if (!batch) throw new Error("BATCH_NOT_FOUND");
    let added = 0;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    for (const playerId of playerIds) {
      const player = this.players.get(playerId);
      if (!player) continue;
      const alreadyInBatch = Array.from(this.draftEntries.values()).some(
        (e) => e.batchId === batchId && e.playerId === playerId
      );
      if (alreadyInBatch) continue;
      const entry = {
        id: crypto.randomUUID(),
        batchId,
        playerId,
        draftStatus: player.publicationStatus,
        rejectionReason: "",
        adminNotes: player.adminNotes,
        reviewedByEmail: null,
        reviewedAt: null,
        createdAt: now,
        updatedAt: now
      };
      this.draftEntries.set(entry.id, entry);
      this.recordRevision({
        playerId,
        batchId,
        actorEmail: actor.email,
        action: "ADDED_TO_DRAFT_BATCH",
        previousStatus: player.publicationStatus,
        newStatus: player.publicationStatus,
        summary: `Added ${player.fullName} to draft batch "${batch.batchName}".`
      });
      added += 1;
    }
    batch.updatedAt = now;
    return added;
  }
  reviewDraftEntry(batchId, entryId, decision, options, actor) {
    const batch = this.batches.get(batchId);
    if (!batch) throw new Error("BATCH_NOT_FOUND");
    const entry = this.draftEntries.get(entryId);
    if (!entry || entry.batchId !== batchId) throw new Error("ENTRY_NOT_FOUND");
    const player = this.players.get(entry.playerId);
    if (!player) throw new Error("PLAYER_NOT_FOUND");
    if (decision === "reject" && (!options.rejectionReason || options.rejectionReason.trim().length < 4)) {
      throw new Error("REJECTION_REASON_REQUIRED");
    }
    const prevStatus = entry.draftStatus;
    let nextStatus = entry.draftStatus;
    if (decision === "submit_review" || decision === "resubmit") nextStatus = "pending_review";
    else if (decision === "approve") nextStatus = "approved";
    else if (decision === "reject") nextStatus = "rejected";
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const updatedEntry = {
      ...entry,
      draftStatus: nextStatus,
      rejectionReason: decision === "reject" ? options.rejectionReason.trim() : decision === "approve" ? "" : entry.rejectionReason,
      adminNotes: options.adminNotes !== void 0 ? options.adminNotes.trim() : entry.adminNotes,
      reviewedByEmail: actor.email,
      reviewedAt: now,
      updatedAt: now
    };
    this.draftEntries.set(entryId, updatedEntry);
    this.players.set(player.id, {
      ...player,
      publicationStatus: nextStatus,
      adminNotes: updatedEntry.adminNotes,
      updatedByEmail: actor.email,
      updatedAt: now
    });
    if (nextStatus === "pending_review" && batch.status === "draft") {
      batch.status = "pending_review";
    }
    batch.updatedAt = now;
    this.recordRevision({
      playerId: player.id,
      batchId,
      actorEmail: actor.email,
      action: `DRAFT_${decision.toUpperCase()}`,
      previousStatus: prevStatus,
      newStatus: nextStatus,
      summary: decision === "reject" ? `Rejected ${player.fullName}: ${updatedEntry.rejectionReason}` : decision === "approve" ? `Approved ${player.fullName} (awaiting explicit publication).` : `Submitted ${player.fullName} for review.`
    });
    return {
      ...updatedEntry,
      player: this.players.get(player.id)
    };
  }
  publishApprovedInBatch(batchId, actor) {
    const batch = this.batches.get(batchId);
    if (!batch) throw new Error("BATCH_NOT_FOUND");
    const now = (/* @__PURE__ */ new Date()).toISOString();
    let publishedCount = 0;
    for (const [entryId, entry] of this.draftEntries.entries()) {
      if (entry.batchId !== batchId) continue;
      if (entry.draftStatus !== "approved") continue;
      const player = this.players.get(entry.playerId);
      if (!player) continue;
      this.draftEntries.set(entryId, {
        ...entry,
        draftStatus: "published",
        updatedAt: now
      });
      this.players.set(player.id, {
        ...player,
        publicationStatus: "published",
        isActive: true,
        publishedAt: player.publishedAt ?? now,
        updatedByEmail: actor.email,
        updatedAt: now
      });
      this.recordRevision({
        playerId: player.id,
        batchId,
        actorEmail: actor.email,
        action: "PLAYER_PUBLISHED",
        previousStatus: "approved",
        newStatus: "published",
        summary: `Explicitly published ${player.fullName} from batch "${batch.batchName}".`
      });
      publishedCount += 1;
    }
    if (publishedCount > 0) {
      batch.status = "published";
      batch.updatedAt = now;
    }
    return {
      publishedCount,
      batch: this.buildBatchView(batch)
    };
  }
  // ---- CSV Import & Export ----
  previewCsvImport(csvText, columnMapping) {
    const { headers, rows } = parseCsvText(csvText);
    const seenKeys = /* @__PURE__ */ new Set();
    const previewRows = [];
    const resolveCol = (row, targetField) => {
      const sourceHeader = columnMapping?.[targetField] || targetField;
      const idx = headers.findIndex((h) => h.toLowerCase() === sourceHeader.toLowerCase());
      return idx >= 0 ? (row[idx] ?? "").trim() : "";
    };
    const parseAttr = (raw, fallback, label, errs) => {
      if (raw === "") return fallback;
      const n = Number(raw);
      if (Number.isNaN(n) || n < 0 || n > 100) {
        errs.push(`${label} must be 0\u2013100 (got "${raw}")`);
        return fallback;
      }
      return Math.round(n);
    };
    rows.forEach((rawRow, idx) => {
      const errors = [];
      const rowNumber = idx + 2;
      const fullName = resolveCol(rawRow, "full_name");
      const displayName = resolveCol(rawRow, "display_name") || fullName;
      const dateOfBirth = resolveCol(rawRow, "date_of_birth");
      const nationality = resolveCol(rawRow, "nationality");
      const countryOfOrigin = resolveCol(rawRow, "country_of_origin") || nationality;
      const primaryRoleInput = resolveCol(rawRow, "primary_role");
      const normalizedRoleAlias = primaryRoleInput.replace(/-/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
      const matchedRole = PLAYER_ROLES.find((r) => r.toLowerCase() === normalizedRoleAlias);
      const primaryRoleRaw = matchedRole ?? primaryRoleInput;
      const secondaryRole = resolveCol(rawRow, "secondary_role") || null;
      const battingHandInput = resolveCol(rawRow, "batting_hand").toLowerCase();
      const battingHandRaw = battingHandInput === "left-handed" || battingHandInput === "left" ? "Left-handed" : battingHandInput === "" || battingHandInput === "right-handed" || battingHandInput === "right" ? "Right-handed" : resolveCol(rawRow, "batting_hand");
      const bowlingStyleRaw = resolveCol(rawRow, "bowling_style");
      const bowlingStyle = bowlingStyleRaw || "None";
      const bowlingArmInput = resolveCol(rawRow, "bowling_arm");
      const bowlingArmNormalized = bowlingArmInput.toLowerCase();
      const bowlingArmRaw = bowlingArmNormalized === "left-arm" ? "Left-arm" : bowlingArmNormalized === "right-arm" ? "Right-arm" : bowlingArmNormalized === "none" || !bowlingArmInput && (!bowlingStyleRaw || bowlingStyleRaw.toLowerCase() === "none") ? "None" : "Right-arm";
      const basePriceRaw = resolveCol(rawRow, "base_price_amount") || "200000";
      const basePriceCurrencyRaw = (resolveCol(rawRow, "base_price_currency") || "USD").toUpperCase();
      const basePriceCurrency = basePriceCurrencyRaw;
      const tierInput = resolveCol(rawRow, "player_tier").toLowerCase();
      const matchedTier = ["Standard", "Uncommon", "Rare", "Elite"].find(
        (t) => t.toLowerCase() === tierInput
      );
      const tierRaw = matchedTier ?? (resolveCol(rawRow, "player_tier") || "Standard");
      const overseasInput = resolveCol(rawRow, "overseas_classification").toLowerCase();
      const overseasRaw = overseasInput === "overseas" ? "Overseas" : "Domestic";
      if (fullName.length < 2) errors.push("Missing or invalid full_name");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth) || Number.isNaN(new Date(dateOfBirth).getTime())) {
        errors.push("date_of_birth must be YYYY-MM-DD");
      }
      if (!nationality) {
        errors.push("Missing nationality");
      } else if (!CRICKET_COUNTRIES.some((c) => c.toLowerCase() === nationality.toLowerCase())) {
        errors.push(`Unrecognized country "${nationality}"`);
      }
      if (!PLAYER_ROLES.includes(primaryRoleRaw)) {
        errors.push(`Invalid primary_role "${primaryRoleInput}"`);
      }
      if (battingHandRaw !== "Right-handed" && battingHandRaw !== "Left-handed") {
        errors.push(`Invalid batting_hand "${battingHandRaw}"`);
      }
      if (!["Standard", "Uncommon", "Rare", "Elite"].includes(tierRaw)) {
        errors.push(`Invalid player_tier "${tierRaw}"`);
      }
      if (!isSupportedAuctionCurrency(basePriceCurrency)) {
        errors.push(`Unsupported base_price_currency "${basePriceCurrency}"`);
      }
      const basePriceAmount = Number(basePriceRaw);
      if (Number.isNaN(basePriceAmount) || basePriceAmount < 0 || basePriceAmount > 5e10) {
        errors.push(`Invalid base_price_amount "${basePriceRaw}"`);
      }
      const potential = parseAttr(resolveCol(rawRow, "potential"), 72, "potential", errors);
      const currentForm = parseAttr(resolveCol(rawRow, "current_form"), 65, "current_form", errors);
      const attributes = {
        battingSkill: parseAttr(resolveCol(rawRow, "batting_skill"), 60, "batting_skill", errors),
        powerHitting: parseAttr(resolveCol(rawRow, "power_hitting"), 58, "power_hitting", errors),
        battingConsistency: parseAttr(resolveCol(rawRow, "batting_consistency"), 60, "batting_consistency", errors),
        timing: parseAttr(resolveCol(rawRow, "timing"), 60, "timing", errors),
        againstPace: parseAttr(resolveCol(rawRow, "against_pace"), 58, "against_pace", errors),
        againstSpin: parseAttr(resolveCol(rawRow, "against_spin"), 58, "against_spin", errors),
        finishingAbility: parseAttr(resolveCol(rawRow, "finishing_ability"), 56, "finishing_ability", errors),
        bowlingSkill: parseAttr(resolveCol(rawRow, "bowling_skill"), 45, "bowling_skill", errors),
        paceOrSpinQuality: parseAttr(resolveCol(rawRow, "pace_or_spin_quality"), 45, "pace_or_spin_quality", errors),
        bowlingAccuracy: parseAttr(resolveCol(rawRow, "bowling_accuracy"), 45, "bowling_accuracy", errors),
        variations: parseAttr(resolveCol(rawRow, "variations"), 45, "variations", errors),
        economyControl: parseAttr(resolveCol(rawRow, "economy_control"), 45, "economy_control", errors),
        wicketTakingAbility: parseAttr(resolveCol(rawRow, "wicket_taking_ability"), 45, "wicket_taking_ability", errors),
        fieldingSkill: parseAttr(resolveCol(rawRow, "fielding_skill"), 64, "fielding_skill", errors),
        catching: parseAttr(resolveCol(rawRow, "catching"), 64, "catching", errors),
        wicketkeepingSkill: parseAttr(resolveCol(rawRow, "wicketkeeping_skill"), 15, "wicketkeeping_skill", errors),
        fitness: parseAttr(resolveCol(rawRow, "fitness"), 70, "fitness", errors),
        stamina: parseAttr(resolveCol(rawRow, "stamina"), 70, "stamina", errors),
        experience: parseAttr(resolveCol(rawRow, "experience"), 55, "experience", errors),
        pressureHandling: parseAttr(resolveCol(rawRow, "pressure_handling"), 60, "pressure_handling", errors)
      };
      const identityKey = `${fullName.toLowerCase()}|${dateOfBirth}|${nationality.toLowerCase()}`;
      let isDuplicate = false;
      let duplicateReason;
      if (fullName && dateOfBirth && nationality) {
        if (this.hasDuplicateIdentity(fullName, dateOfBirth, nationality)) {
          isDuplicate = true;
          duplicateReason = "Matches existing player in database";
        } else if (seenKeys.has(identityKey)) {
          isDuplicate = true;
          duplicateReason = "Duplicate row inside CSV file";
        }
        seenKeys.add(identityKey);
      }
      const status = errors.length > 0 ? "error" : isDuplicate ? "duplicate" : "valid";
      previewRows.push({
        rowNumber,
        status,
        errors,
        duplicateReason,
        mapped: {
          fullName,
          displayName,
          dateOfBirth,
          nationality,
          countryOfOrigin,
          primaryRole: PLAYER_ROLES.includes(primaryRoleRaw) ? primaryRoleRaw : "Batter",
          secondaryRole,
          battingHand: battingHandRaw === "Left-handed" ? "Left-handed" : "Right-handed",
          bowlingArm: bowlingArmRaw === "Left-arm" ? "Left-arm" : bowlingArmRaw === "None" ? "None" : "Right-arm",
          bowlingStyle,
          basePriceAmount: Number.isNaN(basePriceAmount) ? 2e5 : basePriceAmount,
          basePriceCurrency,
          playerTier: ["Standard", "Uncommon", "Rare", "Elite"].includes(tierRaw) ? tierRaw : "Standard",
          overseasClassification: overseasRaw === "Overseas" ? "Overseas" : "Domestic",
          potential,
          currentForm,
          attributes
        }
      });
    });
    return {
      headers,
      rows: previewRows,
      summary: {
        total: previewRows.length,
        valid: previewRows.filter((r) => r.status === "valid").length,
        duplicates: previewRows.filter((r) => r.status === "duplicate").length,
        errors: previewRows.filter((r) => r.status === "error").length
      }
    };
  }
  commitCsvImport(fileName, csvText, columnMapping, batchId, actor) {
    const preview = this.previewCsvImport(csvText, columnMapping);
    const createdIds = [];
    for (const row of preview.rows) {
      if (row.status !== "valid") continue;
      const tierMultiplier = row.mapped.playerTier === "Elite" ? 2.2 : row.mapped.playerTier === "Rare" ? 1.75 : row.mapped.playerTier === "Uncommon" ? 1.45 : 1.25;
      const expectedAuctionDemand = row.mapped.playerTier === "Elite" ? "Marquee" : row.mapped.playerTier === "Rare" ? "High" : row.mapped.playerTier === "Uncommon" ? "Moderate" : "Low";
      const player = this.createPlayer(
        {
          fullName: row.mapped.fullName,
          displayName: row.mapped.displayName,
          dateOfBirth: row.mapped.dateOfBirth,
          nationality: row.mapped.nationality,
          countryOfOrigin: row.mapped.countryOfOrigin,
          primaryRole: row.mapped.primaryRole,
          secondaryRole: row.mapped.secondaryRole,
          battingHand: row.mapped.battingHand,
          bowlingArm: row.mapped.bowlingArm,
          bowlingStyle: row.mapped.bowlingStyle,
          publicationStatus: "draft",
          attributes: row.mapped.attributes,
          market: {
            basePriceAmount: row.mapped.basePriceAmount,
            basePriceCurrency: row.mapped.basePriceCurrency,
            estimatedMarketValue: Math.round(row.mapped.basePriceAmount * tierMultiplier),
            expectedAuctionDemand,
            playerTier: row.mapped.playerTier,
            overseasClassification: row.mapped.overseasClassification,
            auctionAvailable: false
          },
          form: {
            potential: row.mapped.potential,
            currentForm: row.mapped.currentForm
          }
        },
        actor
      );
      createdIds.push(player.id);
    }
    if (batchId && createdIds.length > 0 && this.batches.has(batchId)) {
      this.addPlayersToBatch(batchId, createdIds, actor);
    }
    const job = {
      id: crypto.randomUUID(),
      actorEmail: actor.email,
      batchId,
      fileName: fileName.slice(0, 120),
      totalRows: preview.summary.total,
      createdCount: createdIds.length,
      duplicateCount: preview.summary.duplicates,
      errorCount: preview.summary.errors,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.importJobs.unshift(job);
    return { job, createdIds };
  }
  exportFilteredCsv(filters) {
    const result = this.queryAdminPlayers({ ...filters, page: 1, pageSize: 5e3 });
    const headers = [
      "player_code",
      "full_name",
      "display_name",
      "nationality",
      "primary_role",
      "secondary_role",
      "age",
      "batting_hand",
      "bowling_style",
      "overall_rating",
      "batting_rating",
      "bowling_rating",
      "fielding_rating",
      "player_tier",
      "base_price_amount",
      "base_price_currency",
      "publication_status"
    ];
    const rows = result.items.map((p) => [
      p.playerCode,
      p.fullName,
      p.displayName,
      p.nationality,
      p.primaryRole,
      p.secondaryRole ?? "",
      p.age,
      p.battingHand,
      p.bowlingStyle,
      p.ratings.overallRating,
      p.ratings.battingRating,
      p.ratings.bowlingRating,
      p.ratings.fieldingRating,
      p.market.playerTier,
      p.market.basePriceAmount,
      p.market.basePriceCurrency,
      p.publicationStatus
    ]);
    return buildCsvDocument(headers, rows);
  }
  // ---- Main Game Public Player Discovery (STRICTLY PUBLISHED & ACTIVE ONLY) ----
  toPublicProfile(p) {
    const {
      reservePrice: _r,
      contractEligibilityNote: _c,
      ...safeMarket
    } = p.market;
    return {
      id: p.id,
      playerCode: p.playerCode,
      fullName: p.fullName,
      displayName: p.displayName,
      photoUrl: p.photoUrl,
      dateOfBirth: p.dateOfBirth,
      age: p.age,
      nationality: p.nationality,
      countryOfOrigin: p.countryOfOrigin,
      primaryRole: p.primaryRole,
      secondaryRole: p.secondaryRole,
      battingHand: p.battingHand,
      bowlingArm: p.bowlingArm,
      bowlingStyle: p.bowlingStyle,
      description: p.description,
      biography: p.biography,
      isDemoSample: p.isDemoSample,
      ratings: p.ratings,
      attributes: p.attributes,
      market: safeMarket,
      form: p.form,
      eligibleLeagues: p.eligibleLeagues,
      publishedAt: p.publishedAt
    };
  }
  queryPublicPlayers(filters) {
    const search = filters.search?.trim().toLowerCase() ?? "";
    const page = Math.max(1, filters.page ?? 1);
    const pageSize = Math.max(1, Math.min(36, filters.pageSize ?? 12));
    const published = Array.from(this.players.values()).filter(
      (p) => p.publicationStatus === "published" && p.isActive
    );
    const filtered = published.filter((p) => {
      if (search) {
        const hay = `${p.fullName} ${p.displayName} ${p.nationality} ${p.primaryRole}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      if (filters.role && filters.role !== "all" && p.primaryRole !== filters.role) return false;
      if (filters.country && filters.country !== "all" && p.nationality !== filters.country) return false;
      if (filters.tier && filters.tier !== "all" && p.market.playerTier !== filters.tier) return false;
      if (filters.category === "featured") {
        return p.market.playerTier === "Elite" || p.market.playerTier === "Rare";
      }
      if (filters.category === "top_rated") {
        return p.ratings.overallRating >= 80;
      }
      if (filters.category === "rising_prospects") {
        return p.age <= 25 && p.form.potential >= 80;
      }
      return true;
    });
    filtered.sort((a, b) => {
      if (filters.category === "rising_prospects") {
        return b.form.potential - a.form.potential;
      }
      return b.ratings.overallRating - a.ratings.overallRating;
    });
    const totalItems = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const safePage = Math.min(page, totalPages);
    const offset = (safePage - 1) * pageSize;
    const countriesAvailable = Array.from(new Set(published.map((p) => p.nationality))).sort();
    return {
      items: filtered.slice(offset, offset + pageSize).map((p) => this.toPublicProfile(p)),
      pagination: { page: safePage, pageSize, totalItems, totalPages },
      countriesAvailable,
      featuredSpotlight: published.filter((p) => p.market.playerTier === "Elite" || p.ratings.overallRating >= 86).sort((a, b) => b.ratings.overallRating - a.ratings.overallRating).slice(0, 3).map((p) => this.toPublicProfile(p))
    };
  }
  getPublicPlayerById(id) {
    const found = this.players.get(id);
    if (!found || found.publicationStatus !== "published" || !found.isActive) {
      return null;
    }
    return this.toPublicProfile(found);
  }
  listPublishedForAuctionEngine() {
    return Array.from(this.players.values()).filter((p) => p.publicationStatus === "published" && p.isActive && p.market.auctionAvailable !== false).map((p) => ({
      publicProfile: this.toPublicProfile(p),
      reservePrice: p.market.reservePrice,
      eligibleLeagues: p.eligibleLeagues
    })).sort((a, b) => b.publicProfile.ratings.overallRating - a.publicProfile.ratings.overallRating);
  }
  // ---- Dashboard Integration Helpers ----
  getRecentPlayersForDashboard() {
    return Array.from(this.players.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 6).map((p) => ({
      id: p.id,
      playerCode: p.playerCode,
      displayName: p.displayName,
      primaryRole: p.primaryRole,
      nationality: p.nationality,
      overallRating: p.ratings.overallRating,
      publicationStatus: p.publicationStatus,
      updatedAt: p.updatedAt,
      isDemoSample: p.isDemoSample
    }));
  }
  getRecentDraftActivityForDashboard() {
    return this.revisions.slice(0, 6).map((r) => {
      const p = this.players.get(r.playerId);
      return {
        id: r.id,
        playerId: r.playerId,
        playerName: p?.displayName ?? "Player Record",
        action: r.action,
        actorEmail: r.actorEmail,
        summary: r.summary,
        createdAt: r.createdAt
      };
    });
  }
  // ---- Clearly Labeled Sample/Demo Starter Pool ----
  seedDemoStarterRoster() {
    const sampleInputs = [
      {
        fullName: "Aarav Kulkarni",
        displayName: "A. Kulkarni",
        dateOfBirth: "1996-03-18",
        nationality: "India",
        countryOfOrigin: "India",
        primaryRole: "Batter",
        secondaryRole: "Top-Order Anchor",
        battingHand: "Right-handed",
        bowlingArm: "Right-arm",
        bowlingStyle: "Right-arm off-break",
        description: "Classical top-order stroke-maker with elite spin control.",
        biography: "Sample starter profile. Known for anchoring chases under pressure across subcontinent decks.",
        publicationStatus: "published",
        isDemoSample: true,
        attributes: {
          battingSkill: 90,
          powerHitting: 82,
          battingConsistency: 91,
          timing: 92,
          againstPace: 87,
          againstSpin: 91,
          finishingAbility: 84,
          runningBetweenWickets: 88,
          bowlingSkill: 22,
          paceOrSpinQuality: 20,
          bowlingAccuracy: 24,
          variations: 20,
          economyControl: 22,
          wicketTakingAbility: 18,
          fieldingSkill: 83,
          catching: 85,
          groundFielding: 84,
          throwingAccuracy: 80,
          wicketkeepingSkill: 12,
          fitness: 88,
          stamina: 86,
          experience: 85,
          pressureHandling: 90,
          leadership: 86
        },
        market: {
          basePriceAmount: 15e5,
          basePriceCurrency: "USD",
          estimatedMarketValue: 24e5,
          expectedAuctionDemand: "Marquee",
          playerTier: "Elite",
          overseasClassification: "Domestic",
          preferredFormats: ["T20", "ODI"]
        },
        form: { currentForm: 88, recentPerformance: 86, potential: 89, injuryRisk: "Low", careerMatches: 112, careerRuns: 4120, careerWickets: 4, careerStrikeRate: 138.4, careerEconomy: 7.9 }
      },
      {
        fullName: "Mitchell Hargreaves",
        displayName: "M. Hargreaves",
        dateOfBirth: "1997-08-09",
        nationality: "Australia",
        countryOfOrigin: "Australia",
        primaryRole: "Fast Bowler",
        secondaryRole: "Death-Over Specialist",
        battingHand: "Left-handed",
        bowlingArm: "Left-arm",
        bowlingStyle: "Left-arm fast",
        description: "High-pace left-arm strike bowler armed with late yorkers.",
        biography: "Sample starter profile. Leads new-ball bursts and death-over containment with sharp swing.",
        publicationStatus: "published",
        isDemoSample: true,
        attributes: {
          battingSkill: 32,
          powerHitting: 40,
          battingConsistency: 28,
          timing: 34,
          againstPace: 35,
          againstSpin: 26,
          finishingAbility: 36,
          runningBetweenWickets: 58,
          bowlingSkill: 91,
          paceOrSpinQuality: 93,
          bowlingAccuracy: 87,
          swing: 88,
          seam: 86,
          variations: 82,
          yorkerAbility: 90,
          deathBowling: 91,
          powerplayBowling: 89,
          economyControl: 85,
          wicketTakingAbility: 92,
          fieldingSkill: 76,
          catching: 74,
          groundFielding: 75,
          throwingAccuracy: 82,
          wicketkeepingSkill: 10,
          fitness: 86,
          stamina: 84,
          experience: 80,
          pressureHandling: 86,
          leadership: 68
        },
        market: {
          basePriceAmount: 14e5,
          basePriceCurrency: "USD",
          estimatedMarketValue: 22e5,
          expectedAuctionDemand: "Marquee",
          playerTier: "Elite",
          overseasClassification: "Overseas",
          preferredFormats: ["T20", "ODI"]
        },
        form: { currentForm: 85, recentPerformance: 87, potential: 88, injuryRisk: "Moderate", careerMatches: 94, careerRuns: 310, careerWickets: 132, careerStrikeRate: 118.2, careerEconomy: 7.42 }
      },
      {
        fullName: "Devon Hendricks",
        displayName: "D. Hendricks",
        dateOfBirth: "1995-12-04",
        nationality: "South Africa",
        countryOfOrigin: "South Africa",
        primaryRole: "Wicketkeeper Batter",
        secondaryRole: "Explosive Opener",
        battingHand: "Left-handed",
        bowlingArm: "Right-arm",
        bowlingStyle: "None",
        description: "Agile glove-man and fearless powerplay opener.",
        biography: "Sample starter profile. Combines clean standing-up keeping with boundary-heavy powerplay starts.",
        publicationStatus: "published",
        isDemoSample: true,
        attributes: {
          battingSkill: 85,
          powerHitting: 88,
          battingConsistency: 80,
          timing: 86,
          againstPace: 87,
          againstSpin: 79,
          finishingAbility: 80,
          runningBetweenWickets: 85,
          bowlingSkill: 10,
          paceOrSpinQuality: 10,
          bowlingAccuracy: 10,
          variations: 10,
          economyControl: 10,
          wicketTakingAbility: 10,
          fieldingSkill: 84,
          catching: 88,
          groundFielding: 80,
          throwingAccuracy: 84,
          wicketkeepingSkill: 89,
          fitness: 87,
          stamina: 85,
          experience: 82,
          pressureHandling: 83,
          leadership: 75
        },
        market: {
          basePriceAmount: 1e6,
          basePriceCurrency: "USD",
          estimatedMarketValue: 165e4,
          expectedAuctionDemand: "High",
          playerTier: "Rare",
          overseasClassification: "Overseas",
          preferredFormats: ["T20", "100-Ball"]
        },
        form: { currentForm: 82, recentPerformance: 80, potential: 85, injuryRisk: "Low", careerMatches: 108, careerRuns: 3390, careerWickets: 0, careerStrikeRate: 147.6, careerEconomy: 0 }
      },
      {
        fullName: "Liam Gallagher-Shaw",
        displayName: "L. Shaw",
        dateOfBirth: "1998-05-22",
        nationality: "England",
        countryOfOrigin: "England",
        primaryRole: "Batting All-rounder",
        secondaryRole: "Middle-Order Enforcer",
        battingHand: "Right-handed",
        bowlingArm: "Right-arm",
        bowlingStyle: "Right-arm medium",
        description: "Clean middle-order striker offering reliable seam overs.",
        biography: "Sample starter profile. Balances high-tempo death batting with disciplined middle-over bowling.",
        publicationStatus: "published",
        isDemoSample: true,
        attributes: {
          battingSkill: 83,
          powerHitting: 86,
          battingConsistency: 79,
          timing: 82,
          againstPace: 84,
          againstSpin: 78,
          finishingAbility: 85,
          runningBetweenWickets: 81,
          bowlingSkill: 72,
          paceOrSpinQuality: 70,
          bowlingAccuracy: 74,
          swing: 66,
          seam: 70,
          variations: 73,
          yorkerAbility: 68,
          deathBowling: 71,
          powerplayBowling: 68,
          economyControl: 74,
          wicketTakingAbility: 70,
          fieldingSkill: 82,
          catching: 81,
          groundFielding: 83,
          throwingAccuracy: 80,
          wicketkeepingSkill: 14,
          fitness: 85,
          stamina: 84,
          experience: 74,
          pressureHandling: 80,
          leadership: 70
        },
        market: {
          basePriceAmount: 9e5,
          basePriceCurrency: "USD",
          estimatedMarketValue: 145e4,
          expectedAuctionDemand: "High",
          playerTier: "Rare",
          overseasClassification: "Overseas",
          preferredFormats: ["T20", "ODI", "100-Ball"]
        },
        form: { currentForm: 80, recentPerformance: 79, potential: 86, injuryRisk: "Low", careerMatches: 78, careerRuns: 2040, careerWickets: 46, careerStrikeRate: 145.1, careerEconomy: 8.1 }
      },
      {
        fullName: "Rashidullah Zadran",
        displayName: "R. Zadran",
        dateOfBirth: "1999-09-12",
        nationality: "Afghanistan",
        countryOfOrigin: "Afghanistan",
        primaryRole: "Spin Bowler",
        secondaryRole: "Wrist-Spin Attacker",
        battingHand: "Right-handed",
        bowlingArm: "Right-arm",
        bowlingStyle: "Right-arm leg-break",
        description: "Deceptive wrist-spinner with rapid wrong-uns and lower-order punch.",
        biography: "Sample starter profile. Breaks middle-over partnerships with skiddy pace through the air.",
        publicationStatus: "published",
        isDemoSample: true,
        attributes: {
          battingSkill: 54,
          powerHitting: 68,
          battingConsistency: 48,
          timing: 55,
          againstPace: 52,
          againstSpin: 56,
          finishingAbility: 66,
          runningBetweenWickets: 74,
          bowlingSkill: 90,
          paceOrSpinQuality: 91,
          bowlingAccuracy: 88,
          variations: 93,
          economyControl: 89,
          wicketTakingAbility: 91,
          deathBowling: 84,
          powerplayBowling: 78,
          fieldingSkill: 81,
          catching: 82,
          groundFielding: 83,
          throwingAccuracy: 79,
          wicketkeepingSkill: 10,
          fitness: 89,
          stamina: 88,
          experience: 79,
          pressureHandling: 87,
          leadership: 78
        },
        market: {
          basePriceAmount: 13e5,
          basePriceCurrency: "USD",
          estimatedMarketValue: 21e5,
          expectedAuctionDemand: "Marquee",
          playerTier: "Elite",
          overseasClassification: "Overseas",
          preferredFormats: ["T20", "ODI"]
        },
        form: { currentForm: 89, recentPerformance: 88, potential: 92, injuryRisk: "Low", careerMatches: 98, careerRuns: 690, careerWickets: 148, careerStrikeRate: 141, careerEconomy: 6.45 }
      },
      {
        fullName: "Shaheen Tariq",
        displayName: "S. Tariq",
        dateOfBirth: "1999-02-15",
        nationality: "Pakistan",
        countryOfOrigin: "Pakistan",
        primaryRole: "Bowling All-rounder",
        secondaryRole: "Powerplay Enforcer",
        battingHand: "Left-handed",
        bowlingArm: "Right-arm",
        bowlingStyle: "Right-arm fast-medium",
        description: "Skiddy seam all-rounder capable of brisk lower-order cameos.",
        biography: "Sample starter profile. Attacks the stumps in the powerplay and clears boundaries late.",
        publicationStatus: "published",
        isDemoSample: true,
        attributes: {
          battingSkill: 67,
          powerHitting: 76,
          battingConsistency: 62,
          timing: 68,
          againstPace: 69,
          againstSpin: 63,
          finishingAbility: 75,
          runningBetweenWickets: 74,
          bowlingSkill: 82,
          paceOrSpinQuality: 81,
          bowlingAccuracy: 80,
          swing: 78,
          seam: 80,
          variations: 76,
          yorkerAbility: 77,
          deathBowling: 78,
          powerplayBowling: 82,
          economyControl: 79,
          wicketTakingAbility: 83,
          fieldingSkill: 77,
          catching: 78,
          groundFielding: 76,
          throwingAccuracy: 78,
          wicketkeepingSkill: 10,
          fitness: 83,
          stamina: 82,
          experience: 71,
          pressureHandling: 79,
          leadership: 65
        },
        market: {
          basePriceAmount: 7e5,
          basePriceCurrency: "USD",
          estimatedMarketValue: 115e4,
          expectedAuctionDemand: "High",
          playerTier: "Uncommon",
          overseasClassification: "Overseas",
          preferredFormats: ["T20", "ODI"]
        },
        form: { currentForm: 78, recentPerformance: 77, potential: 84, injuryRisk: "Low", careerMatches: 64, careerRuns: 840, careerWickets: 79, careerStrikeRate: 136.2, careerEconomy: 7.7 }
      },
      {
        fullName: "Rohan Deshpande",
        displayName: "R. Deshpande",
        dateOfBirth: "2003-07-28",
        nationality: "India",
        countryOfOrigin: "India",
        primaryRole: "Batter",
        secondaryRole: "Finisher",
        battingHand: "Left-handed",
        bowlingArm: "Right-arm",
        bowlingStyle: "None",
        description: "High-ceiling 23-year-old domestic finisher with fearless sweep range.",
        biography: "Sample starter profile. Emerging domestic talent earmarked as a long-term middle-order prospect.",
        publicationStatus: "published",
        isDemoSample: true,
        attributes: {
          battingSkill: 77,
          powerHitting: 82,
          battingConsistency: 73,
          timing: 79,
          againstPace: 74,
          againstSpin: 81,
          finishingAbility: 83,
          runningBetweenWickets: 82,
          bowlingSkill: 18,
          paceOrSpinQuality: 16,
          bowlingAccuracy: 20,
          variations: 18,
          economyControl: 18,
          wicketTakingAbility: 15,
          fieldingSkill: 80,
          catching: 79,
          groundFielding: 82,
          throwingAccuracy: 81,
          wicketkeepingSkill: 14,
          fitness: 86,
          stamina: 85,
          experience: 48,
          pressureHandling: 74,
          leadership: 54
        },
        market: {
          basePriceAmount: 25e4,
          basePriceCurrency: "USD",
          estimatedMarketValue: 62e4,
          expectedAuctionDemand: "Moderate",
          playerTier: "Standard",
          overseasClassification: "Domestic",
          preferredFormats: ["T20"]
        },
        form: { currentForm: 81, recentPerformance: 83, potential: 90, injuryRisk: "Low", careerMatches: 29, careerRuns: 780, careerWickets: 0, careerStrikeRate: 151.4, careerEconomy: 0 }
      },
      {
        fullName: "Kieran McAllister",
        displayName: "K. McAllister",
        dateOfBirth: "2002-01-19",
        nationality: "New Zealand",
        countryOfOrigin: "New Zealand",
        primaryRole: "Spin Bowler",
        secondaryRole: "Finger-Spin Controller",
        battingHand: "Left-handed",
        bowlingArm: "Left-arm",
        bowlingStyle: "Left-arm orthodox",
        description: "Economical left-arm finger spinner with sharp arm-ball drift.",
        biography: "Sample starter profile. Controls run rates across sticky middle overs.",
        publicationStatus: "published",
        isDemoSample: true,
        attributes: {
          battingSkill: 52,
          powerHitting: 49,
          battingConsistency: 54,
          timing: 53,
          againstPace: 51,
          againstSpin: 55,
          finishingAbility: 50,
          runningBetweenWickets: 72,
          bowlingSkill: 81,
          paceOrSpinQuality: 78,
          bowlingAccuracy: 86,
          variations: 79,
          economyControl: 87,
          wicketTakingAbility: 78,
          deathBowling: 72,
          powerplayBowling: 80,
          fieldingSkill: 82,
          catching: 84,
          groundFielding: 81,
          throwingAccuracy: 80,
          wicketkeepingSkill: 12,
          fitness: 84,
          stamina: 85,
          experience: 58,
          pressureHandling: 77,
          leadership: 62
        },
        market: {
          basePriceAmount: 35e4,
          basePriceCurrency: "USD",
          estimatedMarketValue: 68e4,
          expectedAuctionDemand: "Moderate",
          playerTier: "Uncommon",
          overseasClassification: "Overseas",
          preferredFormats: ["T20", "ODI"]
        },
        form: { currentForm: 76, recentPerformance: 75, potential: 84, injuryRisk: "Low", careerMatches: 41, careerRuns: 312, careerWickets: 49, careerStrikeRate: 119.5, careerEconomy: 6.75 }
      },
      // Extended Published Auction Pool (16 additional realistic sample players for full Solo/Mega/Challenge auctions)
      {
        fullName: "Vikramaditya Sen",
        displayName: "V. Sen",
        dateOfBirth: "1997-04-14",
        nationality: "India",
        countryOfOrigin: "India",
        primaryRole: "Batter",
        secondaryRole: "Classical Opener",
        battingHand: "Left-handed",
        bowlingArm: "Right-arm",
        bowlingStyle: "None",
        description: "Fluent left-handed powerplay opener with clean cover drives.",
        biography: "Sample starter profile. Anchors high-scoring chases across major T20 circuits.",
        publicationStatus: "published",
        isDemoSample: true,
        attributes: { battingSkill: 84, powerHitting: 80, battingConsistency: 83, timing: 86, againstPace: 85, againstSpin: 81, finishingAbility: 74, fieldingSkill: 80, fitness: 85, experience: 76, pressureHandling: 81 },
        market: { basePriceAmount: 85e4, basePriceCurrency: "USD", estimatedMarketValue: 135e4, expectedAuctionDemand: "High", playerTier: "Rare", overseasClassification: "Domestic", preferredFormats: ["T20", "ODI"] },
        form: { currentForm: 82, recentPerformance: 81, potential: 85, injuryRisk: "Low", careerMatches: 84, careerRuns: 2680, careerWickets: 0, careerStrikeRate: 136.8, careerEconomy: 0 }
      },
      {
        fullName: "Lachlan Beaumont",
        displayName: "L. Beaumont",
        dateOfBirth: "1995-11-20",
        nationality: "Australia",
        countryOfOrigin: "Australia",
        primaryRole: "Wicketkeeper Batter",
        secondaryRole: "Middle-Order Finisher",
        battingHand: "Right-handed",
        bowlingArm: "Right-arm",
        bowlingStyle: "None",
        description: "Safe domestic gloveman with sharp pace-hitting range.",
        biography: "Sample starter profile. Veteran white-ball finisher and tactical captaincy option.",
        publicationStatus: "published",
        isDemoSample: true,
        attributes: { battingSkill: 79, powerHitting: 81, battingConsistency: 77, timing: 78, againstPace: 83, againstSpin: 72, finishingAbility: 82, wicketkeepingSkill: 87, fieldingSkill: 83, fitness: 84, experience: 84, pressureHandling: 82, leadership: 82 },
        market: { basePriceAmount: 65e4, basePriceCurrency: "USD", estimatedMarketValue: 105e4, expectedAuctionDemand: "High", playerTier: "Uncommon", overseasClassification: "Domestic", preferredFormats: ["T20"] },
        form: { currentForm: 79, recentPerformance: 78, potential: 80, injuryRisk: "Low", careerMatches: 96, careerRuns: 2410, careerWickets: 0, careerStrikeRate: 139.2, careerEconomy: 0 }
      },
      {
        fullName: "Jaspreet Singh Gill",
        displayName: "J. Gill",
        dateOfBirth: "1996-06-08",
        nationality: "India",
        countryOfOrigin: "India",
        primaryRole: "Fast Bowler",
        secondaryRole: "Strike Seam Bowler",
        battingHand: "Right-handed",
        bowlingArm: "Right-arm",
        bowlingStyle: "Right-arm fast",
        description: "Skiddy right-arm quick with pinpoint death-over yorkers.",
        biography: "Sample starter profile. Premier Indian pace spearhead capable of breaking partnerships in any phase.",
        publicationStatus: "published",
        isDemoSample: true,
        attributes: { battingSkill: 28, bowlingSkill: 92, paceOrSpinQuality: 92, bowlingAccuracy: 90, swing: 84, seam: 88, variations: 89, yorkerAbility: 94, deathBowling: 95, powerplayBowling: 88, economyControl: 90, wicketTakingAbility: 91, fieldingSkill: 78, fitness: 87, experience: 83, pressureHandling: 91 },
        market: { basePriceAmount: 15e5, basePriceCurrency: "USD", estimatedMarketValue: 255e4, expectedAuctionDemand: "Marquee", playerTier: "Elite", overseasClassification: "Domestic", preferredFormats: ["T20", "ODI"] },
        form: { currentForm: 91, recentPerformance: 90, potential: 92, injuryRisk: "Low", careerMatches: 118, careerRuns: 190, careerWickets: 159, careerStrikeRate: 104.2, careerEconomy: 6.72 }
      },
      {
        fullName: "Andre Cornwallis",
        displayName: "A. Cornwallis",
        dateOfBirth: "1994-09-29",
        nationality: "West Indies",
        countryOfOrigin: "West Indies",
        primaryRole: "Batting All-rounder",
        secondaryRole: "Power Hitter",
        battingHand: "Right-handed",
        bowlingArm: "Right-arm",
        bowlingStyle: "Right-arm fast-medium",
        description: "Ferocious death-overs hitter offering crucial heavy-ball seam overs.",
        biography: "Sample starter profile. Changes games in twelve deliveries with raw clearing power.",
        publicationStatus: "published",
        isDemoSample: true,
        attributes: { battingSkill: 82, powerHitting: 95, battingConsistency: 72, timing: 83, againstPace: 88, againstSpin: 77, finishingAbility: 94, bowlingSkill: 77, paceOrSpinQuality: 78, bowlingAccuracy: 73, variations: 80, deathBowling: 79, economyControl: 73, wicketTakingAbility: 78, fieldingSkill: 84, fitness: 82, experience: 89, pressureHandling: 86 },
        market: { basePriceAmount: 115e4, basePriceCurrency: "USD", estimatedMarketValue: 185e4, expectedAuctionDemand: "Marquee", playerTier: "Rare", overseasClassification: "Overseas", preferredFormats: ["T20"] },
        form: { currentForm: 84, recentPerformance: 82, potential: 84, injuryRisk: "Moderate", careerMatches: 142, careerRuns: 3420, careerWickets: 118, careerStrikeRate: 168.4, careerEconomy: 8.6 }
      },
      {
        fullName: "Hasnain Qureshi",
        displayName: "H. Qureshi",
        dateOfBirth: "2001-03-14",
        nationality: "Pakistan",
        countryOfOrigin: "Pakistan",
        primaryRole: "Fast Bowler",
        secondaryRole: "Express Pace",
        battingHand: "Right-handed",
        bowlingArm: "Right-arm",
        bowlingStyle: "Right-arm fast",
        description: "High-velocity 148 kph pacer with steep bounce.",
        biography: "Sample starter profile. Targets batters on the back foot across hard bouncy pitches.",
        publicationStatus: "published",
        isDemoSample: true,
        attributes: { battingSkill: 25, bowlingSkill: 83, paceOrSpinQuality: 89, bowlingAccuracy: 78, swing: 76, seam: 83, variations: 75, yorkerAbility: 81, deathBowling: 79, powerplayBowling: 84, economyControl: 76, wicketTakingAbility: 85, fieldingSkill: 74, fitness: 86, experience: 62, pressureHandling: 78 },
        market: { basePriceAmount: 6e5, basePriceCurrency: "USD", estimatedMarketValue: 98e4, expectedAuctionDemand: "High", playerTier: "Uncommon", overseasClassification: "Overseas", preferredFormats: ["T20"] },
        form: { currentForm: 80, recentPerformance: 79, potential: 88, injuryRisk: "Low", careerMatches: 49, careerRuns: 105, careerWickets: 67, careerStrikeRate: 112, careerEconomy: 7.8 }
      },
      {
        fullName: "Kagiso Mokoena",
        displayName: "K. Mokoena",
        dateOfBirth: "1997-01-27",
        nationality: "South Africa",
        countryOfOrigin: "South Africa",
        primaryRole: "Fast Bowler",
        secondaryRole: "All-Phase Enforcer",
        battingHand: "Left-handed",
        bowlingArm: "Right-arm",
        bowlingStyle: "Right-arm fast",
        description: "World-class pace attacker striking in powerplay and middle overs.",
        biography: "Sample starter profile. Consistent wicket-taker against top-six batting orders.",
        publicationStatus: "published",
        isDemoSample: true,
        attributes: { battingSkill: 36, bowlingSkill: 89, paceOrSpinQuality: 90, bowlingAccuracy: 87, swing: 82, seam: 89, variations: 83, yorkerAbility: 86, deathBowling: 87, powerplayBowling: 90, economyControl: 84, wicketTakingAbility: 90, fieldingSkill: 80, fitness: 88, experience: 82, pressureHandling: 87 },
        market: { basePriceAmount: 12e5, basePriceCurrency: "USD", estimatedMarketValue: 195e4, expectedAuctionDemand: "Marquee", playerTier: "Elite", overseasClassification: "Overseas", preferredFormats: ["T20", "ODI"] },
        form: { currentForm: 86, recentPerformance: 85, potential: 89, injuryRisk: "Low", careerMatches: 103, careerRuns: 390, careerWickets: 138, careerStrikeRate: 120.5, careerEconomy: 7.65 }
      },
      {
        fullName: "Rishabh Deshmukh",
        displayName: "R. Deshmukh",
        dateOfBirth: "2000-10-05",
        nationality: "India",
        countryOfOrigin: "India",
        primaryRole: "Wicketkeeper Batter",
        secondaryRole: "Middle-Order Counter",
        battingHand: "Left-handed",
        bowlingArm: "Right-arm",
        bowlingStyle: "None",
        description: "Audacious left-handed keeper-batter tearing into spin in middle overs.",
        biography: "Sample starter profile. High-impact domestic and international match-winner.",
        publicationStatus: "published",
        isDemoSample: true,
        attributes: { battingSkill: 87, powerHitting: 89, battingConsistency: 81, timing: 85, againstPace: 84, againstSpin: 90, finishingAbility: 87, wicketkeepingSkill: 84, fieldingSkill: 82, fitness: 84, experience: 78, pressureHandling: 86, leadership: 80 },
        market: { basePriceAmount: 125e4, basePriceCurrency: "USD", estimatedMarketValue: 205e4, expectedAuctionDemand: "Marquee", playerTier: "Elite", overseasClassification: "Domestic", preferredFormats: ["T20", "ODI"] },
        form: { currentForm: 87, recentPerformance: 86, potential: 91, injuryRisk: "Low", careerMatches: 88, careerRuns: 2840, careerWickets: 0, careerStrikeRate: 149.3, careerEconomy: 0 }
      },
      {
        fullName: "Callum MacGregor",
        displayName: "C. MacGregor",
        dateOfBirth: "2001-07-17",
        nationality: "Australia",
        countryOfOrigin: "Australia",
        primaryRole: "Batter",
        secondaryRole: "Top-Order Aggressor",
        battingHand: "Right-handed",
        bowlingArm: "Right-arm",
        bowlingStyle: "None",
        description: "Compact domestic top-order batter scoring fast square of the wicket.",
        biography: "Sample starter profile. Reliable value domestic opener for starter budgets.",
        publicationStatus: "published",
        isDemoSample: true,
        attributes: { battingSkill: 74, powerHitting: 73, battingConsistency: 75, timing: 76, againstPace: 77, againstSpin: 70, finishingAbility: 68, fieldingSkill: 79, fitness: 85, experience: 54, pressureHandling: 73 },
        market: { basePriceAmount: 22e4, basePriceCurrency: "USD", estimatedMarketValue: 52e4, expectedAuctionDemand: "Moderate", playerTier: "Standard", overseasClassification: "Domestic", preferredFormats: ["T20"] },
        form: { currentForm: 76, recentPerformance: 77, potential: 84, injuryRisk: "Low", careerMatches: 37, careerRuns: 980, careerWickets: 0, careerStrikeRate: 134.8, careerEconomy: 0 }
      },
      {
        fullName: "Yashvardhan Jadeja",
        displayName: "Y. Jadeja",
        dateOfBirth: "1995-02-23",
        nationality: "India",
        countryOfOrigin: "India",
        primaryRole: "Bowling All-rounder",
        secondaryRole: "Electric Fielder",
        battingHand: "Left-handed",
        bowlingArm: "Left-arm",
        bowlingStyle: "Left-arm orthodox",
        description: "Three-dimensional spin all-rounder and premier boundary-rider.",
        biography: "Sample starter profile. Saves 15 runs in the field while rushing through tight overs.",
        publicationStatus: "published",
        isDemoSample: true,
        attributes: { battingSkill: 76, powerHitting: 79, battingConsistency: 75, timing: 76, againstPace: 74, againstSpin: 80, finishingAbility: 82, bowlingSkill: 83, paceOrSpinQuality: 81, bowlingAccuracy: 88, variations: 78, economyControl: 87, wicketTakingAbility: 80, fieldingSkill: 94, catching: 92, groundFielding: 95, throwingAccuracy: 94, fitness: 91, experience: 86, pressureHandling: 85 },
        market: { basePriceAmount: 105e4, basePriceCurrency: "USD", estimatedMarketValue: 17e5, expectedAuctionDemand: "High", playerTier: "Rare", overseasClassification: "Domestic", preferredFormats: ["T20", "ODI"] },
        form: { currentForm: 83, recentPerformance: 82, potential: 84, injuryRisk: "Low", careerMatches: 124, careerRuns: 1960, careerWickets: 112, careerStrikeRate: 137.4, careerEconomy: 6.95 }
      },
      {
        fullName: "Adam Fairweather",
        displayName: "A. Fairweather",
        dateOfBirth: "1999-06-11",
        nationality: "Australia",
        countryOfOrigin: "Australia",
        primaryRole: "Spin Bowler",
        secondaryRole: "Leg-Spin Specialist",
        battingHand: "Right-handed",
        bowlingArm: "Right-arm",
        bowlingStyle: "Right-arm leg-break",
        description: "Attacking domestic leg-spinner tossing high-spin googly variations.",
        biography: "Sample starter profile. Strikes consistently between overs 7 and 15.",
        publicationStatus: "published",
        isDemoSample: true,
        attributes: { battingSkill: 34, bowlingSkill: 80, paceOrSpinQuality: 82, bowlingAccuracy: 77, variations: 85, economyControl: 78, wicketTakingAbility: 84, fieldingSkill: 76, fitness: 83, experience: 63, pressureHandling: 77 },
        market: { basePriceAmount: 35e4, basePriceCurrency: "USD", estimatedMarketValue: 74e4, expectedAuctionDemand: "Moderate", playerTier: "Uncommon", overseasClassification: "Domestic", preferredFormats: ["T20"] },
        form: { currentForm: 78, recentPerformance: 80, potential: 85, injuryRisk: "Low", careerMatches: 52, careerRuns: 165, careerWickets: 68, careerStrikeRate: 108.4, careerEconomy: 7.45 }
      },
      {
        fullName: "Benjamyn Stokeson",
        displayName: "B. Stokeson",
        dateOfBirth: "1996-12-01",
        nationality: "England",
        countryOfOrigin: "England",
        primaryRole: "Batting All-rounder",
        secondaryRole: "Clutch Captain",
        battingHand: "Left-handed",
        bowlingArm: "Right-arm",
        bowlingStyle: "Right-arm fast-medium",
        description: "Big-match left-handed all-rounder thriving under final-over heat.",
        biography: "Sample starter profile. Combines championship leadership with seam-bowling impact.",
        publicationStatus: "published",
        isDemoSample: true,
        attributes: { battingSkill: 86, powerHitting: 88, battingConsistency: 82, timing: 85, againstPace: 87, againstSpin: 82, finishingAbility: 89, bowlingSkill: 78, paceOrSpinQuality: 79, bowlingAccuracy: 77, variations: 78, deathBowling: 79, economyControl: 76, wicketTakingAbility: 79, fieldingSkill: 86, fitness: 85, experience: 88, pressureHandling: 94, leadership: 92 },
        market: { basePriceAmount: 135e4, basePriceCurrency: "USD", estimatedMarketValue: 225e4, expectedAuctionDemand: "Marquee", playerTier: "Elite", overseasClassification: "Overseas", preferredFormats: ["T20", "100-Ball"] },
        form: { currentForm: 86, recentPerformance: 85, potential: 87, injuryRisk: "Moderate", careerMatches: 109, careerRuns: 2890, careerWickets: 84, careerStrikeRate: 143.6, careerEconomy: 8.15 }
      },
      {
        fullName: "Devendra Chahar",
        displayName: "D. Chahar",
        dateOfBirth: "2002-09-19",
        nationality: "India",
        countryOfOrigin: "India",
        primaryRole: "Fast Bowler",
        secondaryRole: "Powerplay Swing",
        battingHand: "Right-handed",
        bowlingArm: "Right-arm",
        bowlingStyle: "Right-arm medium-fast",
        description: "New-ball swing specialist moving the seam both ways early.",
        biography: "Sample starter profile. Cost-effective domestic powerplay wicket-taker.",
        publicationStatus: "published",
        isDemoSample: true,
        attributes: { battingSkill: 45, powerHitting: 52, bowlingSkill: 76, paceOrSpinQuality: 75, bowlingAccuracy: 80, swing: 86, seam: 78, powerplayBowling: 84, economyControl: 78, wicketTakingAbility: 77, fieldingSkill: 74, fitness: 82, experience: 52, pressureHandling: 74 },
        market: { basePriceAmount: 24e4, basePriceCurrency: "USD", estimatedMarketValue: 58e4, expectedAuctionDemand: "Moderate", playerTier: "Standard", overseasClassification: "Domestic", preferredFormats: ["T20"] },
        form: { currentForm: 77, recentPerformance: 76, potential: 86, injuryRisk: "Low", careerMatches: 34, careerRuns: 240, careerWickets: 43, careerStrikeRate: 126, careerEconomy: 7.62 }
      },
      {
        fullName: "Wanindu Perera",
        displayName: "W. Perera",
        dateOfBirth: "1998-07-29",
        nationality: "Sri Lanka",
        countryOfOrigin: "Sri Lanka",
        primaryRole: "Bowling All-rounder",
        secondaryRole: "Mystery Spin Attack",
        battingHand: "Right-handed",
        bowlingArm: "Right-arm",
        bowlingStyle: "Right-arm leg-break",
        description: "Dynamic wrist-spinner who strikes at a rapid clip down the order.",
        biography: "Sample starter profile. Dual threat on turning surfaces and compact grounds.",
        publicationStatus: "published",
        isDemoSample: true,
        attributes: { battingSkill: 66, powerHitting: 75, battingConsistency: 63, timing: 68, bowlingSkill: 87, paceOrSpinQuality: 88, bowlingAccuracy: 84, variations: 91, economyControl: 84, wicketTakingAbility: 90, fieldingSkill: 83, fitness: 86, experience: 76, pressureHandling: 83 },
        market: { basePriceAmount: 95e4, basePriceCurrency: "USD", estimatedMarketValue: 155e4, expectedAuctionDemand: "High", playerTier: "Rare", overseasClassification: "Overseas", preferredFormats: ["T20", "ODI"] },
        form: { currentForm: 84, recentPerformance: 85, potential: 88, injuryRisk: "Low", careerMatches: 92, careerRuns: 1120, careerWickets: 124, careerStrikeRate: 141.5, careerEconomy: 7.05 }
      },
      {
        fullName: "Samir Bhosale",
        displayName: "S. Bhosale",
        dateOfBirth: "2003-01-11",
        nationality: "India",
        countryOfOrigin: "India",
        primaryRole: "Wicketkeeper Batter",
        secondaryRole: "Reserve Keeper",
        battingHand: "Right-handed",
        bowlingArm: "Right-arm",
        bowlingStyle: "None",
        description: "Athletic young domestic keeper with crisp sweep and reverse-sweep timing.",
        biography: "Sample starter profile. High-upside budget keeper option for squad balance.",
        publicationStatus: "published",
        isDemoSample: true,
        attributes: { battingSkill: 72, powerHitting: 74, battingConsistency: 70, timing: 74, againstSpin: 77, wicketkeepingSkill: 81, fieldingSkill: 79, fitness: 86, experience: 45, pressureHandling: 72 },
        market: { basePriceAmount: 2e5, basePriceCurrency: "USD", estimatedMarketValue: 46e4, expectedAuctionDemand: "Moderate", playerTier: "Standard", overseasClassification: "Domestic", preferredFormats: ["T20"] },
        form: { currentForm: 75, recentPerformance: 76, potential: 87, injuryRisk: "Low", careerMatches: 22, careerRuns: 540, careerWickets: 0, careerStrikeRate: 136.4, careerEconomy: 0 }
      },
      {
        fullName: "Nathaniel Greenaway",
        displayName: "N. Greenaway",
        dateOfBirth: "1999-05-03",
        nationality: "Australia",
        countryOfOrigin: "Australia",
        primaryRole: "Batting All-rounder",
        secondaryRole: "Seam-Up All-Rounder",
        battingHand: "Right-handed",
        bowlingArm: "Right-arm",
        bowlingStyle: "Right-arm fast-medium",
        description: "Tall domestic all-rounder hitting straight sixes and bowling heavy lengths.",
        biography: "Sample starter profile. Offers genuine domestic pace-bowling cover in the top five.",
        publicationStatus: "published",
        isDemoSample: true,
        attributes: { battingSkill: 80, powerHitting: 84, battingConsistency: 77, timing: 80, againstPace: 82, bowlingSkill: 74, paceOrSpinQuality: 76, bowlingAccuracy: 74, economyControl: 73, wicketTakingAbility: 75, fieldingSkill: 82, fitness: 88, experience: 68, pressureHandling: 79 },
        market: { basePriceAmount: 75e4, basePriceCurrency: "USD", estimatedMarketValue: 122e4, expectedAuctionDemand: "High", playerTier: "Uncommon", overseasClassification: "Domestic", preferredFormats: ["T20", "ODI"] },
        form: { currentForm: 81, recentPerformance: 80, potential: 88, injuryRisk: "Low", careerMatches: 58, careerRuns: 1410, careerWickets: 44, careerStrikeRate: 144.2, careerEconomy: 8.2 }
      },
      {
        fullName: "Harpreet Brar-Gill",
        displayName: "H. Brar-Gill",
        dateOfBirth: "1998-08-16",
        nationality: "India",
        countryOfOrigin: "India",
        primaryRole: "Spin Bowler",
        secondaryRole: "Powerplay Finger Spinner",
        battingHand: "Left-handed",
        bowlingArm: "Left-arm",
        bowlingStyle: "Left-arm orthodox",
        description: "Disciplined left-arm spinner who dries up scoring against right-handers.",
        biography: "Sample starter profile. Economical domestic spin anchor.",
        publicationStatus: "published",
        isDemoSample: true,
        attributes: { battingSkill: 48, powerHitting: 56, bowlingSkill: 77, paceOrSpinQuality: 76, bowlingAccuracy: 83, variations: 75, economyControl: 84, wicketTakingAbility: 75, fieldingSkill: 78, fitness: 84, experience: 60, pressureHandling: 76 },
        market: { basePriceAmount: 25e4, basePriceCurrency: "USD", estimatedMarketValue: 59e4, expectedAuctionDemand: "Moderate", playerTier: "Standard", overseasClassification: "Domestic", preferredFormats: ["T20"] },
        form: { currentForm: 77, recentPerformance: 75, potential: 82, injuryRisk: "Low", careerMatches: 47, careerRuns: 330, careerWickets: 51, careerStrikeRate: 122, careerEconomy: 6.88 }
      },
      // Unpublished Draft / Pending Review / Rejected starter batch samples (hidden from /players!)
      {
        fullName: "Shamarie Josephson",
        displayName: "S. Josephson",
        dateOfBirth: "2000-08-31",
        nationality: "West Indies",
        countryOfOrigin: "West Indies",
        primaryRole: "Fast Bowler",
        secondaryRole: "Powerplay Enforcer",
        battingHand: "Right-handed",
        bowlingArm: "Right-arm",
        bowlingStyle: "Right-arm fast",
        description: "Express pace prospect currently undergoing scouting review.",
        biography: "Draft sample player awaiting approval in the Season I Inaugural Prospect Intake.",
        publicationStatus: "pending_review",
        isDemoSample: true,
        adminNotes: "Verify recent workload metrics before final approval.",
        attributes: {
          battingSkill: 34,
          powerHitting: 44,
          battingConsistency: 30,
          timing: 35,
          againstPace: 36,
          againstSpin: 28,
          finishingAbility: 38,
          runningBetweenWickets: 65,
          bowlingSkill: 83,
          paceOrSpinQuality: 88,
          bowlingAccuracy: 77,
          swing: 75,
          seam: 82,
          variations: 72,
          yorkerAbility: 79,
          deathBowling: 78,
          powerplayBowling: 84,
          economyControl: 74,
          wicketTakingAbility: 85,
          fieldingSkill: 74,
          catching: 72,
          groundFielding: 75,
          throwingAccuracy: 78,
          wicketkeepingSkill: 10,
          fitness: 84,
          stamina: 81,
          experience: 52,
          pressureHandling: 76,
          leadership: 50
        },
        market: {
          basePriceAmount: 5e5,
          basePriceCurrency: "USD",
          estimatedMarketValue: 9e5,
          expectedAuctionDemand: "High",
          playerTier: "Uncommon",
          overseasClassification: "Overseas"
        },
        form: { currentForm: 81, recentPerformance: 82, potential: 89, injuryRisk: "Moderate", careerMatches: 26, careerRuns: 140, careerWickets: 39, careerStrikeRate: 121, careerEconomy: 7.95 }
      },
      {
        fullName: "Tariq Mahmood",
        displayName: "T. Mahmood",
        dateOfBirth: "2001-04-03",
        nationality: "Bangladesh",
        countryOfOrigin: "Bangladesh",
        primaryRole: "Batting All-rounder",
        secondaryRole: "Part-Time Spin",
        battingHand: "Left-handed",
        bowlingArm: "Left-arm",
        bowlingStyle: "Left-arm orthodox",
        description: "Top-order left-hander with handy spin overs.",
        biography: "Draft sample player currently staged in draft status.",
        publicationStatus: "draft",
        isDemoSample: true,
        attributes: {
          battingSkill: 74,
          powerHitting: 72,
          battingConsistency: 71,
          timing: 75,
          againstPace: 70,
          againstSpin: 78,
          finishingAbility: 70,
          runningBetweenWickets: 76,
          bowlingSkill: 65,
          paceOrSpinQuality: 64,
          bowlingAccuracy: 68,
          variations: 66,
          economyControl: 69,
          wicketTakingAbility: 64,
          fieldingSkill: 75,
          catching: 74,
          groundFielding: 76,
          throwingAccuracy: 74,
          wicketkeepingSkill: 12,
          fitness: 78,
          stamina: 79,
          experience: 55,
          pressureHandling: 71,
          leadership: 58
        },
        market: {
          basePriceAmount: 25e4,
          basePriceCurrency: "USD",
          estimatedMarketValue: 45e4,
          expectedAuctionDemand: "Moderate",
          playerTier: "Standard",
          overseasClassification: "Overseas"
        },
        form: { currentForm: 73, recentPerformance: 72, potential: 82, injuryRisk: "Low", careerMatches: 33, careerRuns: 810, careerWickets: 24, careerStrikeRate: 132.4, careerEconomy: 7.3 }
      },
      {
        fullName: "Caleb Thornton",
        displayName: "C. Thornton",
        dateOfBirth: "1997-10-11",
        nationality: "Australia",
        countryOfOrigin: "Australia",
        primaryRole: "Wicketkeeper Batter",
        secondaryRole: "Backup Wicketkeeper",
        battingHand: "Right-handed",
        bowlingArm: "Right-arm",
        bowlingStyle: "None",
        description: "Domestic wicketkeeper requiring attribute calibration.",
        biography: "Sample rejected draft entry demonstrating rejection & resubmission workflow.",
        publicationStatus: "rejected",
        isDemoSample: true,
        adminNotes: "Wicketkeeping rating needs verification against last domestic season.",
        attributes: {
          battingSkill: 70,
          powerHitting: 73,
          battingConsistency: 68,
          timing: 71,
          againstPace: 72,
          againstSpin: 65,
          finishingAbility: 70,
          runningBetweenWickets: 75,
          bowlingSkill: 10,
          paceOrSpinQuality: 10,
          bowlingAccuracy: 10,
          variations: 10,
          economyControl: 10,
          wicketTakingAbility: 10,
          fieldingSkill: 74,
          catching: 76,
          groundFielding: 72,
          throwingAccuracy: 74,
          wicketkeepingSkill: 71,
          fitness: 80,
          stamina: 78,
          experience: 64,
          pressureHandling: 70,
          leadership: 60
        },
        market: {
          basePriceAmount: 2e5,
          basePriceCurrency: "USD",
          estimatedMarketValue: 35e4,
          expectedAuctionDemand: "Low",
          playerTier: "Standard",
          overseasClassification: "Domestic"
        },
        form: { currentForm: 66, recentPerformance: 65, potential: 75, injuryRisk: "Low", careerMatches: 44, careerRuns: 990, careerWickets: 0, careerStrikeRate: 130.8, careerEconomy: 0 }
      },
      {
        fullName: "Nikhil Varma",
        displayName: "N. Varma",
        dateOfBirth: "2002-05-07",
        nationality: "India",
        countryOfOrigin: "India",
        primaryRole: "Bowling All-rounder",
        secondaryRole: "Middle-Order Enforcer",
        battingHand: "Right-handed",
        bowlingArm: "Right-arm",
        bowlingStyle: "Right-arm off-break",
        description: "Versatile domestic utility player ready for batch review.",
        biography: "Draft sample player awaiting submission to review.",
        publicationStatus: "draft",
        isDemoSample: true,
        attributes: {
          battingSkill: 68,
          powerHitting: 72,
          battingConsistency: 66,
          timing: 69,
          againstPace: 66,
          againstSpin: 71,
          finishingAbility: 72,
          runningBetweenWickets: 78,
          bowlingSkill: 75,
          paceOrSpinQuality: 74,
          bowlingAccuracy: 77,
          variations: 76,
          economyControl: 76,
          wicketTakingAbility: 74,
          fieldingSkill: 80,
          catching: 80,
          groundFielding: 81,
          throwingAccuracy: 79,
          wicketkeepingSkill: 12,
          fitness: 84,
          stamina: 83,
          experience: 49,
          pressureHandling: 73,
          leadership: 58
        },
        market: {
          basePriceAmount: 22e4,
          basePriceCurrency: "USD",
          estimatedMarketValue: 48e4,
          expectedAuctionDemand: "Moderate",
          playerTier: "Standard",
          overseasClassification: "Domestic"
        },
        form: { currentForm: 77, recentPerformance: 76, potential: 85, injuryRisk: "Low", careerMatches: 31, careerRuns: 520, careerWickets: 34, careerStrikeRate: 134.5, careerEconomy: 7.2 }
      }
    ];
    const createdPlayers = [];
    for (const s of sampleInputs) {
      const rec = this.buildPlayerRecord(s, void 0, "system@cricketauctionarena.internal");
      rec.isDemoSample = true;
      this.players.set(rec.id, rec);
      createdPlayers.push(rec);
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const batchId = crypto.randomUUID();
    this.batches.set(batchId, {
      id: batchId,
      batchCode: "BATCH-001",
      batchName: "Season I \u2014 Inaugural Prospect Intake",
      description: "Sample draft batch demonstrating pending review, draft, and rejection workflows.",
      associatedLeague: "Southern Bash Championship",
      associatedSeason: "Season I",
      status: "pending_review",
      createdByEmail: "system@cricketauctionarena.internal",
      createdAt: now,
      updatedAt: now
    });
    for (const p of createdPlayers) {
      if (p.publicationStatus === "published") continue;
      const entryId = crypto.randomUUID();
      this.draftEntries.set(entryId, {
        id: entryId,
        batchId,
        playerId: p.id,
        draftStatus: p.publicationStatus,
        rejectionReason: p.publicationStatus === "rejected" ? "Wicketkeeping skill and recent domestic stats require recalibration before approval." : "",
        adminNotes: p.adminNotes,
        reviewedByEmail: p.publicationStatus === "rejected" ? "system@cricketauctionarena.internal" : null,
        reviewedAt: p.publicationStatus === "rejected" ? now : null,
        createdAt: now,
        updatedAt: now
      });
    }
    const firstPending = createdPlayers.find((p) => p.publicationStatus === "pending_review") ?? createdPlayers[0];
    this.revisions.push({
      id: crypto.randomUUID(),
      playerId: firstPending.id,
      batchId,
      actorEmail: "system@cricketauctionarena.internal",
      action: "DRAFT_SUBMIT_REVIEW",
      previousStatus: "draft",
      newStatus: "pending_review",
      summary: `Sample starter batch initialized with 24 published and 4 staged draft prospects.`,
      createdAt: now
    });
  }
};
var playerStore = new PlayerDatabaseStore();

// server/auctionEngine.ts
import crypto6 from "node:crypto";

// server/ai/aiPersonalityService.ts
import crypto2 from "node:crypto";
var AiPersonalityService = class {
  constructor() {
    this.personas = /* @__PURE__ */ new Map();
    this.difficultyConfigs = /* @__PURE__ */ new Map();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    this.valuationWeights = {
      overallRatingWeight: 0.34,
      roleRatingWeight: 0.24,
      potentialWeight: 0.14,
      formWeight: 0.12,
      experienceFitnessWeight: 0.16,
      scarcityMultiplier: 1.18,
      squadNeedBoost: 1.24,
      competitionInflationFactor: 1.08,
      updatedByEmail: null,
      updatedAt: now
    };
    this.strategyConfig = {
      earlyPhasePurseCapPct: 0.48,
      latePhaseBargainThresholdPct: 0.85,
      heavyEarlySpendThresholdPct: 0.52,
      heavyEarlySpendBrakeFactor: 0.78,
      paceDepthTarget: 2,
      spinDepthTarget: 1,
      battingDepthTarget: 3,
      wicketkeeperTarget: 1,
      updatedByEmail: null,
      updatedAt: now
    };
    this.seedDefaults(now);
  }
  seedDefaults(now) {
    const defaultPersonas = [
      {
        id: "persona-aggressive",
        code: "AGGRESSIVE_OWNER",
        name: "Aggressive Owner",
        archetype: "Star Hunter",
        description: "Pursues Elite marquee icons relentlessly, welcomes intense bidding wars, and accepts higher valuation premiums early.",
        riskTolerance: 0.88,
        biddingAggression: 0.92,
        budgetDiscipline: 0.34,
        biddingWarPropensity: 0.88,
        overpayLimitPct: 26,
        shortTermVsLongTerm: 0.78,
        preferredAgeMin: 23,
        preferredAgeMax: 33,
        preferredTiers: ["Elite", "Rare"],
        roleWeights: {
          Batter: 1.24,
          "Wicketkeeper Batter": 1.12,
          "Batting All-rounder": 1.18,
          "Bowling All-rounder": 1.08,
          "Fast Bowler": 1.12,
          "Spin Bowler": 0.95
        },
        overseasWeight: 1.22,
        potentialWeight: 0.92,
        formWeight: 1.18,
        experienceWeight: 1.14,
        isActive: true,
        updatedAt: now
      },
      {
        id: "persona-tactical",
        code: "TACTICAL_MANAGER",
        name: "Tactical Manager",
        archetype: "Balanced Strategist",
        description: "Balances purse efficiency with structural role balance, avoiding irrational price spikes while filling core squad gaps.",
        riskTolerance: 0.52,
        biddingAggression: 0.56,
        budgetDiscipline: 0.82,
        biddingWarPropensity: 0.42,
        overpayLimitPct: 10,
        shortTermVsLongTerm: 0.55,
        preferredAgeMin: 22,
        preferredAgeMax: 32,
        preferredTiers: ["Elite", "Rare", "Uncommon"],
        roleWeights: {
          Batter: 1.06,
          "Wicketkeeper Batter": 1.14,
          "Batting All-rounder": 1.16,
          "Bowling All-rounder": 1.14,
          "Fast Bowler": 1.08,
          "Spin Bowler": 1.06
        },
        overseasWeight: 1.04,
        potentialWeight: 1.06,
        formWeight: 1.1,
        experienceWeight: 1.08,
        isActive: true,
        updatedAt: now
      },
      {
        id: "persona-bowling",
        code: "BOWLING_SPECIALIST",
        name: "Bowling Specialist",
        archetype: "Attack Architect",
        description: "Prioritizes lethal fast bowlers, death-over specialists, wrist spinners, and bowling all-rounders before allocating bat budgets.",
        riskTolerance: 0.62,
        biddingAggression: 0.68,
        budgetDiscipline: 0.72,
        biddingWarPropensity: 0.58,
        overpayLimitPct: 16,
        shortTermVsLongTerm: 0.64,
        preferredAgeMin: 21,
        preferredAgeMax: 33,
        preferredTiers: ["Elite", "Rare", "Uncommon"],
        roleWeights: {
          Batter: 0.88,
          "Wicketkeeper Batter": 0.95,
          "Batting All-rounder": 0.98,
          "Bowling All-rounder": 1.24,
          "Fast Bowler": 1.36,
          "Spin Bowler": 1.28
        },
        overseasWeight: 1.08,
        potentialWeight: 1.04,
        formWeight: 1.12,
        experienceWeight: 1.06,
        isActive: true,
        updatedAt: now
      },
      {
        id: "persona-future",
        code: "FUTURE_BUILDER",
        name: "Future Builder",
        archetype: "Youth & Potential Scout",
        description: "Targets high-potential U26 talent, dynamic all-rounders, and undervalued rising prospects with multi-season upside.",
        riskTolerance: 0.58,
        biddingAggression: 0.54,
        budgetDiscipline: 0.78,
        biddingWarPropensity: 0.45,
        overpayLimitPct: 14,
        shortTermVsLongTerm: 0.18,
        preferredAgeMin: 18,
        preferredAgeMax: 25,
        preferredTiers: ["Rare", "Uncommon", "Standard"],
        roleWeights: {
          Batter: 1.08,
          "Wicketkeeper Batter": 1.06,
          "Batting All-rounder": 1.18,
          "Bowling All-rounder": 1.16,
          "Fast Bowler": 1.12,
          "Spin Bowler": 1.1
        },
        overseasWeight: 0.96,
        potentialWeight: 1.38,
        formWeight: 1.02,
        experienceWeight: 0.82,
        isActive: true,
        updatedAt: now
      },
      {
        id: "persona-budget",
        code: "BUDGET_CONTROLLER",
        name: "Budget Controller",
        archetype: "Moneyball Disciplinarian",
        description: "Refuses inflated bidding wars, protects late-round cash reserves, and dominates value pickups in accelerated rounds.",
        riskTolerance: 0.25,
        biddingAggression: 0.32,
        budgetDiscipline: 0.95,
        biddingWarPropensity: 0.18,
        overpayLimitPct: 4,
        shortTermVsLongTerm: 0.45,
        preferredAgeMin: 21,
        preferredAgeMax: 34,
        preferredTiers: ["Uncommon", "Standard", "Rare"],
        roleWeights: {
          Batter: 1,
          "Wicketkeeper Batter": 1.04,
          "Batting All-rounder": 1.08,
          "Bowling All-rounder": 1.08,
          "Fast Bowler": 1.02,
          "Spin Bowler": 1.04
        },
        overseasWeight: 0.92,
        potentialWeight: 1.06,
        formWeight: 1.05,
        experienceWeight: 1,
        isActive: true,
        updatedAt: now
      }
    ];
    for (const p of defaultPersonas) {
      this.personas.set(p.id, p);
    }
    const difficulties = [
      {
        difficulty: "Easy",
        valuationAccuracy: 0.74,
        valuationNoisePct: 0.14,
        maxPurseShareSinglePlayer: 0.34,
        reserveSafetyMultiplier: 1.25,
        adaptationSpeed: 0.35,
        latePhaseBargainHunter: false,
        pivotAfterOutbidCount: 4,
        updatedByEmail: null,
        updatedAt: now
      },
      {
        difficulty: "Normal",
        valuationAccuracy: 0.85,
        valuationNoisePct: 0.08,
        maxPurseShareSinglePlayer: 0.42,
        reserveSafetyMultiplier: 1.08,
        adaptationSpeed: 0.62,
        latePhaseBargainHunter: true,
        pivotAfterOutbidCount: 3,
        updatedByEmail: null,
        updatedAt: now
      },
      {
        difficulty: "Hard",
        valuationAccuracy: 0.93,
        valuationNoisePct: 0.05,
        maxPurseShareSinglePlayer: 0.5,
        reserveSafetyMultiplier: 1,
        adaptationSpeed: 0.84,
        latePhaseBargainHunter: true,
        pivotAfterOutbidCount: 2,
        updatedByEmail: null,
        updatedAt: now
      },
      {
        difficulty: "Expert",
        valuationAccuracy: 0.98,
        valuationNoisePct: 0.025,
        maxPurseShareSinglePlayer: 0.58,
        reserveSafetyMultiplier: 0.94,
        adaptationSpeed: 0.96,
        latePhaseBargainHunter: true,
        pivotAfterOutbidCount: 2,
        updatedByEmail: null,
        updatedAt: now
      }
    ];
    for (const d of difficulties) {
      this.difficultyConfigs.set(d.difficulty, d);
    }
  }
  listPersonas(includeInactive = true) {
    return Array.from(this.personas.values()).filter((p) => includeInactive || p.isActive);
  }
  getPersonaById(id) {
    return this.personas.get(id) ?? null;
  }
  createPersona(input) {
    const created = {
      ...input,
      id: `persona-${crypto2.randomUUID().slice(0, 8)}`,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.personas.set(created.id, created);
    return created;
  }
  updatePersona(id, patch) {
    const existing = this.personas.get(id);
    if (!existing) return null;
    const updated = {
      ...existing,
      ...patch,
      roleWeights: patch.roleWeights ? { ...existing.roleWeights, ...patch.roleWeights } : existing.roleWeights,
      id: existing.id,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.personas.set(id, updated);
    return updated;
  }
  listDifficultyConfigs() {
    return ["Easy", "Normal", "Hard", "Expert"].map(
      (level) => this.difficultyConfigs.get(level)
    );
  }
  getDifficultyConfig(difficulty) {
    return this.difficultyConfigs.get(difficulty) ?? this.difficultyConfigs.get("Normal");
  }
  updateDifficultyConfig(difficulty, patch, actorEmail) {
    const existing = this.getDifficultyConfig(difficulty);
    const updated = {
      ...existing,
      ...patch,
      difficulty: existing.difficulty,
      updatedByEmail: actorEmail,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.difficultyConfigs.set(difficulty, updated);
    return updated;
  }
  getValuationWeights() {
    return this.valuationWeights;
  }
  updateValuationWeights(patch, actorEmail) {
    this.valuationWeights = {
      ...this.valuationWeights,
      ...patch,
      updatedByEmail: actorEmail,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    return this.valuationWeights;
  }
  getStrategyConfig() {
    return this.strategyConfig;
  }
  updateStrategyConfig(patch, actorEmail) {
    this.strategyConfig = {
      ...this.strategyConfig,
      ...patch,
      updatedByEmail: actorEmail,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    return this.strategyConfig;
  }
  assignPersonaForSeat(seatIndex) {
    const active = this.listPersonas(false);
    const pool = active.length > 0 ? active : this.listPersonas(true);
    return pool[seatIndex % pool.length];
  }
  createFranchiseProfile(params) {
    const persona = (params.explicitPersonaId ? this.getPersonaById(params.explicitPersonaId) : null) ?? this.assignPersonaForSeat(params.seatIndex);
    return {
      franchiseId: params.franchiseId,
      franchiseName: params.franchiseName,
      personaId: persona.id,
      personaName: persona.name,
      archetype: persona.archetype,
      difficulty: params.difficulty,
      pursuedPlayerIds: [],
      outbidPlayerIds: [],
      failedPursuitCount: 0,
      bidsPlacedCount: 0,
      lotsWonCount: 0,
      heavyEarlySpendTriggered: false,
      pivotedRoles: []
    };
  }
};
var aiPersonalityService = new AiPersonalityService();

// server/ai/aiBiddingDecisionService.ts
import crypto3 from "node:crypto";

// server/ai/aiAuctionAdaptationService.ts
var AiAuctionAdaptationService = class {
  determineLifecyclePhase(params) {
    if (params.currentRound > 1) return "Late";
    const progress = params.totalLots > 0 ? params.currentLotIndex / params.totalLots : 0;
    const squadFillRatio = params.rules.maxSquadSize > 0 ? params.franchise.squadCount / params.rules.maxSquadSize : 0;
    if (progress < 0.33 && squadFillRatio < 0.45) return "Early";
    if (progress < 0.7 && squadFillRatio < 0.8) return "Middle";
    return "Late";
  }
  evaluateAdaptation(params) {
    const { phase, franchise, profile, persona, difficultyCfg, strategy, lot, rules } = params;
    const spentPct = franchise.totalSpent / Math.max(1, franchise.initialPurse);
    const heavyEarlySpendBrake = phase !== "Late" && spentPct >= strategy.heavyEarlySpendThresholdPct && franchise.squadCount <= Math.max(1, Math.floor(rules.minSquadSize * 0.65));
    if (heavyEarlySpendBrake) {
      profile.heavyEarlySpendTriggered = true;
    }
    let phaseBudgetMultiplier = 1;
    const personaPurseTolerance = 0.85 + persona.riskTolerance * 0.36 - persona.budgetDiscipline * 0.14;
    let maxPurseShareRatio = Math.max(
      0.24,
      Math.min(0.75, difficultyCfg.maxPurseShareSinglePlayer * personaPurseTolerance)
    );
    if (phase === "Early") {
      phaseBudgetMultiplier = 0.92 + persona.biddingAggression * 0.16;
      maxPurseShareRatio = Math.min(
        maxPurseShareRatio,
        strategy.earlyPhasePurseCapPct + persona.riskTolerance * 0.14 - persona.budgetDiscipline * 0.08
      );
    } else if (phase === "Middle") {
      phaseBudgetMultiplier = 1 + (franchise.squadCount < rules.minSquadSize ? 0.06 : 0);
    } else {
      if (franchise.squadCount < rules.minSquadSize) {
        phaseBudgetMultiplier = 1.15 + difficultyCfg.adaptationSpeed * 0.1;
        maxPurseShareRatio = Math.max(maxPurseShareRatio, 0.72);
      } else if (difficultyCfg.latePhaseBargainHunter) {
        phaseBudgetMultiplier = strategy.latePhaseBargainThresholdPct;
        maxPurseShareRatio = Math.min(0.32, maxPurseShareRatio);
      }
    }
    if (heavyEarlySpendBrake) {
      phaseBudgetMultiplier *= strategy.heavyEarlySpendBrakeFactor;
      maxPurseShareRatio = Math.min(maxPurseShareRatio, 0.34);
    }
    const shouldPivotToTarget = profile.failedPursuitCount >= difficultyCfg.pivotAfterOutbidCount && franchise.roleCounts[lot.player.primaryRole] === 0;
    if (shouldPivotToTarget && !profile.pivotedRoles.includes(lot.player.primaryRole)) {
      profile.pivotedRoles.push(lot.player.primaryRole);
    }
    if (shouldPivotToTarget) {
      phaseBudgetMultiplier *= 1.08 + difficultyCfg.adaptationSpeed * 0.06;
    }
    const bargainHuntMode = phase === "Late" && franchise.squadCount >= rules.minSquadSize && difficultyCfg.latePhaseBargainHunter;
    const biddingWarWillingness = Math.max(
      0.1,
      Math.min(
        1,
        persona.biddingWarPropensity * (heavyEarlySpendBrake ? 0.65 : 1) + (difficultyCfg.difficulty === "Expert" ? 0.1 : difficultyCfg.difficulty === "Easy" ? -0.15 : 0)
      )
    );
    const adaptationNote = heavyEarlySpendBrake ? "Preserving remaining budget after heavy early spend." : shouldPivotToTarget ? `Pivoting focus toward ${lot.player.primaryRole} after contested losses.` : bargainHuntMode ? "Seeking late-round value below estimated market rate." : `${phase}-phase ${persona.archetype.toLowerCase()} posture.`;
    return {
      phase,
      phaseBudgetMultiplier: Number(phaseBudgetMultiplier.toFixed(3)),
      heavyEarlySpendBrake,
      shouldPivotToTarget,
      bargainHuntMode,
      biddingWarWillingness: Number(biddingWarWillingness.toFixed(2)),
      maxPurseShareRatio: Number(maxPurseShareRatio.toFixed(3)),
      adaptationNote
    };
  }
};
var aiAuctionAdaptationService = new AiAuctionAdaptationService();

// server/ai/aiPlayerValuationService.ts
function computePrimaryRoleAttributeScore(player) {
  const a = player.attributes;
  const role = player.primaryRole;
  switch (role) {
    case "Batter":
      return a.battingSkill * 0.4 + a.battingConsistency * 0.25 + a.powerHitting * 0.2 + a.timing * 0.15;
    case "Wicketkeeper Batter":
      return a.battingSkill * 0.4 + a.wicketkeepingSkill * 0.35 + a.catching * 0.15 + a.pressureHandling * 0.1;
    case "Batting All-rounder":
      return a.battingSkill * 0.45 + a.bowlingSkill * 0.25 + a.finishingAbility * 0.15 + a.fitness * 0.15;
    case "Bowling All-rounder":
      return a.bowlingSkill * 0.45 + a.battingSkill * 0.25 + a.wicketTakingAbility * 0.15 + a.economyControl * 0.15;
    case "Fast Bowler":
      return a.bowlingSkill * 0.3 + a.paceOrSpinQuality * 0.25 + a.deathBowling * 0.25 + a.wicketTakingAbility * 0.2;
    case "Spin Bowler":
      return a.bowlingSkill * 0.3 + a.paceOrSpinQuality * 0.25 + a.economyControl * 0.25 + a.variations * 0.2;
  }
}
var AiPlayerValuationService = class {
  evaluatePlayer(params) {
    const {
      franchise,
      persona,
      difficultyCfg,
      weights,
      lot,
      squadAnalysis,
      adaptation,
      rules,
      activeCompetitorsCount
    } = params;
    const p = lot.player;
    const { maxBid, blockedReason } = computeMaxAllowedBid(franchise, p, rules);
    if (blockedReason || maxBid < lot.basePrice) {
      return {
        baseMarketEstimate: lot.basePrice,
        skillScoreComponent: 0,
        roleWeightMultiplier: 1,
        needMultiplier: 1,
        scarcityMultiplier: 1,
        personalityFactor: 1,
        ageAndFormFactor: 1,
        competitionFactor: 1,
        phaseAdaptationFactor: adaptation.phaseBudgetMultiplier,
        difficultyMultiplier: 1,
        rawEstimatedValue: 0,
        finalMaxValuation: 0,
        maxAllowedBid: maxBid,
        blockedReason: blockedReason ?? "Reserve purse cannot cover opening base price."
      };
    }
    const marketAnchor = Math.max(
      lot.basePrice * 1.18,
      p.market.estimatedMarketValue || lot.basePrice * 1.55
    );
    const roleSpecificScore = computePrimaryRoleAttributeScore(p);
    const expFitScore = p.attributes.experience * 0.4 + p.attributes.fitness * 0.35 + p.attributes.pressureHandling * 0.25;
    const weightedSkill = p.ratings.overallRating * weights.overallRatingWeight + roleSpecificScore * weights.roleRatingWeight + p.form.potential * weights.potentialWeight * persona.potentialWeight + p.form.currentForm * weights.formWeight * persona.formWeight + expFitScore * weights.experienceFitnessWeight * persona.experienceWeight;
    const skillScoreComponent = Math.max(0.68, Math.min(1.55, weightedSkill / 74));
    const roleWeightMultiplier = persona.roleWeights[p.primaryRole] ?? 1;
    const overseasMult = p.market.overseasClassification === "Overseas" ? persona.overseasWeight : 1.02;
    const needMultiplier = 1 + (squadAnalysis.roleNeedScore - 1) * (weights.squadNeedBoost - 0.15);
    const scarcityMultiplier = 1 + (squadAnalysis.scarcityScore - 1) * (weights.scarcityMultiplier - 0.1);
    let ageAndFormFactor = 1;
    if (p.age >= persona.preferredAgeMin && p.age <= persona.preferredAgeMax) {
      ageAndFormFactor += 0.08;
    } else if (p.age > persona.preferredAgeMax + 3) {
      ageAndFormFactor -= persona.shortTermVsLongTerm < 0.4 ? 0.16 : 0.06;
    }
    if (p.form.currentForm >= 82) ageAndFormFactor += 0.07;
    if (p.form.injuryRisk === "Elevated") ageAndFormFactor -= 0.08;
    if (p.form.fitnessCondition === "Recovering") ageAndFormFactor -= 0.06;
    if (persona.preferredTiers.includes(p.market.playerTier)) ageAndFormFactor += 0.07;
    const overpayMargin = 1 + persona.overpayLimitPct / 100 * persona.riskTolerance;
    const personalityFactor = (0.86 + persona.biddingAggression * 0.24 - persona.budgetDiscipline * 0.08) * overpayMargin * overseasMult;
    const competitionFactor = activeCompetitorsCount >= 2 ? Math.min(1.18, 1 + (activeCompetitorsCount - 1) * 0.04 * weights.competitionInflationFactor) : 0.96;
    const seedVal = franchise.franchiseCode.charCodeAt(0) * 31 + p.playerCode.charCodeAt(p.playerCode.length - 1) * 17 + p.fullName.length * 13 + lot.lotOrder * 7;
    const normalizedSeed = (seedVal % 200 - 100) / 100;
    const deterministicNoise = 1 + normalizedSeed * difficultyCfg.valuationNoisePct;
    const difficultyMultiplier = (0.86 + difficultyCfg.valuationAccuracy * 0.22) * deterministicNoise;
    const compositeDelta = (skillScoreComponent - 1) * 0.35 + (roleWeightMultiplier - 1) * 0.75 + (needMultiplier - 1) * 0.32 + (scarcityMultiplier - 1) * 0.25 + (ageAndFormFactor - 1) * 0.55 + (personalityFactor - 1) * 0.78 + (competitionFactor - 1) * 0.35 + (adaptation.phaseBudgetMultiplier - 1) * 0.6;
    const totalMarketMultiplier = Math.max(0.6, Math.min(1.85, 1 + compositeDelta)) * difficultyMultiplier;
    const rawEstimatedValue = Math.round(marketAnchor * totalMarketMultiplier);
    const hardPurseShareCap = squadAnalysis.remainingSlotsToMin <= 1 && franchise.squadCount >= rules.minSquadSize ? maxBid : Math.round(franchise.remainingPurse * adaptation.maxPurseShareRatio);
    const extraSafetyBuffer = squadAnalysis.remainingSlotsToMin > 1 ? Math.round(
      squadAnalysis.minimumReserveCash * Math.max(0, difficultyCfg.reserveSafetyMultiplier - 1)
    ) : 0;
    const disciplinedMaxAllowed = Math.max(0, maxBid - extraSafetyBuffer);
    const finalMaxValuation = Math.max(
      0,
      Math.min(disciplinedMaxAllowed, hardPurseShareCap, rawEstimatedValue)
    );
    return {
      baseMarketEstimate: Math.round(marketAnchor),
      skillScoreComponent: Number(skillScoreComponent.toFixed(3)),
      roleWeightMultiplier: Number(roleWeightMultiplier.toFixed(3)),
      needMultiplier: Number(needMultiplier.toFixed(3)),
      scarcityMultiplier: Number(scarcityMultiplier.toFixed(3)),
      personalityFactor: Number(personalityFactor.toFixed(3)),
      ageAndFormFactor: Number(ageAndFormFactor.toFixed(3)),
      competitionFactor: Number(competitionFactor.toFixed(3)),
      phaseAdaptationFactor: adaptation.phaseBudgetMultiplier,
      difficultyMultiplier: Number(difficultyMultiplier.toFixed(3)),
      rawEstimatedValue,
      finalMaxValuation,
      maxAllowedBid: maxBid,
      blockedReason: null
    };
  }
};
var aiPlayerValuationService = new AiPlayerValuationService();

// server/ai/aiSquadAnalysisService.ts
var AiSquadAnalysisService = class {
  analyzeFranchiseForLot(params) {
    const { franchise, profile, targetPlayer, remainingQueuedLots, rules, strategy } = params;
    const remainingSlotsToMin = Math.max(0, rules.minSquadSize - franchise.squadCount);
    const remainingSlotsToMax = Math.max(0, rules.maxSquadSize - franchise.squadCount);
    const overseasSlotsRemaining = Math.max(0, rules.maxOverseas - franchise.overseasCount);
    const batters = franchise.roleCounts["Batter"] ?? 0;
    const keepers = franchise.roleCounts["Wicketkeeper Batter"] ?? 0;
    const batAll = franchise.roleCounts["Batting All-rounder"] ?? 0;
    const bowlAll = franchise.roleCounts["Bowling All-rounder"] ?? 0;
    const fast = franchise.roleCounts["Fast Bowler"] ?? 0;
    const spin = franchise.roleCounts["Spin Bowler"] ?? 0;
    const battingDepthCount = batters + keepers + batAll;
    const paceBowlingCount = fast + Math.round(bowlAll * 0.6);
    const spinBowlingCount = spin + Math.round(bowlAll * 0.4);
    const wicketkeeperCount = keepers;
    const allRounderCount = batAll + bowlAll;
    const slotsReservedAfterThis = Math.max(0, rules.minSquadSize - (franchise.squadCount + 1));
    const minimumReserveCash = slotsReservedAfterThis * rules.minReservePerEmptySlot;
    const { maxBid } = computeMaxAllowedBid(franchise, targetPlayer, rules);
    const criticalMissingRoles = [];
    if (wicketkeeperCount < strategy.wicketkeeperTarget) {
      criticalMissingRoles.push("Wicketkeeper Batter");
    }
    if (fast < strategy.paceDepthTarget) {
      criticalMissingRoles.push("Fast Bowler");
    }
    if (spin < strategy.spinDepthTarget) {
      criticalMissingRoles.push("Spin Bowler");
    }
    if (battingDepthCount < strategy.battingDepthTarget) {
      criticalMissingRoles.push("Batter");
    }
    if (allRounderCount === 0) {
      criticalMissingRoles.push("Batting All-rounder");
      criticalMissingRoles.push("Bowling All-rounder");
    }
    for (const [roleKey, minReq] of Object.entries(rules.minRoleRequirements ?? {})) {
      const r = roleKey;
      if (typeof minReq === "number" && (franchise.roleCounts[r] ?? 0) < minReq) {
        if (!criticalMissingRoles.includes(r)) {
          criticalMissingRoles.push(r);
        }
      }
    }
    const remainingPoolSupplyForRole = remainingQueuedLots.filter(
      (l) => l.player.primaryRole === targetPlayer.primaryRole
    ).length;
    const currentRoleCount = franchise.roleCounts[targetPlayer.primaryRole] ?? 0;
    let roleNeedScore = 1;
    if (currentRoleCount === 0) {
      roleNeedScore = 1.32;
    } else if (currentRoleCount === 1) {
      roleNeedScore = 1.05;
    } else if (currentRoleCount === 2) {
      roleNeedScore = 0.84;
    } else {
      roleNeedScore = 0.64;
    }
    if (criticalMissingRoles.includes(targetPlayer.primaryRole)) {
      roleNeedScore += 0.24;
    }
    if ((profile.pivotedRoles ?? []).includes(targetPlayer.primaryRole)) {
      roleNeedScore += 0.14;
    }
    if (remainingSlotsToMin > 0 && remainingQueuedLots.length <= remainingSlotsToMin + 3) {
      roleNeedScore += 0.25;
    }
    let scarcityScore = 1;
    if (remainingPoolSupplyForRole <= 1 && criticalMissingRoles.includes(targetPlayer.primaryRole)) {
      scarcityScore = 1.36;
    } else if (remainingPoolSupplyForRole <= 2) {
      scarcityScore = 1.18;
    } else if (remainingPoolSupplyForRole >= 6) {
      scarcityScore = 0.95;
    }
    const balanceScore = this.computeSquadBalanceScore(franchise, rules, strategy);
    return {
      remainingSlotsToMin,
      remainingSlotsToMax,
      overseasSlotsRemaining,
      battingDepthCount,
      paceBowlingCount,
      spinBowlingCount,
      wicketkeeperCount,
      allRounderCount,
      minimumReserveCash,
      disposablePurse: maxBid,
      criticalMissingRoles,
      roleNeedScore: Number(Math.max(0.55, Math.min(1.85, roleNeedScore)).toFixed(2)),
      remainingPoolSupplyForRole,
      scarcityScore: Number(scarcityScore.toFixed(2)),
      balanceScore
    };
  }
  computeSquadBalanceScore(franchise, rules, strategy) {
    if (franchise.squadCount === 0) return 0;
    const batters = (franchise.roleCounts["Batter"] ?? 0) + (franchise.roleCounts["Batting All-rounder"] ?? 0);
    const keepers = franchise.roleCounts["Wicketkeeper Batter"] ?? 0;
    const pace = (franchise.roleCounts["Fast Bowler"] ?? 0) + (franchise.roleCounts["Bowling All-rounder"] ?? 0);
    const spin = franchise.roleCounts["Spin Bowler"] ?? 0;
    let score = 35;
    score += Math.min(20, batters / Math.max(1, strategy.battingDepthTarget) * 20);
    score += Math.min(18, pace / Math.max(1, strategy.paceDepthTarget) * 18);
    score += Math.min(12, spin / Math.max(1, strategy.spinDepthTarget) * 12);
    score += Math.min(15, keepers / Math.max(1, strategy.wicketkeeperTarget) * 15);
    if (franchise.squadCount < rules.minSquadSize) {
      const ratio = franchise.squadCount / Math.max(1, rules.minSquadSize);
      score = score * (0.65 + 0.35 * ratio);
    }
    return Math.round(Math.max(0, Math.min(100, score)));
  }
};
var aiSquadAnalysisService = new AiSquadAnalysisService();

// server/ai/aiBiddingDecisionService.ts
var AiBiddingDecisionService = class {
  evaluateLotForFranchise(params) {
    const {
      franchise,
      profile,
      lot,
      lots,
      currentLotIndex,
      currentRound,
      rules,
      allFranchises,
      remainingMs,
      timelineStage,
      observeWaitChance = 0.3,
      hasWaitedOnce = false
    } = params;
    const persona = aiPersonalityService.getPersonaById(profile.personaId) ?? aiPersonalityService.assignPersonaForSeat(0);
    const difficultyCfg = aiPersonalityService.getDifficultyConfig(profile.difficulty);
    const weights = aiPersonalityService.getValuationWeights();
    const strategy = aiPersonalityService.getStrategyConfig();
    const remainingQueuedLots = lots.slice(currentLotIndex + 1).filter((l) => l.status === "queued");
    const squadAnalysis = aiSquadAnalysisService.analyzeFranchiseForLot({
      franchise,
      profile,
      targetPlayer: lot.player,
      remainingQueuedLots,
      rules,
      strategy
    });
    const phase = aiAuctionAdaptationService.determineLifecyclePhase({
      currentLotIndex,
      totalLots: lots.length,
      currentRound,
      franchise,
      rules
    });
    const adaptation = aiAuctionAdaptationService.evaluateAdaptation({
      phase,
      franchise,
      profile,
      persona,
      difficultyCfg,
      strategy,
      lot,
      rules
    });
    const activeCompetitorsCount = allFranchises.filter(
      (f) => f.id !== franchise.id && !lot.passedFranchiseIds.includes(f.id) && f.squadCount < rules.maxSquadSize
    ).length;
    const valuation = aiPlayerValuationService.evaluatePlayer({
      franchise,
      persona,
      difficultyCfg,
      weights,
      lot,
      squadAnalysis,
      adaptation,
      rules,
      activeCompetitorsCount
    });
    const nextBid = getNextValidBidAmount(lot, rules.bidIncrementTiers);
    const currentRoleCount = franchise.roleCounts[lot.player.primaryRole] ?? 0;
    const isCriticalNeed = squadAnalysis.criticalMissingRoles.includes(lot.player.primaryRole);
    if (valuation.blockedReason) {
      return {
        shouldBid: false,
        action: "PASS",
        bidAmount: null,
        reasonCode: "RULE_CONSTRAINED",
        publicExplanation: null,
        adminExplanation: `${franchise.franchiseName} (${persona.name}): ${valuation.blockedReason}`,
        valuation,
        squadAnalysis,
        auctionPhase: phase,
        urgencyScore: 0
      };
    }
    if (currentRoleCount >= 3 && squadAnalysis.remainingSlotsToMin === 0 && persona.budgetDiscipline >= 0.5) {
      return {
        shouldBid: false,
        action: "PASS",
        bidAmount: null,
        reasonCode: "ROLE_SURPLUS",
        publicExplanation: null,
        adminExplanation: `${franchise.franchiseName} skipped ${lot.player.displayName} \u2014 already holds ${currentRoleCount} ${lot.player.primaryRole}(s).`,
        valuation,
        squadAnalysis,
        auctionPhase: phase,
        urgencyScore: 15
      };
    }
    const previouslyPursued = profile.pursuedPlayerIds.includes(lot.playerId);
    if (nextBid > valuation.finalMaxValuation) {
      const reasonCode2 = adaptation.heavyEarlySpendBrake ? "BUDGET_PRESERVATION" : "EXCEEDED_VALUATION";
      const publicExplanation2 = previouslyPursued ? adaptation.heavyEarlySpendBrake ? `${franchise.franchiseName} withdrew to preserve budget for remaining squad slots.` : `${franchise.franchiseName} withdrew because the bid exceeded their estimated player value.` : null;
      return {
        shouldBid: false,
        action: previouslyPursued ? "WITHDRAW" : "PASS",
        bidAmount: null,
        reasonCode: reasonCode2,
        publicExplanation: publicExplanation2,
        adminExplanation: `${franchise.franchiseName} (${persona.name}) ${previouslyPursued ? "withdrew" : "passed"} at ${nextBid} (ceiling ${valuation.finalMaxValuation}). ${adaptation.adaptationNote}`,
        valuation,
        squadAnalysis,
        auctionPhase: phase,
        urgencyScore: 20
      };
    }
    const priceToFairRatio = nextBid / Math.max(1, valuation.baseMarketEstimate);
    if (lot.highestFranchiseId !== null && priceToFairRatio > 1.25 && !isCriticalNeed && adaptation.biddingWarWillingness < 0.35) {
      return {
        shouldBid: false,
        action: previouslyPursued ? "WITHDRAW" : "PASS",
        bidAmount: null,
        reasonCode: "AVOID_BIDDING_WAR",
        publicExplanation: previouslyPursued ? `${franchise.franchiseName} stepped away to avoid an inflated bidding war.` : null,
        adminExplanation: `${franchise.franchiseName} (${persona.name}) declined inflated battle (${Math.round(priceToFairRatio * 100)}% of base market value).`,
        valuation,
        squadAnalysis,
        auctionPhase: phase,
        urgencyScore: 30
      };
    }
    const headroomRatio = (valuation.finalMaxValuation - nextBid) / Math.max(1, valuation.finalMaxValuation);
    const inFinalSeconds = timelineStage === "final_call" || remainingMs !== null && remainingMs <= 16e3;
    if (!hasWaitedOnce && !inFinalSeconds) {
      const disciplinedWaitBoost = persona.budgetDiscipline * 0.22 + (1 - persona.biddingAggression) * 0.2;
      const effectiveWaitChance = Math.min(0.75, observeWaitChance + disciplinedWaitBoost - (isCriticalNeed ? 0.15 : 0));
      const roll = crypto3.randomInt(0, 100) / 100;
      if (roll < effectiveWaitChance && headroomRatio < 0.55) {
        return {
          shouldBid: false,
          action: "WAIT",
          bidAmount: null,
          reasonCode: "OBSERVE_MARKET",
          publicExplanation: null,
          adminExplanation: `${franchise.franchiseName} (${persona.name}) paused to observe rival interest before deciding.`,
          valuation,
          squadAnalysis,
          auctionPhase: phase,
          urgencyScore: 42
        };
      }
    }
    let urgencyScore = Math.round(
      headroomRatio * 60 + squadAnalysis.roleNeedScore * 25 + persona.biddingAggression * 15
    );
    urgencyScore = Math.max(10, Math.min(100, urgencyScore));
    let reasonCode = "VALUE_BID";
    let publicExplanation = `${franchise.franchiseName} entered bidding for ${lot.player.displayName}.`;
    if (adaptation.shouldPivotToTarget) {
      reasonCode = "TARGET_PIVOT";
      publicExplanation = `${franchise.franchiseName} pivoted to target ${lot.player.displayName} (${lot.player.primaryRole}).`;
    } else if (lot.player.primaryRole === "Fast Bowler" || lot.player.primaryRole === "Spin Bowler") {
      reasonCode = "STRENGTHEN_BOWLING";
      publicExplanation = `${franchise.franchiseName} targeted ${lot.player.displayName} to strengthen ${lot.player.primaryRole.toLowerCase()} depth.`;
    } else if (lot.player.market.overseasClassification === "Overseas" && (lot.player.primaryRole === "Batting All-rounder" || lot.player.primaryRole === "Bowling All-rounder")) {
      reasonCode = "OVERSEAS_ALLROUNDER";
      publicExplanation = `${franchise.franchiseName} prioritized an available overseas all-rounder.`;
    } else if (lot.player.primaryRole === "Wicketkeeper Batter" && isCriticalNeed) {
      reasonCode = "FILL_KEEPER_SLOT";
      publicExplanation = `${franchise.franchiseName} moved decisively to secure a wicketkeeper batter.`;
    } else if (lot.player.age <= 24 && lot.player.form.potential >= 82 && persona.code === "FUTURE_BUILDER") {
      reasonCode = "YOUTH_UPSIDE";
      publicExplanation = `${franchise.franchiseName} scouted ${lot.player.displayName} for long-term squad upside.`;
    } else if (lot.player.market.playerTier === "Elite") {
      reasonCode = "MARQUEE_PURSUIT";
      publicExplanation = `${franchise.franchiseName} pushed for marquee ${lot.player.primaryRole.toLowerCase()} ${lot.player.displayName}.`;
    } else if (adaptation.bargainHuntMode) {
      reasonCode = "VALUE_OPPORTUNITY";
      publicExplanation = `${franchise.franchiseName} identified strong squad value in ${lot.player.displayName}.`;
    }
    return {
      shouldBid: true,
      action: adaptation.shouldPivotToTarget ? "PIVOT" : "BID",
      bidAmount: nextBid,
      reasonCode,
      publicExplanation,
      adminExplanation: `${franchise.franchiseName} (${persona.name} \xB7 ${profile.difficulty}) bid ${nextBid} [Est. Value ${valuation.finalMaxValuation}, Need ${squadAnalysis.roleNeedScore}, Phase ${phase}]`,
      valuation,
      squadAnalysis,
      auctionPhase: phase,
      urgencyScore
    };
  }
};
var aiBiddingDecisionService = new AiBiddingDecisionService();

// server/ai/aiPerformanceService.ts
import crypto4 from "node:crypto";
var AiPerformanceService = class {
  constructor() {
    this.decisionLogs = [];
    this.auctionHistories = [];
  }
  recordDecision(entry) {
    const created = {
      ...entry,
      id: crypto4.randomUUID(),
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.decisionLogs.unshift(created);
    if (this.decisionLogs.length > 600) {
      this.decisionLogs.length = 600;
    }
    return created;
  }
  recordCompletedAuction(params) {
    const strategy = aiPersonalityService.getStrategyConfig();
    for (const franchise of params.franchises) {
      if (franchise.controllerType !== "ai") continue;
      const profile = params.profilesByFranchise.get(franchise.id);
      if (!profile) continue;
      const purseUtilizationPct = Math.round(
        franchise.totalSpent / Math.max(1, franchise.initialPurse) * 1e4
      ) / 100;
      const avgPurchasePrice = franchise.squadCount > 0 ? Math.round(franchise.totalSpent / franchise.squadCount) : 0;
      const roleBalanceScore = aiSquadAnalysisService.computeSquadBalanceScore(
        franchise,
        params.rules,
        strategy
      );
      this.auctionHistories.unshift({
        id: crypto4.randomUUID(),
        auctionId: params.auctionId,
        roomCode: params.roomCode,
        franchiseId: franchise.id,
        franchiseName: franchise.franchiseName,
        personaId: profile.personaId,
        personaName: profile.personaName,
        difficulty: profile.difficulty,
        playersTargeted: profile.pursuedPlayerIds.length,
        bidsPlaced: profile.bidsPlacedCount,
        lotsWon: franchise.squadCount,
        failedPursuits: profile.failedPursuitCount,
        totalSpent: franchise.totalSpent,
        initialPurse: franchise.initialPurse,
        purseUtilizationPct,
        avgPurchasePrice,
        roleBalanceScore,
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    if (this.auctionHistories.length > 300) {
      this.auctionHistories.length = 300;
    }
  }
  listDecisionLogs(filters) {
    const limit = filters?.limit ?? 100;
    return this.decisionLogs.filter((log) => {
      if (filters?.auctionId && log.auctionId !== filters.auctionId) return false;
      if (filters?.personaId && log.personaId !== filters.personaId) return false;
      if (filters?.action && filters.action !== "all" && log.action !== filters.action) return false;
      return true;
    }).slice(0, limit);
  }
  listAuctionHistories(limit = 50) {
    return this.auctionHistories.slice(0, limit);
  }
  getPersonaPerformanceMetrics() {
    const personas = aiPersonalityService.listPersonas(true);
    return personas.map((p) => {
      const histories = this.auctionHistories.filter((h) => h.personaId === p.id);
      const logs = this.decisionLogs.filter((l) => l.personaId === p.id);
      const bidLogs = logs.filter((l) => l.action === "BID" || l.action === "PIVOT");
      const auctionsParticipated = histories.length;
      const totalBidsPlaced = histories.reduce((acc, h) => acc + h.bidsPlaced, 0) || bidLogs.length;
      const lotsWon = histories.reduce((acc, h) => acc + h.lotsWon, 0);
      const avgPurchasePrice = auctionsParticipated > 0 ? Math.round(
        histories.reduce((acc, h) => acc + h.avgPurchasePrice, 0) / auctionsParticipated
      ) : 0;
      const avgPurseUtilizationPct = auctionsParticipated > 0 ? Math.round(
        histories.reduce((acc, h) => acc + h.purseUtilizationPct, 0) / auctionsParticipated * 10
      ) / 10 : 0;
      const avgRoleBalanceScore = auctionsParticipated > 0 ? Math.round(
        histories.reduce((acc, h) => acc + h.roleBalanceScore, 0) / auctionsParticipated
      ) : 0;
      const winRatePct = totalBidsPlaced > 0 ? Math.min(100, Math.round(lotsWon / totalBidsPlaced * 1e3) / 10) : 0;
      return {
        personaId: p.id,
        personaName: p.name,
        archetype: p.archetype,
        auctionsParticipated,
        totalBidsPlaced,
        lotsWon,
        avgPurchasePrice,
        avgPurseUtilizationPct,
        avgRoleBalanceScore,
        winRatePct
      };
    });
  }
};
var aiPerformanceService = new AiPerformanceService();

// server/competitiveRankStore.ts
function computeTierAndDivision(rating) {
  const tiers = [
    { tier: "Bronze", min: 0, max: 1099 },
    { tier: "Silver", min: 1100, max: 1249 },
    { tier: "Gold", min: 1250, max: 1399 },
    { tier: "Platinum", min: 1400, max: 1549 },
    { tier: "Diamond", min: 1550, max: 1699 },
    { tier: "Master", min: 1700, max: 1849 },
    { tier: "Grandmaster", min: 1850, max: 1999 },
    { tier: "Legend", min: 2e3, max: 9999 }
  ];
  const found = tiers.find((t) => rating >= t.min && rating <= t.max) ?? tiers[0];
  if (found.tier === "Legend") {
    return { rankTier: "Legend", division: "I" };
  }
  const span = Math.max(1, found.max - found.min + 1);
  const progress = (rating - found.min) / span;
  const division = progress >= 0.67 ? "I" : progress >= 0.34 ? "II" : "III";
  return { rankTier: found.tier, division };
}
var CompetitiveRankStore = class {
  constructor() {
    this.profiles = /* @__PURE__ */ new Map();
    this.processedOutcomeIds = /* @__PURE__ */ new Set();
    // Anti-farming: pairKey -> timestamps within rolling 60m window
    this.pairMatchTimestamps = /* @__PURE__ */ new Map();
    this.currentSeasonNumber = 1;
    this.currentSeasonCode = "RANK-S01";
  }
  getCurrentSeasonInfo() {
    return {
      seasonNumber: this.currentSeasonNumber,
      seasonCode: this.currentSeasonCode
    };
  }
  getOrCreateProfile(userId) {
    const existing = this.profiles.get(userId);
    if (existing) {
      return existing;
    }
    const { rankTier, division } = computeTierAndDivision(1e3);
    const created = {
      userId,
      seasonCode: this.currentSeasonCode,
      seasonNumber: this.currentSeasonNumber,
      rankedRating: 1e3,
      peakRating: 1e3,
      rankTier,
      division,
      rankedWins: 0,
      rankedLosses: 0,
      rankedTies: 0,
      rankedAuctionsCompleted: 0,
      rankedTournamentsPlayed: 0,
      rankedChampionships: 0,
      winStreak: 0,
      bestWinStreak: 0,
      ratingDeltaLastMatch: 0,
      recentForm: [],
      seasonalRewardsUnlocked: [],
      seasonHistory: [],
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.profiles.set(userId, created);
    return created;
  }
  getSnapshot(userId) {
    const p = this.getOrCreateProfile(userId);
    return JSON.parse(JSON.stringify(p));
  }
  getAntiFarmScale(userA, userB, nowMs) {
    if (!userA || !userB || userA === userB) return 0;
    const key = userA < userB ? `${userA}:${userB}` : `${userB}:${userA}`;
    const windowMs = 60 * 60 * 1e3;
    const recent = (this.pairMatchTimestamps.get(key) ?? []).filter((ts) => nowMs - ts < windowMs);
    this.pairMatchTimestamps.set(key, recent);
    if (recent.length >= 5) return 0;
    if (recent.length >= 3) return 0.25;
    return 1;
  }
  recordPairEncounter(userA, userB, nowMs) {
    if (!userA || !userB || userA === userB) return;
    const key = userA < userB ? `${userA}:${userB}` : `${userB}:${userA}`;
    const windowMs = 60 * 60 * 1e3;
    const recent = (this.pairMatchTimestamps.get(key) ?? []).filter((ts) => nowMs - ts < windowMs);
    recent.push(nowMs);
    this.pairMatchTimestamps.set(key, recent);
  }
  unlockTierRewardIfEligible(profile) {
    const label = `${profile.seasonCode} ${profile.rankTier} Contender`;
    if (profile.rankedRating >= 1250 && !profile.seasonalRewardsUnlocked.includes(label)) {
      profile.seasonalRewardsUnlocked.push(label);
    }
    if (profile.rankedChampionships >= 1) {
      const champLabel = `${profile.seasonCode} Online Champion`;
      if (!profile.seasonalRewardsUnlocked.includes(champLabel)) {
        profile.seasonalRewardsUnlocked.push(champLabel);
      }
    }
  }
  recordCompetitiveMatchResult(params) {
    if (params.competitionMode !== "online_ranked") {
      return false;
    }
    if (this.processedOutcomeIds.has(`match:${params.outcomeId}`)) {
      return false;
    }
    const validPairs = params.results.filter((r) => r.userId && r.opponentUserId && r.userId !== r.opponentUserId);
    if (validPairs.length < 2) {
      return false;
    }
    this.processedOutcomeIds.add(`match:${params.outcomeId}`);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    for (const entry of validPairs) {
      const player = this.getOrCreateProfile(entry.userId);
      const opponent = this.getOrCreateProfile(entry.opponentUserId);
      const scale = this.getAntiFarmScale(entry.userId, entry.opponentUserId, nowMs);
      const expected = 1 / (1 + Math.pow(10, (opponent.rankedRating - player.rankedRating) / 400));
      const actual = entry.outcome === "win" ? 1 : entry.outcome === "tie" ? 0.5 : 0;
      const kFactor = 28;
      const rawDelta = Math.round(kFactor * (actual - expected) * scale);
      const delta = scale === 0 ? 0 : entry.outcome === "win" ? Math.max(4, rawDelta) : entry.outcome === "loss" ? Math.min(-3, rawDelta) : rawDelta;
      player.rankedRating = Math.max(400, player.rankedRating + delta);
      player.peakRating = Math.max(player.peakRating, player.rankedRating);
      player.ratingDeltaLastMatch = delta;
      if (entry.outcome === "win") {
        player.rankedWins += 1;
        player.winStreak += 1;
        player.bestWinStreak = Math.max(player.bestWinStreak, player.winStreak);
        player.recentForm = ["W", ...player.recentForm].slice(0, 8);
      } else if (entry.outcome === "loss") {
        player.rankedLosses += 1;
        player.winStreak = 0;
        player.recentForm = ["L", ...player.recentForm].slice(0, 8);
      } else {
        player.rankedTies += 1;
        player.recentForm = ["T", ...player.recentForm].slice(0, 8);
      }
      const nextTier = computeTierAndDivision(player.rankedRating);
      player.rankTier = nextTier.rankTier;
      player.division = nextTier.division;
      player.updatedAt = nowIso;
      this.unlockTierRewardIfEligible(player);
    }
    if (validPairs.length >= 2) {
      this.recordPairEncounter(validPairs[0].userId, validPairs[0].opponentUserId, nowMs);
    }
    return true;
  }
  recordCompetitiveAuctionResult(params) {
    if (params.competitionMode !== "online_ranked") {
      return false;
    }
    if (params.placements.length < 2) {
      return false;
    }
    if (this.processedOutcomeIds.has(`auction:${params.outcomeId}`)) {
      return false;
    }
    this.processedOutcomeIds.add(`auction:${params.outcomeId}`);
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    for (const p of params.placements) {
      const profile = this.getOrCreateProfile(p.userId);
      profile.rankedAuctionsCompleted += 1;
      const mid = (p.totalHumans + 1) / 2;
      const delta = Math.round((mid - p.rankPosition) * 6);
      profile.rankedRating = Math.max(400, profile.rankedRating + delta);
      profile.peakRating = Math.max(profile.peakRating, profile.rankedRating);
      profile.ratingDeltaLastMatch = delta;
      const nextTier = computeTierAndDivision(profile.rankedRating);
      profile.rankTier = nextTier.rankTier;
      profile.division = nextTier.division;
      profile.updatedAt = nowIso;
      this.unlockTierRewardIfEligible(profile);
    }
    return true;
  }
  recordCompetitiveTournamentCompletion(params) {
    if (params.competitionMode !== "online_ranked") {
      return false;
    }
    const uniqueHumans = Array.from(new Set(params.participantUserIds.filter(Boolean)));
    if (uniqueHumans.length < 2) {
      return false;
    }
    if (this.processedOutcomeIds.has(`tour:${params.outcomeId}`)) {
      return false;
    }
    this.processedOutcomeIds.add(`tour:${params.outcomeId}`);
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    for (const userId of uniqueHumans) {
      const profile = this.getOrCreateProfile(userId);
      profile.rankedTournamentsPlayed += 1;
      const isChamp = params.championUserId === userId;
      const delta = isChamp ? 36 : 8;
      if (isChamp) {
        profile.rankedChampionships += 1;
      }
      profile.rankedRating = Math.max(400, profile.rankedRating + delta);
      profile.peakRating = Math.max(profile.peakRating, profile.rankedRating);
      profile.ratingDeltaLastMatch = delta;
      const nextTier = computeTierAndDivision(profile.rankedRating);
      profile.rankTier = nextTier.rankTier;
      profile.division = nextTier.division;
      profile.updatedAt = nowIso;
      this.unlockTierRewardIfEligible(profile);
    }
    return true;
  }
  /**
   * Seasonal Rank Reset: Archives ranked standings & soft-resets MMR.
   * NEVER touches Owner Profile Level or Career Franchise Legacy!
   */
  startNewRankedSeason(nextSeasonLabel) {
    const prevCode = this.currentSeasonCode;
    const prevNum = this.currentSeasonNumber;
    const sorted = Array.from(this.profiles.values()).sort((a, b) => b.rankedRating - a.rankedRating);
    const rankByUser = /* @__PURE__ */ new Map();
    sorted.forEach((p, idx) => rankByUser.set(p.userId, idx + 1));
    const nextNum = prevNum + 1;
    const nextCode = nextSeasonLabel?.trim() || `RANK-S${String(nextNum).padStart(2, "0")}`;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    for (const profile of this.profiles.values()) {
      const rank = rankByUser.get(profile.userId) ?? null;
      const archived = {
        seasonCode: prevCode,
        seasonNumber: prevNum,
        finalRating: profile.rankedRating,
        peakRating: profile.peakRating,
        finalTier: profile.rankTier,
        rankedMatchesPlayed: profile.rankedWins + profile.rankedLosses + profile.rankedTies,
        rankedWins: profile.rankedWins,
        rankedLosses: profile.rankedLosses,
        rankedAuctionsCompleted: profile.rankedAuctionsCompleted,
        championshipsWon: profile.rankedChampionships,
        leaderboardPeakRank: rank,
        rewardTitle: rank && rank <= 3 ? `${prevCode} Top ${rank} Finisher` : `${prevCode} ${profile.rankTier} Tier`,
        endedAt: now
      };
      profile.seasonHistory.unshift(archived);
      if (archived.rewardTitle && !profile.seasonalRewardsUnlocked.includes(archived.rewardTitle)) {
        profile.seasonalRewardsUnlocked.push(archived.rewardTitle);
      }
      const softResetRating = Math.round(1e3 + (profile.rankedRating - 1e3) * 0.45);
      const tier = computeTierAndDivision(softResetRating);
      profile.seasonCode = nextCode;
      profile.seasonNumber = nextNum;
      profile.rankedRating = Math.max(850, softResetRating);
      profile.peakRating = profile.rankedRating;
      profile.rankTier = tier.rankTier;
      profile.division = tier.division;
      profile.rankedWins = 0;
      profile.rankedLosses = 0;
      profile.rankedTies = 0;
      profile.rankedAuctionsCompleted = 0;
      profile.rankedTournamentsPlayed = 0;
      profile.winStreak = 0;
      profile.ratingDeltaLastMatch = 0;
      profile.recentForm = [];
      profile.updatedAt = now;
    }
    this.currentSeasonNumber = nextNum;
    this.currentSeasonCode = nextCode;
    return {
      previousSeasonCode: prevCode,
      newSeasonCode: nextCode,
      seasonNumber: nextNum,
      archivedProfilesCount: this.profiles.size
    };
  }
  getLeaderboard(params) {
    const entries = params.users.filter((u) => u.accountStatus === "active").map((u) => {
      const rankProfile = this.getOrCreateProfile(u.id);
      const total = rankProfile.rankedWins + rankProfile.rankedLosses + rankProfile.rankedTies;
      const winRatePct = total > 0 ? Math.round(rankProfile.rankedWins / total * 100) : 0;
      return {
        rank: 0,
        userId: u.id,
        displayName: u.displayName,
        franchiseName: u.franchiseName || `${u.displayName} XI`,
        franchiseCity: u.franchiseCity || u.preferredRegion || "Global",
        franchiseEmblem: u.franchiseEmblem || "CREST",
        ownerLevel: u.careerLevel,
        rankedRating: rankProfile.rankedRating,
        rankTier: rankProfile.rankTier,
        division: rankProfile.division,
        rankedWins: rankProfile.rankedWins,
        rankedLosses: rankProfile.rankedLosses,
        winRatePct,
        rankedChampionships: rankProfile.rankedChampionships,
        isOnline: params.onlineUserIds.has(u.id)
      };
    }).sort(
      (a, b) => b.rankedRating - a.rankedRating || b.rankedChampionships - a.rankedChampionships || b.rankedWins - a.rankedWins || b.ownerLevel - a.ownerLevel
    );
    entries.forEach((entry, idx) => {
      entry.rank = idx + 1;
    });
    return entries.slice(0, Math.max(1, Math.min(200, params.limit ?? 50)));
  }
};
var competitiveRankStore = new CompetitiveRankStore();

// server/pacingStore.ts
import crypto5 from "node:crypto";
var DEFAULT_AI_THINKING_DELAYS = {
  Easy: { minMs: 5e3, maxMs: 12e3, observeWaitChance: 0.42 },
  Normal: { minMs: 8e3, maxMs: 18e3, observeWaitChance: 0.35 },
  Hard: { minMs: 12e3, maxMs: 25e3, observeWaitChance: 0.28 },
  Expert: { minMs: 15e3, maxMs: 3e4, observeWaitChance: 0.22 }
};
var PacingStore = class {
  constructor() {
    this.configs = /* @__PURE__ */ new Map();
    this.lotTimings = [];
    this.decisionTimings = [];
    this.stageEvents = [];
    this.auctionDurationsMinutes = /* @__PURE__ */ new Map();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    ["Quick", "Standard", "Extended", "Custom"].forEach((preset) => {
      const tpl = PACING_PRESET_TEMPLATES[preset];
      this.configs.set(preset, {
        id: `pacing-${preset.toLowerCase()}`,
        preset,
        name: tpl.label,
        description: tpl.description,
        targetLotSeconds: tpl.targetLotSeconds,
        stageDurations: { ...tpl.stageDurations },
        bidResponseSeconds: tpl.bidResponseSeconds,
        finalCallResponseSeconds: tpl.finalCallResponseSeconds,
        antiSnipingSeconds: tpl.antiSnipingSeconds,
        allowEarlyConclusion: tpl.allowEarlyConclusion,
        acceleratedFactor: tpl.acceleratedFactor,
        aiDelayScale: tpl.aiDelayScale,
        aiThinkingByDifficulty: structuredClone(DEFAULT_AI_THINKING_DELAYS),
        auctioneerCallsEnabled: true,
        soundEffectsEnabledByDefault: false,
        updatedByEmail: null,
        updatedAt: now
      });
    });
  }
  listConfigs() {
    return ["Extended", "Standard", "Quick", "Custom"].map((p) => this.configs.get(p)).filter(Boolean);
  }
  getConfig(preset) {
    return this.configs.get(preset) ?? this.configs.get("Extended");
  }
  updateConfig(preset, patch, actorEmail) {
    const existing = this.getConfig(preset);
    const nextAiDelays = { ...existing.aiThinkingByDifficulty };
    if (patch.aiThinkingByDifficulty) {
      ["Easy", "Normal", "Hard", "Expert"].forEach((diff) => {
        const incoming = patch.aiThinkingByDifficulty?.[diff];
        if (incoming) {
          const minMs = Math.max(1500, Math.min(45e3, Math.round(incoming.minMs)));
          const maxMs = Math.max(minMs + 500, Math.min(6e4, Math.round(incoming.maxMs)));
          nextAiDelays[diff] = {
            minMs,
            maxMs,
            observeWaitChance: Math.max(0, Math.min(0.85, incoming.observeWaitChance))
          };
        }
      });
    }
    const updated = {
      ...existing,
      ...patch,
      preset,
      id: existing.id,
      targetLotSeconds: Math.max(
        30,
        Math.min(1800, Math.round(patch.targetLotSeconds ?? existing.targetLotSeconds))
      ),
      bidResponseSeconds: Math.max(
        6,
        Math.min(120, Math.round(patch.bidResponseSeconds ?? existing.bidResponseSeconds))
      ),
      finalCallResponseSeconds: Math.max(
        3,
        Math.min(45, Math.round(patch.finalCallResponseSeconds ?? existing.finalCallResponseSeconds))
      ),
      antiSnipingSeconds: Math.max(
        2,
        Math.min(30, Math.round(patch.antiSnipingSeconds ?? existing.antiSnipingSeconds))
      ),
      aiDelayScale: Math.max(0.2, Math.min(2, Number(patch.aiDelayScale ?? existing.aiDelayScale))),
      stageDurations: patch.stageDurations ? {
        introductionSeconds: Math.max(2, Math.round(patch.stageDurations.introductionSeconds)),
        ownerEvaluationSeconds: Math.max(3, Math.round(patch.stageDurations.ownerEvaluationSeconds)),
        openingBiddingSeconds: Math.max(4, Math.round(patch.stageDurations.openingBiddingSeconds)),
        competitiveBiddingSeconds: Math.max(8, Math.round(patch.stageDurations.competitiveBiddingSeconds)),
        finalCallStageSeconds: Math.max(4, Math.round(patch.stageDurations.finalCallStageSeconds))
      } : existing.stageDurations,
      aiThinkingByDifficulty: nextAiDelays,
      updatedByEmail: actorEmail,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.configs.set(preset, updated);
    return updated;
  }
  sampleAiThinkingDelayMs(preset, difficulty) {
    const cfg = this.getConfig(preset);
    const bounds = cfg.aiThinkingByDifficulty[difficulty] ?? DEFAULT_AI_THINKING_DELAYS[difficulty];
    const scaledMin = Math.round(bounds.minMs * cfg.aiDelayScale);
    const scaledMax = Math.max(scaledMin + 400, Math.round(bounds.maxMs * cfg.aiDelayScale));
    return crypto5.randomInt(scaledMin, scaledMax + 1);
  }
  getObserveWaitChance(preset, difficulty) {
    const cfg = this.getConfig(preset);
    return cfg.aiThinkingByDifficulty[difficulty]?.observeWaitChance ?? 0.3;
  }
  recordStageEvent(params) {
    this.stageEvents.unshift({
      id: crypto5.randomUUID(),
      ...params,
      enteredAt: (/* @__PURE__ */ new Date()).toISOString()
    });
    if (this.stageEvents.length > 600) this.stageEvents.length = 600;
  }
  recordDecisionTiming(params) {
    this.decisionTimings.unshift({
      id: crypto5.randomUUID(),
      auctionId: params.auctionId,
      lotId: params.lotId,
      franchiseId: params.franchiseId,
      difficulty: params.difficulty,
      pacingPreset: params.pacingPreset,
      timelineStage: params.timelineStage,
      decisionAction: params.decisionAction,
      thinkingDelayMs: params.thinkingDelayMs,
      responseElapsedMs: params.responseElapsedMs ?? null,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    });
    if (this.decisionTimings.length > 1200) this.decisionTimings.length = 1200;
  }
  recordLotTiming(entry) {
    this.lotTimings.unshift({
      ...entry,
      id: crypto5.randomUUID(),
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    });
    if (this.lotTimings.length > 500) this.lotTimings.length = 500;
  }
  recordCompletedAuctionDuration(auctionId, durationMs) {
    this.auctionDurationsMinutes.set(auctionId, Math.round(durationMs / 6e4 * 100) / 100);
  }
  getAnalytics() {
    const lots = this.lotTimings;
    const totalLotsTracked = lots.length;
    const avgLotDurationSeconds = totalLotsTracked > 0 ? Math.round(lots.reduce((a, l) => a + l.actualDurationMs, 0) / totalLotsTracked / 1e3 * 10) / 10 : 0;
    const responseSamples = this.decisionTimings.filter((d) => d.responseElapsedMs !== null);
    const avgBidResponseSeconds = responseSamples.length > 0 ? Math.round(
      responseSamples.reduce((a, d) => a + (d.responseElapsedMs ?? 0), 0) / responseSamples.length / 1e3 * 10
    ) / 10 : 0;
    const avgAiDecisionSeconds = this.decisionTimings.length > 0 ? Math.round(
      this.decisionTimings.reduce((a, d) => a + d.thinkingDelayMs, 0) / this.decisionTimings.length / 1e3 * 10
    ) / 10 : 0;
    const avgBidsPerPlayer = totalLotsTracked > 0 ? Math.round(lots.reduce((a, l) => a + l.bidCount, 0) / totalLotsTracked * 10) / 10 : 0;
    const totalAiDecisions = this.decisionTimings.length;
    const aiWithdrawals = this.decisionTimings.filter((d) => d.decisionAction === "WITHDRAW").length;
    const aiWithdrawalRatePct = totalAiDecisions > 0 ? Math.round(aiWithdrawals / totalAiDecisions * 1e3) / 10 : 0;
    const unsoldLots = lots.filter((l) => l.outcome === "unsold").length;
    const unsoldRatePct = totalLotsTracked > 0 ? Math.round(unsoldLots / totalLotsTracked * 1e3) / 10 : 0;
    const soldLots = lots.filter((l) => l.outcome === "sold" && l.basePrice > 0);
    const avgPriceVsBaseMultiplier = soldLots.length > 0 ? Math.round(
      soldLots.reduce((a, l) => a + l.finalPrice / Math.max(1, l.basePrice), 0) / soldLots.length * 100
    ) / 100 : 0;
    const completedDurations = Array.from(this.auctionDurationsMinutes.values());
    const avgAuctionCompletionMinutes = completedDurations.length > 0 ? Math.round(
      completedDurations.reduce((a, m) => a + m, 0) / completedDurations.length * 10
    ) / 10 : 0;
    const presetComparison = ["Extended", "Standard", "Quick", "Custom"].map(
      (preset) => {
        const subset = lots.filter((l) => l.pacingPreset === preset);
        const count = subset.length;
        const subsetSold = subset.filter((l) => l.outcome === "sold" && l.basePrice > 0);
        return {
          preset,
          lotsCount: count,
          avgLotDurationSeconds: count > 0 ? Math.round(subset.reduce((a, l) => a + l.actualDurationMs, 0) / count / 1e3 * 10) / 10 : 0,
          avgBidsPerPlayer: count > 0 ? Math.round(subset.reduce((a, l) => a + l.bidCount, 0) / count * 10) / 10 : 0,
          unsoldRatePct: count > 0 ? Math.round(subset.filter((l) => l.outcome === "unsold").length / count * 1e3) / 10 : 0,
          avgPriceVsBaseMultiplier: subsetSold.length > 0 ? Math.round(
            subsetSold.reduce((a, l) => a + l.finalPrice / Math.max(1, l.basePrice), 0) / subsetSold.length * 100
          ) / 100 : 0
        };
      }
    );
    return {
      totalLotsTracked,
      avgLotDurationSeconds,
      avgBidResponseSeconds,
      avgAiDecisionSeconds,
      avgBidsPerPlayer,
      aiWithdrawalRatePct,
      unsoldRatePct,
      avgPriceVsBaseMultiplier,
      avgAuctionCompletionMinutes,
      presetComparison,
      recentLotTimings: lots.slice(0, 30)
    };
  }
};
var pacingStore = new PacingStore();

// server/auctionEngine.ts
function emptyRoleCounts() {
  return {
    Batter: 0,
    "Wicketkeeper Batter": 0,
    "Batting All-rounder": 0,
    "Bowling All-rounder": 0,
    "Fast Bowler": 0,
    "Spin Bowler": 0
  };
}
function createRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "CAA-";
  for (let i = 0; i < 4; i++) {
    code += chars[crypto6.randomInt(0, chars.length)];
  }
  return code;
}
var AuctionEngineManager = class {
  constructor() {
    this.rooms = /* @__PURE__ */ new Map();
    this.challenges = /* @__PURE__ */ new Map();
    this.challengeAttempts = /* @__PURE__ */ new Map();
    this.savedSoloConfigs = /* @__PURE__ */ new Map();
    this.userBidRateLimit = /* @__PURE__ */ new Map();
    this.roomListeners = /* @__PURE__ */ new Set();
    this.completionListeners = /* @__PURE__ */ new Set();
    this.tickHandle = null;
    this.isTicking = false;
    this.seedInitialChallenges();
    this.startEngineLoop();
  }
  onRoomUpdated(listener) {
    this.roomListeners.add(listener);
    return () => this.roomListeners.delete(listener);
  }
  onAuctionCompleted(listener) {
    this.completionListeners.add(listener);
    return () => this.completionListeners.delete(listener);
  }
  notifyRoomUpdated(roomId) {
    for (const listener of this.roomListeners) {
      try {
        listener(roomId);
      } catch {
      }
    }
  }
  startEngineLoop() {
    if (this.tickHandle) return;
    this.tickHandle = setInterval(() => {
      if (this.isTicking) return;
      this.isTicking = true;
      try {
        this.tickActiveRooms();
      } finally {
        this.isTicking = false;
      }
    }, 500);
    this.tickHandle.unref?.();
  }
  addEvent(room, type, message) {
    room.events.unshift({
      id: crypto6.randomUUID(),
      type,
      message,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    });
    if (room.events.length > 120) room.events.length = 120;
  }
  loadPublishedPlayerPool(poolRule, tierRestrictions, customPlayerIds, excludedPlayerIds, overrideProfiles) {
    const res = playerStore.queryPublicPlayers({ page: 1, pageSize: 500 });
    const overrideMap = new Map((overrideProfiles ?? []).map((p) => [p.id, p]));
    let pool = res.items.map((p) => overrideMap.get(p.id) ?? p);
    if (excludedPlayerIds && excludedPlayerIds.length > 0) {
      const excl = new Set(excludedPlayerIds);
      pool = pool.filter((p) => !excl.has(p.id));
    }
    if (customPlayerIds && customPlayerIds.length > 0) {
      const set = new Set(customPlayerIds);
      const subset = pool.filter((p) => set.has(p.id));
      if (subset.length > 0) pool = subset;
    } else if (tierRestrictions && tierRestrictions.length > 0) {
      const allowed = new Set(tierRestrictions);
      const filtered = pool.filter((p) => allowed.has(p.market.playerTier));
      if (filtered.length >= 2) pool = filtered;
    } else if (poolRule === "elite_rare" || poolRule === "marquee_only") {
      const top = pool.filter((p) => p.market.playerTier === "Elite" || p.market.playerTier === "Rare");
      if (top.length >= 2) pool = top;
    } else if (poolRule === "bowling_heavy") {
      const bowlers = pool.filter(
        (p) => ["Fast Bowler", "Spin Bowler", "Bowling All-rounder"].includes(p.primaryRole)
      );
      const others = pool.filter(
        (p) => !["Fast Bowler", "Spin Bowler", "Bowling All-rounder"].includes(p.primaryRole)
      );
      pool = [...bowlers, ...others];
    }
    const sorted = [...pool].sort((a, b) => b.ratings.overallRating - a.ratings.overallRating);
    return sorted;
  }
  buildFranchises(params) {
    const count = Math.max(2, Math.min(20, params.franchiseCount));
    const list = [];
    const aiProfiles = /* @__PURE__ */ new Map();
    let aiSeatCounter = 0;
    for (let i = 0; i < count; i++) {
      const tpl = NEUTRAL_FRANCHISE_POOL[i % NEUTRAL_FRANCHISE_POOL.length];
      const isHumanSeatZero = i === 0 && (params.mode === "solo" || params.mode === "challenge") && params.humanUser;
      const franchiseId = crypto6.randomUUID();
      const franchiseName = isHumanSeatZero ? params.humanFranchiseName?.trim() || params.humanUser.franchiseName || `${params.humanUser.displayName} XI` : tpl.name;
      let aiPersonaId = null;
      let aiPersonaName = null;
      let aiArchetypeLabel = null;
      if (!isHumanSeatZero) {
        const profile = aiPersonalityService.createFranchiseProfile({
          franchiseId,
          franchiseName,
          seatIndex: aiSeatCounter++,
          difficulty: params.aiDifficulty
        });
        aiProfiles.set(franchiseId, profile);
        aiPersonaId = profile.personaId;
        aiPersonaName = profile.personaName;
        aiArchetypeLabel = profile.archetype;
      }
      list.push({
        id: franchiseId,
        franchiseCode: isHumanSeatZero ? "OWN" : tpl.code,
        franchiseName,
        city: isHumanSeatZero ? params.humanFranchiseCity?.trim() || params.humanUser.franchiseCity || "Home City" : tpl.city,
        accentHex: isHumanSeatZero ? params.humanAccentHex || "#1E40AF" : tpl.accentHex,
        controllerType: isHumanSeatZero ? "human_solo" : "ai",
        ownerUserId: isHumanSeatZero ? params.humanUser.id : null,
        ownerDisplayName: isHumanSeatZero ? params.humanUser.displayName : `AI \xB7 ${aiPersonaName}`,
        aiPersonaId,
        aiPersonaName,
        aiArchetypeLabel,
        initialPurse: params.rules.startingPurse,
        remainingPurse: params.rules.startingPurse,
        totalSpent: 0,
        squadCount: 0,
        overseasCount: 0,
        roleCounts: emptyRoleCounts(),
        acquiredPlayerIds: [],
        recentPurchases: []
      });
    }
    return { franchises: list, aiProfiles };
  }
  buildLots(players, currency) {
    const resolvedCurrency = normalizeAuctionCurrency(currency);
    return players.map((player, index) => {
      const scaledBase = scaleBasePriceForCurrency(
        player.market.basePriceAmount,
        player.market.basePriceCurrency,
        resolvedCurrency
      );
      return {
        id: crypto6.randomUUID(),
        playerId: player.id,
        lotOrder: index + 1,
        roundNumber: 1,
        isAccelerated: false,
        basePrice: scaledBase,
        currentBid: 0,
        highestFranchiseId: null,
        highestBidderName: null,
        status: "queued",
        soldPrice: null,
        soldToFranchiseId: null,
        passedFranchiseIds: [],
        player: {
          ...player,
          market: {
            ...player.market,
            basePriceCurrency: resolvedCurrency
          }
        }
      };
    });
  }
  // ---- Saved Solo Configs ----
  getSavedSoloConfig(userId) {
    return this.savedSoloConfigs.get(userId) ?? null;
  }
  saveSoloConfig(userId, cfg) {
    const saved = {
      ...cfg,
      savedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.savedSoloConfigs.set(userId, saved);
    return saved;
  }
  // ---- Create Solo Auction ----
  createSoloAuction(user, input) {
    const pacingPreset = input.pacingPreset ?? (input.speedPreset ? speedToPacingPreset(input.speedPreset) : "Extended");
    const resolvedSpeed = input.speedPreset ?? pacingPresetToLegacySpeed(pacingPreset);
    const adminPacingCfg = pacingStore.getConfig(pacingPreset);
    const rules = buildAuctionRules({
      name: `${input.leagueCode} ${input.auctionFormat.toUpperCase()} Solo Auction`,
      leagueCode: input.leagueCode,
      seasonLabel: input.seasonLabel || "Season I",
      auctionFormat: input.auctionFormat,
      speedPreset: resolvedSpeed,
      pacingPreset,
      customPacing: {
        targetLotSeconds: input.customPacing?.targetLotSeconds ?? adminPacingCfg.targetLotSeconds,
        bidResponseSeconds: input.customPacing?.bidResponseSeconds ?? adminPacingCfg.bidResponseSeconds,
        finalCallResponseSeconds: input.customPacing?.finalCallResponseSeconds ?? adminPacingCfg.finalCallResponseSeconds,
        antiSnipingSeconds: input.customPacing?.antiSnipingSeconds ?? adminPacingCfg.antiSnipingSeconds,
        allowEarlyConclusion: input.customPacing?.allowEarlyConclusion ?? adminPacingCfg.allowEarlyConclusion,
        stageDurations: input.customPacing?.stageDurations ?? adminPacingCfg.stageDurations
      },
      customPurse: input.customStartingPurse,
      customCurrency: input.customCurrency,
      customMinSquad: input.customMinSquad,
      customMaxSquad: input.customMaxSquad,
      customMaxOverseas: input.customMaxOverseas,
      customFranchiseCount: input.customFranchiseCount
    });
    const players = this.loadPublishedPlayerPool(
      input.playerPoolRule,
      void 0,
      input.customPlayerIds,
      input.careerContext?.excludedPlayerIds,
      input.careerContext?.customPlayerProfiles
    );
    if (players.length === 0) {
      throw new Error("NO_PUBLISHED_PLAYERS");
    }
    const { franchises, aiProfiles } = this.buildFranchises({
      franchiseCount: rules.franchiseCount,
      rules,
      aiDifficulty: input.aiDifficulty,
      humanFranchiseName: input.franchiseName,
      humanFranchiseCity: input.franchiseCity,
      humanAccentHex: input.franchiseAccentHex,
      humanUser: user,
      mode: "solo"
    });
    if (input.careerContext) {
      const cc = input.careerContext;
      const humanSeat = franchises[0];
      if (humanSeat) {
        if (typeof cc.humanRemainingPurse === "number") {
          humanSeat.initialPurse = Math.max(cc.humanRemainingPurse, humanSeat.initialPurse);
          humanSeat.remainingPurse = Math.max(0, cc.humanRemainingPurse);
        }
        if (Array.isArray(cc.humanPreAcquiredIds) && cc.humanPreAcquiredIds.length > 0) {
          humanSeat.acquiredPlayerIds = [...cc.humanPreAcquiredIds];
          humanSeat.squadCount = cc.humanPreAcquiredIds.length;
        }
        if (typeof cc.humanPreOverseasCount === "number") {
          humanSeat.overseasCount = cc.humanPreOverseasCount;
        }
        if (cc.humanPreRoleCounts) {
          for (const [r, cnt] of Object.entries(cc.humanPreRoleCounts)) {
            humanSeat.roleCounts[r] = Number(cnt ?? 0);
          }
        }
      }
      if (Array.isArray(cc.aiSeats)) {
        for (let i = 0; i < cc.aiSeats.length && i + 1 < franchises.length; i += 1) {
          const seatCfg = cc.aiSeats[i];
          const seat = franchises[i + 1];
          seat.franchiseName = seatCfg.franchiseName;
          seat.city = seatCfg.city;
          seat.accentHex = seatCfg.accentHex;
          seat.initialPurse = Math.max(seatCfg.remainingPurse, seat.initialPurse);
          seat.remainingPurse = Math.max(0, seatCfg.remainingPurse);
          seat.acquiredPlayerIds = [...seatCfg.preAcquiredIds];
          seat.squadCount = seatCfg.preAcquiredIds.length;
          seat.overseasCount = seatCfg.preOverseasCount;
          for (const [r, cnt] of Object.entries(seatCfg.preRoleCounts)) {
            seat.roleCounts[r] = Number(cnt ?? 0);
          }
          const profile = aiPersonalityService.createFranchiseProfile({
            franchiseId: seat.id,
            franchiseName: seat.franchiseName,
            seatIndex: i,
            difficulty: input.aiDifficulty,
            explicitPersonaId: seatCfg.aiPersonaId
          });
          aiProfiles.set(seat.id, profile);
          seat.aiPersonaId = profile.personaId;
          seat.aiPersonaName = profile.personaName;
          seat.aiArchetypeLabel = profile.archetype;
          seat.ownerDisplayName = `AI \xB7 ${profile.personaName}`;
        }
      }
    }
    const room = {
      id: crypto6.randomUUID(),
      roomCode: createRoomCode(),
      title: input.careerContext ? `${rules.leagueName} \xB7 Season ${input.careerContext.seasonNumber} Auction` : `${rules.leagueName} \xB7 Solo Auction`,
      mode: "solo",
      competitionMode: "online_casual",
      onlineLeagueSeasonId: null,
      visibility: "private",
      status: "lobby",
      phase: "lobby",
      rules,
      playerPoolMode: input.playerPoolRule,
      aiDifficulty: input.aiDifficulty,
      speedPreset: resolvedSpeed,
      pacingPreset,
      hostUserId: user.id,
      hostDisplayName: user.displayName,
      challengeId: null,
      maxHumanPlayers: 1,
      allowAiBackfill: true,
      franchises,
      participants: [
        {
          userId: user.id,
          displayName: user.displayName,
          franchiseId: franchises[0].id,
          state: "ready",
          isReady: true,
          isHost: true,
          lastSeenAt: (/* @__PURE__ */ new Date()).toISOString()
        }
      ],
      lots: this.buildLots(players, rules.currency),
      currentLotIndex: 0,
      currentRound: 1,
      lotDeadlineAt: null,
      lotStartedAt: null,
      lotTargetDeadlineAt: null,
      stageDeadlineAt: null,
      responseDeadlineAt: null,
      timelineStage: null,
      auctioneerCall: null,
      finalCallStrike: 0,
      aiNextThinkAtByFranchise: /* @__PURE__ */ new Map(),
      aiWaitedLots: /* @__PURE__ */ new Set(),
      lotBidCount: 0,
      lotAiWithdrawals: 0,
      lastBidAtMs: null,
      pausedRemaining: null,
      phaseIntroduceUntil: null,
      lastAiActionAt: 0,
      bids: [],
      events: [],
      shortlistsByUser: /* @__PURE__ */ new Map(),
      autoBidsByFranchise: /* @__PURE__ */ new Map(),
      aiProfilesByFranchise: aiProfiles,
      emittedAiWithdrawLots: /* @__PURE__ */ new Set(),
      savedAt: null,
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      startedAt: null,
      completedAt: null,
      challengeAttemptId: null,
      careerId: input.careerContext?.careerId ?? null,
      careerSeasonNumber: input.careerContext?.seasonNumber ?? null
    };
    this.addEvent(room, "ROOM_CREATED", `Solo auction room ${room.roomCode} initialized (${pacingPreset} pacing) for ${franchises[0].franchiseName}.`);
    this.rooms.set(room.id, room);
    if (!input.careerContext) {
      this.saveSoloConfig(user.id, {
        leagueCode: rules.leagueCode,
        seasonLabel: rules.seasonLabel,
        franchiseName: franchises[0].franchiseName,
        franchiseCity: franchises[0].city,
        franchiseAccentHex: franchises[0].accentHex,
        auctionFormat: rules.auctionFormat,
        playerPoolRule: input.playerPoolRule,
        aiDifficulty: input.aiDifficulty,
        speedPreset: resolvedSpeed,
        customStartingPurse: input.customStartingPurse,
        customMaxSquad: input.customMaxSquad,
        customMaxOverseas: input.customMaxOverseas
      });
    }
    if (input.autoStart !== false) {
      this.startAuction(room.id, user.id, true);
    }
    return this.toRoomState(room, user.id);
  }
  getRoomCareerLink(roomId) {
    const room = this.rooms.get(roomId);
    if (!room || !room.careerId) return null;
    return { careerId: room.careerId, seasonNumber: room.careerSeasonNumber ?? 1 };
  }
  fastResolveAuctionRoom(roomId, userId) {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error("ROOM_NOT_FOUND");
    if (room.hostUserId !== userId) throw new Error("HOST_ONLY");
    if (room.status === "completed") {
      return this.toRoomState(room, userId);
    }
    if (room.status === "lobby" || room.status === "paused") {
      this.startAuction(roomId, userId, true);
    }
    const human = room.franchises.find((f) => f.ownerUserId === userId) ?? room.franchises[0];
    let guard = 0;
    while (String(room.status) !== "completed" && guard < 400) {
      guard += 1;
      const lot = room.lots[room.currentLotIndex];
      if (!lot) {
        this.completeAuction(room);
        break;
      }
      if (lot.status === "queued") {
        lot.status = "active";
      }
      const now = Date.now();
      room.timelineStage = "competitive_bidding";
      room.lotDeadlineAt = now + 15e3;
      let lotBidGuard = 0;
      while (lotBidGuard < 22) {
        lotBidGuard += 1;
        let placedThisRound = false;
        if (human && lot.highestFranchiseId !== human.id) {
          const eligibility = computeMaxAllowedBid(human, lot.player, room.rules);
          const nextAmt = getNextValidBidAmount(lot, room.rules.bidIncrementTiers);
          const humanTarget = Math.min(room.rules.maxSquadSize, Math.max(room.rules.minSquadSize + 3, 6));
          const humanNeedsMore = human.squadCount < humanTarget;
          const remainingSlotsNeeded = Math.max(1, humanTarget - human.squadCount);
          const perSlotBudgetCap = Math.max(
            lot.basePrice,
            Math.round(human.remainingPurse * 0.92 / Math.max(2, remainingSlotsNeeded * 0.7))
          );
          const marketMultiplier = human.squadCount < room.rules.minSquadSize ? 1.2 : 0.95;
          const baseValuation = Math.max(
            lot.basePrice,
            Math.min(
              eligibility.maxBid,
              perSlotBudgetCap,
              Math.round(lot.player.market.estimatedMarketValue * marketMultiplier)
            )
          );
          if (!eligibility.blockedReason && humanNeedsMore && nextAmt <= eligibility.maxBid && nextAmt <= baseValuation) {
            const bidCheck = evaluateBidValidation({
              franchise: human,
              lot,
              bidAmount: nextAmt,
              rules: room.rules,
              nowMs: now,
              deadlineMs: room.lotDeadlineAt
            });
            if (bidCheck.ok) {
              lot.currentBid = nextAmt;
              lot.highestFranchiseId = human.id;
              lot.highestBidderName = human.franchiseName;
              room.bids.unshift({
                id: crypto6.randomUUID(),
                lotId: lot.id,
                playerId: lot.playerId,
                playerName: lot.player.displayName,
                franchiseId: human.id,
                franchiseName: human.franchiseName,
                controllerType: human.controllerType,
                amount: nextAmt,
                isAutoBid: true,
                createdAt: (/* @__PURE__ */ new Date()).toISOString()
              });
              placedThisRound = true;
            }
          }
        }
        for (let idx = 0; idx < room.franchises.length; idx += 1) {
          const f = room.franchises[idx];
          if (f.controllerType !== "ai") continue;
          if (lot.highestFranchiseId === f.id || lot.passedFranchiseIds.includes(f.id)) continue;
          const profile = this.getOrCreateAiProfile(room, f, idx);
          const decision = aiBiddingDecisionService.evaluateLotForFranchise({
            franchise: f,
            profile,
            lot,
            lots: room.lots,
            currentLotIndex: room.currentLotIndex,
            currentRound: room.currentRound,
            rules: room.rules,
            allFranchises: room.franchises,
            remainingMs: 12e3,
            timelineStage: "competitive_bidding",
            observeWaitChance: 0,
            hasWaitedOnce: true
          });
          if (decision.shouldBid && decision.bidAmount !== null) {
            const bidCheck = evaluateBidValidation({
              franchise: f,
              lot,
              bidAmount: decision.bidAmount,
              rules: room.rules,
              nowMs: now,
              deadlineMs: room.lotDeadlineAt
            });
            if (bidCheck.ok) {
              lot.currentBid = decision.bidAmount;
              lot.highestFranchiseId = f.id;
              lot.highestBidderName = f.franchiseName;
              room.bids.unshift({
                id: crypto6.randomUUID(),
                lotId: lot.id,
                playerId: lot.playerId,
                playerName: lot.player.displayName,
                franchiseId: f.id,
                franchiseName: f.franchiseName,
                controllerType: "ai",
                amount: decision.bidAmount,
                isAutoBid: false,
                createdAt: (/* @__PURE__ */ new Date()).toISOString()
              });
              placedThisRound = true;
              break;
            }
          }
        }
        if (!placedThisRound) break;
      }
      this.settleCurrentLot(room);
      const anyoneOpen = room.franchises.some((f) => f.squadCount < room.rules.maxSquadSize);
      if (!anyoneOpen && String(room.status) !== "completed") {
        this.completeAuction(room);
        break;
      }
    }
    if (String(room.status) !== "completed") {
      this.completeAuction(room);
    }
    this.notifyRoomUpdated(room.id);
    return this.toRoomState(room, userId);
  }
  // ---- Multiplayer Room Management ----
  createMultiplayerRoom(user, input) {
    const pacingPreset = input.pacingPreset ?? (input.speedPreset ? speedToPacingPreset(input.speedPreset) : "Extended");
    const resolvedSpeed = input.speedPreset ?? pacingPresetToLegacySpeed(pacingPreset);
    const adminPacingCfg = pacingStore.getConfig(pacingPreset);
    const rules = buildAuctionRules({
      name: input.title?.trim() || `${input.leagueCode} Multiplayer Room`,
      leagueCode: input.leagueCode,
      seasonLabel: input.seasonLabel || "Season I",
      auctionFormat: input.auctionFormat,
      speedPreset: resolvedSpeed,
      pacingPreset,
      customPacing: {
        targetLotSeconds: input.customPacing?.targetLotSeconds ?? adminPacingCfg.targetLotSeconds,
        bidResponseSeconds: input.customPacing?.bidResponseSeconds ?? adminPacingCfg.bidResponseSeconds,
        finalCallResponseSeconds: input.customPacing?.finalCallResponseSeconds ?? adminPacingCfg.finalCallResponseSeconds,
        antiSnipingSeconds: input.customPacing?.antiSnipingSeconds ?? adminPacingCfg.antiSnipingSeconds,
        allowEarlyConclusion: input.customPacing?.allowEarlyConclusion ?? adminPacingCfg.allowEarlyConclusion,
        stageDurations: input.customPacing?.stageDurations ?? adminPacingCfg.stageDurations
      },
      customPurse: input.customStartingPurse,
      customCurrency: input.customCurrency,
      customMaxSquad: input.customMaxSquad,
      customMaxOverseas: input.customMaxOverseas,
      customFranchiseCount: input.customFranchiseCount
    });
    const players = this.loadPublishedPlayerPool(input.playerPoolRule ?? "all");
    if (players.length === 0) {
      throw new Error("NO_PUBLISHED_PLAYERS");
    }
    const maxHumans = Math.max(2, Math.min(rules.franchiseCount, input.maxHumanPlayers || rules.franchiseCount));
    const { franchises, aiProfiles } = this.buildFranchises({
      franchiseCount: Math.max(rules.franchiseCount, maxHumans),
      rules,
      aiDifficulty: input.aiDifficulty,
      mode: "multiplayer"
    });
    franchises[0].controllerType = "human_multiplayer";
    franchises[0].ownerUserId = user.id;
    franchises[0].ownerDisplayName = user.displayName;
    franchises[0].aiPersonaId = null;
    franchises[0].aiPersonaName = null;
    franchises[0].aiArchetypeLabel = null;
    aiProfiles.delete(franchises[0].id);
    const resolvedCompetitionMode = input.competitionMode ?? (input.allowAiBackfill ? "online_casual" : "online_ranked");
    const allowBackfill = resolvedCompetitionMode === "online_ranked" ? false : Boolean(input.allowAiBackfill);
    const room = {
      id: crypto6.randomUUID(),
      roomCode: createRoomCode(),
      title: input.title?.trim() || `${rules.leagueName} Room`,
      mode: "multiplayer",
      competitionMode: resolvedCompetitionMode,
      onlineLeagueSeasonId: input.onlineLeagueSeasonId ?? null,
      visibility: input.visibility,
      status: "lobby",
      phase: "lobby",
      rules: { ...rules, franchiseCount: franchises.length },
      playerPoolMode: input.playerPoolRule ?? "all",
      aiDifficulty: input.aiDifficulty,
      speedPreset: resolvedSpeed,
      pacingPreset,
      hostUserId: user.id,
      hostDisplayName: user.displayName,
      challengeId: null,
      maxHumanPlayers: maxHumans,
      allowAiBackfill: allowBackfill,
      franchises,
      participants: [
        {
          userId: user.id,
          displayName: user.displayName,
          franchiseId: franchises[0].id,
          state: "not_ready",
          isReady: false,
          isHost: true,
          lastSeenAt: (/* @__PURE__ */ new Date()).toISOString()
        }
      ],
      lots: this.buildLots(players, rules.currency),
      currentLotIndex: 0,
      currentRound: 1,
      lotDeadlineAt: null,
      lotStartedAt: null,
      lotTargetDeadlineAt: null,
      stageDeadlineAt: null,
      responseDeadlineAt: null,
      timelineStage: null,
      auctioneerCall: null,
      finalCallStrike: 0,
      aiNextThinkAtByFranchise: /* @__PURE__ */ new Map(),
      aiWaitedLots: /* @__PURE__ */ new Set(),
      lotBidCount: 0,
      lotAiWithdrawals: 0,
      lastBidAtMs: null,
      pausedRemaining: null,
      phaseIntroduceUntil: null,
      lastAiActionAt: 0,
      bids: [],
      events: [],
      shortlistsByUser: /* @__PURE__ */ new Map(),
      autoBidsByFranchise: /* @__PURE__ */ new Map(),
      aiProfilesByFranchise: aiProfiles,
      emittedAiWithdrawLots: /* @__PURE__ */ new Set(),
      savedAt: null,
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      startedAt: null,
      completedAt: null,
      challengeAttemptId: null
    };
    this.addEvent(room, "ROOM_CREATED", `${user.displayName} created ${room.visibility} multiplayer room ${room.roomCode} (${pacingPreset} pacing).`);
    this.rooms.set(room.id, room);
    return this.toRoomState(room, user.id);
  }
  listPublicMultiplayerRooms() {
    return Array.from(this.rooms.values()).filter((r) => r.mode === "multiplayer" && r.visibility === "public" && r.status !== "cancelled").sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((r) => this.toRoomSummary(r));
  }
  listUserAuctions(userId) {
    return Array.from(this.rooms.values()).filter((r) => r.participants.some((p) => p.userId === userId && p.state !== "left") || r.hostUserId === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((r) => this.toRoomSummary(r));
  }
  joinMultiplayerRoom(user, params) {
    let target;
    if (params.roomId) {
      target = this.rooms.get(params.roomId);
    } else if (params.roomCode) {
      const normalized = params.roomCode.trim().toUpperCase();
      for (const r of this.rooms.values()) {
        if (r.roomCode === normalized) {
          target = r;
          break;
        }
      }
    }
    if (!target || target.mode !== "multiplayer") {
      throw new Error("ROOM_NOT_FOUND");
    }
    if (target.status === "cancelled") {
      throw new Error("ROOM_CANCELLED");
    }
    const existing = target.participants.find((p) => p.userId === user.id);
    if (!existing && !params.bypassVisibilityCheck && (target.visibility === "private" || target.visibility === "friends") && !params.roomCode) {
      throw new Error("PRIVATE_ROOM_CODE_REQUIRED");
    }
    if (existing) {
      existing.state = existing.isReady ? "ready" : "reconnected";
      existing.lastSeenAt = (/* @__PURE__ */ new Date()).toISOString();
      this.addEvent(target, "PARTICIPANT_RECONNECTED", `${user.displayName} reconnected to room ${target.roomCode}.`);
      this.notifyRoomUpdated(target.id);
      return this.toRoomState(target, user.id);
    }
    if (target.status !== "lobby") {
      throw new Error("AUCTION_ALREADY_STARTED");
    }
    const activeHumans = target.participants.filter((p) => p.state !== "left").length;
    if (activeHumans >= target.maxHumanPlayers) {
      throw new Error("ROOM_FULL");
    }
    const openSeat = target.franchises.find((f) => !f.ownerUserId);
    if (openSeat) {
      openSeat.controllerType = "human_multiplayer";
      openSeat.ownerUserId = user.id;
      openSeat.ownerDisplayName = user.displayName;
      openSeat.aiPersonaId = null;
      openSeat.aiPersonaName = null;
      openSeat.aiArchetypeLabel = null;
      target.aiProfilesByFranchise.delete(openSeat.id);
    }
    target.participants.push({
      userId: user.id,
      displayName: user.displayName,
      franchiseId: openSeat?.id ?? null,
      state: openSeat ? "not_ready" : "selecting_franchise",
      isReady: false,
      isHost: false,
      lastSeenAt: (/* @__PURE__ */ new Date()).toISOString()
    });
    this.addEvent(target, "PARTICIPANT_JOINED", `${user.displayName} joined multiplayer room ${target.roomCode}.`);
    this.notifyRoomUpdated(target.id);
    return this.toRoomState(target, user.id);
  }
  selectFranchiseSeat(roomId, userId, franchiseId) {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error("ROOM_NOT_FOUND");
    if (room.status !== "lobby") throw new Error("RULES_LOCKED_AFTER_START");
    const participant = room.participants.find((p) => p.userId === userId);
    if (!participant) throw new Error("NOT_A_PARTICIPANT");
    const targetSeat = room.franchises.find((f) => f.id === franchiseId);
    if (!targetSeat) throw new Error("FRANCHISE_NOT_FOUND");
    if (targetSeat.ownerUserId && targetSeat.ownerUserId !== userId) {
      throw new Error("FRANCHISE_ALREADY_CLAIMED");
    }
    for (let idx = 0; idx < room.franchises.length; idx++) {
      const f = room.franchises[idx];
      if (f.ownerUserId === userId) {
        f.ownerUserId = null;
        f.controllerType = "ai";
        let profile = room.aiProfilesByFranchise.get(f.id);
        if (!profile) {
          profile = aiPersonalityService.createFranchiseProfile({
            franchiseId: f.id,
            franchiseName: f.franchiseName,
            seatIndex: idx,
            difficulty: room.aiDifficulty
          });
          room.aiProfilesByFranchise.set(f.id, profile);
        }
        f.aiPersonaId = profile.personaId;
        f.aiPersonaName = profile.personaName;
        f.aiArchetypeLabel = profile.archetype;
        f.ownerDisplayName = `AI \xB7 ${profile.personaName}`;
      }
    }
    targetSeat.controllerType = room.mode === "multiplayer" ? "human_multiplayer" : "human_solo";
    targetSeat.ownerUserId = userId;
    targetSeat.ownerDisplayName = participant.displayName;
    targetSeat.aiPersonaId = null;
    targetSeat.aiPersonaName = null;
    targetSeat.aiArchetypeLabel = null;
    participant.franchiseId = targetSeat.id;
    participant.lastSeenAt = (/* @__PURE__ */ new Date()).toISOString();
    this.notifyRoomUpdated(room.id);
    return this.toRoomState(room, userId);
  }
  normalizeFranchiseName(raw) {
    if (typeof raw !== "string") throw new Error("INVALID_FRANCHISE_NAME");
    const cleaned = raw.trim().replace(/\s+/g, " ");
    if (cleaned.length < 2 || cleaned.length > 40) {
      throw new Error("INVALID_FRANCHISE_NAME");
    }
    return cleaned;
  }
  normalizeFranchiseCity(raw, fallback = "Home City") {
    if (typeof raw !== "string") return fallback;
    const cleaned = raw.trim().replace(/\s+/g, " ");
    if (!cleaned) return fallback;
    return cleaned.slice(0, 28);
  }
  normalizeAccentHex(raw, fallback) {
    if (typeof raw !== "string") return fallback;
    const trimmed = raw.trim();
    return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : fallback;
  }
  deriveFranchiseCode(name, index) {
    const words = name.toUpperCase().replace(/[^A-Z0-9\s]/g, "").split(/\s+/).filter(Boolean);
    if (words.length >= 2) {
      return (words.slice(0, 3).map((w) => w[0]).join("") || `T${index + 1}`).slice(0, 4);
    }
    if (words.length === 1 && words[0].length >= 2) {
      return words[0].slice(0, 3);
    }
    return `T${index + 1}`;
  }
  applyFranchiseRename(room, franchise, patch) {
    if (patch.franchiseName !== void 0) {
      const nextName = this.normalizeFranchiseName(patch.franchiseName);
      const duplicate = room.franchises.some(
        (f) => f.id !== franchise.id && f.franchiseName.toLowerCase() === nextName.toLowerCase()
      );
      if (duplicate) throw new Error("FRANCHISE_NAME_TAKEN");
      const idx = room.franchises.indexOf(franchise);
      franchise.franchiseName = nextName;
      franchise.franchiseCode = this.deriveFranchiseCode(nextName, idx >= 0 ? idx : 0);
      const aiProfile = room.aiProfilesByFranchise.get(franchise.id);
      if (aiProfile) {
        aiProfile.franchiseName = nextName;
      }
      for (const bid of room.bids) {
        if (bid.franchiseId === franchise.id) {
          bid.franchiseName = nextName;
        }
      }
      for (const lot of room.lots) {
        if (lot.highestFranchiseId === franchise.id) {
          lot.highestBidderName = nextName;
        }
      }
    }
    if (patch.city !== void 0) {
      franchise.city = this.normalizeFranchiseCity(patch.city, franchise.city);
    }
    if (patch.accentHex !== void 0) {
      franchise.accentHex = this.normalizeAccentHex(patch.accentHex, franchise.accentHex);
    }
  }
  appendFranchiseToRoom(room, input) {
    if (room.franchises.length >= 20) {
      throw new Error("MAX_FRANCHISES_REACHED");
    }
    const nextName = this.normalizeFranchiseName(input.franchiseName);
    const duplicate = room.franchises.some(
      (f) => f.franchiseName.toLowerCase() === nextName.toLowerCase()
    );
    if (duplicate) throw new Error("FRANCHISE_NAME_TAKEN");
    const seatIndex = room.franchises.length;
    const tpl = NEUTRAL_FRANCHISE_POOL[seatIndex % NEUTRAL_FRANCHISE_POOL.length];
    const franchiseId = crypto6.randomUUID();
    const profile = aiPersonalityService.createFranchiseProfile({
      franchiseId,
      franchiseName: nextName,
      seatIndex,
      difficulty: room.aiDifficulty
    });
    room.aiProfilesByFranchise.set(franchiseId, profile);
    const purse = typeof input.startingPurse === "number" && Number.isFinite(input.startingPurse) ? Math.max(5e5, Math.min(5e10, Math.round(input.startingPurse))) : room.rules.startingPurse;
    const newFranchise = {
      id: franchiseId,
      franchiseCode: this.deriveFranchiseCode(nextName, seatIndex),
      franchiseName: nextName,
      city: this.normalizeFranchiseCity(input.city, tpl.city),
      accentHex: this.normalizeAccentHex(input.accentHex, tpl.accentHex),
      controllerType: "ai",
      ownerUserId: null,
      ownerDisplayName: `AI \xB7 ${profile.personaName}`,
      aiPersonaId: profile.personaId,
      aiPersonaName: profile.personaName,
      aiArchetypeLabel: profile.archetype,
      initialPurse: purse,
      remainingPurse: purse,
      totalSpent: 0,
      squadCount: 0,
      overseasCount: 0,
      roleCounts: emptyRoleCounts(),
      acquiredPlayerIds: [],
      recentPurchases: []
    };
    const prevCount = room.franchises.length;
    room.franchises.push(newFranchise);
    room.rules = { ...room.rules, franchiseCount: room.franchises.length };
    if (room.mode === "multiplayer" && room.maxHumanPlayers === prevCount) {
      room.maxHumanPlayers = Math.min(20, room.franchises.length);
    }
    return newFranchise;
  }
  renameLobbyFranchise(roomId, userId, franchiseId, patch) {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error("ROOM_NOT_FOUND");
    if (room.status !== "lobby") throw new Error("RULES_LOCKED_AFTER_START");
    const participant = room.participants.find((p) => p.userId === userId && p.state !== "left");
    if (!participant) throw new Error("NOT_A_PARTICIPANT");
    const franchise = room.franchises.find((f) => f.id === franchiseId);
    if (!franchise) throw new Error("FRANCHISE_NOT_FOUND");
    const isHost = room.hostUserId === userId;
    const isSeatOwner = franchise.ownerUserId === userId;
    if (!isHost && !isSeatOwner) {
      throw new Error("FRANCHISE_RENAME_FORBIDDEN");
    }
    const prevName = franchise.franchiseName;
    this.applyFranchiseRename(room, franchise, patch);
    if (prevName !== franchise.franchiseName) {
      this.addEvent(
        room,
        "FRANCHISE_UPDATED",
        `${participant.displayName} renamed ${prevName} to ${franchise.franchiseName}.`
      );
    }
    this.notifyRoomUpdated(room.id);
    return this.toRoomState(room, userId);
  }
  addLobbyFranchise(roomId, userId, input) {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error("ROOM_NOT_FOUND");
    if (room.status !== "lobby") throw new Error("RULES_LOCKED_AFTER_START");
    const participant = room.participants.find((p) => p.userId === userId && p.state !== "left");
    if (!participant) throw new Error("NOT_A_PARTICIPANT");
    const created = this.appendFranchiseToRoom(room, input);
    this.addEvent(
      room,
      "FRANCHISE_UPDATED",
      `${participant.displayName} added team ${created.franchiseName} (${created.city}).`
    );
    this.notifyRoomUpdated(room.id);
    return this.toRoomState(room, userId);
  }
  adminRenameFranchise(roomId, franchiseId, patch) {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error("ROOM_NOT_FOUND");
    if (room.status === "completed" || room.status === "cancelled") {
      throw new Error("ROOM_ALREADY_FINISHED");
    }
    const franchise = room.franchises.find((f) => f.id === franchiseId);
    if (!franchise) throw new Error("FRANCHISE_NOT_FOUND");
    const prevName = franchise.franchiseName;
    this.applyFranchiseRename(room, franchise, patch);
    this.addEvent(
      room,
      "FRANCHISE_UPDATED",
      prevName !== franchise.franchiseName ? `Administrator renamed ${prevName} to ${franchise.franchiseName}.` : `Administrator updated team details for ${franchise.franchiseName}.`
    );
    this.notifyRoomUpdated(room.id);
    return this.getRoomStateForAdmin(room.id);
  }
  adminAddFranchise(roomId, input) {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error("ROOM_NOT_FOUND");
    if (room.status === "completed" || room.status === "cancelled") {
      throw new Error("ROOM_ALREADY_FINISHED");
    }
    const created = this.appendFranchiseToRoom(room, input);
    this.addEvent(
      room,
      "FRANCHISE_UPDATED",
      `Administrator added team ${created.franchiseName} (${created.city}).`
    );
    this.notifyRoomUpdated(room.id);
    return this.getRoomStateForAdmin(room.id);
  }
  setParticipantReady(roomId, userId, ready) {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error("ROOM_NOT_FOUND");
    if (room.status !== "lobby") throw new Error("RULES_LOCKED_AFTER_START");
    const participant = room.participants.find((p) => p.userId === userId);
    if (!participant) throw new Error("NOT_A_PARTICIPANT");
    if (ready && !participant.franchiseId) {
      throw new Error("SELECT_FRANCHISE_FIRST");
    }
    participant.isReady = ready;
    participant.state = ready ? "ready" : "not_ready";
    participant.lastSeenAt = (/* @__PURE__ */ new Date()).toISOString();
    this.notifyRoomUpdated(room.id);
    return this.toRoomState(room, userId);
  }
  updateLobbySettings(roomId, userId, patch) {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error("ROOM_NOT_FOUND");
    if (room.hostUserId !== userId) throw new Error("HOST_ONLY");
    if (room.status !== "lobby") throw new Error("RULES_LOCKED_AFTER_START");
    const prevCurrency = room.rules.currency;
    const nextLeague = patch.leagueCode ?? room.rules.leagueCode;
    const nextFormat = patch.auctionFormat ?? room.rules.auctionFormat;
    const nextPacing = patch.pacingPreset ?? (patch.speedPreset ? speedToPacingPreset(patch.speedPreset) : room.pacingPreset);
    const nextSpeed = patch.speedPreset ?? pacingPresetToLegacySpeed(nextPacing);
    const adminPacingCfg = pacingStore.getConfig(nextPacing);
    const leagueChanged = Boolean(patch.leagueCode && patch.leagueCode !== room.rules.leagueCode);
    const requestedCurrency = typeof patch.currency === "string" && patch.currency.trim() ? patch.currency.trim().toUpperCase() : leagueChanged ? void 0 : room.rules.currency;
    const requestedPurse = typeof patch.customStartingPurse === "number" && Number.isFinite(patch.customStartingPurse) ? patch.customStartingPurse : leagueChanged || requestedCurrency && requestedCurrency !== prevCurrency ? void 0 : room.rules.startingPurse;
    const nextRules = buildAuctionRules({
      id: room.rules.id,
      name: room.title,
      leagueCode: nextLeague,
      seasonLabel: room.rules.seasonLabel,
      auctionFormat: nextFormat,
      speedPreset: nextSpeed,
      pacingPreset: nextPacing,
      customCurrency: requestedCurrency,
      customPurse: requestedPurse,
      customMaxSquad: room.rules.maxSquadSize,
      customMaxOverseas: room.rules.maxOverseas,
      customPacing: {
        targetLotSeconds: patch.customPacing?.targetLotSeconds ?? adminPacingCfg.targetLotSeconds,
        bidResponseSeconds: patch.customPacing?.bidResponseSeconds ?? adminPacingCfg.bidResponseSeconds,
        finalCallResponseSeconds: patch.customPacing?.finalCallResponseSeconds ?? adminPacingCfg.finalCallResponseSeconds,
        antiSnipingSeconds: patch.customPacing?.antiSnipingSeconds ?? adminPacingCfg.antiSnipingSeconds,
        allowEarlyConclusion: patch.customPacing?.allowEarlyConclusion ?? adminPacingCfg.allowEarlyConclusion,
        stageDurations: adminPacingCfg.stageDurations
      }
    });
    room.rules = { ...nextRules, franchiseCount: room.franchises.length };
    room.speedPreset = nextSpeed;
    room.pacingPreset = nextPacing;
    if (patch.aiDifficulty) {
      room.aiDifficulty = patch.aiDifficulty;
      for (const profile of room.aiProfilesByFranchise.values()) {
        profile.difficulty = patch.aiDifficulty;
      }
    }
    if (patch.allowAiBackfill !== void 0) room.allowAiBackfill = patch.allowAiBackfill;
    if (patch.visibility) room.visibility = patch.visibility;
    if (patch.maxHumanPlayers !== void 0) {
      room.maxHumanPlayers = Math.max(
        Math.max(2, room.participants.filter((p) => p.state !== "left").length),
        Math.min(room.franchises.length, patch.maxHumanPlayers)
      );
    }
    if (room.rules.currency !== prevCurrency) {
      for (const lot of room.lots) {
        if (lot.status === "queued" || lot.status === "active") {
          lot.basePrice = scaleBasePriceForCurrency(
            lot.basePrice,
            prevCurrency,
            room.rules.currency
          );
          lot.player = {
            ...lot.player,
            market: {
              ...lot.player.market,
              basePriceCurrency: room.rules.currency
            }
          };
        }
      }
    }
    const purseChanged = patch.customStartingPurse !== void 0 || leagueChanged || room.rules.currency !== prevCurrency;
    if (purseChanged) {
      for (const f of room.franchises) {
        f.initialPurse = room.rules.startingPurse;
        f.remainingPurse = room.rules.startingPurse;
      }
    }
    if (patch.franchisePurseOverrides && typeof patch.franchisePurseOverrides === "object") {
      for (const f of room.franchises) {
        const overrideVal = patch.franchisePurseOverrides[f.id];
        if (typeof overrideVal === "number" && Number.isFinite(overrideVal)) {
          const clamped = Math.max(5e5, Math.min(5e10, Math.round(overrideVal)));
          f.initialPurse = clamped;
          f.remainingPurse = clamped;
        }
      }
    }
    this.notifyRoomUpdated(room.id);
    return this.toRoomState(room, userId);
  }
  adminUpdateRoomEconomy(roomId, patch) {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error("ROOM_NOT_FOUND");
    if (room.status === "completed" || room.status === "cancelled") {
      throw new Error("ROOM_ALREADY_FINISHED");
    }
    const prevCurrency = room.rules.currency;
    if (typeof patch.currency === "string" && patch.currency.trim()) {
      if (room.status !== "lobby") {
        throw new Error("CURRENCY_LOCKED_AFTER_START");
      }
      const nextCurrency = normalizeAuctionCurrency(patch.currency, normalizeAuctionCurrency(prevCurrency));
      if (nextCurrency !== prevCurrency) {
        room.rules = {
          ...room.rules,
          currency: nextCurrency,
          bidIncrementTiers: getDefaultBidIncrementTiers(nextCurrency),
          minReservePerEmptySlot: nextCurrency === "INR" ? 3e6 : room.rules.minReservePerEmptySlot
        };
        for (const lot of room.lots) {
          if (lot.status === "queued" || lot.status === "active") {
            lot.basePrice = scaleBasePriceForCurrency(lot.basePrice, prevCurrency, nextCurrency);
            lot.player = {
              ...lot.player,
              market: { ...lot.player.market, basePriceCurrency: nextCurrency }
            };
          }
        }
      }
    }
    if (typeof patch.startingPurse === "number" && Number.isFinite(patch.startingPurse)) {
      const clamped = Math.max(5e5, Math.min(5e10, Math.round(patch.startingPurse)));
      room.rules = { ...room.rules, startingPurse: clamped };
      for (const f of room.franchises) {
        f.initialPurse = clamped;
        f.remainingPurse = Math.max(0, clamped - f.totalSpent);
      }
    }
    if (patch.franchisePurseOverrides && typeof patch.franchisePurseOverrides === "object") {
      for (const f of room.franchises) {
        const overrideVal = patch.franchisePurseOverrides[f.id];
        if (typeof overrideVal === "number" && Number.isFinite(overrideVal)) {
          const clamped = Math.max(0, Math.min(5e10, Math.round(overrideVal)));
          f.remainingPurse = clamped;
          f.initialPurse = Math.max(clamped + f.totalSpent, f.totalSpent);
        }
      }
    }
    this.addEvent(
      room,
      "ADMIN_ECONOMY_UPDATED",
      `Administrator updated room economy (${room.rules.currency}).`
    );
    this.notifyRoomUpdated(room.id);
    return this.getRoomStateForAdmin(room.id);
  }
  leaveMultiplayerRoom(roomId, userId) {
    const room = this.rooms.get(roomId);
    if (!room) return;
    const participant = room.participants.find((p) => p.userId === userId);
    if (!participant) return;
    participant.state = "left";
    participant.isReady = false;
    for (const f of room.franchises) {
      if (f.ownerUserId === userId) {
        f.ownerUserId = null;
        f.controllerType = "ai";
        f.ownerDisplayName = `AI \xB7 ${f.franchiseName}`;
      }
    }
    this.addEvent(room, "PARTICIPANT_LEFT", `${participant.displayName} left the room.`);
    if (room.hostUserId === userId) {
      const nextHost = room.participants.find((p) => p.state !== "left" && p.userId !== userId);
      if (nextHost) {
        nextHost.isHost = true;
        room.hostUserId = nextHost.userId;
        room.hostDisplayName = nextHost.displayName;
      } else if (room.status === "lobby") {
        room.status = "cancelled";
      }
    }
    this.notifyRoomUpdated(room.id);
  }
  markParticipantPresence(roomId, userId, connected) {
    const room = this.rooms.get(roomId);
    if (!room) return;
    const participant = room.participants.find((p) => p.userId === userId);
    if (!participant || participant.state === "left") return;
    participant.lastSeenAt = (/* @__PURE__ */ new Date()).toISOString();
    if (!connected) {
      participant.state = "disconnected";
    } else if (participant.state === "disconnected") {
      participant.state = room.status === "lobby" ? participant.isReady ? "ready" : "not_ready" : "reconnected";
      this.addEvent(room, "PARTICIPANT_RECONNECTED", `${participant.displayName} connection restored.`);
    }
    this.notifyRoomUpdated(room.id);
  }
  // ---- Start, Pause, Resume, Save Auction ----
  startAuction(roomId, actorUserId, bypassHostCheck = false) {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error("ROOM_NOT_FOUND");
    if (!bypassHostCheck && room.hostUserId !== actorUserId) {
      throw new Error("HOST_ONLY");
    }
    if (room.status !== "lobby") {
      throw new Error("ALREADY_STARTED");
    }
    if (room.mode === "multiplayer") {
      const activeHumans = room.participants.filter((p) => p.state !== "left");
      if (activeHumans.length === 0) throw new Error("NO_PARTICIPANTS");
      const unready = activeHumans.filter((p) => !p.isReady && !p.isHost);
      if (unready.length > 0) throw new Error("PARTICIPANTS_NOT_READY");
      if ((room.competitionMode === "online_ranked" || !room.allowAiBackfill) && activeHumans.length < 2) {
        throw new Error("MIN_TWO_HUMANS_REQUIRED");
      }
      if (room.competitionMode === "online_ranked" || !room.allowAiBackfill) {
        room.franchises = room.franchises.filter((f) => f.ownerUserId !== null);
      }
    }
    room.status = "in_progress";
    room.startedAt = (/* @__PURE__ */ new Date()).toISOString();
    room.currentLotIndex = 0;
    room.currentRound = 1;
    this.activateCurrentLot(room);
    this.addEvent(room, "AUCTION_STARTED", `Auction room ${room.roomCode} is now live.`);
    this.notifyRoomUpdated(room.id);
    return this.toRoomState(room, actorUserId);
  }
  getEffectivePacing(room) {
    const fallback = pacingStore.getConfig(room.pacingPreset);
    const cfg = room.rules.pacingConfig;
    return {
      targetLotSeconds: cfg?.targetLotSeconds ?? fallback.targetLotSeconds,
      stageDurations: cfg?.stageDurations ?? fallback.stageDurations,
      bidResponseSeconds: cfg?.bidResponseSeconds ?? fallback.bidResponseSeconds,
      finalCallResponseSeconds: cfg?.finalCallResponseSeconds ?? fallback.finalCallResponseSeconds,
      antiSnipingSeconds: cfg?.antiSnipingSeconds ?? fallback.antiSnipingSeconds,
      allowEarlyConclusion: cfg?.allowEarlyConclusion ?? fallback.allowEarlyConclusion,
      acceleratedFactor: cfg?.acceleratedFactor ?? fallback.acceleratedFactor,
      aiDelayScale: cfg?.aiDelayScale ?? fallback.aiDelayScale
    };
  }
  scheduleAiTimersForLot(room, lot, baseTimeMs) {
    let offsetIdx = 0;
    for (const f of room.franchises) {
      if (f.controllerType !== "ai") continue;
      if (lot.highestFranchiseId === f.id || lot.passedFranchiseIds.includes(f.id)) {
        room.aiNextThinkAtByFranchise.delete(f.id);
        continue;
      }
      const existing = room.aiNextThinkAtByFranchise.get(f.id);
      if (existing && existing.at > baseTimeMs) continue;
      const delayMs = pacingStore.sampleAiThinkingDelayMs(room.pacingPreset, room.aiDifficulty);
      const staggerMs = offsetIdx * 900;
      room.aiNextThinkAtByFranchise.set(f.id, {
        at: baseTimeMs + delayMs + staggerMs,
        delayMs: delayMs + staggerMs
      });
      offsetIdx += 1;
    }
  }
  syncActiveDeadline(room) {
    const candidates = [];
    if (room.lotTargetDeadlineAt !== null) candidates.push(room.lotTargetDeadlineAt);
    if (room.responseDeadlineAt !== null) candidates.push(room.responseDeadlineAt);
    room.lotDeadlineAt = candidates.length > 0 ? Math.min(...candidates) : null;
  }
  activateCurrentLot(room) {
    const lot = room.lots[room.currentLotIndex];
    if (!lot) {
      this.completeAuction(room);
      return;
    }
    const now = Date.now();
    const pacing = this.getEffectivePacing(room);
    const scale = lot.isAccelerated ? pacing.acceleratedFactor : 1;
    const targetLotMs = Math.max(25e3, Math.round(pacing.targetLotSeconds * scale * 1e3));
    const introMs = Math.max(2e3, Math.round(pacing.stageDurations.introductionSeconds * scale * 1e3));
    lot.status = "active";
    room.phase = "introducing";
    room.timelineStage = "introduction";
    room.lotStartedAt = now;
    room.lotTargetDeadlineAt = now + targetLotMs;
    room.stageDeadlineAt = now + introMs;
    room.responseDeadlineAt = null;
    room.phaseIntroduceUntil = now + introMs;
    room.auctioneerCall = "The player is now available for bidding.";
    room.finalCallStrike = 0;
    room.lotBidCount = 0;
    room.lotAiWithdrawals = 0;
    room.lastBidAtMs = null;
    room.pausedRemaining = null;
    room.aiNextThinkAtByFranchise.clear();
    room.lastAiActionAt = now;
    this.syncActiveDeadline(room);
    pacingStore.recordStageEvent({
      auctionId: room.id,
      lotId: lot.id,
      stage: "introduction",
      auctioneerCall: room.auctioneerCall
    });
    this.addEvent(
      room,
      "LOT_INTRODUCED",
      `Lot #${lot.lotOrder}: ${lot.player.fullName} (${lot.player.primaryRole} \xB7 OVR ${lot.player.ratings.overallRating}) \u2014 ${room.auctioneerCall} Base ${formatAuctionMoney(lot.basePrice, room.rules.currency)}.`
    );
  }
  pauseAuction(roomId, actorUserId, isAdmin = false) {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error("ROOM_NOT_FOUND");
    if (!isAdmin && room.hostUserId !== actorUserId && room.mode === "multiplayer") {
      throw new Error("HOST_ONLY");
    }
    if (room.status !== "in_progress") throw new Error("NOT_ACTIVE");
    const now = Date.now();
    room.pausedRemaining = {
      lotTargetMs: room.lotTargetDeadlineAt !== null ? Math.max(1e3, room.lotTargetDeadlineAt - now) : null,
      stageMs: room.stageDeadlineAt !== null ? Math.max(500, room.stageDeadlineAt - now) : null,
      responseMs: room.responseDeadlineAt !== null ? Math.max(1e3, room.responseDeadlineAt - now) : null
    };
    room.status = "paused";
    room.savedAt = (/* @__PURE__ */ new Date()).toISOString();
    this.addEvent(room, "AUCTION_PAUSED", "Auction paused and state saved.");
    this.notifyRoomUpdated(room.id);
    return this.toRoomState(room, actorUserId ?? null);
  }
  resumeAuction(roomId, actorUserId, isAdmin = false) {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error("ROOM_NOT_FOUND");
    if (!isAdmin && room.hostUserId !== actorUserId && room.mode === "multiplayer") {
      throw new Error("HOST_ONLY");
    }
    if (room.status !== "paused") throw new Error("NOT_PAUSED");
    room.status = "in_progress";
    const now = Date.now();
    if (room.pausedRemaining) {
      room.lotTargetDeadlineAt = room.pausedRemaining.lotTargetMs !== null ? now + room.pausedRemaining.lotTargetMs : room.lotTargetDeadlineAt;
      room.stageDeadlineAt = room.pausedRemaining.stageMs !== null ? now + room.pausedRemaining.stageMs : room.stageDeadlineAt;
      room.responseDeadlineAt = room.pausedRemaining.responseMs !== null ? now + room.pausedRemaining.responseMs : null;
      room.pausedRemaining = null;
    } else {
      const pacing = this.getEffectivePacing(room);
      room.responseDeadlineAt = now + pacing.bidResponseSeconds * 1e3;
    }
    this.syncActiveDeadline(room);
    const lot = room.lots[room.currentLotIndex];
    if (lot && (room.timelineStage === "opening_bidding" || room.timelineStage === "competitive_bidding" || room.timelineStage === "final_call")) {
      this.scheduleAiTimersForLot(room, lot, now);
    }
    this.addEvent(room, "AUCTION_RESUMED", "Auction resumed.");
    this.notifyRoomUpdated(room.id);
    return this.toRoomState(room, actorUserId ?? null);
  }
  forceCompleteAuctionByAdmin(roomId) {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error("ROOM_NOT_FOUND");
    this.completeAuction(room);
    this.notifyRoomUpdated(room.id);
    return this.toRoomState(room, null);
  }
  saveSoloState(roomId, userId) {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error("ROOM_NOT_FOUND");
    room.savedAt = (/* @__PURE__ */ new Date()).toISOString();
    return this.toRoomState(room, userId);
  }
  // ---- Core Reusable Bid / Pass / Auto-Bid / Shortlist Actions ----
  placeHumanBid(roomId, userId, requestedAmount) {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error("ROOM_NOT_FOUND");
    if (room.status !== "in_progress") throw new Error("AUCTION_NOT_ACTIVE");
    const now = Date.now();
    const lastBidAt = this.userBidRateLimit.get(userId) ?? 0;
    if (now - lastBidAt < 250) {
      throw new Error("BID_RATE_LIMITED");
    }
    this.userBidRateLimit.set(userId, now);
    const franchise = room.franchises.find((f) => f.ownerUserId === userId);
    if (!franchise) throw new Error("UNAUTHORIZED_BIDDER");
    const lot = room.lots[room.currentLotIndex];
    if (!lot) throw new Error("NO_ACTIVE_LOT");
    const nextMin = getNextValidBidAmount(lot, room.rules.bidIncrementTiers);
    const amount = requestedAmount !== void 0 ? Math.round(requestedAmount) : nextMin;
    const result = this.executeValidatedBid(
      room,
      franchise,
      lot,
      amount,
      franchise.controllerType,
      userId,
      false
    );
    if (!result.ok) {
      throw new Error(result.reason);
    }
    this.processAutoBidsAfterBid(room, lot);
    this.notifyRoomUpdated(room.id);
    return this.toRoomState(room, userId);
  }
  checkEarlyConclusion(room, lot) {
    const pacing = this.getEffectivePacing(room);
    if (!pacing.allowEarlyConclusion) return false;
    const nextBid = getNextValidBidAmount(lot, room.rules.bidIncrementTiers);
    const anyOtherEligibleBidder = room.franchises.some((f) => {
      if (f.id === lot.highestFranchiseId) return false;
      if (lot.passedFranchiseIds.includes(f.id)) return false;
      const elig = computeMaxAllowedBid(f, lot.player, room.rules);
      return !elig.blockedReason && elig.maxBid >= nextBid;
    });
    if (!anyOtherEligibleBidder) {
      this.settleCurrentLot(room);
      return true;
    }
    return false;
  }
  passCurrentLot(roomId, userId) {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error("ROOM_NOT_FOUND");
    if (room.status !== "in_progress") throw new Error("AUCTION_NOT_ACTIVE");
    const franchise = room.franchises.find((f) => f.ownerUserId === userId);
    if (!franchise) throw new Error("UNAUTHORIZED_BIDDER");
    const lot = room.lots[room.currentLotIndex];
    if (!lot) throw new Error("NO_ACTIVE_LOT");
    if (lot.highestFranchiseId === franchise.id) {
      throw new Error("CANNOT_PASS_WHILE_HIGHEST");
    }
    if (!lot.passedFranchiseIds.includes(franchise.id)) {
      lot.passedFranchiseIds.push(franchise.id);
    }
    room.autoBidsByFranchise.delete(`${lot.id}:${franchise.id}`);
    this.checkEarlyConclusion(room, lot);
    this.notifyRoomUpdated(room.id);
    return this.toRoomState(room, userId);
  }
  configureAutoBid(roomId, userId, lotId, maxAmount) {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error("ROOM_NOT_FOUND");
    const franchise = room.franchises.find((f) => f.ownerUserId === userId);
    if (!franchise) throw new Error("UNAUTHORIZED_BIDDER");
    const key = `${lotId}:${franchise.id}`;
    if (maxAmount === null || maxAmount <= 0) {
      room.autoBidsByFranchise.delete(key);
    } else {
      room.autoBidsByFranchise.set(key, {
        lotId,
        franchiseId: franchise.id,
        userId,
        maxAmount: Math.round(maxAmount),
        isActive: true
      });
      const lot = room.lots[room.currentLotIndex];
      if (room.status === "in_progress" && lot && lot.id === lotId) {
        this.processAutoBidsAfterBid(room, lot);
      }
    }
    this.notifyRoomUpdated(room.id);
    return this.toRoomState(room, userId);
  }
  toggleShortlist(roomId, userId, playerId) {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error("ROOM_NOT_FOUND");
    let set = room.shortlistsByUser.get(userId);
    if (!set) {
      set = /* @__PURE__ */ new Set();
      room.shortlistsByUser.set(userId, set);
    }
    if (set.has(playerId)) set.delete(playerId);
    else set.add(playerId);
    return this.toRoomState(room, userId);
  }
  executeValidatedBid(room, franchise, lot, amount, controllerType, userId, isAutoBid) {
    const now = Date.now();
    const check = evaluateBidValidation({
      franchise,
      lot,
      bidAmount: amount,
      rules: room.rules,
      nowMs: now,
      deadlineMs: room.lotDeadlineAt
    });
    if (!check.ok) return check;
    const pacing = this.getEffectivePacing(room);
    const scale = lot.isAccelerated ? pacing.acceleratedFactor : 1;
    lot.currentBid = amount;
    lot.highestFranchiseId = franchise.id;
    lot.highestBidderName = franchise.franchiseName;
    lot.status = "active";
    room.phase = "bidding";
    room.phaseIntroduceUntil = null;
    room.finalCallStrike = 0;
    room.lotBidCount += 1;
    room.lastBidAtMs = now;
    if (room.lotBidCount === 1) {
      room.timelineStage = "opening_bidding";
      room.auctioneerCall = "Opening bid received.";
      const openingMs = Math.max(4e3, Math.round(pacing.stageDurations.openingBiddingSeconds * scale * 1e3));
      room.stageDeadlineAt = now + openingMs;
    } else {
      room.timelineStage = "competitive_bidding";
      room.auctioneerCall = "We have a new highest bidder.";
      const compMs = Math.max(8e3, Math.round(pacing.stageDurations.competitiveBiddingSeconds * scale * 1e3));
      if (!room.stageDeadlineAt || room.stageDeadlineAt - now < 15e3) {
        room.stageDeadlineAt = now + compMs;
      }
    }
    const responseMs = Math.max(
      6e3,
      Math.round(pacing.bidResponseSeconds * (lot.isAccelerated ? Math.max(0.65, scale) : 1) * 1e3)
    );
    room.responseDeadlineAt = now + responseMs;
    const antiSnipeMs = Math.max(3e3, pacing.antiSnipingSeconds * 1e3);
    if (room.lotTargetDeadlineAt !== null && room.lotTargetDeadlineAt - now < antiSnipeMs) {
      room.lotTargetDeadlineAt = now + antiSnipeMs;
    }
    this.syncActiveDeadline(room);
    room.aiNextThinkAtByFranchise.delete(franchise.id);
    for (const f of room.franchises) {
      if (f.controllerType === "ai" && f.id !== franchise.id && !lot.passedFranchiseIds.includes(f.id)) {
        const delayMs = pacingStore.sampleAiThinkingDelayMs(room.pacingPreset, room.aiDifficulty);
        room.aiNextThinkAtByFranchise.set(f.id, { at: now + delayMs, delayMs });
      }
    }
    room.bids.unshift({
      id: crypto6.randomUUID(),
      lotId: lot.id,
      playerId: lot.playerId,
      playerName: lot.player.displayName,
      franchiseId: franchise.id,
      franchiseName: franchise.franchiseName,
      controllerType,
      amount,
      isAutoBid,
      createdAt: new Date(now).toISOString()
    });
    if (room.bids.length > 200) room.bids.length = 200;
    this.addEvent(
      room,
      "BID_PLACED",
      `${franchise.franchiseName} bid ${formatAuctionMoney(amount, room.rules.currency)} for ${lot.player.displayName}${isAutoBid ? " (Auto-Bid)" : ""}.`
    );
    return { ok: true };
  }
  processAutoBidsAfterBid(room, lot) {
    for (let step = 0; step < 12; step++) {
      let placed = false;
      for (const cfg of room.autoBidsByFranchise.values()) {
        if (!cfg.isActive || cfg.lotId !== lot.id) continue;
        if (lot.highestFranchiseId === cfg.franchiseId) continue;
        const franchise = room.franchises.find((f) => f.id === cfg.franchiseId);
        if (!franchise) continue;
        const nextBid = getNextValidBidAmount(lot, room.rules.bidIncrementTiers);
        if (nextBid > cfg.maxAmount) {
          cfg.isActive = false;
          continue;
        }
        const res = this.executeValidatedBid(
          room,
          franchise,
          lot,
          nextBid,
          franchise.controllerType,
          cfg.userId,
          true
        );
        if (res.ok) {
          placed = true;
          break;
        } else {
          cfg.isActive = false;
        }
      }
      if (!placed) break;
    }
  }
  // ---- Authoritative Server Tick Loop & Realistic 5-Stage Pacing + AI Timing ----
  tickActiveRooms() {
    const now = Date.now();
    for (const room of this.rooms.values()) {
      if (room.status !== "in_progress") continue;
      const lot = room.lots[room.currentLotIndex];
      if (!lot) {
        this.completeAuction(room);
        this.notifyRoomUpdated(room.id);
        continue;
      }
      let changed = false;
      const pacing = this.getEffectivePacing(room);
      const scale = lot.isAccelerated ? pacing.acceleratedFactor : 1;
      if (room.stageDeadlineAt && now >= room.stageDeadlineAt) {
        if (room.timelineStage === "introduction") {
          room.timelineStage = "owner_evaluation";
          room.phase = "bidding";
          room.phaseIntroduceUntil = null;
          const evalMs = Math.max(3e3, Math.round(pacing.stageDurations.ownerEvaluationSeconds * scale * 1e3));
          room.stageDeadlineAt = now + evalMs;
          room.auctioneerCall = "Owners are evaluating player value and squad balance.";
          pacingStore.recordStageEvent({
            auctionId: room.id,
            lotId: lot.id,
            stage: "owner_evaluation",
            auctioneerCall: room.auctioneerCall
          });
          changed = true;
        } else if (room.timelineStage === "owner_evaluation") {
          room.timelineStage = "opening_bidding";
          const openMs = Math.max(4e3, Math.round(pacing.stageDurations.openingBiddingSeconds * scale * 1e3));
          const respMs = Math.max(6e3, Math.round(pacing.bidResponseSeconds * (lot.isAccelerated ? Math.max(0.65, scale) : 1) * 1e3));
          room.stageDeadlineAt = now + openMs;
          if (!room.responseDeadlineAt) {
            room.responseDeadlineAt = now + respMs;
          }
          room.auctioneerCall = "Opening bidding is open. Any opening offers?";
          this.scheduleAiTimersForLot(room, lot, now);
          pacingStore.recordStageEvent({
            auctionId: room.id,
            lotId: lot.id,
            stage: "opening_bidding",
            auctioneerCall: room.auctioneerCall
          });
          changed = true;
        } else if (room.timelineStage === "opening_bidding") {
          room.timelineStage = "competitive_bidding";
          const compMs = Math.max(8e3, Math.round(pacing.stageDurations.competitiveBiddingSeconds * scale * 1e3));
          room.stageDeadlineAt = now + compMs;
          room.auctioneerCall = lot.highestBidderName ? "Any further offers?" : "Opening valuation open \u2014 any franchise ready to start the bidding?";
          this.scheduleAiTimersForLot(room, lot, now);
          pacingStore.recordStageEvent({
            auctionId: room.id,
            lotId: lot.id,
            stage: "competitive_bidding",
            auctioneerCall: room.auctioneerCall
          });
          changed = true;
        } else if (room.timelineStage === "competitive_bidding") {
          const finalStageMs = Math.max(4e3, Math.round(pacing.finalCallResponseSeconds * 1e3));
          if (!room.responseDeadlineAt || room.responseDeadlineAt - now > finalStageMs) {
            room.responseDeadlineAt = now + finalStageMs;
          }
        }
      }
      this.syncActiveDeadline(room);
      if (room.lotDeadlineAt !== null) {
        const remainingMs = room.lotDeadlineAt - now;
        const finalCallWindowMs = Math.max(3e3, Math.round(pacing.finalCallResponseSeconds * (lot.isAccelerated ? 0.75 : 1) * 1e3));
        if (remainingMs <= 0) {
          this.settleCurrentLot(room);
          this.notifyRoomUpdated(room.id);
          continue;
        }
        if (remainingMs <= finalCallWindowMs) {
          if (lot.status !== "final_call") {
            lot.status = "final_call";
            room.phase = "final_call";
            room.timelineStage = "final_call";
            room.finalCallStrike = 1;
            room.auctioneerCall = "Going once.";
            this.addEvent(
              room,
              "FINAL_CALL",
              lot.highestBidderName ? `Going once: ${lot.player.displayName} at ${formatAuctionMoney(lot.currentBid, room.rules.currency)} (${lot.highestBidderName}).` : `Going once: ${lot.player.displayName} \u2014 awaiting opening offer.`
            );
            pacingStore.recordStageEvent({
              auctionId: room.id,
              lotId: lot.id,
              stage: "final_call",
              auctioneerCall: room.auctioneerCall
            });
            changed = true;
          } else if (room.finalCallStrike === 1 && remainingMs <= finalCallWindowMs * 0.66) {
            room.finalCallStrike = 2;
            room.auctioneerCall = "Going twice.";
            this.addEvent(
              room,
              "FINAL_CALL",
              lot.highestBidderName ? `Going twice: ${lot.player.displayName} to ${lot.highestBidderName}.` : `Going twice: ${lot.player.displayName}.`
            );
            changed = true;
          } else if (room.finalCallStrike === 2 && remainingMs <= finalCallWindowMs * 0.3) {
            room.finalCallStrike = 3;
            room.auctioneerCall = "Final call.";
            this.addEvent(
              room,
              "FINAL_CALL",
              lot.highestBidderName ? `Final call for ${lot.player.displayName} at ${formatAuctionMoney(lot.currentBid, room.rules.currency)}.` : `Final call for ${lot.player.displayName} \u2014 last chance to open bidding.`
            );
            changed = true;
          }
        }
      }
      if (room.timelineStage === "opening_bidding" || room.timelineStage === "competitive_bidding" || room.timelineStage === "final_call") {
        if (this.runAiTurnForLot(room, lot, now)) {
          this.processAutoBidsAfterBid(room, lot);
          this.checkEarlyConclusion(room, lot);
          changed = true;
        }
      }
      if (changed) {
        this.notifyRoomUpdated(room.id);
      }
    }
  }
  getOrCreateAiProfile(room, franchise, seatIndex) {
    let profile = room.aiProfilesByFranchise.get(franchise.id);
    if (!profile) {
      profile = aiPersonalityService.createFranchiseProfile({
        franchiseId: franchise.id,
        franchiseName: franchise.franchiseName,
        seatIndex,
        difficulty: room.aiDifficulty,
        explicitPersonaId: franchise.aiPersonaId ?? void 0
      });
      room.aiProfilesByFranchise.set(franchise.id, profile);
      franchise.aiPersonaId = profile.personaId;
      franchise.aiPersonaName = profile.personaName;
      franchise.aiArchetypeLabel = profile.archetype;
    }
    return profile;
  }
  runAiTurnForLot(room, lot, now = Date.now()) {
    if (lot.status === "sold" || lot.status === "unsold") return false;
    const remainingMs = room.lotDeadlineAt !== null ? room.lotDeadlineAt - now : null;
    const observeWaitChance = pacingStore.getObserveWaitChance(room.pacingPreset, room.aiDifficulty);
    this.scheduleAiTimersForLot(room, lot, now);
    const dueBidders = [];
    let changedByWithdraw = false;
    for (let idx = 0; idx < room.franchises.length; idx++) {
      const f = room.franchises[idx];
      if (f.controllerType !== "ai") continue;
      if (lot.highestFranchiseId === f.id || lot.passedFranchiseIds.includes(f.id)) {
        room.aiNextThinkAtByFranchise.delete(f.id);
        continue;
      }
      const scheduled = room.aiNextThinkAtByFranchise.get(f.id);
      if (!scheduled || now < scheduled.at) {
        continue;
      }
      const waitKey = `${lot.id}:${f.id}`;
      const hasWaitedOnce = room.aiWaitedLots.has(waitKey);
      const profile = this.getOrCreateAiProfile(room, f, idx);
      const decision = aiBiddingDecisionService.evaluateLotForFranchise({
        franchise: f,
        profile,
        lot,
        lots: room.lots,
        currentLotIndex: room.currentLotIndex,
        currentRound: room.currentRound,
        rules: room.rules,
        allFranchises: room.franchises,
        remainingMs,
        timelineStage: room.timelineStage,
        observeWaitChance,
        hasWaitedOnce
      });
      const responseElapsedMs = room.lastBidAtMs ? now - room.lastBidAtMs : null;
      pacingStore.recordDecisionTiming({
        auctionId: room.id,
        lotId: lot.id,
        franchiseId: f.id,
        difficulty: profile.difficulty,
        pacingPreset: room.pacingPreset,
        timelineStage: room.timelineStage ?? "competitive_bidding",
        decisionAction: decision.action,
        thinkingDelayMs: scheduled.delayMs,
        responseElapsedMs
      });
      if (decision.action === "WAIT") {
        room.aiWaitedLots.add(waitKey);
        const nextDelay = pacingStore.sampleAiThinkingDelayMs(room.pacingPreset, room.aiDifficulty);
        room.aiNextThinkAtByFranchise.set(f.id, { at: now + nextDelay, delayMs: nextDelay });
        continue;
      }
      if (decision.shouldBid && decision.bidAmount !== null) {
        dueBidders.push({ franchise: f, profile, decision, delayMs: scheduled.delayMs });
      } else {
        room.aiNextThinkAtByFranchise.delete(f.id);
        if (!lot.passedFranchiseIds.includes(f.id)) {
          lot.passedFranchiseIds.push(f.id);
        }
        if (decision.action === "WITHDRAW") {
          room.lotAiWithdrawals += 1;
          const withdrawKey = `${lot.id}:${f.id}`;
          if (!room.emittedAiWithdrawLots.has(withdrawKey)) {
            room.emittedAiWithdrawLots.add(withdrawKey);
            if (decision.publicExplanation) {
              this.addEvent(room, "BID_PLACED", decision.publicExplanation);
            }
            aiPerformanceService.recordDecision({
              auctionId: room.id,
              roomCode: room.roomCode,
              lotId: lot.id,
              playerId: lot.playerId,
              playerName: lot.player.displayName,
              playerRole: lot.player.primaryRole,
              franchiseId: f.id,
              franchiseName: f.franchiseName,
              personaId: profile.personaId,
              personaName: profile.personaName,
              difficulty: profile.difficulty,
              auctionPhase: decision.auctionPhase,
              action: decision.action,
              bidAmount: null,
              estimatedValuation: decision.valuation.finalMaxValuation,
              maxAllowedBid: decision.valuation.maxAllowedBid,
              needScore: decision.squadAnalysis.roleNeedScore,
              reasonCode: decision.reasonCode,
              explanation: decision.adminExplanation
            });
            changedByWithdraw = true;
          }
        }
      }
    }
    if (dueBidders.length === 0) {
      if (changedByWithdraw) {
        this.checkEarlyConclusion(room, lot);
      }
      return changedByWithdraw;
    }
    dueBidders.sort((a, b) => {
      const scoreA = a.decision.urgencyScore * 1e5 + a.decision.valuation.finalMaxValuation;
      const scoreB = b.decision.urgencyScore * 1e5 + b.decision.valuation.finalMaxValuation;
      return scoreB - scoreA;
    });
    const chosen = dueBidders[0];
    const bidAmount = chosen.decision.bidAmount;
    const firstTimePursuing = !chosen.profile.pursuedPlayerIds.includes(lot.playerId);
    const res = this.executeValidatedBid(
      room,
      chosen.franchise,
      lot,
      bidAmount,
      "ai",
      null,
      false
    );
    if (!res.ok) return changedByWithdraw;
    if (firstTimePursuing) {
      chosen.profile.pursuedPlayerIds.push(lot.playerId);
      if (chosen.decision.publicExplanation) {
        this.addEvent(room, "LOT_INTRODUCED", chosen.decision.publicExplanation);
      }
    }
    chosen.profile.bidsPlacedCount += 1;
    aiPerformanceService.recordDecision({
      auctionId: room.id,
      roomCode: room.roomCode,
      lotId: lot.id,
      playerId: lot.playerId,
      playerName: lot.player.displayName,
      playerRole: lot.player.primaryRole,
      franchiseId: chosen.franchise.id,
      franchiseName: chosen.franchise.franchiseName,
      personaId: chosen.profile.personaId,
      personaName: chosen.profile.personaName,
      difficulty: chosen.profile.difficulty,
      auctionPhase: chosen.decision.auctionPhase,
      action: chosen.decision.action,
      bidAmount,
      estimatedValuation: chosen.decision.valuation.finalMaxValuation,
      maxAllowedBid: chosen.decision.valuation.maxAllowedBid,
      needScore: chosen.decision.squadAnalysis.roleNeedScore,
      reasonCode: chosen.decision.reasonCode,
      explanation: chosen.decision.adminExplanation
    });
    return true;
  }
  settleCurrentLot(room) {
    const lot = room.lots[room.currentLotIndex];
    if (!lot) return;
    if (lot.highestFranchiseId && lot.currentBid > 0) {
      const winner = room.franchises.find((f) => f.id === lot.highestFranchiseId);
      if (winner) {
        if (winner.remainingPurse < lot.currentBid || winner.acquiredPlayerIds.includes(lot.playerId)) {
          lot.status = "unsold";
          room.auctioneerCall = "The player remains unsold.";
        } else {
          winner.remainingPurse -= lot.currentBid;
          winner.totalSpent += lot.currentBid;
          winner.squadCount += 1;
          if (lot.player.market.overseasClassification === "Overseas") {
            winner.overseasCount += 1;
          }
          winner.roleCounts[lot.player.primaryRole] = (winner.roleCounts[lot.player.primaryRole] ?? 0) + 1;
          winner.acquiredPlayerIds.push(lot.playerId);
          winner.recentPurchases.unshift({
            playerId: lot.playerId,
            playerName: lot.player.displayName,
            role: lot.player.primaryRole,
            price: lot.currentBid
          });
          lot.status = "sold";
          lot.soldPrice = lot.currentBid;
          lot.soldToFranchiseId = winner.id;
          room.auctioneerCall = "SOLD!";
          this.addEvent(
            room,
            "PLAYER_SOLD",
            `SOLD! ${lot.player.fullName} joins ${winner.franchiseName} for ${formatAuctionMoney(lot.currentBid, room.rules.currency)}.`
          );
          for (const profile of room.aiProfilesByFranchise.values()) {
            if (profile.franchiseId === winner.id) {
              profile.lotsWonCount += 1;
            } else if (profile.pursuedPlayerIds.includes(lot.playerId)) {
              profile.failedPursuitCount += 1;
              if (!profile.outbidPlayerIds.includes(lot.playerId)) {
                profile.outbidPlayerIds.push(lot.playerId);
              }
            }
          }
        }
      }
    } else {
      lot.status = "unsold";
      room.auctioneerCall = "The player remains unsold.";
      this.addEvent(room, "PLAYER_UNSOLD", `UNSOLD: The player remains unsold (${lot.player.fullName}).`);
    }
    const pacing = this.getEffectivePacing(room);
    pacingStore.recordLotTiming({
      auctionId: room.id,
      roomCode: room.roomCode,
      lotId: lot.id,
      playerId: lot.playerId,
      playerName: lot.player.displayName,
      pacingPreset: room.pacingPreset,
      targetLotSeconds: pacing.targetLotSeconds,
      actualDurationMs: room.lotStartedAt ? Math.max(500, Date.now() - room.lotStartedAt) : 1e3,
      bidCount: room.lotBidCount,
      aiWithdrawalsCount: room.lotAiWithdrawals,
      outcome: lot.status === "sold" ? "sold" : "unsold",
      basePrice: lot.basePrice,
      finalPrice: lot.soldPrice ?? 0
    });
    for (const key of Array.from(room.autoBidsByFranchise.keys())) {
      if (key.startsWith(`${lot.id}:`)) {
        room.autoBidsByFranchise.delete(key);
      }
    }
    const nextIdx = room.currentLotIndex + 1;
    if (nextIdx < room.lots.length) {
      room.currentLotIndex = nextIdx;
      this.activateCurrentLot(room);
      return;
    }
    if (room.rules.allowUnsoldReentry && room.currentRound === 1) {
      const unsoldLots = room.lots.filter((l) => l.status === "unsold");
      const someoneNeedsPlayers = room.franchises.some((f) => f.squadCount < room.rules.maxSquadSize);
      if (unsoldLots.length > 0 && someoneNeedsPlayers) {
        room.currentRound = 2;
        this.addEvent(
          room,
          "ACCELERATED_ROUND",
          `Accelerated Round begins for ${unsoldLots.length} unsold player(s).`
        );
        const startOfAccel = room.lots.length;
        for (const u of unsoldLots) {
          room.lots.push({
            id: crypto6.randomUUID(),
            playerId: u.playerId,
            lotOrder: room.lots.length + 1,
            roundNumber: 2,
            isAccelerated: true,
            basePrice: Math.max(1e5, Math.round(u.basePrice * 0.8)),
            currentBid: 0,
            highestFranchiseId: null,
            highestBidderName: null,
            status: "queued",
            soldPrice: null,
            soldToFranchiseId: null,
            passedFranchiseIds: [],
            player: u.player
          });
        }
        room.currentLotIndex = startOfAccel;
        this.activateCurrentLot(room);
        return;
      }
    }
    this.completeAuction(room);
  }
  completeAuction(room) {
    room.status = "completed";
    room.phase = "completed";
    room.lotDeadlineAt = null;
    room.lotTargetDeadlineAt = null;
    room.stageDeadlineAt = null;
    room.responseDeadlineAt = null;
    room.timelineStage = null;
    room.auctioneerCall = "Auction concluded.";
    room.phaseIntroduceUntil = null;
    room.completedAt = (/* @__PURE__ */ new Date()).toISOString();
    this.addEvent(room, "AUCTION_COMPLETED", `Auction ${room.roomCode} concluded.`);
    if (room.startedAt) {
      const dur = Math.max(1e3, Date.now() - new Date(room.startedAt).getTime());
      pacingStore.recordCompletedAuctionDuration(room.id, dur);
    }
    aiPerformanceService.recordCompletedAuction({
      auctionId: room.id,
      roomCode: room.roomCode,
      franchises: room.franchises,
      profilesByFranchise: room.aiProfilesByFranchise,
      rules: room.rules
    });
    if (room.challengeId && room.challengeAttemptId) {
      this.evaluateChallengeAttempt(room);
    }
    if (room.mode === "multiplayer" && room.competitionMode === "online_ranked") {
      const humanFranchises = room.franchises.filter(
        (f) => f.controllerType === "human_multiplayer" && Boolean(f.ownerUserId)
      );
      if (humanFranchises.length >= 2) {
        const sorted = [...humanFranchises].sort(
          (a, b) => b.squadCount - a.squadCount || b.remainingPurse - a.remainingPurse
        );
        competitiveRankStore.recordCompetitiveAuctionResult({
          outcomeId: room.id,
          competitionMode: room.competitionMode,
          placements: sorted.map((f, idx) => ({
            userId: f.ownerUserId,
            rankPosition: idx + 1,
            totalHumans: sorted.length
          }))
        });
      }
    }
    const finalState = this.toRoomState(room, null);
    for (const listener of this.completionListeners) {
      try {
        listener(finalState);
      } catch {
      }
    }
  }
  // ---- Challenges ----
  seedInitialChallenges() {
    const presets = [
      {
        id: "chal-01",
        code: "CHAL-01",
        name: "Challenge 01 \u2014 Classic Auction",
        description: "A standard franchise auction with balanced purse rules and all-round squad building.",
        coverTheme: "navy-gold",
        difficulty: "Normal",
        auctionFormat: "custom",
        leagueCode: "AUS",
        leagueName: "Southern Bash Championship",
        startingPurse: 45e5,
        currency: "AUD",
        minSquadSize: 2,
        maxSquadSize: 5,
        maxOverseas: 3,
        franchiseCount: 4,
        bidTimerSeconds: 14,
        aiDifficulty: "Normal",
        playerPoolRule: "all",
        tierRestrictions: [],
        minRoleRequirements: {},
        objectives: [
          { id: "obj-c1-1", label: "Sign at least 2 players to complete your core roster", type: "min_squad_size", targetValue: 2 },
          { id: "obj-c1-2", label: "Achieve an average squad OVR of 78 or higher", type: "min_avg_ovr", targetValue: 78 }
        ],
        rewardXp: 300,
        rewardReputation: 120,
        rewardTitle: "Classic Tactician",
        isActive: true,
        isReplayable: true,
        availableFrom: null,
        availableUntil: null
      },
      {
        id: "chal-02",
        code: "CHAL-02",
        name: "Challenge 02 \u2014 Quick Auction",
        description: "Rapid-fire 8-second bidding rounds with a streamlined star-heavy pool.",
        coverTheme: "royal-blue",
        difficulty: "Normal",
        auctionFormat: "mini",
        leagueCode: "ENG",
        leagueName: "Albion 100-Ball Series",
        startingPurse: 36e5,
        currency: "GBP",
        minSquadSize: 2,
        maxSquadSize: 4,
        maxOverseas: 3,
        franchiseCount: 4,
        bidTimerSeconds: 8,
        aiDifficulty: "Normal",
        playerPoolRule: "marquee_only",
        tierRestrictions: ["Elite", "Rare", "Uncommon"],
        minRoleRequirements: {},
        objectives: [
          { id: "obj-c2-1", label: "Sign at least 2 players under rapid timer pressure", type: "min_squad_size", targetValue: 2 },
          { id: "obj-c2-2", label: "Retain at least 400K remaining purse", type: "min_remaining_purse", targetValue: 4e5 }
        ],
        rewardXp: 350,
        rewardReputation: 140,
        rewardTitle: "Rapid Hammer Winner",
        isActive: true,
        isReplayable: true,
        availableFrom: null,
        availableUntil: null
      },
      {
        id: "chal-03",
        code: "CHAL-03",
        name: "Challenge 03 \u2014 Mega Auction",
        description: "Full-scale squad reconstruction across 6 rival franchises with deep strategic budgets.",
        coverTheme: "navy-gold",
        difficulty: "Hard",
        auctionFormat: "mega",
        leagueCode: "IND",
        leagueName: "Premier Heritage League",
        startingPurse: 65e5,
        currency: "USD",
        minSquadSize: 3,
        maxSquadSize: 6,
        maxOverseas: 4,
        franchiseCount: 6,
        bidTimerSeconds: 14,
        aiDifficulty: "Hard",
        playerPoolRule: "all",
        tierRestrictions: [],
        minRoleRequirements: {},
        objectives: [
          { id: "obj-c3-1", label: "Build a squad of at least 3 signed players", type: "min_squad_size", targetValue: 3 },
          { id: "obj-c3-2", label: "Include at least 1 Domestic player in your signings", type: "min_domestic_players", targetValue: 1 }
        ],
        rewardXp: 500,
        rewardReputation: 200,
        rewardTitle: "Mega Architect",
        isActive: true,
        isReplayable: true,
        availableFrom: null,
        availableUntil: null
      },
      {
        id: "chal-04",
        code: "CHAL-04",
        name: "Challenge 04 \u2014 Budget Master",
        description: "Assemble a competitive unit on a tight purse while finishing with strict cash reserves.",
        coverTheme: "emerald",
        difficulty: "Hard",
        auctionFormat: "mini",
        leagueCode: "WI",
        leagueName: "Caribbean Isles Trophy",
        startingPurse: 24e5,
        currency: "USD",
        minSquadSize: 2,
        maxSquadSize: 4,
        maxOverseas: 2,
        franchiseCount: 4,
        bidTimerSeconds: 14,
        aiDifficulty: "Hard",
        playerPoolRule: "all",
        tierRestrictions: [],
        minRoleRequirements: {},
        objectives: [
          { id: "obj-c4-1", label: "Complete minimum 2 signings without overspending", type: "min_squad_size", targetValue: 2 },
          { id: "obj-c4-2", label: "Spend at most 85% of your total purse", type: "max_spend_pct", targetValue: 85 }
        ],
        rewardXp: 450,
        rewardReputation: 180,
        rewardTitle: "Purse Disciplinarian",
        isActive: true,
        isReplayable: true,
        availableFrom: null,
        availableUntil: null
      },
      {
        id: "chal-05",
        code: "CHAL-05",
        name: "Challenge 05 \u2014 Role Specialist",
        description: "Prioritize match-winning bowlers by securing at least one Fast Bowler and one Spin Bowler.",
        coverTheme: "royal-blue",
        difficulty: "Hard",
        auctionFormat: "custom",
        leagueCode: "PAK",
        leagueName: "Crescent Super League",
        startingPurse: 45e5,
        currency: "USD",
        minSquadSize: 2,
        maxSquadSize: 5,
        maxOverseas: 3,
        franchiseCount: 4,
        bidTimerSeconds: 14,
        aiDifficulty: "Hard",
        playerPoolRule: "bowling_heavy",
        tierRestrictions: [],
        minRoleRequirements: { "Fast Bowler": 1, "Spin Bowler": 1 },
        objectives: [
          { id: "obj-c5-1", label: "Sign at least 1 Fast Bowler", type: "min_role_count", roleFilter: "Fast Bowler", targetValue: 1 },
          { id: "obj-c5-2", label: "Sign at least 1 Spin Bowler", type: "min_role_count", roleFilter: "Spin Bowler", targetValue: 1 }
        ],
        rewardXp: 480,
        rewardReputation: 190,
        rewardTitle: "Bowling Cartographer",
        isActive: true,
        isReplayable: true,
        availableFrom: null,
        availableUntil: null
      },
      {
        id: "chal-06",
        code: "CHAL-06",
        name: "Challenge 06 \u2014 Marquee Battle",
        description: "Go toe-to-toe with Expert AI rivals for Elite and Rare marquee icons without breaking the bank.",
        coverTheme: "crimson",
        difficulty: "Expert",
        auctionFormat: "mini",
        leagueCode: "ZAF",
        leagueName: "Cape Diamond Twenty",
        startingPurse: 52e5,
        currency: "USD",
        minSquadSize: 2,
        maxSquadSize: 4,
        maxOverseas: 3,
        franchiseCount: 4,
        bidTimerSeconds: 12,
        aiDifficulty: "Expert",
        playerPoolRule: "marquee_only",
        tierRestrictions: ["Elite", "Rare"],
        minRoleRequirements: {},
        objectives: [
          { id: "obj-c6-1", label: "Sign at least 1 Elite-tier player", type: "min_tier_count", tierFilter: "Elite", targetValue: 1 },
          { id: "obj-c6-2", label: "Secure an Elite or Rare star for <= 45% of starting purse", type: "elite_under_budget_pct", targetValue: 45 }
        ],
        rewardXp: 650,
        rewardReputation: 260,
        rewardTitle: "Marquee Conqueror",
        isActive: true,
        isReplayable: true,
        availableFrom: null,
        availableUntil: null
      },
      {
        id: "chal-07",
        code: "CHAL-07",
        name: "Challenge 07 \u2014 Underdog Rebuild",
        description: "Enter with a constrained underdog budget against aggressive rivals and build a high-OVR core.",
        coverTheme: "slate",
        difficulty: "Expert",
        auctionFormat: "custom",
        leagueCode: "AUS",
        leagueName: "Southern Bash Championship",
        startingPurse: 22e5,
        currency: "AUD",
        minSquadSize: 2,
        maxSquadSize: 4,
        maxOverseas: 2,
        franchiseCount: 5,
        bidTimerSeconds: 12,
        aiDifficulty: "Expert",
        playerPoolRule: "all",
        tierRestrictions: [],
        minRoleRequirements: {},
        objectives: [
          { id: "obj-c7-1", label: "Sign at least 2 players despite underdog purse", type: "min_squad_size", targetValue: 2 },
          { id: "obj-c7-2", label: "Maintain average squad OVR >= 76", type: "min_avg_ovr", targetValue: 76 }
        ],
        rewardXp: 700,
        rewardReputation: 300,
        rewardTitle: "Moneyball Pioneer",
        isActive: true,
        isReplayable: true,
        availableFrom: null,
        availableUntil: null
      },
      {
        id: "chal-08",
        code: "CHAL-08",
        name: "Challenge 08 \u2014 Custom Challenge",
        description: "Configurable showcase challenge preset managed by Arena Administrators.",
        coverTheme: "navy-gold",
        difficulty: "Normal",
        auctionFormat: "custom",
        leagueCode: "IND",
        leagueName: "Premier Heritage League",
        startingPurse: 4e6,
        currency: "USD",
        minSquadSize: 2,
        maxSquadSize: 5,
        maxOverseas: 3,
        franchiseCount: 4,
        bidTimerSeconds: 15,
        aiDifficulty: "Normal",
        playerPoolRule: "balanced",
        tierRestrictions: [],
        minRoleRequirements: {},
        objectives: [
          { id: "obj-c8-1", label: "Sign at least 2 players to your franchise", type: "min_squad_size", targetValue: 2 },
          { id: "obj-c8-2", label: "Retain at least 500K remaining purse", type: "min_remaining_purse", targetValue: 5e5 }
        ],
        rewardXp: 400,
        rewardReputation: 150,
        rewardTitle: "Showcase Strategist",
        isActive: true,
        isReplayable: true,
        availableFrom: null,
        availableUntil: null
      }
    ];
    for (const c of presets) {
      this.challenges.set(c.id, c);
    }
  }
  listChallenges(includeInactive = false) {
    return Array.from(this.challenges.values()).filter((c) => includeInactive || c.isActive);
  }
  listChallengeAttemptsForUser(userId) {
    return Array.from(this.challengeAttempts.values()).filter((a) => a.userId === userId).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  startChallengeAuction(challengeId, user) {
    const challenge = this.challenges.get(challengeId);
    if (!challenge || !challenge.isActive) {
      throw new Error("CHALLENGE_NOT_FOUND");
    }
    const now = Date.now();
    if (challenge.availableFrom && now < new Date(challenge.availableFrom).getTime()) {
      throw new Error("CHALLENGE_NOT_OPEN");
    }
    if (challenge.availableUntil && now > new Date(challenge.availableUntil).getTime()) {
      throw new Error("CHALLENGE_EXPIRED");
    }
    const existingCompleted = Array.from(this.challengeAttempts.values()).find(
      (a) => a.challengeId === challengeId && a.userId === user.id && (a.status === "completed" || a.status === "reward_claimed")
    );
    if (existingCompleted && !challenge.isReplayable) {
      throw new Error("CHALLENGE_NOT_REPLAYABLE");
    }
    const challengePacingPreset = challenge.bidTimerSeconds <= 10 ? "Quick" : challenge.bidTimerSeconds >= 20 ? "Standard" : "Quick";
    const challengeSpeed = pacingPresetToLegacySpeed(challengePacingPreset);
    const rules = buildAuctionRules({
      id: `rules-${challenge.id}`,
      name: challenge.name,
      leagueCode: challenge.leagueCode,
      seasonLabel: "Challenge Arena",
      auctionFormat: challenge.auctionFormat,
      speedPreset: challengeSpeed,
      pacingPreset: challengePacingPreset,
      customPurse: challenge.startingPurse,
      customMinSquad: challenge.minSquadSize,
      customMaxSquad: challenge.maxSquadSize,
      customMaxOverseas: challenge.maxOverseas,
      customFranchiseCount: challenge.franchiseCount,
      customBidTimerSeconds: Math.max(12, challenge.bidTimerSeconds),
      minRoleRequirements: challenge.minRoleRequirements
    });
    const players = this.loadPublishedPlayerPool(
      challenge.playerPoolRule,
      challenge.tierRestrictions
    );
    if (players.length === 0) throw new Error("NO_PUBLISHED_PLAYERS");
    const { franchises, aiProfiles } = this.buildFranchises({
      franchiseCount: rules.franchiseCount,
      rules,
      aiDifficulty: challenge.aiDifficulty,
      humanUser: user,
      mode: "challenge"
    });
    const attemptId = crypto6.randomUUID();
    const roomId = crypto6.randomUUID();
    const room = {
      id: roomId,
      roomCode: createRoomCode(),
      title: challenge.name,
      mode: "challenge",
      competitionMode: "online_casual",
      onlineLeagueSeasonId: null,
      visibility: "private",
      status: "lobby",
      phase: "lobby",
      rules,
      playerPoolMode: challenge.playerPoolRule,
      aiDifficulty: challenge.aiDifficulty,
      speedPreset: challengeSpeed,
      pacingPreset: challengePacingPreset,
      hostUserId: user.id,
      hostDisplayName: user.displayName,
      challengeId: challenge.id,
      maxHumanPlayers: 1,
      allowAiBackfill: true,
      franchises,
      participants: [
        {
          userId: user.id,
          displayName: user.displayName,
          franchiseId: franchises[0].id,
          state: "ready",
          isReady: true,
          isHost: true,
          lastSeenAt: (/* @__PURE__ */ new Date()).toISOString()
        }
      ],
      lots: this.buildLots(players, rules.currency),
      currentLotIndex: 0,
      currentRound: 1,
      lotDeadlineAt: null,
      lotStartedAt: null,
      lotTargetDeadlineAt: null,
      stageDeadlineAt: null,
      responseDeadlineAt: null,
      timelineStage: null,
      auctioneerCall: null,
      finalCallStrike: 0,
      aiNextThinkAtByFranchise: /* @__PURE__ */ new Map(),
      aiWaitedLots: /* @__PURE__ */ new Set(),
      lotBidCount: 0,
      lotAiWithdrawals: 0,
      lastBidAtMs: null,
      pausedRemaining: null,
      phaseIntroduceUntil: null,
      lastAiActionAt: 0,
      bids: [],
      events: [],
      shortlistsByUser: /* @__PURE__ */ new Map(),
      autoBidsByFranchise: /* @__PURE__ */ new Map(),
      aiProfilesByFranchise: aiProfiles,
      emittedAiWithdrawLots: /* @__PURE__ */ new Set(),
      savedAt: null,
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      startedAt: null,
      completedAt: null,
      challengeAttemptId: attemptId
    };
    const attempt = {
      id: attemptId,
      challengeId: challenge.id,
      userId: user.id,
      auctionId: room.id,
      status: "in_progress",
      objectiveResults: challenge.objectives.map((o) => ({
        objectiveId: o.id,
        label: o.label,
        passed: false,
        actualValue: 0,
        targetValue: o.targetValue
      })),
      rewardXpGranted: 0,
      rewardReputationGranted: 0,
      rewardClaimedAt: null,
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.rooms.set(room.id, room);
    this.challengeAttempts.set(attempt.id, attempt);
    this.addEvent(room, "ROOM_CREATED", `Challenge attempt started: ${challenge.name}.`);
    this.startAuction(room.id, user.id, true);
    return {
      room: this.toRoomState(room, user.id),
      attempt
    };
  }
  evaluateChallengeAttempt(room) {
    if (!room.challengeId || !room.challengeAttemptId) return null;
    const challenge = this.challenges.get(room.challengeId);
    const attempt = this.challengeAttempts.get(room.challengeAttemptId);
    if (!challenge || !attempt) return null;
    const humanFranchise = room.franchises.find((f) => f.ownerUserId === attempt.userId);
    if (!humanFranchise) return attempt;
    const purchasedPlayers = room.lots.filter((l) => l.status === "sold" && l.soldToFranchiseId === humanFranchise.id).map((l) => l.player);
    const evalRes = evaluateChallengeObjectives(challenge, humanFranchise, purchasedPlayers);
    attempt.objectiveResults = evalRes.results;
    if (attempt.status !== "reward_claimed") {
      attempt.status = evalRes.passedAll ? "completed" : "failed";
    }
    attempt.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    this.challengeAttempts.set(attempt.id, attempt);
    return attempt;
  }
  claimChallengeReward(attemptId, userId) {
    const attempt = this.challengeAttempts.get(attemptId);
    if (!attempt || attempt.userId !== userId) throw new Error("ATTEMPT_NOT_FOUND");
    const room = this.rooms.get(attempt.auctionId);
    if (!room || room.status !== "completed") {
      throw new Error("AUCTION_NOT_COMPLETED");
    }
    const verified = this.evaluateChallengeAttempt(room);
    if (!verified || verified.status === "failed") {
      throw new Error("OBJECTIVES_NOT_MET");
    }
    if (verified.status === "reward_claimed") {
      throw new Error("REWARD_ALREADY_CLAIMED");
    }
    const challenge = this.challenges.get(attempt.challengeId);
    verified.status = "reward_claimed";
    verified.rewardXpGranted = challenge.rewardXp;
    verified.rewardReputationGranted = challenge.rewardReputation;
    verified.rewardClaimedAt = (/* @__PURE__ */ new Date()).toISOString();
    verified.updatedAt = verified.rewardClaimedAt;
    return {
      attempt: verified,
      xp: challenge.rewardXp,
      reputation: challenge.rewardReputation
    };
  }
  // ---- Admin Controls ----
  listAllAuctionsForAdmin() {
    return Array.from(this.rooms.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((r) => this.toRoomSummary(r));
  }
  getAuctionMetricsForAdmin() {
    let active = 0;
    let lobby = 0;
    let completed = 0;
    for (const r of this.rooms.values()) {
      if (r.status === "in_progress" || r.status === "paused") active += 1;
      else if (r.status === "lobby") lobby += 1;
      else if (r.status === "completed") completed += 1;
    }
    return {
      activeAuctions: active,
      upcomingAuctions: lobby,
      completedAuctions: completed,
      totalChallenges: this.challenges.size
    };
  }
  getDetailedUserAuctionRooms(userId) {
    return Array.from(this.rooms.values()).filter((r) => r.participants.some((p) => p.userId === userId && p.state !== "left") || r.hostUserId === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((r) => this.toRoomState(r, userId));
  }
  getGlobalAnalyticsData() {
    const rooms = Array.from(this.rooms.values());
    const completedRooms = rooms.filter((r) => r.status === "completed").length;
    const activeRooms = rooms.filter((r) => r.status === "in_progress" || r.status === "paused").length;
    let totalBidsPlaced = 0;
    let aiBidsPlaced = 0;
    let humanBidsPlaced = 0;
    let totalLotsSold = 0;
    let totalLotsUnsold = 0;
    let soldPriceSum = 0;
    const contestedMap = /* @__PURE__ */ new Map();
    for (const room of rooms) {
      for (const bid of room.bids) {
        totalBidsPlaced += 1;
        if (bid.controllerType === "ai") aiBidsPlaced += 1;
        else humanBidsPlaced += 1;
        const lot = room.lots.find((l) => l.playerId === bid.playerId);
        const existing = contestedMap.get(bid.playerId) ?? {
          playerId: bid.playerId,
          playerName: bid.playerName,
          role: lot?.player.primaryRole ?? "Batter",
          bidCount: 0,
          highestPrice: 0
        };
        existing.bidCount += 1;
        if (bid.amount > existing.highestPrice) existing.highestPrice = bid.amount;
        contestedMap.set(bid.playerId, existing);
      }
      for (const lot of room.lots) {
        if (lot.status === "sold") {
          totalLotsSold += 1;
          soldPriceSum += lot.soldPrice ?? 0;
        } else if (lot.status === "unsold") {
          totalLotsUnsold += 1;
        }
      }
    }
    const modes = ["solo", "multiplayer", "challenge"];
    const modeBreakdown = modes.map((mode) => ({
      mode,
      roomsCount: rooms.filter((r) => r.mode === mode).length,
      completedCount: rooms.filter((r) => r.mode === mode && r.status === "completed").length
    }));
    const attempts = Array.from(this.challengeAttempts.values());
    const completedAttempts = attempts.filter(
      (a) => a.status === "completed" || a.status === "reward_claimed"
    ).length;
    const rewardsClaimed = attempts.filter((a) => a.status === "reward_claimed").length;
    const mostContestedPlayers = Array.from(contestedMap.values()).sort((a, b) => b.bidCount - a.bidCount || b.highestPrice - a.highestPrice).slice(0, 8);
    return {
      auctionStats: {
        totalRooms: rooms.length,
        activeRooms,
        completedRooms,
        completionRatePct: rooms.length > 0 ? Math.round(completedRooms / rooms.length * 1e3) / 10 : 0,
        totalBidsPlaced,
        aiBidsPlaced,
        humanBidsPlaced,
        totalLotsSold,
        totalLotsUnsold,
        averageWinningBid: totalLotsSold > 0 ? Math.round(soldPriceSum / totalLotsSold) : 0
      },
      modeBreakdown,
      challengeMetrics: {
        totalChallenges: this.challenges.size,
        activeChallenges: Array.from(this.challenges.values()).filter((c) => c.isActive).length,
        totalAttempts: attempts.length,
        completedAttempts,
        rewardsClaimed
      },
      mostContestedPlayers
    };
  }
  createChallengeByAdmin(input) {
    const nextNum = this.challenges.size + 1;
    const created = {
      ...input,
      id: crypto6.randomUUID(),
      code: `CHAL-${String(nextNum).padStart(2, "0")}`
    };
    this.challenges.set(created.id, created);
    return created;
  }
  updateChallengeByAdmin(challengeId, patch) {
    const existing = this.challenges.get(challengeId);
    if (!existing) return null;
    const updated = {
      ...existing,
      ...patch,
      id: existing.id,
      code: existing.code
    };
    this.challenges.set(challengeId, updated);
    return updated;
  }
  // ---- Projection & Access Checks ----
  getRoomStateForUser(roomId, userId) {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    const isMember = room.hostUserId === userId || room.participants.some((p) => p.userId === userId && p.state !== "left") || room.mode === "multiplayer" && room.visibility === "public";
    if (!isMember) return null;
    return this.toRoomState(room, userId);
  }
  getRoomStateForAdmin(roomId) {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    return this.toRoomState(room, null);
  }
  toRoomSummary(room) {
    return {
      id: room.id,
      roomCode: room.roomCode,
      title: room.title,
      mode: room.mode,
      competitionMode: room.competitionMode,
      onlineLeagueSeasonId: room.onlineLeagueSeasonId,
      visibility: room.visibility,
      status: room.status,
      phase: room.phase,
      leagueCode: room.rules.leagueCode,
      leagueName: room.rules.leagueName,
      seasonLabel: room.rules.seasonLabel,
      auctionFormat: room.rules.auctionFormat,
      aiDifficulty: room.aiDifficulty,
      speedPreset: room.speedPreset,
      pacingPreset: room.pacingPreset,
      hostUserId: room.hostUserId,
      hostDisplayName: room.hostDisplayName,
      challengeId: room.challengeId,
      maxHumanPlayers: room.maxHumanPlayers,
      humanCount: room.participants.filter((p) => p.state !== "left").length,
      franchiseCount: room.franchises.length,
      totalLots: room.lots.length,
      completedLots: room.lots.filter((l) => l.status === "sold" || l.status === "unsold").length,
      allowAiBackfill: room.allowAiBackfill,
      createdAt: room.createdAt,
      startedAt: room.startedAt,
      completedAt: room.completedAt
    };
  }
  toRoomState(room, viewerUserId) {
    const currentLot = room.lots[room.currentLotIndex];
    const viewerFranchise = viewerUserId ? room.franchises.find((f) => f.ownerUserId === viewerUserId) : void 0;
    const myAutoBid = viewerFranchise && currentLot ? room.autoBidsByFranchise.get(`${currentLot.id}:${viewerFranchise.id}`) ?? null : null;
    const shortlistSet = viewerUserId ? room.shortlistsByUser.get(viewerUserId) : void 0;
    const challengeAttempt = room.challengeAttemptId ? this.challengeAttempts.get(room.challengeAttemptId) ?? null : null;
    const now = Date.now();
    const aiThinkingCount = Array.from(room.aiNextThinkAtByFranchise.values()).filter((t) => t.at > now).length;
    return {
      summary: this.toRoomSummary(room),
      rules: room.rules,
      playerPoolMode: room.playerPoolMode,
      franchises: room.franchises,
      participants: room.participants.filter((p) => p.state !== "left"),
      lots: room.lots,
      currentLotIndex: room.currentLotIndex,
      currentRound: room.currentRound,
      lotDeadlineAt: room.lotDeadlineAt ? new Date(room.lotDeadlineAt).toISOString() : null,
      lotTargetDeadlineAt: room.lotTargetDeadlineAt ? new Date(room.lotTargetDeadlineAt).toISOString() : null,
      stageDeadlineAt: room.stageDeadlineAt ? new Date(room.stageDeadlineAt).toISOString() : null,
      responseDeadlineAt: room.responseDeadlineAt ? new Date(room.responseDeadlineAt).toISOString() : null,
      timelineStage: room.timelineStage,
      auctioneerCall: room.auctioneerCall,
      aiThinkingCount,
      pacingPreset: room.pacingPreset,
      serverTimeAt: new Date(now).toISOString(),
      bids: room.bids.slice(0, 60),
      events: room.events.slice(0, 60),
      shortlistedPlayerIds: shortlistSet ? Array.from(shortlistSet) : [],
      myAutoBid,
      savedAt: room.savedAt,
      challengeEvaluation: challengeAttempt
    };
  }
};
var auctionEngine = new AuctionEngineManager();

// server/store.ts
var activeTournamentCountProvider = null;
function registerActiveTournamentCountProvider(fn) {
  activeTournamentCountProvider = fn;
}
var SESSION_TTL_MS = 1e3 * 60 * 60 * 24 * 7;
var RESET_TTL_MS = 1e3 * 60 * 20;
var REHYDRATED_PASSWORD_MARKER = "!rehydrated";
var EPHEMERAL_SIGNING_SECRET = crypto7.randomBytes(32).toString("hex");
function getSigningSecret() {
  const sessionSecret = process.env.SESSION_SECRET?.trim();
  if (sessionSecret && sessionSecret.length >= 16) {
    return sessionSecret;
  }
  const supabaseServiceKey = resolveSupabaseServiceKey();
  if (supabaseServiceKey && supabaseServiceKey.length >= 16) {
    return crypto7.createHmac("sha256", supabaseServiceKey).update("caa-session-signing-v2").digest("hex");
  }
  const supabaseJwtSecret = resolveSupabaseJwtSecret();
  if (supabaseJwtSecret && supabaseJwtSecret.length >= 16) {
    return crypto7.createHmac("sha256", supabaseJwtSecret).update("caa-session-signing-v2").digest("hex");
  }
  const adminPasscode = process.env.ADMIN_PASSCODE?.trim();
  if (adminPasscode && adminPasscode.length >= 8) {
    return crypto7.createHmac("sha256", adminPasscode).update("caa-session-signing-v2").digest("hex");
  }
  return EPHEMERAL_SIGNING_SECRET;
}
function hashPassword(plain) {
  const salt = crypto7.randomBytes(16).toString("hex");
  const derived = crypto7.scryptSync(plain, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}
function verifyPassword(plain, storedHash) {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const derived = crypto7.scryptSync(plain, salt, 64);
    const keyBuf = Buffer.from(keyHex, "hex");
    if (derived.length !== keyBuf.length) return false;
    return crypto7.timingSafeEqual(derived, keyBuf);
  } catch {
    return false;
  }
}
function safeCompareSecret(input, expected) {
  const a = Buffer.from(input, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto7.timingSafeEqual(a, b);
}
function signSessionToken(sessionId) {
  const sig = crypto7.createHmac("sha256", getSigningSecret()).update(sessionId).digest("hex");
  return `${sessionId}.${sig}`;
}
function signSessionPayload(payload) {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signedPart = `v2.${encoded}`;
  const sig = crypto7.createHmac("sha256", getSigningSecret()).update(signedPart).digest("hex");
  return `${signedPart}.${sig}`;
}
function verifySessionPayload(rawCookieValue) {
  if (!rawCookieValue.startsWith("v2.")) return null;
  const parts = rawCookieValue.split(".");
  if (parts.length !== 3) return null;
  const [, encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const signedPart = `v2.${encoded}`;
  const expectedSig = crypto7.createHmac("sha256", getSigningSecret()).update(signedPart).digest("hex");
  if (!safeCompareSecret(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (typeof parsed.sid !== "string" || !parsed.sid || typeof parsed.sub !== "string" || !parsed.sub || parsed.typ !== "player" && parsed.typ !== "admin" || typeof parsed.exp !== "number" || !Number.isFinite(parsed.exp) || parsed.exp <= Date.now() || typeof parsed.email !== "string" || !parsed.email || typeof parsed.name !== "string") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
function verifySignedToken(rawCookieValue) {
  if (rawCookieValue.startsWith("v2.")) return null;
  const dotIdx = rawCookieValue.lastIndexOf(".");
  if (dotIdx <= 0) return null;
  const sessionId = rawCookieValue.slice(0, dotIdx);
  const sig = rawCookieValue.slice(dotIdx + 1);
  const expectedSig = crypto7.createHmac("sha256", getSigningSecret()).update(sessionId).digest("hex");
  if (!safeCompareSecret(sig, expectedSig)) return null;
  return sessionId;
}
function getPersistenceMode() {
  return isSupabaseConfigured() ? "supabase" : "development";
}
function isEnvAdminPasscodeConfigured() {
  return Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
}
function getConfiguredSuperAdminEmail() {
  const raw = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  return raw && raw.includes("@") ? raw : null;
}
function getConfiguredSuperAdminName() {
  const raw = process.env.SUPER_ADMIN_NAME?.trim();
  return raw && raw.length >= 2 ? raw.slice(0, 80) : "Super Administrator";
}
function isSuperAdminEmailLocked() {
  return getConfiguredSuperAdminEmail() !== null;
}
var ADMIN_PERMISSIONS = [
  { id: "perm-dash", code: "dashboard.read", category: "Overview", label: "View Admin Dashboard", description: "Access platform KPIs and activity summaries." },
  { id: "perm-ana", code: "analytics.read", category: "Overview", label: "View Analytics", description: "Access cohort, economy, and engagement reporting." },
  { id: "perm-ply", code: "players.manage", category: "Game Management", label: "Manage Player Database", description: "Create, edit, archive, and publish cricket player records." },
  { id: "perm-drf", code: "drafts.manage", category: "Game Management", label: "Review Player Drafts", description: "Approve, reject, and schedule player draft batches." },
  { id: "perm-lg", code: "leagues.manage", category: "Game Management", label: "Manage Leagues & Seasons", description: "Configure league rules, purse caps, and unlock levels." },
  { id: "perm-fr", code: "franchises.manage", category: "Game Management", label: "Manage Franchises", description: "Configure franchise identities, budgets, and home cities." },
  { id: "perm-auc", code: "auctions.manage", category: "Game Management", label: "Manage Auctions", description: "Configure auction rooms, timers, and bid increments." },
  { id: "perm-trn", code: "tournaments.manage", category: "Game Management", label: "Manage Tournaments", description: "Configure fixtures, points tables, and simulation engine rules." },
  { id: "perm-usr-r", code: "users.read", category: "Community", label: "View Users", description: "Inspect registered franchise owner accounts." },
  { id: "perm-usr-m", code: "users.manage", category: "Community", label: "Manage Users", description: "Suspend or reactivate player accounts." },
  { id: "perm-ann", code: "announcements.manage", category: "Community", label: "Manage Announcements", description: "Publish platform-wide editorial notices." },
  { id: "perm-set", code: "settings.manage", category: "System", label: "Manage System Settings", description: "Modify platform configuration and game defaults." },
  { id: "perm-aud", code: "audit.read", category: "System", label: "View Audit Logs", description: "Review immutable administrative audit history." },
  { id: "perm-rol", code: "roles.manage", category: "System", label: "Manage Admin Roles", description: "Provision administrator accounts and RBAC assignments." }
];
var ADMIN_ROLES = [
  {
    id: "role-super-admin",
    slug: "super_admin",
    name: "Super Admin",
    description: "Complete platform authority including RBAC provisioning, security settings, and full game operations.",
    hierarchyLevel: 100,
    isActive: true,
    permissions: ADMIN_PERMISSIONS.map((p) => p.code)
  },
  {
    id: "role-admin",
    slug: "admin",
    name: "Admin",
    description: "Assigned management permissions across community moderation, league setup, and platform configuration.",
    hierarchyLevel: 80,
    isActive: true,
    permissions: [
      "dashboard.read",
      "analytics.read",
      "players.manage",
      "drafts.manage",
      "leagues.manage",
      "franchises.manage",
      "users.read",
      "users.manage",
      "announcements.manage",
      "settings.manage",
      "audit.read"
    ]
  },
  {
    id: "role-player-mgr",
    slug: "player_manager",
    name: "Player Manager",
    description: "Owns the cricket player catalog, attribute balancing, and draft batch approvals.",
    hierarchyLevel: 60,
    isActive: true,
    permissions: ["dashboard.read", "players.manage", "drafts.manage"]
  },
  {
    id: "role-league-mgr",
    slug: "league_manager",
    name: "League Manager",
    description: "Configures league rulesets, purse limits, overseas caps, and seasonal structures.",
    hierarchyLevel: 60,
    isActive: true,
    permissions: ["dashboard.read", "leagues.manage", "franchises.manage"]
  },
  {
    id: "role-auction-mgr",
    slug: "auction_manager",
    name: "Auction Manager",
    description: "Configures auction rooms, bid increments, countdown timers, and monitors live auction logs.",
    hierarchyLevel: 60,
    isActive: true,
    permissions: ["dashboard.read", "auctions.manage"]
  },
  {
    id: "role-tournament-mgr",
    slug: "tournament_manager",
    name: "Tournament Manager",
    description: "Manages fixtures, playoff formats, match simulation settings, and results verification.",
    hierarchyLevel: 60,
    isActive: true,
    permissions: ["dashboard.read", "tournaments.manage"]
  },
  {
    id: "role-analyst",
    slug: "analyst",
    name: "Analyst",
    description: "Read-only access to platform telemetry, economy reports, and administrative audit logs.",
    hierarchyLevel: 30,
    isActive: true,
    permissions: ["dashboard.read", "analytics.read", "users.read", "audit.read"]
  }
];
var ArenaDataStore = class {
  constructor() {
    this.players = /* @__PURE__ */ new Map();
    this.admins = /* @__PURE__ */ new Map();
    this.sessions = /* @__PURE__ */ new Map();
    this.revokedSessionIds = /* @__PURE__ */ new Map();
    this.resetTickets = /* @__PURE__ */ new Map();
    this.settings = /* @__PURE__ */ new Map();
    this.auditLogs = [];
    this.seedDefaults();
  }
  seedDefaults() {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const defaultSettings = [
      {
        id: "set-1",
        key: "platform.name",
        category: "general",
        label: "Platform Display Title",
        description: "Official masthead name displayed across player and editorial views.",
        valueType: "string",
        value: "Cricket Auction Arena",
        isPublic: true,
        updatedByEmail: null,
        updatedAt: now
      },
      {
        id: "set-2",
        key: "auth.registration_open",
        category: "security",
        label: "Open Player Registration",
        description: "Allow new franchise owners to register accounts from the public landing page.",
        valueType: "boolean",
        value: true,
        isPublic: true,
        updatedByEmail: null,
        updatedAt: now
      },
      {
        id: "set-3",
        key: "platform.maintenance_mode",
        category: "maintenance",
        label: "Maintenance Lock",
        description: "Temporarily pause player game access while administrative updates are applied.",
        valueType: "boolean",
        value: false,
        isPublic: true,
        updatedByEmail: null,
        updatedAt: now
      },
      {
        id: "set-4",
        key: "game.starter_reputation",
        category: "game_defaults",
        label: "Initial Owner Reputation",
        description: "Starting reputation points awarded to newly registered franchise owners.",
        valueType: "number",
        value: 100,
        isPublic: false,
        updatedByEmail: null,
        updatedAt: now
      },
      {
        id: "set-5",
        key: "game.default_auction_purse_cr",
        category: "game_defaults",
        label: "Default Franchise Purse (Cr)",
        description: "Baseline auction purse budget prepared for Phase 03 standard league auctions.",
        valueType: "number",
        value: 100,
        isPublic: false,
        updatedByEmail: null,
        updatedAt: now
      },
      {
        id: "set-6",
        key: "security.audit_retention_days",
        category: "security",
        label: "Audit Log Retention (Days)",
        description: "Minimum retention window for immutable administrative action logs.",
        valueType: "number",
        value: 365,
        isPublic: false,
        updatedByEmail: null,
        updatedAt: now
      }
    ];
    for (const s of defaultSettings) {
      this.settings.set(s.key, s);
    }
    this.auditLogs.push({
      id: crypto7.randomUUID(),
      actorAdminId: null,
      actorEmail: "system@cricketauctionarena.internal",
      actorRole: "System",
      action: "PHASE01_FOUNDATION_INITIALIZED",
      targetType: "system",
      targetId: "phase-01",
      severity: "info",
      summary: `Phase 01 application foundation initialized in ${getPersistenceMode()} persistence mode.`,
      metadata: {
        persistenceMode: getPersistenceMode(),
        rolesLoaded: ADMIN_ROLES.length,
        settingsLoaded: defaultSettings.length
      },
      createdAt: now
    });
  }
  // ---- Roles & Permissions ----
  getRoles() {
    return ADMIN_ROLES;
  }
  getPermissions() {
    return ADMIN_PERMISSIONS;
  }
  getRoleBySlug(slug) {
    return ADMIN_ROLES.find((r) => r.slug === slug);
  }
  // ---- Players ----
  toPublicPlayer(record) {
    const { passwordHash: _omit, ...profile } = record;
    return {
      ...profile,
      competitiveProfile: competitiveRankStore.getSnapshot(record.id)
    };
  }
  searchPublicOwners(query, excludeUserId) {
    const q = (query ?? "").trim().toLowerCase();
    const out = [];
    for (const p of this.players.values()) {
      if (p.accountStatus !== "active") continue;
      if (excludeUserId && p.id === excludeUserId) continue;
      const franchiseName = p.franchiseName || `${p.displayName} XI`;
      if (q) {
        const hay = `${p.displayName} ${franchiseName} ${p.franchiseCity ?? ""}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      out.push({
        userId: p.id,
        displayName: p.displayName,
        franchiseName,
        franchiseCity: p.franchiseCity || p.preferredRegion || "Global",
        franchiseEmblem: p.franchiseEmblem || "crown",
        ownerLevel: p.careerLevel
      });
    }
    return out.slice(0, 40);
  }
  findPlayerByEmail(email) {
    const normalized = email.trim().toLowerCase();
    for (const p of this.players.values()) {
      if (p.email.toLowerCase() === normalized) return p;
    }
    return void 0;
  }
  getPlayerById(id) {
    const found = this.players.get(id);
    return found ? this.toPublicPlayer(found) : null;
  }
  createPlayer(input) {
    const registrationOpen = Boolean(this.settings.get("auth.registration_open")?.value ?? true);
    if (!registrationOpen) {
      throw new Error("REGISTRATION_CLOSED");
    }
    const email = input.email.trim().toLowerCase();
    if (this.findPlayerByEmail(email)) {
      throw new Error("EMAIL_EXISTS");
    }
    const starterRepSetting = this.settings.get("game.starter_reputation")?.value;
    const starterRep = typeof starterRepSetting === "number" ? starterRepSetting : 100;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const record = {
      id: crypto7.randomUUID(),
      email,
      displayName: input.displayName.trim(),
      franchiseName: input.franchiseName?.trim() || null,
      franchiseCity: input.franchiseCity?.trim() || null,
      preferredRegion: input.preferredRegion?.trim() || "Global",
      bio: "",
      careerLevel: 1,
      careerXp: 0,
      reputationPoints: starterRep,
      accountStatus: "active",
      notificationsEnabled: true,
      onboardingCompleted: false,
      onboardingStep: 1,
      savedCareerAuctionId: null,
      franchiseEmblem: "crown",
      franchiseTagline: "",
      passwordHash: hashPassword(input.password),
      createdAt: now,
      updatedAt: now,
      lastLoginAt: now
    };
    this.players.set(record.id, record);
    return this.toPublicPlayer(record);
  }
  authenticatePlayer(email, password) {
    const record = this.findPlayerByEmail(email);
    if (!record) return null;
    if (!verifyPassword(password, record.passwordHash)) return null;
    if (record.accountStatus === "suspended") {
      throw new Error("ACCOUNT_SUSPENDED");
    }
    record.lastLoginAt = (/* @__PURE__ */ new Date()).toISOString();
    record.updatedAt = record.lastLoginAt;
    return this.toPublicPlayer(record);
  }
  updatePlayerProfile(userId, patch) {
    const record = this.players.get(userId);
    if (!record) return null;
    if (typeof patch.displayName === "string") {
      record.displayName = patch.displayName.trim();
    }
    if (patch.franchiseName !== void 0) {
      record.franchiseName = patch.franchiseName ? patch.franchiseName.trim() : null;
    }
    if (patch.franchiseCity !== void 0) {
      record.franchiseCity = patch.franchiseCity ? patch.franchiseCity.trim() : null;
    }
    if (typeof patch.preferredRegion === "string") {
      record.preferredRegion = patch.preferredRegion.trim();
    }
    if (typeof patch.bio === "string") {
      record.bio = patch.bio.trim();
    }
    if (typeof patch.notificationsEnabled === "boolean") {
      record.notificationsEnabled = patch.notificationsEnabled;
    }
    if (typeof patch.onboardingCompleted === "boolean") {
      record.onboardingCompleted = patch.onboardingCompleted;
    }
    if (typeof patch.onboardingStep === "number" && Number.isFinite(patch.onboardingStep)) {
      record.onboardingStep = Math.max(1, Math.min(5, Math.round(patch.onboardingStep)));
    }
    if (patch.savedCareerAuctionId !== void 0) {
      record.savedCareerAuctionId = patch.savedCareerAuctionId;
    }
    if (typeof patch.franchiseEmblem === "string" && patch.franchiseEmblem.trim()) {
      record.franchiseEmblem = patch.franchiseEmblem.trim();
    }
    if (typeof patch.franchiseTagline === "string") {
      record.franchiseTagline = patch.franchiseTagline.trim().slice(0, 120);
    }
    record.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    return this.toPublicPlayer(record);
  }
  listPlayers() {
    return Array.from(this.players.values()).map((p) => this.toPublicPlayer(p)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  setPlayerStatus(userId, status) {
    const record = this.players.get(userId);
    if (!record) return null;
    record.accountStatus = status;
    record.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    return this.toPublicPlayer(record);
  }
  grantPlayerChallengeReward(userId, xp, reputation) {
    const record = this.players.get(userId);
    if (!record) return null;
    record.careerXp = Math.max(0, record.careerXp + Math.round(xp));
    record.reputationPoints = Math.max(0, record.reputationPoints + Math.round(reputation));
    record.careerLevel = Math.max(1, 1 + Math.floor(record.careerXp / 500));
    record.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    return this.toPublicPlayer(record);
  }
  // ---- Password Reset ----
  createPasswordResetTicket(email) {
    const player = this.findPlayerByEmail(email);
    if (!player) return null;
    const token = crypto7.randomBytes(24).toString("hex");
    const ticket = {
      token,
      email: player.email,
      expiresAt: Date.now() + RESET_TTL_MS
    };
    this.resetTickets.set(token, ticket);
    return ticket;
  }
  consumePasswordResetTicket(token, newPassword) {
    const ticket = this.resetTickets.get(token);
    if (!ticket || ticket.expiresAt < Date.now()) {
      this.resetTickets.delete(token);
      return false;
    }
    const player = this.findPlayerByEmail(ticket.email);
    if (!player) return false;
    player.passwordHash = hashPassword(newPassword);
    player.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    this.resetTickets.delete(token);
    return true;
  }
  // ---- Admins ----
  toPublicAdmin(record) {
    const role = this.getRoleBySlug(record.roleSlug) ?? ADMIN_ROLES[ADMIN_ROLES.length - 1];
    return {
      id: record.id,
      email: record.email,
      fullName: record.fullName,
      roleSlug: record.roleSlug,
      roleName: role.name,
      isActive: record.isActive,
      permissions: role.permissions,
      createdAt: record.createdAt,
      lastLoginAt: record.lastLoginAt
    };
  }
  hasAnyAdmin() {
    return this.admins.size > 0;
  }
  findAdminByEmail(email) {
    const normalized = email.trim().toLowerCase();
    for (const a of this.admins.values()) {
      if (a.email.toLowerCase() === normalized) return a;
    }
    return void 0;
  }
  getAdminById(id) {
    const record = this.admins.get(id);
    if (!record) return null;
    return this.toPublicAdmin(record);
  }
  claimInitialSuperAdmin(input) {
    if (this.hasAnyAdmin() || isEnvAdminPasscodeConfigured()) {
      throw new Error("SUPER_ADMIN_ALREADY_PROVISIONED");
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const record = {
      id: crypto7.randomUUID(),
      email: input.email.trim().toLowerCase(),
      fullName: input.fullName.trim(),
      roleSlug: "super_admin",
      passwordHash: hashPassword(input.password),
      isActive: true,
      createdAt: now,
      lastLoginAt: now
    };
    this.admins.set(record.id, record);
    const adminUser = this.toPublicAdmin(record);
    this.recordAudit({
      actorAdminId: adminUser.id,
      actorEmail: adminUser.email,
      actorRole: adminUser.roleName,
      action: "SUPER_ADMIN_CLAIMED",
      targetType: "admin_user",
      targetId: adminUser.id,
      severity: "critical",
      summary: `Initial Super Admin account claimed and provisioned for ${adminUser.email}.`,
      metadata: { roleSlug: "super_admin" }
    });
    return adminUser;
  }
  provisionAdmin(actor, input) {
    const email = input.email.trim().toLowerCase();
    const lockedEmail = getConfiguredSuperAdminEmail();
    if (lockedEmail && email === lockedEmail) {
      throw new Error("ADMIN_EMAIL_LOCKED");
    }
    if (this.findAdminByEmail(email)) {
      throw new Error("ADMIN_EMAIL_EXISTS");
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const record = {
      id: crypto7.randomUUID(),
      email,
      fullName: input.fullName.trim(),
      roleSlug: input.roleSlug,
      passwordHash: hashPassword(input.password),
      isActive: true,
      createdAt: now,
      lastLoginAt: null
    };
    this.admins.set(record.id, record);
    const created = this.toPublicAdmin(record);
    this.recordAudit({
      actorAdminId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.roleName,
      action: "ADMIN_USER_PROVISIONED",
      targetType: "admin_user",
      targetId: created.id,
      severity: "warning",
      summary: `Provisioned ${created.roleName} access for ${created.email}.`,
      metadata: { assignedRole: created.roleSlug }
    });
    return created;
  }
  authenticateAdmin(email, password) {
    const normalizedEmail = email.trim().toLowerCase();
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    const lockedEmail = getConfiguredSuperAdminEmail();
    const lockedName = getConfiguredSuperAdminName();
    if (envPasscode && safeCompareSecret(password, envPasscode)) {
      if (lockedEmail && normalizedEmail !== lockedEmail) {
        return null;
      }
      let existing = this.findAdminByEmail(normalizedEmail);
      const now = (/* @__PURE__ */ new Date()).toISOString();
      if (!existing) {
        existing = {
          id: crypto7.randomUUID(),
          email: normalizedEmail,
          fullName: lockedName,
          roleSlug: "super_admin",
          passwordHash: hashPassword(envPasscode),
          isActive: true,
          createdAt: now,
          lastLoginAt: now
        };
        this.admins.set(existing.id, existing);
      } else {
        if (lockedEmail && normalizedEmail === lockedEmail) {
          existing.roleSlug = "super_admin";
          existing.isActive = true;
          existing.fullName = lockedName;
        } else if (!existing.isActive) {
          throw new Error("ADMIN_DISABLED");
        }
        existing.lastLoginAt = now;
      }
      return this.toPublicAdmin(existing);
    }
    const record = this.findAdminByEmail(normalizedEmail);
    if (!record) return null;
    if (!record.isActive) {
      throw new Error("ADMIN_DISABLED");
    }
    if (!verifyPassword(password, record.passwordHash)) {
      return null;
    }
    record.lastLoginAt = (/* @__PURE__ */ new Date()).toISOString();
    return this.toPublicAdmin(record);
  }
  listAdmins() {
    return Array.from(this.admins.values()).map((a) => this.toPublicAdmin(a));
  }
  // ---- Sessions ----
  pruneRevokedSessions() {
    if (this.revokedSessionIds.size < 500) return;
    const now = Date.now();
    for (const [sid, exp] of this.revokedSessionIds.entries()) {
      if (exp <= now) {
        this.revokedSessionIds.delete(sid);
      }
    }
  }
  isSessionRevoked(sessionId) {
    const exp = this.revokedSessionIds.get(sessionId);
    if (exp === void 0) return false;
    if (exp <= Date.now()) {
      this.revokedSessionIds.delete(sessionId);
      return false;
    }
    return true;
  }
  createSession(subjectId, subjectType) {
    const sessionId = crypto7.randomUUID();
    const expiresAt = Date.now() + SESSION_TTL_MS;
    this.sessions.set(sessionId, {
      sessionId,
      subjectId,
      subjectType,
      expiresAt
    });
    if (subjectType === "player") {
      const player = this.players.get(subjectId);
      if (player) {
        return signSessionPayload({
          sid: sessionId,
          sub: player.id,
          typ: "player",
          exp: expiresAt,
          email: player.email,
          name: player.displayName,
          franchiseName: player.franchiseName,
          franchiseCity: player.franchiseCity,
          preferredRegion: player.preferredRegion,
          franchiseEmblem: player.franchiseEmblem,
          onboardingCompleted: player.onboardingCompleted,
          onboardingStep: player.onboardingStep
        });
      }
    } else {
      const admin = this.admins.get(subjectId);
      if (admin) {
        return signSessionPayload({
          sid: sessionId,
          sub: admin.id,
          typ: "admin",
          exp: expiresAt,
          email: admin.email,
          name: admin.fullName,
          roleSlug: admin.roleSlug
        });
      }
    }
    return signSessionToken(sessionId);
  }
  resolveSession(rawToken, expectedType) {
    if (!rawToken) return null;
    const payload = verifySessionPayload(rawToken);
    if (payload) {
      if (payload.typ !== expectedType) return null;
      if (this.isSessionRevoked(payload.sid)) return null;
      if (expectedType === "player") {
        if (!this.players.has(payload.sub)) {
          const starterRepSetting = this.settings.get("game.starter_reputation")?.value;
          const starterRep = typeof starterRepSetting === "number" ? starterRepSetting : 100;
          const now = (/* @__PURE__ */ new Date()).toISOString();
          this.players.set(payload.sub, {
            id: payload.sub,
            email: payload.email.trim().toLowerCase(),
            displayName: payload.name.trim() || "Franchise Owner",
            franchiseName: payload.franchiseName ?? null,
            franchiseCity: payload.franchiseCity ?? null,
            preferredRegion: payload.preferredRegion || "Global",
            bio: "",
            careerLevel: 1,
            careerXp: 0,
            reputationPoints: starterRep,
            accountStatus: "active",
            notificationsEnabled: true,
            onboardingCompleted: Boolean(payload.onboardingCompleted),
            onboardingStep: typeof payload.onboardingStep === "number" && Number.isFinite(payload.onboardingStep) ? Math.max(1, Math.min(5, Math.round(payload.onboardingStep))) : 1,
            savedCareerAuctionId: null,
            franchiseEmblem: payload.franchiseEmblem || "crown",
            franchiseTagline: "",
            passwordHash: REHYDRATED_PASSWORD_MARKER,
            createdAt: now,
            updatedAt: now,
            lastLoginAt: now
          });
        }
        if (!this.sessions.has(payload.sid)) {
          this.sessions.set(payload.sid, {
            sessionId: payload.sid,
            subjectId: payload.sub,
            subjectType: "player",
            expiresAt: payload.exp
          });
        }
        return payload.sub;
      }
      const lockedEmail = getConfiguredSuperAdminEmail();
      const existingAdmin = this.admins.get(payload.sub);
      if (existingAdmin) {
        if (lockedEmail && existingAdmin.email.toLowerCase() === lockedEmail) {
          existingAdmin.roleSlug = "super_admin";
          existingAdmin.isActive = true;
        } else if (!existingAdmin.isActive) {
          return null;
        }
      } else {
        const isLockedSuper = Boolean(lockedEmail && payload.email.trim().toLowerCase() === lockedEmail);
        const role = isLockedSuper ? this.getRoleBySlug("super_admin") : payload.roleSlug ? this.getRoleBySlug(payload.roleSlug) : void 0;
        if (!role) return null;
        const now = (/* @__PURE__ */ new Date()).toISOString();
        this.admins.set(payload.sub, {
          id: payload.sub,
          email: payload.email.trim().toLowerCase(),
          fullName: payload.name.trim() || "Administrator",
          roleSlug: role.slug,
          passwordHash: REHYDRATED_PASSWORD_MARKER,
          isActive: true,
          createdAt: now,
          lastLoginAt: now
        });
      }
      if (!this.sessions.has(payload.sid)) {
        this.sessions.set(payload.sid, {
          sessionId: payload.sid,
          subjectId: payload.sub,
          subjectType: "admin",
          expiresAt: payload.exp
        });
      }
      return payload.sub;
    }
    const sessionId = verifySignedToken(rawToken);
    if (!sessionId || this.isSessionRevoked(sessionId)) return null;
    const record = this.sessions.get(sessionId);
    if (!record || record.subjectType !== expectedType) return null;
    if (record.expiresAt < Date.now()) {
      this.sessions.delete(sessionId);
      return null;
    }
    return record.subjectId;
  }
  revokeSession(rawToken) {
    if (!rawToken) return;
    this.pruneRevokedSessions();
    const payload = verifySessionPayload(rawToken);
    if (payload) {
      this.sessions.delete(payload.sid);
      this.revokedSessionIds.set(payload.sid, payload.exp);
      return;
    }
    const sessionId = verifySignedToken(rawToken);
    if (sessionId) {
      const existing = this.sessions.get(sessionId);
      this.sessions.delete(sessionId);
      this.revokedSessionIds.set(sessionId, existing?.expiresAt ?? Date.now() + SESSION_TTL_MS);
    }
  }
  // ---- Settings ----
  listSettings() {
    return Array.from(this.settings.values());
  }
  getPublicSettings() {
    const result = {};
    for (const s of this.settings.values()) {
      if (s.isPublic) {
        result[s.key] = s.value;
      }
    }
    return result;
  }
  updateSetting(key, nextValue, actor) {
    const existing = this.settings.get(key);
    if (!existing) return null;
    if (existing.valueType === "boolean" && typeof nextValue !== "boolean") {
      throw new Error("INVALID_SETTING_TYPE");
    }
    if (existing.valueType === "number" && (typeof nextValue !== "number" || Number.isNaN(nextValue))) {
      throw new Error("INVALID_SETTING_TYPE");
    }
    if (existing.valueType === "string" && typeof nextValue !== "string") {
      throw new Error("INVALID_SETTING_TYPE");
    }
    const previousValue = existing.value;
    existing.value = nextValue;
    existing.updatedByEmail = actor.email;
    existing.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    this.recordAudit({
      actorAdminId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.roleName,
      action: "SYSTEM_SETTING_UPDATED",
      targetType: "system_setting",
      targetId: key,
      severity: key.startsWith("security.") || key.includes("maintenance") ? "warning" : "info",
      summary: `Updated "${existing.label}" from ${String(previousValue)} to ${String(nextValue)}.`,
      metadata: {
        settingKey: key,
        previousValue: String(previousValue),
        newValue: String(nextValue)
      }
    });
    return existing;
  }
  // ---- Audit Logs ----
  recordAudit(entry) {
    const created = {
      ...entry,
      id: crypto7.randomUUID(),
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.auditLogs.unshift(created);
    if (this.auditLogs.length > 500) {
      this.auditLogs.length = 500;
    }
    return created;
  }
  listAuditLogs(filters) {
    return this.auditLogs.filter((log) => {
      if (filters?.action && filters.action !== "all" && log.action !== filters.action) return false;
      if (filters?.severity && log.severity !== filters.severity) return false;
      if (filters?.search) {
        const q = filters.search.toLowerCase();
        const hay = `${log.actorEmail} ${log.action} ${log.summary} ${log.targetType}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }
  // ---- Admin Dashboard Summary ----
  getAdminDashboardSummary() {
    const allUsers = this.listPlayers();
    const activeUsers = allUsers.filter((p) => p.accountStatus === "active");
    const maintenanceMode = Boolean(this.settings.get("platform.maintenance_mode")?.value ?? false);
    const registrationOpen = Boolean(this.settings.get("auth.registration_open")?.value ?? true);
    const playerCounts = playerStore.getSummaryCounts();
    const auctionMetrics = auctionEngine.getAuctionMetricsForAdmin();
    return {
      persistenceMode: getPersistenceMode(),
      metrics: {
        totalRegisteredUsers: allUsers.length,
        activeUsers: activeUsers.length,
        totalAdmins: this.admins.size,
        auditEventsCount: this.auditLogs.length,
        totalLeaguesPreview: 11,
        totalPlayers: playerCounts.total,
        publishedPlayers: playerCounts.published,
        draftPlayers: playerCounts.draft,
        pendingReviewPlayers: playerCounts.pendingReview,
        rejectedPlayers: playerCounts.rejected,
        archivedPlayers: playerCounts.archived,
        totalDraftBatches: playerCounts.totalDraftBatches,
        totalFranchisesPreview: activeUsers.length,
        activeSeasonsPreview: activeTournamentCountProvider ? activeTournamentCountProvider() : 0,
        upcomingAuctionsPreview: auctionMetrics.upcomingAuctions,
        activeAuctions: auctionMetrics.activeAuctions,
        completedAuctions: auctionMetrics.completedAuctions,
        totalChallenges: auctionMetrics.totalChallenges,
        ongoingTournamentsPreview: activeTournamentCountProvider ? activeTournamentCountProvider() : 0
      },
      platformActivitySeries: [
        { label: "Mon", registrations: Math.max(0, Math.floor(allUsers.length * 0.15)), sessions: Math.max(1, allUsers.length + this.admins.size) },
        { label: "Tue", registrations: Math.max(0, Math.floor(allUsers.length * 0.2)), sessions: Math.max(1, allUsers.length + 2) },
        { label: "Wed", registrations: Math.max(0, Math.floor(allUsers.length * 0.1)), sessions: Math.max(1, allUsers.length + 1) },
        { label: "Thu", registrations: Math.max(0, Math.floor(allUsers.length * 0.25)), sessions: Math.max(2, allUsers.length + 3) },
        { label: "Fri", registrations: Math.max(0, Math.floor(allUsers.length * 0.1)), sessions: Math.max(2, allUsers.length + 2) },
        { label: "Sat", registrations: Math.max(0, Math.floor(allUsers.length * 0.1)), sessions: Math.max(2, allUsers.length + 4) },
        { label: "Today", registrations: allUsers.length, sessions: Math.max(1, allUsers.length + this.admins.size) }
      ],
      recentAuditLogs: this.auditLogs.slice(0, 8),
      recentPlayers: playerStore.getRecentPlayersForDashboard(),
      recentDraftActivity: playerStore.getRecentDraftActivityForDashboard(),
      systemHealth: {
        authService: "Operational",
        databaseEngine: getPersistenceMode() === "supabase" ? "Supabase PostgreSQL" : "Development Store (In-Memory)",
        maintenanceMode,
        registrationOpen
      }
    };
  }
};
var arenaStore = new ArenaDataStore();

// server/auctionWs.ts
import { WebSocket, WebSocketServer } from "ws";
function parseCookieHeader(cookieHeader) {
  if (!cookieHeader) return {};
  const out = {};
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    out[key] = val;
  }
  return out;
}
function sendJson(ws, payload) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}
function translateAuctionError(err) {
  const code = err instanceof Error ? err.message : String(err);
  const map = {
    ROOM_NOT_FOUND: "Auction room not found.",
    AUCTION_NOT_ACTIVE: "Auction is not currently active.",
    BID_RATE_LIMITED: "Slow down slightly \u2014 wait a brief moment between bids.",
    UNAUTHORIZED_BIDDER: "Your account does not own a franchise seat in this room.",
    NO_ACTIVE_LOT: "No player lot is currently open for bidding.",
    CANNOT_PASS_WHILE_HIGHEST: "You cannot pass while holding the highest bid.",
    HOST_ONLY: "Only the room host can perform this action.",
    ALREADY_STARTED: "This auction has already started.",
    PARTICIPANTS_NOT_READY: "All seated players must mark Ready before starting.",
    MIN_TWO_HUMANS_REQUIRED: "At least two human players are required when AI backfill is off.",
    NOT_ACTIVE: "Only an active auction can be paused.",
    NOT_PAUSED: "Only a paused auction can be resumed.",
    RULES_LOCKED_AFTER_START: "Room rules and franchise seats are locked once the auction starts.",
    FRANCHISE_ALREADY_CLAIMED: "That franchise seat has already been claimed by another owner.",
    SELECT_FRANCHISE_FIRST: "Select an available franchise before marking Ready.",
    ROOM_FULL: "This multiplayer room has reached its player capacity.",
    AUCTION_ALREADY_STARTED: "This room has already started and is closed to new joins.",
    PRIVATE_ROOM_CODE_REQUIRED: "A valid room invite code is required for private rooms.",
    NO_PARTICIPANTS: "At least one participant is required.",
    NOT_A_PARTICIPANT: "Join this room first before selecting a franchise.",
    FRANCHISE_NOT_FOUND: "Team not found in this auction room.",
    INVALID_FRANCHISE_NAME: "Team name must be between 2 and 40 characters.",
    FRANCHISE_NAME_TAKEN: "Another team in this room already uses that name.",
    MAX_FRANCHISES_REACHED: "Maximum limit of 20 teams reached for this room.",
    FRANCHISE_RENAME_FORBIDDEN: "You can only rename your own team unless you are the room host.",
    ROOM_ALREADY_FINISHED: "Cannot modify teams after an auction has completed or been cancelled."
  };
  return map[code] ?? code;
}
function attachAuctionWebSocketServer(_httpServer) {
  const wss = new WebSocketServer({ noServer: true });
  const clientsByRoom = /* @__PURE__ */ new Map();
  function broadcastRoomSnapshot(roomId) {
    const subs = clientsByRoom.get(roomId);
    if (!subs || subs.size === 0) return;
    for (const client of subs) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;
      const state = auctionEngine.getRoomStateForUser(roomId, client.userId);
      if (state) {
        sendJson(client.ws, { type: "auction:state", state });
      }
    }
  }
  const unsubscribeEngine = auctionEngine.onRoomUpdated((roomId) => {
    broadcastRoomSnapshot(roomId);
  });
  const heartbeatInterval = setInterval(() => {
    for (const subs of clientsByRoom.values()) {
      for (const client of subs) {
        if (!client.isAlive) {
          client.ws.terminate();
          continue;
        }
        client.isAlive = false;
        client.ws.ping();
      }
    }
  }, 25e3);
  wss.on("close", () => {
    clearInterval(heartbeatInterval);
    unsubscribeEngine();
  });
  wss.on("connection", (ws, req) => {
    const cookies = parseCookieHeader(req.headers.cookie);
    const userId = arenaStore.resolveSession(cookies["caa_player_session"], "player");
    if (!userId) {
      sendJson(ws, { type: "auction:error", message: "Authentication required for live auction socket." });
      ws.close(4001, "Unauthorized");
      return;
    }
    const user = arenaStore.getPlayerById(userId);
    if (!user || user.accountStatus === "suspended") {
      sendJson(ws, { type: "auction:error", message: "Player account unavailable." });
      ws.close(4003, "Forbidden");
      return;
    }
    const reqUrl = new URL(req.url || "/ws/auction", "http://localhost");
    const auctionId = reqUrl.searchParams.get("auctionId") || "";
    if (!auctionId) {
      sendJson(ws, { type: "auction:error", message: "Missing auctionId query parameter." });
      ws.close(4e3, "Missing auctionId");
      return;
    }
    const initialState = auctionEngine.getRoomStateForUser(auctionId, user.id);
    if (!initialState) {
      sendJson(ws, { type: "auction:error", message: "Auction room not found or access denied." });
      ws.close(4004, "Not found");
      return;
    }
    const meta = {
      ws,
      userId: user.id,
      auctionId,
      isAlive: true
    };
    let roomSubs = clientsByRoom.get(auctionId);
    if (!roomSubs) {
      roomSubs = /* @__PURE__ */ new Set();
      clientsByRoom.set(auctionId, roomSubs);
    }
    roomSubs.add(meta);
    auctionEngine.markParticipantPresence(auctionId, user.id, true);
    sendJson(ws, {
      type: "auction:state",
      state: auctionEngine.getRoomStateForUser(auctionId, user.id) ?? initialState
    });
    ws.on("pong", () => {
      meta.isAlive = true;
    });
    ws.on("message", (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        sendJson(ws, { type: "auction:error", message: "Malformed WebSocket payload." });
        return;
      }
      try {
        switch (msg.type) {
          case "ping":
            sendJson(ws, { type: "pong", serverTimeAt: (/* @__PURE__ */ new Date()).toISOString() });
            break;
          case "place_bid": {
            const state = auctionEngine.placeHumanBid(auctionId, user.id, msg.amount);
            sendJson(ws, { type: "auction:ack", action: "place_bid", state });
            break;
          }
          case "pass_lot": {
            const state = auctionEngine.passCurrentLot(auctionId, user.id);
            sendJson(ws, { type: "auction:ack", action: "pass_lot", state });
            break;
          }
          case "set_ready": {
            const state = auctionEngine.setParticipantReady(auctionId, user.id, Boolean(msg.ready));
            sendJson(ws, { type: "auction:ack", action: "set_ready", state });
            break;
          }
          case "select_franchise": {
            const state = auctionEngine.selectFranchiseSeat(auctionId, user.id, msg.franchiseId);
            sendJson(ws, { type: "auction:ack", action: "select_franchise", state });
            break;
          }
          case "rename_franchise": {
            const state = auctionEngine.renameLobbyFranchise(auctionId, user.id, msg.franchiseId, {
              franchiseName: msg.franchiseName,
              city: msg.city,
              accentHex: msg.accentHex
            });
            sendJson(ws, { type: "auction:ack", action: "rename_franchise", state });
            break;
          }
          case "add_franchise": {
            const state = auctionEngine.addLobbyFranchise(auctionId, user.id, {
              franchiseName: msg.franchiseName,
              city: msg.city,
              accentHex: msg.accentHex
            });
            sendJson(ws, { type: "auction:ack", action: "add_franchise", state });
            break;
          }
          case "toggle_shortlist": {
            const state = auctionEngine.toggleShortlist(auctionId, user.id, msg.playerId);
            sendJson(ws, { type: "auction:state", state });
            break;
          }
          case "set_auto_bid": {
            const state = auctionEngine.configureAutoBid(
              auctionId,
              user.id,
              msg.lotId,
              msg.maxAmount === null ? null : Number(msg.maxAmount)
            );
            sendJson(ws, { type: "auction:ack", action: "set_auto_bid", state });
            break;
          }
          case "start_auction": {
            const state = auctionEngine.startAuction(auctionId, user.id);
            sendJson(ws, { type: "auction:ack", action: "start_auction", state });
            break;
          }
          case "pause_auction": {
            const state = auctionEngine.pauseAuction(auctionId, user.id);
            sendJson(ws, { type: "auction:ack", action: "pause_auction", state });
            break;
          }
          case "resume_auction": {
            const state = auctionEngine.resumeAuction(auctionId, user.id);
            sendJson(ws, { type: "auction:ack", action: "resume_auction", state });
            break;
          }
          case "update_lobby_settings": {
            const state = auctionEngine.updateLobbySettings(auctionId, user.id, msg.patch ?? {});
            sendJson(ws, { type: "auction:ack", action: "update_lobby_settings", state });
            break;
          }
          default:
            sendJson(ws, { type: "auction:error", message: "Unsupported auction socket command." });
        }
      } catch (err) {
        sendJson(ws, {
          type: "auction:error",
          message: translateAuctionError(err)
        });
      }
    });
    ws.on("close", () => {
      const set = clientsByRoom.get(auctionId);
      if (set) {
        set.delete(meta);
        const userStillConnected = Array.from(set).some((c) => c.userId === user.id);
        if (!userStillConnected) {
          auctionEngine.markParticipantPresence(auctionId, user.id, false);
        }
        if (set.size === 0) {
          clientsByRoom.delete(auctionId);
        }
      }
    });
  });
  return wss;
}

// server/gameHubStore.ts
import crypto8 from "node:crypto";

// src/data/phase01Catalog.ts
var OFFICIAL_LEAGUES_CATALOG = [
  {
    code: "IPL",
    name: "Indian Premier League",
    shortName: "IPL",
    countryOrRegion: "India",
    cricketFormat: "T20",
    tierLabel: "Tier 1 \xB7 Premier Global",
    purseLabel: "\u20B9120 Cr Purse",
    purseAmount: 12e8,
    currency: "INR",
    minReservePerSlot: 3e6,
    minSquadSize: 18,
    maxSquadSize: 25,
    maxOverseas: 8,
    defaultFranchises: 10,
    accentHex: "#1E40AF",
    description: "Flagship international T20 auction circuit with deep marquee bidding wars and 8-overseas squad rules."
  },
  {
    code: "WPL",
    name: "Women's Premier League",
    shortName: "WPL",
    countryOrRegion: "India",
    cricketFormat: "T20",
    tierLabel: "Tier 1 \xB7 Premier T20",
    purseLabel: "$6.0M Purse",
    purseAmount: 6e6,
    currency: "USD",
    minReservePerSlot: 15e4,
    minSquadSize: 15,
    maxSquadSize: 18,
    maxOverseas: 6,
    defaultFranchises: 5,
    accentHex: "#B45309",
    description: "Tactical five-franchise sprint auction emphasizing all-round balance and high-leverage marquee slots."
  },
  {
    code: "PSL",
    name: "Pakistan Super League",
    shortName: "PSL",
    countryOrRegion: "Pakistan",
    cricketFormat: "T20",
    tierLabel: "Tier 1 \xB7 Continental Pace",
    purseLabel: "$4.5M Purse",
    purseAmount: 45e5,
    currency: "USD",
    minReservePerSlot: 15e4,
    minSquadSize: 16,
    maxSquadSize: 20,
    maxOverseas: 6,
    defaultFranchises: 6,
    accentHex: "#16A34A",
    description: "Express-pace focused T20 franchise circuit with tight draft caps and competitive death-bowling demand."
  },
  {
    code: "BBL",
    name: "Big Bash League",
    shortName: "BBL",
    countryOrRegion: "Australia",
    cricketFormat: "T20",
    tierLabel: "Tier 1 \xB7 Starter & Open Circuit",
    purseLabel: "A$4.5M Purse",
    purseAmount: 45e5,
    currency: "AUD",
    minReservePerSlot: 15e4,
    minSquadSize: 16,
    maxSquadSize: 19,
    maxOverseas: 3,
    defaultFranchises: 8,
    accentHex: "#D4AF37",
    description: "High-bounce Australian franchise circuit anchored by domestic depth and sharp three-overseas constraints."
  },
  {
    code: "SA20",
    name: "SA20 Championship",
    shortName: "SA20",
    countryOrRegion: "South Africa",
    cricketFormat: "T20",
    tierLabel: "Tier 1 \xB7 Continental",
    purseLabel: "$5.2M Purse",
    purseAmount: 52e5,
    currency: "USD",
    minReservePerSlot: 15e4,
    minSquadSize: 17,
    maxSquadSize: 19,
    maxOverseas: 7,
    defaultFranchises: 6,
    accentHex: "#0B1B33",
    description: "Pace-friendly South African franchise series built around seamers, clean hitters, and bonus-point chases."
  },
  {
    code: "CPL",
    name: "Caribbean Premier League",
    shortName: "CPL",
    countryOrRegion: "West Indies",
    cricketFormat: "T20",
    tierLabel: "Tier 2 \xB7 Regional Circuit",
    purseLabel: "$3.8M Purse",
    purseAmount: 38e5,
    currency: "USD",
    minReservePerSlot: 12e4,
    minSquadSize: 15,
    maxSquadSize: 18,
    maxOverseas: 5,
    defaultFranchises: 6,
    accentHex: "#92400E",
    description: "Boundary-heavy island cricket series rewarding spin variation, power hitting, and flexible finishers."
  },
  {
    code: "ILT20",
    name: "International League T20",
    shortName: "ILT20",
    countryOrRegion: "UAE",
    cricketFormat: "T20",
    tierLabel: "Tier 1 \xB7 International",
    purseLabel: "$7.5M Purse",
    purseAmount: 75e5,
    currency: "USD",
    minReservePerSlot: 175e3,
    minSquadSize: 16,
    maxSquadSize: 22,
    maxOverseas: 9,
    defaultFranchises: 6,
    accentHex: "#7C2D12",
    description: "Global star-driven franchise league with expansive overseas quotas under desert floodlights."
  },
  {
    code: "THE_HUNDRED",
    name: "The Hundred",
    shortName: "100",
    countryOrRegion: "England",
    cricketFormat: "T10",
    tierLabel: "Tier 1 \xB7 Precision Draft",
    purseLabel: "\xA34.2M Purse",
    purseAmount: 42e5,
    currency: "GBP",
    minReservePerSlot: 15e4,
    minSquadSize: 15,
    maxSquadSize: 16,
    maxOverseas: 3,
    defaultFranchises: 8,
    accentHex: "#1A2333",
    description: "Relentless short-format precision series where every five-ball burst swings net run rate and playoff seeds."
  },
  {
    code: "BPL",
    name: "Bangladesh Premier League",
    shortName: "BPL",
    countryOrRegion: "Bangladesh",
    cricketFormat: "T20",
    tierLabel: "Tier 2 \xB7 Subcontinental",
    purseLabel: "$3.6M Purse",
    purseAmount: 36e5,
    currency: "USD",
    minReservePerSlot: 12e4,
    minSquadSize: 15,
    maxSquadSize: 18,
    maxOverseas: 4,
    defaultFranchises: 7,
    accentHex: "#15803D",
    description: "Spin-dominant subcontinental contest demanding left-right batting depth and tactical bowling match-ups."
  },
  {
    code: "LPL",
    name: "Lanka Premier League",
    shortName: "LPL",
    countryOrRegion: "Sri Lanka",
    cricketFormat: "T20",
    tierLabel: "Tier 2 \xB7 Island Circuit",
    purseLabel: "$3.4M Purse",
    purseAmount: 34e5,
    currency: "USD",
    minReservePerSlot: 12e4,
    minSquadSize: 15,
    maxSquadSize: 20,
    maxOverseas: 6,
    defaultFranchises: 5,
    accentHex: "#1D4ED8",
    description: "Tactical island tournament featuring gripping pitches, mystery spinners, and compact five-franchise play."
  },
  {
    code: "MLC",
    name: "Major League Cricket",
    shortName: "MLC",
    countryOrRegion: "USA",
    cricketFormat: "T20",
    tierLabel: "Tier 2 \xB7 North America",
    purseLabel: "$5.0M Purse",
    purseAmount: 5e6,
    currency: "USD",
    minReservePerSlot: 15e4,
    minSquadSize: 16,
    maxSquadSize: 19,
    maxOverseas: 6,
    defaultFranchises: 6,
    accentHex: "#0F172A",
    description: "Rapidly expanding North American T20 competition uniting international marquee picks with domestic talent."
  }
];
var GLOBAL_LEAGUES_PREVIEW = OFFICIAL_LEAGUES_CATALOG.map((lg, idx) => ({
  id: `league-${lg.code.toLowerCase()}`,
  code: lg.code,
  name: lg.name,
  country: lg.countryOrRegion,
  tier: lg.tierLabel,
  purseLabel: lg.purseLabel,
  squadRule: `${lg.minSquadSize}\u2013${lg.maxSquadSize} Players \xB7 Max ${lg.maxOverseas} Overseas`,
  unlockedAtLevel: idx === 3 ? 1 : idx < 4 ? 2 : 3,
  status: idx === 3 || idx === 0 ? "Starter" : "Locked",
  accentHex: lg.accentHex
}));

// server/gameHubStore.ts
var activeTournamentProvider = null;
function registerActiveTournamentProvider(fn) {
  activeTournamentProvider = fn;
}
var tournamentListProvider = null;
function registerTournamentListProvider(fn) {
  tournamentListProvider = fn;
}
var franchiseOverviewSummaryProvider = null;
function registerFranchiseOverviewSummaryProvider(fn) {
  franchiseOverviewSummaryProvider = fn;
}
var careerSummaryProvider = null;
function registerCareerSummaryProvider(fn) {
  careerSummaryProvider = fn;
}
var socialSummaryProvider = null;
function registerSocialSummaryProvider(fn) {
  socialSummaryProvider = fn;
}
var onlineLeaguesProvider = null;
function registerOnlineLeaguesProvider(fn) {
  onlineLeaguesProvider = fn;
}
var matchmakingTicketProvider = null;
function registerMatchmakingTicketProvider(fn) {
  matchmakingTicketProvider = fn;
}
function emptyRoleCounts2() {
  return {
    Batter: 0,
    "Wicketkeeper Batter": 0,
    "Batting All-rounder": 0,
    "Bowling All-rounder": 0,
    "Fast Bowler": 0,
    "Spin Bowler": 0
  };
}
var GameHubStore = class {
  constructor() {
    this.events = /* @__PURE__ */ new Map();
    this.notifications = [];
    this.readBroadcastIdsByUser = /* @__PURE__ */ new Map();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    this.homeConfig = {
      heroHeadline: "YOUR FRANCHISE. YOUR LEGACY.",
      heroSubheadline: "Build your squad. Outsmart your rivals. Win the championship.",
      announcementTitle: "Franchise Headquarters & AI Auction Engine Active",
      announcementBody: "Five distinct AI ownership archetypes now compete across Solo, Multiplayer, and Challenge Arena tables with real-time squad analysis and adaptive purse discipline.",
      promoBannerText: "Weekly Franchise Showdown is live \u2014 defeat Expert AI rivals in the Marquee Battle to earn bonus XP and Reputation.",
      promoBannerCtaLabel: "Enter Challenge Arena",
      promoBannerCtaRoute: "/challenges",
      featuredModes: ["solo", "multiplayer", "challenge", "quick", "custom"],
      visibleLobbyModes: [
        "career",
        "auction",
        "tournament",
        "multiplayer",
        "challenge",
        "custom",
        "franchise",
        "records"
      ],
      featuredPlayerIds: [],
      heroBackdropUrl: "/src/assets/images/hero_stadium_twilight_1797259581759.jpg",
      featuredChallengeId: "chal-06",
      visibleLeagueCodes: ["AUS", "WI", "ZAF", "PAK", "ENG", "IND"],
      updatedByEmail: null,
      updatedAt: now
    };
    this.seedEvents(now);
    auctionEngine.onAuctionCompleted((room) => {
      this.handleAuctionCompletedNotifications(room);
    });
  }
  seedEvents(now) {
    const inThreeDays = new Date(Date.now() + 1e3 * 60 * 60 * 24 * 3).toISOString();
    const inSevenDays = new Date(Date.now() + 1e3 * 60 * 60 * 24 * 7).toISOString();
    const presets = [
      {
        id: "evt-daily-1",
        code: "DAILY-01",
        eventType: "daily_challenge",
        title: "Daily Rapid Hammer",
        subtitle: "Daily Challenge \xB7 Albion 100-Ball Series",
        description: "Complete a rapid-timer auction while retaining at least 400K reserve purse under Normal AI pressure.",
        rewardSummary: "+350 XP \xB7 +140 Reputation",
        targetRoute: "/challenges",
        challengeId: "chal-02",
        startsAt: now,
        endsAt: inThreeDays,
        isActive: true,
        priority: 1,
        updatedAt: now
      },
      {
        id: "evt-weekly-1",
        code: "WEEKLY-01",
        eventType: "weekly_challenge",
        title: "Weekly Mega Rebuild",
        subtitle: "Weekly Challenge \xB7 Premier Heritage League",
        description: "Navigate a 6-franchise mega table against Hard AI strategists and secure domestic depth alongside marquee signings.",
        rewardSummary: "+500 XP \xB7 +200 Reputation",
        targetRoute: "/challenges",
        challengeId: "chal-03",
        startsAt: now,
        endsAt: inSevenDays,
        isActive: true,
        priority: 2,
        updatedAt: now
      },
      {
        id: "evt-featured-1",
        code: "FEATURED-01",
        eventType: "featured_challenge",
        title: "Marquee Battle vs Expert AI",
        subtitle: "Featured Showcase \xB7 Cape Diamond Twenty",
        description: "Confront Aggressive Owner and Tactical Manager AI archetypes for Elite talent without exceeding 45% of starting purse.",
        rewardSummary: "+650 XP \xB7 +260 Reputation \xB7 Marquee Conqueror Title",
        targetRoute: "/challenges",
        challengeId: "chal-06",
        startsAt: now,
        endsAt: inSevenDays,
        isActive: true,
        priority: 3,
        updatedAt: now
      },
      {
        id: "evt-limited-1",
        code: "LIMITED-01",
        eventType: "limited_event",
        title: "Online Multi-Owner Draft Nights",
        subtitle: "Live Multiplayer Spotlight",
        description: "Host or join a live public room with instant WebSocket synchronized countdowns and AI franchise backfill.",
        rewardSummary: "Live Head-to-Head Franchise Competition",
        targetRoute: "/auctions/multiplayer",
        challengeId: null,
        startsAt: now,
        endsAt: inSevenDays,
        isActive: true,
        priority: 4,
        updatedAt: now
      }
    ];
    for (const evt of presets) {
      this.events.set(evt.id, evt);
    }
  }
  handleAuctionCompletedNotifications(room) {
    for (const participant of room.participants) {
      if (!participant.userId) continue;
      const myFranchise = room.franchises.find((f) => f.ownerUserId === participant.userId);
      if (!myFranchise) continue;
      if (room.summary.mode === "challenge" && room.challengeEvaluation) {
        const passed = room.challengeEvaluation.status === "completed";
        this.pushNotification({
          userId: participant.userId,
          category: passed ? "challenge_completed" : "system",
          title: passed ? `Challenge Passed: ${room.summary.title}` : `Challenge Concluded: ${room.summary.title}`,
          message: passed ? `You met all objectives and signed ${myFranchise.squadCount} player(s). Claim your XP and Reputation reward now.` : `Auction concluded with ${myFranchise.squadCount} signing(s). Review objective breakdowns in Challenge Arena.`,
          actionRoute: `/auctions/${room.summary.id}`,
          actionLabel: passed ? "Claim Reward" : "View Results"
        });
      } else {
        this.pushNotification({
          userId: participant.userId,
          category: "system",
          title: `Auction Completed: ${room.summary.title}`,
          message: `${myFranchise.franchiseName} finished with ${myFranchise.squadCount} player(s) signed.`,
          actionRoute: `/franchise/squad`,
          actionLabel: "Inspect Squad"
        });
      }
    }
  }
  // ---- Home Config & Events ----
  getHomeConfig() {
    return this.homeConfig;
  }
  updateHomeConfig(patch, actorEmail) {
    this.homeConfig = {
      ...this.homeConfig,
      ...patch,
      updatedByEmail: actorEmail,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    return this.homeConfig;
  }
  listEvents(includeInactive = false) {
    return Array.from(this.events.values()).filter((e) => includeInactive || e.isActive).sort((a, b) => a.priority - b.priority || b.updatedAt.localeCompare(a.updatedAt));
  }
  createEvent(input) {
    const created = {
      ...input,
      id: crypto8.randomUUID(),
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.events.set(created.id, created);
    return created;
  }
  updateEvent(id, patch) {
    const existing = this.events.get(id);
    if (!existing) return null;
    const updated = {
      ...existing,
      ...patch,
      id: existing.id,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.events.set(id, updated);
    return updated;
  }
  // ---- Notifications ----
  pushNotification(input) {
    const created = {
      id: crypto8.randomUUID(),
      userId: input.userId,
      category: input.category,
      title: input.title,
      message: input.message,
      actionRoute: input.actionRoute ?? null,
      actionLabel: input.actionLabel ?? null,
      isRead: false,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.notifications.unshift(created);
    if (this.notifications.length > 500) {
      this.notifications.length = 500;
    }
    return created;
  }
  seedStarterNotificationsIfNeeded(user) {
    const existingUserNotifs = this.notifications.some((n) => n.userId === user.id);
    if (existingUserNotifs) return;
    this.pushNotification({
      userId: user.id,
      category: "event",
      title: "Welcome to Franchise Headquarters",
      message: "Your Southern Bash starter franchise charter is ready. Enter Solo Auction or Challenge Arena to begin building your squad.",
      actionRoute: "/play",
      actionLabel: "Quick Play"
    });
  }
  listNotificationsForUser(userId) {
    const readBroadcasts = this.readBroadcastIdsByUser.get(userId) ?? /* @__PURE__ */ new Set();
    return this.notifications.filter((n) => n.userId === userId || n.userId === null).map(
      (n) => n.userId === null ? { ...n, isRead: readBroadcasts.has(n.id) } : n
    ).slice(0, 30);
  }
  markNotificationRead(userId, notificationId) {
    const found = this.notifications.find(
      (n) => n.id === notificationId && (n.userId === userId || n.userId === null)
    );
    if (!found) return false;
    if (found.userId === null) {
      let set = this.readBroadcastIdsByUser.get(userId);
      if (!set) {
        set = /* @__PURE__ */ new Set();
        this.readBroadcastIdsByUser.set(userId, set);
      }
      set.add(notificationId);
    } else {
      found.isRead = true;
    }
    return true;
  }
  markAllNotificationsRead(userId) {
    let set = this.readBroadcastIdsByUser.get(userId);
    if (!set) {
      set = /* @__PURE__ */ new Set();
      this.readBroadcastIdsByUser.set(userId, set);
    }
    for (const n of this.notifications) {
      if (n.userId === userId) {
        n.isRead = true;
      } else if (n.userId === null) {
        set.add(n.id);
      }
    }
  }
  // ---- Dynamic Achievements ----
  computeAchievements(user, detailedRooms, challengesPassedCount) {
    const completedRooms = detailedRooms.filter((r) => r.summary.status === "completed");
    let totalSignings = 0;
    let eliteSignings = 0;
    let bestPurseSavedPct = 0;
    for (const room of completedRooms) {
      const f = room.franchises.find((fr) => fr.ownerUserId === user.id);
      if (!f) continue;
      totalSignings += f.squadCount;
      const savedPct = Math.round(f.remainingPurse / Math.max(1, f.initialPurse) * 100);
      if (f.squadCount >= room.rules.minSquadSize && savedPct > bestPurseSavedPct) {
        bestPurseSavedPct = savedPct;
      }
      for (const lot of room.lots) {
        if (lot.status === "sold" && lot.soldToFranchiseId === f.id && lot.player.market.playerTier === "Elite") {
          eliteSignings += 1;
        }
      }
    }
    const franchiseConfigured = Boolean(user.franchiseName && user.franchiseCity);
    return [
      {
        id: "ach-founding",
        code: "FOUNDING_OWNER",
        name: "Founding Owner",
        description: "Register and activate your franchise ownership charter.",
        category: "Ownership",
        xpReward: 100,
        reputationReward: 50,
        unlocked: true,
        progressCurrent: 1,
        progressTarget: 1
      },
      {
        id: "ach-architect",
        code: "CLUBHOUSE_ARCHITECT",
        name: "Clubhouse Architect",
        description: "Establish a custom franchise name, home city, and emblem.",
        category: "Ownership",
        xpReward: 150,
        reputationReward: 75,
        unlocked: franchiseConfigured,
        progressCurrent: franchiseConfigured ? 1 : 0,
        progressTarget: 1
      },
      {
        id: "ach-hammer",
        code: "FIRST_HAMMER",
        name: "First Victory Hammer",
        description: "Complete your first live player auction room.",
        category: "Auctions",
        xpReward: 250,
        reputationReward: 100,
        unlocked: completedRooms.length >= 1,
        progressCurrent: Math.min(1, completedRooms.length),
        progressTarget: 1
      },
      {
        id: "ach-roster",
        code: "SQUAD_BUILDER",
        name: "Franchise Squad Builder",
        description: "Acquire at least 5 players across completed auction rooms.",
        category: "Auctions",
        xpReward: 300,
        reputationReward: 125,
        unlocked: totalSignings >= 5,
        progressCurrent: Math.min(5, totalSignings),
        progressTarget: 5
      },
      {
        id: "ach-marquee",
        code: "MARQUEE_COLLECTOR",
        name: "Marquee Collector",
        description: "Outbid rival franchises to win an Elite-tier player.",
        category: "Auctions",
        xpReward: 400,
        reputationReward: 160,
        unlocked: eliteSignings >= 1,
        progressCurrent: Math.min(1, eliteSignings),
        progressTarget: 1
      },
      {
        id: "ach-purse",
        code: "PURSE_STRATEGIST",
        name: "Purse Strategist",
        description: "Finish a valid auction squad while preserving 20%+ of starting purse.",
        category: "Auctions",
        xpReward: 350,
        reputationReward: 140,
        unlocked: bestPurseSavedPct >= 20,
        progressCurrent: Math.min(20, bestPurseSavedPct),
        progressTarget: 20
      },
      {
        id: "ach-challenger",
        code: "CHALLENGE_CONTENDER",
        name: "Challenge Contender",
        description: "Pass at least 1 Challenge Arena scenario.",
        category: "Challenges",
        xpReward: 400,
        reputationReward: 175,
        unlocked: challengesPassedCount >= 1,
        progressCurrent: Math.min(1, challengesPassedCount),
        progressTarget: 1
      },
      {
        id: "ach-veteran",
        code: "SEASONED_OWNER",
        name: "Seasoned Franchise Executive",
        description: "Reach Owner Career Level 3 through auctions and challenges.",
        category: "Progression",
        xpReward: 500,
        reputationReward: 250,
        unlocked: user.careerLevel >= 3,
        progressCurrent: Math.min(3, user.careerLevel),
        progressTarget: 3
      }
    ];
  }
  // ---- Main Game Hub Projection ----
  getGameHubDashboardData(user) {
    this.seedStarterNotificationsIfNeeded(user);
    const detailedRooms = auctionEngine.getDetailedUserAuctionRooms(user.id);
    const recentAuctions = detailedRooms.slice(0, 5).map((r) => r.summary);
    const continueRoom = detailedRooms.find(
      (r) => r.summary.status === "in_progress" || r.summary.status === "paused" || r.summary.status === "lobby"
    )?.summary ?? null;
    const attempts = auctionEngine.listChallengeAttemptsForUser(user.id);
    const passedChallengeIds = new Set(
      attempts.filter((a) => a.status === "completed" || a.status === "reward_claimed").map((a) => a.challengeId)
    );
    const completedRooms = detailedRooms.filter((r) => r.summary.status === "completed");
    let playersAcquiredTotal = 0;
    for (const r of detailedRooms) {
      const f = r.franchises.find((fr) => fr.ownerUserId === user.id);
      if (f) playersAcquiredTotal += f.squadCount;
    }
    const achievements = this.computeAchievements(user, detailedRooms, passedChallengeIds.size);
    const notifications = this.listNotificationsForUser(user.id);
    const unreadNotificationsCount = notifications.filter((n) => !n.isRead).length;
    const xpGoal = user.careerLevel * 500;
    const xpProgressPct = Math.min(100, Math.round(user.careerXp / Math.max(1, xpGoal) * 100));
    const visibleCodes = new Set(this.homeConfig.visibleLeagueCodes);
    const visibleLeagues = GLOBAL_LEAGUES_PREVIEW.filter(
      (l) => visibleCodes.size === 0 || visibleCodes.has(l.code)
    );
    const unlockedLeaguesCount = visibleLeagues.filter(
      (l) => user.careerLevel >= l.unlockedAtLevel
    ).length;
    const recentActivity = [];
    for (const r of detailedRooms.slice(0, 4)) {
      const f = r.franchises.find((fr) => fr.ownerUserId === user.id);
      recentActivity.push({
        id: `act-room-${r.summary.id}`,
        title: r.summary.status === "completed" ? `Completed ${r.summary.title}` : `Entered ${r.summary.title}`,
        detail: f ? `${f.franchiseName} \xB7 ${f.squadCount} signing(s) \xB7 Room ${r.summary.roomCode}` : `Room ${r.summary.roomCode}`,
        timestamp: r.summary.completedAt ?? r.summary.startedAt ?? r.summary.createdAt,
        route: `/auctions/${r.summary.id}`,
        category: "auction"
      });
    }
    if (user.franchiseName) {
      recentActivity.push({
        id: `act-franchise-${user.id}`,
        title: `Franchise Chartered: ${user.franchiseName}`,
        detail: `${user.franchiseCity || "Global Circuit"} \xB7 Preferred region ${user.preferredRegion}`,
        timestamp: user.updatedAt,
        route: "/franchise",
        category: "franchise"
      });
    }
    recentActivity.push({
      id: `act-account-${user.id}`,
      title: "Owner Charter Activated",
      detail: `Career Level ${user.careerLevel} \xB7 ${user.reputationPoints} Reputation`,
      timestamp: user.createdAt,
      route: "/career",
      category: "career"
    });
    recentActivity.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    const allChallenges = auctionEngine.listChallenges(false);
    const featuredChallenge = allChallenges.find((c) => c.id === this.homeConfig.featuredChallengeId) ?? allChallenges[0] ?? null;
    const { items: publishedPool } = playerStore.queryPublicPlayers({
      category: "all",
      page: 1,
      pageSize: 60
    });
    const sortedByOvr = [...publishedPool].sort(
      (a, b) => b.ratings.overallRating - a.ratings.overallRating
    );
    const pickedFeatured = [];
    const seenIds = /* @__PURE__ */ new Set();
    const configuredIds = this.homeConfig.featuredPlayerIds ?? [];
    for (const id of configuredIds) {
      const match = publishedPool.find((p) => p.id === id);
      if (match && !seenIds.has(match.id)) {
        pickedFeatured.push(match);
        seenIds.add(match.id);
      }
      if (pickedFeatured.length >= 6) break;
    }
    const desiredRoles = [
      "Batter",
      "Fast Bowler",
      "Batting All-rounder",
      "Wicketkeeper Batter",
      "Spin Bowler",
      "Bowling All-rounder"
    ];
    for (const r of desiredRoles) {
      if (pickedFeatured.length >= 6) break;
      const match = sortedByOvr.find((p) => p.primaryRole === r && !seenIds.has(p.id));
      if (match) {
        pickedFeatured.push(match);
        seenIds.add(match.id);
      }
    }
    for (const p of sortedByOvr) {
      if (pickedFeatured.length >= 6) break;
      if (!seenIds.has(p.id)) {
        pickedFeatured.push(p);
        seenIds.add(p.id);
      }
    }
    const starterLeague = GLOBAL_LEAGUES_PREVIEW.find((l) => l.status === "Starter") ?? GLOBAL_LEAGUES_PREVIEW[0];
    const franchiseOverviewSummary = franchiseOverviewSummaryProvider ? franchiseOverviewSummaryProvider(user) : {
      squadCount: 0,
      maxSquadSize: 22,
      overallStrength: 0,
      chemistryScore: 0,
      remainingPurse: 12e6,
      currency: "USD",
      hasPlayingXI: false
    };
    const activeTournamentsList = tournamentListProvider ? tournamentListProvider(user) : [];
    const careerProjection = careerSummaryProvider ? careerSummaryProvider(user) : { activeCareerSave: null, careerSavesCount: 0, trophiesCount: 0 };
    const onlinePresenceSummary = socialSummaryProvider ? socialSummaryProvider(user) : {
      onlineOwnersCount: 1,
      friendsOnlineCount: 0,
      pendingFriendRequestsCount: 0,
      pendingInvitesCount: 0,
      unreadSocialCount: 0
    };
    const onlineLeaguesPreview = onlineLeaguesProvider ? onlineLeaguesProvider() : [];
    const upcomingOnlineMatches = activeTournamentsList.filter((t) => Boolean(t.nextMatchId)).slice(0, 4).map((t) => ({
      matchId: t.nextMatchId,
      tournamentId: t.id,
      tournamentName: t.name,
      leagueCode: t.leagueName,
      opponentName: t.nextMatchLabel || "Scheduled Fixture",
      cricketFormat: t.cricketFormat,
      stageLabel: t.stageLabel,
      competitionMode: "online_casual"
    }));
    return {
      homeConfig: this.homeConfig,
      activeEvents: this.listEvents(false),
      notifications,
      unreadNotificationsCount,
      achievements,
      careerSummary: {
        level: user.careerLevel,
        xp: user.careerXp,
        xpGoal,
        xpProgressPct,
        reputation: user.reputationPoints,
        auctionsPlayed: detailedRooms.length,
        auctionsCompleted: completedRooms.length,
        playersAcquiredTotal,
        challengesCompleted: passedChallengeIds.size,
        unlockedLeaguesCount,
        totalLeaguesCount: onlineLeaguesPreview.length > 0 ? onlineLeaguesPreview.length : visibleLeagues.length
      },
      activeCareerSave: careerProjection.activeCareerSave,
      careerSavesCount: careerProjection.careerSavesCount,
      trophiesCount: careerProjection.trophiesCount,
      continueAuction: continueRoom,
      recentAuctions,
      recentActivity: recentActivity.slice(0, 6),
      publicMultiplayerRoomsCount: auctionEngine.listPublicMultiplayerRooms().length,
      featuredChallenge,
      challengeCount: allChallenges.length,
      activeChallengesPreview: allChallenges.slice(0, 3),
      availableLeaguesCount: onlineLeaguesPreview.length > 0 ? onlineLeaguesPreview.length : visibleLeagues.length,
      starterLeagueName: starterLeague?.name ?? "Big Bash League",
      achievementsUnlockedCount: achievements.filter((a) => a.unlocked).length,
      featuredPlayers: pickedFeatured,
      franchiseOverviewSummary,
      activeTournamentsList,
      activeTournament: activeTournamentProvider ? activeTournamentProvider(user) : null,
      competitiveProfile: competitiveRankStore.getSnapshot(user.id),
      onlinePresenceSummary,
      onlineLeaguesPreview,
      upcomingOnlineMatches,
      activeMatchmakingTicket: matchmakingTicketProvider ? matchmakingTicketProvider(user.id) : null
    };
  }
  // ---- Franchise HQ Projection ----
  getFranchiseHeadquartersData(user) {
    const detailedRooms = auctionEngine.getDetailedUserAuctionRooms(user.id);
    const activeRoom = detailedRooms.find(
      (r) => r.summary.status === "in_progress" || r.summary.status === "paused" || r.summary.status === "lobby"
    ) ?? null;
    const latestCompleted = detailedRooms.find((r) => r.summary.status === "completed") ?? null;
    const squadRoster = [];
    const recentTransactions = [];
    const roleBreakdown = emptyRoleCounts2();
    let totalInitialPurse = 0;
    let totalSpent = 0;
    let totalRemaining = 0;
    let currency = "USD";
    let highestSigningName = null;
    let highestSigningPrice = 0;
    const referenceRoom = activeRoom ?? latestCompleted;
    if (referenceRoom) {
      const f = referenceRoom.franchises.find((fr) => fr.ownerUserId === user.id);
      if (f) {
        totalInitialPurse = f.initialPurse;
        totalSpent = f.totalSpent;
        totalRemaining = f.remainingPurse;
        currency = referenceRoom.rules.currency;
      }
    }
    for (const room of detailedRooms) {
      const f = room.franchises.find((fr) => fr.ownerUserId === user.id);
      if (!f) continue;
      for (const lot of room.lots) {
        if (lot.status === "sold" && lot.soldToFranchiseId === f.id && lot.soldPrice !== null) {
          roleBreakdown[lot.player.primaryRole] = (roleBreakdown[lot.player.primaryRole] ?? 0) + 1;
          squadRoster.push({
            player: lot.player,
            purchasePrice: lot.soldPrice,
            currency: room.rules.currency,
            auctionTitle: room.summary.title,
            auctionId: room.summary.id,
            acquiredAt: room.summary.completedAt ?? room.summary.startedAt ?? room.summary.createdAt
          });
          recentTransactions.push({
            id: `${room.summary.id}:${lot.id}`,
            playerName: lot.player.fullName,
            role: lot.player.primaryRole,
            amount: lot.soldPrice,
            currency: room.rules.currency,
            auctionTitle: room.summary.title,
            timestamp: room.summary.completedAt ?? room.summary.createdAt
          });
          if (lot.soldPrice > highestSigningPrice) {
            highestSigningPrice = lot.soldPrice;
            highestSigningName = lot.player.fullName;
          }
        }
      }
    }
    const avgSigningCost = squadRoster.length > 0 ? Math.round(
      squadRoster.reduce((acc, s) => acc + s.purchasePrice, 0) / squadRoster.length
    ) : 0;
    const purseUtilizationPct = totalInitialPurse > 0 ? Math.round(totalSpent / totalInitialPurse * 100) : 0;
    return {
      profile: user,
      activeAuction: activeRoom?.summary ?? null,
      latestCompletedAuction: latestCompleted?.summary ?? null,
      squadRoster,
      financialSummary: {
        totalInitialPurse,
        totalSpent,
        totalRemaining,
        currency,
        avgSigningCost,
        highestSigningName,
        highestSigningPrice,
        purseUtilizationPct
      },
      roleBreakdown,
      recentTransactions: recentTransactions.slice(0, 20)
    };
  }
  getAdminAnalytics() {
    const globalStats = auctionEngine.getGlobalAnalyticsData();
    return {
      ...globalStats,
      aiMetrics: aiPerformanceService.getPersonaPerformanceMetrics(),
      recentAiDecisions: aiPerformanceService.listDecisionLogs({ limit: 35 })
    };
  }
};
var gameHubStore = new GameHubStore();

// server/franchiseHqStore.ts
import crypto9 from "node:crypto";
var xiPlayerEligibilityProvider = null;
function registerXiPlayerEligibilityProvider(fn) {
  xiPlayerEligibilityProvider = fn;
}
function emptyRoleCounts3() {
  return {
    Batter: 0,
    "Wicketkeeper Batter": 0,
    "Batting All-rounder": 0,
    "Bowling All-rounder": 0,
    "Fast Bowler": 0,
    "Spin Bowler": 0
  };
}
var FranchiseHqStore = class {
  constructor() {
    this.squadRules = /* @__PURE__ */ new Map();
    this.assignmentsByUser = /* @__PURE__ */ new Map();
    this.transactionsByUser = /* @__PURE__ */ new Map();
    this.releasesByUser = /* @__PURE__ */ new Map();
    this.lineupsByUser = /* @__PURE__ */ new Map();
    this.strategiesByUser = /* @__PURE__ */ new Map();
    this.pursesByUser = /* @__PURE__ */ new Map();
    this.syncedAuctionKeys = /* @__PURE__ */ new Set();
    this.seedLeagueRules();
    auctionEngine.onAuctionCompleted((room) => {
      this.ingestCompletedAuction(room);
    });
  }
  seedLeagueRules() {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    for (const league of GLOBAL_LEAGUES_PREVIEW) {
      const preset = LEAGUE_AUCTION_PRESETS[league.code] ?? LEAGUE_AUCTION_PRESETS.AUS;
      this.squadRules.set(league.code, {
        leagueCode: league.code,
        leagueName: league.name,
        seasonLabel: "Season I",
        currency: preset.currency,
        startingPurse: preset.defaultPurse,
        minReservePerSlot: preset.minReservePerSlot,
        minSquadSize: 11,
        maxSquadSize: 22,
        maxOverseas: league.code === "IPL" || league.code === "IND" ? 8 : Math.max(3, preset.defaultOverseasCap),
        playingXISize: 11,
        minWicketkeepers: 1,
        minBowlers: 3,
        maxSubstitutes: 4,
        allowImpactPlayer: true,
        allowPlayerRelease: true,
        releaseRefundPct: 80,
        updatedByEmail: null,
        updatedAt: now
      });
    }
  }
  resolveLeagueCode(leagueCode) {
    const legacyAliases = {
      AUS: "BBL",
      IND: "IPL",
      ENG: "THE_HUNDRED",
      PAK: "PSL",
      RSA: "SA20",
      WI: "CPL",
      SL: "LPL",
      BAN: "BPL",
      UAE: "ILT20",
      USA: "MLC"
    };
    const raw = (leagueCode ?? "").trim().toUpperCase();
    if (!raw) return "BBL";
    if (this.squadRules.has(raw)) return raw;
    return legacyAliases[raw] ?? raw;
  }
  // ---- League Rules Admin ----
  listLeagueSquadRules() {
    return Array.from(this.squadRules.values());
  }
  getLeagueSquadRule(leagueCode) {
    const resolved = this.resolveLeagueCode(leagueCode);
    const rule = this.squadRules.get(resolved) ?? this.squadRules.get("BBL") ?? this.squadRules.get("IPL") ?? this.squadRules.values().next().value;
    if (!rule) {
      throw new Error("No league squad rules initialized");
    }
    return rule;
  }
  updateLeagueSquadRule(leagueCode, patch, actorEmail) {
    const existing = this.squadRules.get(this.resolveLeagueCode(leagueCode));
    if (!existing) return null;
    const minSquadSize = Math.max(5, Math.min(20, Math.round(patch.minSquadSize ?? existing.minSquadSize)));
    const maxSquadSize = Math.max(minSquadSize, Math.min(30, Math.round(patch.maxSquadSize ?? existing.maxSquadSize)));
    const playingXISize = Math.max(6, Math.min(11, Math.round(patch.playingXISize ?? existing.playingXISize)));
    const updated = {
      ...existing,
      ...patch,
      leagueCode: existing.leagueCode,
      startingPurse: Math.max(5e5, Math.round(patch.startingPurse ?? existing.startingPurse)),
      minReservePerSlot: Math.max(25e3, Math.round(patch.minReservePerSlot ?? existing.minReservePerSlot)),
      minSquadSize,
      maxSquadSize,
      maxOverseas: Math.max(1, Math.min(maxSquadSize, Math.round(patch.maxOverseas ?? existing.maxOverseas))),
      playingXISize,
      minWicketkeepers: Math.max(1, Math.min(3, Math.round(patch.minWicketkeepers ?? existing.minWicketkeepers))),
      minBowlers: Math.max(2, Math.min(6, Math.round(patch.minBowlers ?? existing.minBowlers))),
      maxSubstitutes: Math.max(0, Math.min(7, Math.round(patch.maxSubstitutes ?? existing.maxSubstitutes))),
      releaseRefundPct: Math.max(0, Math.min(100, Math.round(patch.releaseRefundPct ?? existing.releaseRefundPct))),
      updatedByEmail: actorEmail,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.squadRules.set(leagueCode, updated);
    return updated;
  }
  // ---- Auction -> Franchise HQ Ingestion ----
  ingestCompletedAuction(room) {
    const rules = this.getLeagueSquadRule(room.summary.leagueCode);
    for (const franchise of room.franchises) {
      if (!franchise.ownerUserId) continue;
      const userId = franchise.ownerUserId;
      const purse = this.getOrCreatePurse(userId, room.summary.leagueCode);
      if (room.rules.startingPurse > purse.startingPurse) {
        const diff = room.rules.startingPurse - purse.startingPurse;
        purse.startingPurse = room.rules.startingPurse;
        purse.remainingPurse += diff;
        purse.currency = room.rules.currency;
      }
      const wonLots = room.lots.filter(
        (l) => l.status === "sold" && l.soldToFranchiseId === franchise.id && l.soldPrice !== null
      );
      for (const lot of wonLots) {
        const syncKey = `${userId}:${room.summary.id}:${lot.playerId}`;
        if (this.syncedAuctionKeys.has(syncKey)) continue;
        this.syncedAuctionKeys.add(syncKey);
        const price = Math.max(0, lot.soldPrice ?? lot.basePrice);
        const list = this.assignmentsByUser.get(userId) ?? [];
        const assignment = {
          id: crypto9.randomUUID(),
          userId,
          franchiseId: franchise.id,
          player: lot.player,
          leagueCode: room.summary.leagueCode || rules.leagueCode,
          seasonLabel: room.summary.seasonLabel || "Season I",
          auctionId: room.summary.id,
          auctionTitle: room.summary.title,
          purchasePrice: price,
          currency: room.rules.currency,
          status: "active",
          acquiredAt: room.summary.completedAt || (/* @__PURE__ */ new Date()).toISOString(),
          releasedAt: null,
          releaseReason: null,
          refundAmount: 0
        };
        list.unshift(assignment);
        this.assignmentsByUser.set(userId, list);
        if (purse.remainingPurse < price) {
          purse.startingPurse += price - purse.remainingPurse;
          purse.remainingPurse = price;
        }
        purse.remainingPurse = Math.max(0, purse.remainingPurse - price);
        purse.spentAmount += price;
        purse.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
        this.pushTransaction(userId, {
          type: "acquisition",
          direction: "debit",
          amount: price,
          balanceAfter: purse.remainingPurse,
          currency: room.rules.currency,
          playerId: lot.playerId,
          playerName: lot.player.fullName,
          role: lot.player.primaryRole,
          auctionId: room.summary.id,
          auctionTitle: room.summary.title,
          notes: `Signed in ${room.summary.title} (${room.summary.roomCode}).`
        });
      }
    }
  }
  syncCompletedRoomsForUser(userId) {
    const detailed = auctionEngine.getDetailedUserAuctionRooms(userId);
    for (const room of detailed) {
      if (room.summary.status === "completed") {
        this.ingestCompletedAuction(room);
      }
    }
  }
  getOrCreatePurse(userId, preferredLeagueCode = "BBL") {
    let purse = this.pursesByUser.get(userId);
    if (!purse) {
      const rules = this.getLeagueSquadRule(preferredLeagueCode);
      purse = {
        leagueCode: rules.leagueCode,
        startingPurse: rules.startingPurse,
        remainingPurse: rules.startingPurse,
        spentAmount: 0,
        refundedAmount: 0,
        currency: rules.currency,
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      this.pursesByUser.set(userId, purse);
    }
    return purse;
  }
  pushTransaction(userId, tx) {
    const entry = {
      ...tx,
      id: crypto9.randomUUID(),
      userId,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    const list = this.transactionsByUser.get(userId) ?? [];
    list.unshift(entry);
    if (list.length > 300) list.length = 300;
    this.transactionsByUser.set(userId, list);
    return entry;
  }
  // ---- Assignments & Queries ----
  listActiveAssignments(userId) {
    this.syncCompletedRoomsForUser(userId);
    return (this.assignmentsByUser.get(userId) ?? []).filter((a) => a.status === "active");
  }
  listAllAssignments(userId) {
    this.syncCompletedRoomsForUser(userId);
    return this.assignmentsByUser.get(userId) ?? [];
  }
  getAssignmentByPlayerOrId(userId, idOrPlayerId) {
    this.syncCompletedRoomsForUser(userId);
    const list = this.assignmentsByUser.get(userId) ?? [];
    return list.find((a) => a.id === idOrPlayerId || a.player.id === idOrPlayerId) ?? null;
  }
  // Admin inspection helper for adding or releasing an assignment safely
  adminAdjustFranchisePurse(userId, deltaAmount, notes) {
    const purse = this.getOrCreatePurse(userId);
    const nextBalance = purse.remainingPurse + Math.round(deltaAmount);
    if (nextBalance < 0) {
      throw new Error("NEGATIVE_PURSE_REJECTED");
    }
    if (deltaAmount >= 0) {
      purse.startingPurse += Math.round(deltaAmount);
    }
    purse.remainingPurse = nextBalance;
    purse.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    this.pushTransaction(userId, {
      type: "retention_adjustment",
      direction: deltaAmount >= 0 ? "credit" : "debit",
      amount: Math.abs(Math.round(deltaAmount)),
      balanceAfter: purse.remainingPurse,
      currency: purse.currency,
      playerId: null,
      playerName: null,
      role: null,
      auctionId: null,
      auctionTitle: "Admin Governance",
      notes: notes || "Administrator purse adjustment"
    });
    return purse;
  }
  debitPurseForOperation(userId, amount, notes, playerMeta) {
    const cleanAmount = Math.max(0, Math.round(amount));
    const purse = this.getOrCreatePurse(userId);
    if (cleanAmount > purse.remainingPurse) {
      throw new Error("INSUFFICIENT_PURSE");
    }
    if (cleanAmount === 0) {
      return { remainingPurse: purse.remainingPurse, currency: purse.currency };
    }
    purse.remainingPurse = Math.max(0, purse.remainingPurse - cleanAmount);
    purse.spentAmount += cleanAmount;
    purse.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    this.pushTransaction(userId, {
      type: "retention_adjustment",
      direction: "debit",
      amount: cleanAmount,
      balanceAfter: purse.remainingPurse,
      currency: purse.currency,
      playerId: playerMeta?.playerId ?? null,
      playerName: playerMeta?.playerName ?? null,
      role: playerMeta?.role ?? null,
      auctionId: null,
      auctionTitle: "Franchise Operations",
      notes
    });
    return { remainingPurse: purse.remainingPurse, currency: purse.currency };
  }
  applyTrainingAttributeUpdates(userId, playerId, attributeDeltas, fitnessCondition) {
    const list = this.assignmentsByUser.get(userId) ?? [];
    let updated = false;
    for (const a of list) {
      if (a.player.id !== playerId || a.status !== "active") continue;
      const mergedAttrs = normalizeAttributes(
        {
          ...a.player.attributes,
          ...Object.fromEntries(
            Object.entries(attributeDeltas).map(([k, delta]) => [
              k,
              Math.max(20, Math.min(99, (a.player.attributes[k] ?? 50) + (delta ?? 0)))
            ])
          )
        },
        a.player.primaryRole
      );
      a.player = {
        ...a.player,
        attributes: mergedAttrs,
        ratings: calculatePlayerRatings(a.player.primaryRole, mergedAttrs),
        form: fitnessCondition ? { ...a.player.form, fitnessCondition } : a.player.form
      };
      updated = true;
    }
    return updated;
  }
  getPurseSnapshot(userId) {
    return this.getOrCreatePurse(userId);
  }
  // ---- Squad Balance Analysis ----
  computeSquadBalance(assignments, rules) {
    const roleCounts = emptyRoleCounts3();
    let overseasCount = 0;
    let domesticCount = 0;
    let ovrSum = 0;
    let batSum = 0;
    let bowlSum = 0;
    let fieldSum = 0;
    let topOrder = 0;
    let middleOrder = 0;
    let finishers = 0;
    let wicketkeepers = 0;
    let allRounders = 0;
    let paceBowlers = 0;
    let spinBowlers = 0;
    let powerplayBowlers = 0;
    let deathBowlers = 0;
    for (const a of assignments) {
      const p = a.player;
      roleCounts[p.primaryRole] = (roleCounts[p.primaryRole] ?? 0) + 1;
      if (p.market.overseasClassification === "Overseas") overseasCount += 1;
      else domesticCount += 1;
      ovrSum += p.ratings.overallRating;
      batSum += p.ratings.battingRating;
      bowlSum += p.ratings.bowlingRating;
      fieldSum += p.ratings.fieldingRating;
      if (p.primaryRole === "Wicketkeeper Batter" || p.secondaryRole === "Wicketkeeper Batter") {
        wicketkeepers += 1;
      }
      if (p.primaryRole === "Batting All-rounder" || p.primaryRole === "Bowling All-rounder") {
        allRounders += 1;
      }
      if (p.primaryRole === "Fast Bowler") {
        paceBowlers += 1;
        if (p.attributes.powerplayBowling >= 72 || p.attributes.bowlingAccuracy >= 74) powerplayBowlers += 1;
        if (p.attributes.deathBowling >= 72 || p.attributes.yorkerAbility >= 72) deathBowlers += 1;
      } else if (p.primaryRole === "Spin Bowler") {
        spinBowlers += 1;
        if (p.attributes.economyControl >= 74 || p.attributes.powerplayBowling >= 70) powerplayBowlers += 1;
        if (p.attributes.deathBowling >= 70) deathBowlers += 1;
      } else if (p.primaryRole === "Bowling All-rounder") {
        if (p.bowlingStyle.toLowerCase().includes("spin") || p.bowlingStyle.toLowerCase().includes("orthodox") || p.bowlingStyle.toLowerCase().includes("leg")) {
          spinBowlers += 1;
        } else {
          paceBowlers += 1;
        }
      }
      if (p.primaryRole === "Batter" || p.primaryRole === "Wicketkeeper Batter") {
        if (p.attributes.timing >= 74 && p.attributes.battingConsistency >= 70) topOrder += 1;
        else middleOrder += 1;
        if (p.attributes.finishingAbility >= 72 || p.attributes.powerHitting >= 76) finishers += 1;
      } else if (p.primaryRole === "Batting All-rounder") {
        middleOrder += 1;
        if (p.attributes.finishingAbility >= 72 || p.attributes.powerHitting >= 74) finishers += 1;
      }
    }
    const n = assignments.length;
    const overallStrength = n > 0 ? Math.round(ovrSum / n) : 0;
    const battingStrength = n > 0 ? Math.round(batSum / n) : 0;
    const bowlingStrength = n > 0 ? Math.round(bowlSum / n) : 0;
    const fieldingStrength = n > 0 ? Math.round(fieldSum / n) : 0;
    const completionPct = Math.min(100, Math.round(n / Math.max(1, rules.minSquadSize) * 100));
    const alerts = [];
    const missingRoles = [];
    if (n === 0) {
      alerts.push({
        severity: "warning",
        code: "EMPTY_SQUAD",
        message: "No players currently assigned. Enter Solo, Multiplayer, or Challenge Auctions to build your squad."
      });
    } else {
      if (n < rules.minSquadSize) {
        alerts.push({
          severity: "warning",
          code: "BELOW_MIN_SQUAD",
          message: `Squad currently holds ${n}/${rules.minSquadSize} minimum players required for ${rules.leagueName}.`
        });
      }
      if (wicketkeepers < rules.minWicketkeepers) {
        missingRoles.push("Wicketkeeper Batter");
        alerts.push({
          severity: "critical",
          code: "NO_WICKETKEEPER",
          message: `Your franchise needs at least ${rules.minWicketkeepers} specialist wicketkeeper (${wicketkeepers} active).`
        });
      }
      if (paceBowlers < 2) {
        missingRoles.push("Fast Bowler");
        alerts.push({
          severity: "warning",
          code: "LOW_PACE_DEPTH",
          message: `Your franchise needs another quality fast bowler (${paceBowlers}/2 recommended pace options).`
        });
      }
      if (spinBowlers < 1) {
        missingRoles.push("Spin Bowler");
        alerts.push({
          severity: "warning",
          code: "NO_SPIN_OPTION",
          message: "No dedicated spin bowler in the active squad."
        });
      }
      if (finishers < 1 && n >= 4) {
        alerts.push({
          severity: "info",
          code: "THIN_FINISHERS",
          message: "Lower-middle order finishing power is thin; scout high-finishing batters or all-rounders."
        });
      }
      if (overseasCount > rules.maxOverseas) {
        alerts.push({
          severity: "critical",
          code: "OVERSEAS_OVER_LIMIT",
          message: `Overseas limit exceeded (${overseasCount}/${rules.maxOverseas}). Release an overseas player or adjust lineup selection.`
        });
      } else if (overseasCount === rules.maxOverseas) {
        alerts.push({
          severity: "info",
          code: "OVERSEAS_FULL",
          message: `Overseas cap reached (${overseasCount}/${rules.maxOverseas}). Prioritize domestic signings next.`
        });
      }
    }
    if (alerts.length === 0) {
      alerts.push({
        severity: "good",
        code: "BALANCED_SQUAD",
        message: `Squad meets all positional balance and overseas rules for ${rules.leagueName}.`
      });
    }
    return {
      leagueCode: rules.leagueCode,
      squadCount: n,
      minSquadSize: rules.minSquadSize,
      maxSquadSize: rules.maxSquadSize,
      overseasCount,
      maxOverseas: rules.maxOverseas,
      domesticCount,
      completionPct,
      overallStrength,
      battingStrength,
      bowlingStrength,
      fieldingStrength,
      roleCounts,
      depthCounts: {
        topOrder,
        middleOrder,
        finishers,
        wicketkeepers,
        allRounders,
        paceBowlers,
        spinBowlers,
        powerplayBowlers,
        deathBowlers
      },
      alerts,
      missingRoles
    };
  }
  // ---- Playing XI Validation & Persistence ----
  listPlayingXIs(userId) {
    const activeAssignments = this.listActiveAssignments(userId);
    const activeSet = new Set(activeAssignments.map((a) => a.id));
    const list = this.lineupsByUser.get(userId) ?? [];
    return list.map((lineup) => {
      const rules = this.getLeagueSquadRule(lineup.leagueCode);
      const validSlots = lineup.slots.filter((s) => activeSet.has(s.assignmentId));
      const errors = this.validatePlayingXIInput(
        activeAssignments,
        {
          slots: validSlots,
          substituteAssignmentIds: lineup.substituteAssignmentIds.filter((id) => activeSet.has(id)),
          impactAssignmentId: lineup.impactAssignmentId && activeSet.has(lineup.impactAssignmentId) ? lineup.impactAssignmentId : null
        },
        rules
      );
      return {
        ...lineup,
        slots: validSlots,
        validationErrors: errors
      };
    });
  }
  validatePlayingXIInput(activeAssignments, input, rules) {
    const errors = [];
    const byId = new Map(activeAssignments.map((a) => [a.id, a]));
    if (input.slots.length !== rules.playingXISize) {
      errors.push(
        `Playing XI must contain exactly ${rules.playingXISize} active players (currently ${input.slots.length}).`
      );
    }
    const seenIds = /* @__PURE__ */ new Set();
    const seenOrders = /* @__PURE__ */ new Set();
    let captains = 0;
    let viceCaptains = 0;
    let keepers = 0;
    let bowlers = 0;
    let overseas = 0;
    for (const slot of input.slots) {
      const assignment = byId.get(slot.assignmentId);
      if (!assignment) {
        errors.push(`Slot #${slot.order} references a player who is not active in your squad.`);
        continue;
      }
      if (seenIds.has(slot.assignmentId)) {
        errors.push(`Duplicate player ${assignment.player.displayName} selected in Playing XI.`);
      }
      seenIds.add(slot.assignmentId);
      if (slot.order < 1 || slot.order > rules.playingXISize || seenOrders.has(slot.order)) {
        errors.push(`Invalid or duplicate batting order position #${slot.order}.`);
      }
      seenOrders.add(slot.order);
      if (slot.isCaptain) captains += 1;
      if (slot.isViceCaptain) viceCaptains += 1;
      if (slot.isCaptain && slot.isViceCaptain) {
        errors.push(`${assignment.player.displayName} cannot be both Captain and Vice-Captain.`);
      }
      if (xiPlayerEligibilityProvider) {
        const medCheck = xiPlayerEligibilityProvider(assignment.userId, assignment.player.id);
        if (medCheck && !medCheck.eligible) {
          errors.push(
            `${assignment.player.displayName} is medically unavailable (${medCheck.reason || "Injured / Rehab"}).`
          );
        }
      }
      const p = assignment.player;
      if (p.market.overseasClassification === "Overseas") {
        overseas += 1;
      }
      if (slot.isWicketkeeper || p.primaryRole === "Wicketkeeper Batter" || p.secondaryRole === "Wicketkeeper Batter") {
        if (slot.isWicketkeeper) keepers += 1;
      }
      if (slot.isBowlingOption || ["Fast Bowler", "Spin Bowler", "Bowling All-rounder", "Batting All-rounder"].includes(p.primaryRole)) {
        if (slot.isBowlingOption) bowlers += 1;
      }
    }
    if (captains !== 1) {
      errors.push(`Exactly 1 Captain must be designated (currently ${captains}).`);
    }
    if (viceCaptains !== 1) {
      errors.push(`Exactly 1 Vice-Captain must be designated (currently ${viceCaptains}).`);
    }
    if (keepers < rules.minWicketkeepers) {
      errors.push(`At least ${rules.minWicketkeepers} Wicketkeeper must be marked in the XI (currently ${keepers}).`);
    }
    if (bowlers < rules.minBowlers) {
      errors.push(`At least ${rules.minBowlers} Bowling options must be designated (currently ${bowlers}).`);
    }
    if (overseas > rules.maxOverseas) {
      errors.push(
        `Playing XI exceeds league overseas limit (${overseas}/${rules.maxOverseas} allowed in ${rules.leagueName}).`
      );
    }
    if (input.substituteAssignmentIds.length > rules.maxSubstitutes) {
      errors.push(`Maximum ${rules.maxSubstitutes} substitutes allowed.`);
    }
    for (const subId of input.substituteAssignmentIds) {
      if (!byId.has(subId)) {
        errors.push("A selected substitute is not an active squad member.");
      } else if (seenIds.has(subId)) {
        errors.push("A player cannot appear in both the Playing XI and Substitutes.");
      }
    }
    if (input.impactAssignmentId) {
      if (!rules.allowImpactPlayer) {
        errors.push(`${rules.leagueName} rules do not permit an Impact Player slot.`);
      } else if (!byId.has(input.impactAssignmentId)) {
        errors.push("Selected Impact Player is not active in your squad.");
      } else if (seenIds.has(input.impactAssignmentId)) {
        errors.push("Impact Player must come from outside the starting XI.");
      }
    }
    return errors;
  }
  savePlayingXI(userId, payload) {
    const activeAssignments = this.listActiveAssignments(userId);
    const rules = this.getLeagueSquadRule(payload.leagueCode);
    const cleanSlots = [...payload.slots].sort((a, b) => a.order - b.order).map((s, idx) => ({ ...s, order: idx + 1 }));
    const subs = Array.from(new Set(payload.substituteAssignmentIds ?? []));
    const impactId = payload.impactAssignmentId ?? null;
    const errors = this.validatePlayingXIInput(
      activeAssignments,
      { slots: cleanSlots, substituteAssignmentIds: subs, impactAssignmentId: impactId },
      rules
    );
    if (errors.length > 0) {
      const err = new Error(errors[0]);
      err.validationErrors = errors;
      throw err;
    }
    const list = this.lineupsByUser.get(userId) ?? [];
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const makeDefault = payload.isDefault ?? list.length === 0;
    if (makeDefault) {
      for (const l of list) l.isDefault = false;
    }
    const existingIdx = payload.id ? list.findIndex((l) => l.id === payload.id) : -1;
    const saved = {
      id: existingIdx >= 0 ? list[existingIdx].id : crypto9.randomUUID(),
      userId,
      name: payload.name.trim() || "Matchday XI",
      leagueCode: rules.leagueCode,
      isDefault: makeDefault,
      slots: cleanSlots,
      substituteAssignmentIds: subs,
      impactAssignmentId: impactId,
      validationErrors: [],
      updatedAt: now
    };
    if (existingIdx >= 0) list[existingIdx] = saved;
    else list.unshift(saved);
    this.lineupsByUser.set(userId, list);
    return saved;
  }
  // ---- Team Strategy & Explainable Chemistry ----
  getStrategy(userId, leagueCode = "AUS") {
    const existing = this.strategiesByUser.get(userId);
    if (existing) return existing;
    const created = {
      userId,
      leagueCode,
      battingApproach: "Balanced",
      bowlingApproach: "Balanced",
      teamPhilosophy: "Balanced",
      powerplayNote: "Target wicket-taking new-ball discipline while preserving wickets in hand.",
      deathOversNote: "Keep two specialist death options available for overs 17\u201320.",
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.strategiesByUser.set(userId, created);
    return created;
  }
  updateStrategy(userId, patch) {
    const existing = this.getStrategy(userId, patch.leagueCode);
    const updated = {
      ...existing,
      leagueCode: patch.leagueCode ?? existing.leagueCode,
      battingApproach: patch.battingApproach ?? existing.battingApproach,
      bowlingApproach: patch.bowlingApproach ?? existing.bowlingApproach,
      teamPhilosophy: patch.teamPhilosophy ?? existing.teamPhilosophy,
      powerplayNote: typeof patch.powerplayNote === "string" ? patch.powerplayNote.slice(0, 240) : existing.powerplayNote,
      deathOversNote: typeof patch.deathOversNote === "string" ? patch.deathOversNote.slice(0, 240) : existing.deathOversNote,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.strategiesByUser.set(userId, updated);
    return updated;
  }
  computeChemistry(assignments, strategy, balance, lineups) {
    const factors = [];
    if (assignments.length === 0) {
      return {
        overallScore: 40,
        ratingModifier: 0,
        label: "Unassembled Roster",
        factors: [
          {
            key: "role_balance",
            label: "Positional Balance",
            score: 0,
            maxScore: 30,
            explanation: "Sign players across batting, bowling, all-rounder, and keeper roles to establish cohesion."
          },
          {
            key: "strategy_alignment",
            label: "Strategy Alignment",
            score: 15,
            maxScore: 25,
            explanation: `Strategy (${strategy.battingApproach} / ${strategy.bowlingApproach}) saved and ready for squad onboarding.`
          },
          {
            key: "experience_blend",
            label: "Experience Mix",
            score: 10,
            maxScore: 20,
            explanation: "Waiting on active signings to evaluate youth-veteran spread."
          },
          {
            key: "leadership",
            label: "Leadership & XI Clarity",
            score: 15,
            maxScore: 25,
            explanation: "Designate a validated Playing XI, Captain, and Vice-Captain once roster reaches 11 players."
          }
        ],
        simulationNotice: "Strategy and chemistry settings are stored permanently and will feed into the Match Simulation Engine when enabled in Phases 07\u201308."
      };
    }
    let rolePts = 12;
    if (balance.depthCounts.wicketkeepers >= 1) rolePts += 5;
    if (balance.depthCounts.paceBowlers >= 2) rolePts += 5;
    if (balance.depthCounts.spinBowlers >= 1) rolePts += 4;
    if (balance.depthCounts.allRounders >= 1) rolePts += 4;
    factors.push({
      key: "role_balance",
      label: "Positional Balance",
      score: Math.min(30, rolePts),
      maxScore: 30,
      explanation: `Active squad provides ${balance.depthCounts.wicketkeepers} keeper(s), ${balance.depthCounts.paceBowlers} pace, ${balance.depthCounts.spinBowlers} spin, and ${balance.depthCounts.allRounders} all-rounder option(s).`
    });
    let alignPts = 16;
    if (strategy.bowlingApproach === "Pace-focused") {
      alignPts += balance.depthCounts.paceBowlers >= balance.depthCounts.spinBowlers ? 7 : -3;
    } else if (strategy.bowlingApproach === "Spin-focused") {
      alignPts += balance.depthCounts.spinBowlers >= 2 ? 7 : -2;
    } else {
      alignPts += balance.depthCounts.paceBowlers >= 1 && balance.depthCounts.spinBowlers >= 1 ? 7 : 2;
    }
    if (strategy.battingApproach === "Aggressive" && balance.depthCounts.finishers >= 1) {
      alignPts += 2;
    } else if (strategy.battingApproach === "Balanced") {
      alignPts += 2;
    }
    factors.push({
      key: "strategy_alignment",
      label: "Strategy Alignment",
      score: Math.max(8, Math.min(25, alignPts)),
      maxScore: 25,
      explanation: `${strategy.battingApproach} batting & ${strategy.bowlingApproach} bowling plans checked against current squad strengths.`
    });
    const youthCount = assignments.filter((a) => a.player.age <= 24).length;
    const expCount = assignments.filter((a) => a.player.age >= 29).length;
    const starCount = assignments.filter((a) => a.player.market.playerTier === "Elite").length;
    let expPts = 13;
    if (strategy.teamPhilosophy === "Youth development" && youthCount >= 2) expPts += 7;
    else if (strategy.teamPhilosophy === "Experienced" && expCount >= 2) expPts += 7;
    else if (strategy.teamPhilosophy === "Star-driven" && starCount >= 1) expPts += 7;
    else if (youthCount >= 1 && expCount >= 1) expPts += 6;
    factors.push({
      key: "experience_blend",
      label: "Experience & Philosophy Fit",
      score: Math.min(20, expPts),
      maxScore: 20,
      explanation: `${youthCount} emerging talent(s) (<=24y) paired with ${expCount} senior campaigner(s) (>=29y) under ${strategy.teamPhilosophy} philosophy.`
    });
    const validLineup = lineups.find((l) => l.validationErrors.length === 0);
    const leaderPts = validLineup ? 24 : assignments.length >= 11 ? 15 : 10;
    factors.push({
      key: "leadership",
      label: "Leadership & XI Clarity",
      score: leaderPts,
      maxScore: 25,
      explanation: validLineup ? `Validated lineup "${validLineup.name}" designates clear Captain, Vice-Captain, and batting order.` : "Save a validated Playing XI with designated Captain & Vice-Captain to maximize matchday cohesion."
    });
    const overallScore = factors.reduce((acc, f) => acc + f.score, 0);
    const ratingModifier = Math.round((overallScore - 65) / 10 * 10) / 10;
    const label = overallScore >= 85 ? "Cohesive Contender" : overallScore >= 70 ? "Aligned Unit" : overallScore >= 55 ? "Developing Chemistry" : "Rebuilding";
    return {
      overallScore,
      ratingModifier: Math.max(-2.5, Math.min(4, ratingModifier)),
      label,
      factors,
      simulationNotice: "Strategy and chemistry modifiers are modest explainable cohesion factors that take effect once the Match Simulation Engine is enabled."
    };
  }
  // ---- Player Release (Rule-Validated) ----
  releasePlayer(userId, assignmentId, reason) {
    const assignments = this.assignmentsByUser.get(userId) ?? [];
    const target = assignments.find((a) => a.id === assignmentId && a.status === "active");
    if (!target) {
      throw new Error("ASSIGNMENT_NOT_FOUND");
    }
    const rules = this.getLeagueSquadRule(target.leagueCode);
    if (!rules.allowPlayerRelease) {
      throw new Error("PLAYER_RELEASE_DISABLED");
    }
    const activeCount = assignments.filter((a) => a.status === "active").length;
    const purse = this.getOrCreatePurse(userId, target.leagueCode);
    const refundAmount = Math.max(0, Math.round(target.purchasePrice * (rules.releaseRefundPct / 100)));
    target.status = "released";
    target.releasedAt = (/* @__PURE__ */ new Date()).toISOString();
    target.releaseReason = reason.trim() || "Squad optimization release";
    target.refundAmount = refundAmount;
    purse.remainingPurse = Math.max(0, purse.remainingPurse + refundAmount);
    purse.refundedAmount += refundAmount;
    purse.updatedAt = target.releasedAt;
    const releaseRecord = {
      id: crypto9.randomUUID(),
      assignmentId: target.id,
      userId,
      playerId: target.player.id,
      playerName: target.player.fullName,
      role: target.player.primaryRole,
      leagueCode: target.leagueCode,
      purchasePrice: target.purchasePrice,
      refundAmount,
      currency: target.currency,
      reason: target.releaseReason,
      releasedAt: target.releasedAt
    };
    const releases = this.releasesByUser.get(userId) ?? [];
    releases.unshift(releaseRecord);
    this.releasesByUser.set(userId, releases);
    this.pushTransaction(userId, {
      type: "release_refund",
      direction: "credit",
      amount: refundAmount,
      balanceAfter: purse.remainingPurse,
      currency: target.currency,
      playerId: target.player.id,
      playerName: target.player.fullName,
      role: target.player.primaryRole,
      auctionId: target.auctionId,
      auctionTitle: target.auctionTitle,
      notes: `Released from active squad (${rules.releaseRefundPct}% purse refund). Reason: ${target.releaseReason}. Remaining active squad: ${activeCount - 1}.`
    });
    return { release: releaseRecord, purse };
  }
  // ---- Complete HQ Overview Projection ----
  getOverviewData(user) {
    this.syncCompletedRoomsForUser(user.id);
    const activeAssignments = this.listActiveAssignments(user.id);
    const releasedHistory = this.releasesByUser.get(user.id) ?? [];
    const primaryLeagueCode = activeAssignments[0]?.leagueCode ?? this.strategiesByUser.get(user.id)?.leagueCode ?? "BBL";
    const leagueRules = this.getLeagueSquadRule(primaryLeagueCode);
    const purse = this.getOrCreatePurse(user.id, primaryLeagueCode);
    const balanceReport = this.computeSquadBalance(activeAssignments, leagueRules);
    const strategy = this.getStrategy(user.id, leagueRules.leagueCode);
    const lineups = this.listPlayingXIs(user.id);
    const activeLineup = lineups.find((l) => l.isDefault) ?? lineups[0] ?? null;
    const chemistryReport = this.computeChemistry(activeAssignments, strategy, balanceReport, lineups);
    const transactions = this.transactionsByUser.get(user.id) ?? [];
    let highestSigningName = null;
    let highestSigningPrice = 0;
    let activeSpendSum = 0;
    for (const a of activeAssignments) {
      activeSpendSum += a.purchasePrice;
      if (a.purchasePrice > highestSigningPrice) {
        highestSigningPrice = a.purchasePrice;
        highestSigningName = a.player.fullName;
      }
    }
    const avgSigningCost = activeAssignments.length > 0 ? Math.round(activeSpendSum / activeAssignments.length) : 0;
    const purseUtilizationPct = Math.min(
      100,
      Math.round(purse.spentAmount / Math.max(1, purse.startingPurse) * 100)
    );
    const recentAuctions = auctionEngine.listUserAuctions(user.id).slice(0, 8);
    const seasonObjectives = [
      {
        id: "obj-min-squad",
        label: `Assemble minimum ${leagueRules.minSquadSize}-player squad`,
        completed: activeAssignments.length >= leagueRules.minSquadSize,
        progressLabel: `${activeAssignments.length}/${leagueRules.minSquadSize} signed`
      },
      {
        id: "obj-keeper",
        label: "Secure specialist Wicketkeeper coverage",
        completed: balanceReport.depthCounts.wicketkeepers >= leagueRules.minWicketkeepers,
        progressLabel: `${balanceReport.depthCounts.wicketkeepers}/${leagueRules.minWicketkeepers}`
      },
      {
        id: "obj-playing-xi",
        label: "Submit a valid Playing XI with Captain & Vice-Captain",
        completed: Boolean(activeLineup && activeLineup.validationErrors.length === 0),
        progressLabel: activeLineup && activeLineup.validationErrors.length === 0 ? "Ready" : "Pending"
      },
      {
        id: "obj-overseas",
        label: `Comply with overseas cap (${leagueRules.maxOverseas} max)`,
        completed: balanceReport.overseasCount <= leagueRules.maxOverseas,
        progressLabel: `${balanceReport.overseasCount}/${leagueRules.maxOverseas} overseas`
      }
    ];
    return {
      profile: user,
      leagueRules,
      activeAssignments,
      releasedHistory,
      balanceReport,
      chemistryReport,
      strategy,
      lineups,
      activeLineup,
      financialSummary: {
        startingPurse: purse.startingPurse,
        spentAmount: purse.spentAmount,
        refundedAmount: purse.refundedAmount,
        remainingPurse: purse.remainingPurse,
        currency: purse.currency,
        avgSigningCost,
        highestSigningName,
        highestSigningPrice,
        purseUtilizationPct
      },
      transactions,
      seasonObjectives,
      recentAuctions
    };
  }
  // ---- Admin Franchise Oversight ----
  listAdminFranchises() {
    const users = arenaStore.listPlayers();
    return users.map((u) => {
      const hq = this.getOverviewData(u);
      return {
        userId: u.id,
        ownerDisplayName: u.displayName,
        ownerEmail: u.email,
        franchiseName: u.franchiseName || `${u.displayName} XI`,
        franchiseCity: u.franchiseCity || "Unassigned",
        franchiseEmblem: u.franchiseEmblem || "crown",
        leagueCode: hq.leagueRules.leagueCode,
        squadCount: hq.activeAssignments.length,
        overseasCount: hq.balanceReport.overseasCount,
        startingPurse: hq.financialSummary.startingPurse,
        remainingPurse: hq.financialSummary.remainingPurse,
        totalSpent: hq.financialSummary.spentAmount,
        currency: hq.financialSummary.currency,
        overallStrength: hq.balanceReport.overallStrength,
        chemistryScore: hq.chemistryReport.overallScore,
        lineupReady: Boolean(hq.activeLineup && hq.activeLineup.validationErrors.length === 0),
        alertsCount: hq.balanceReport.alerts.filter((a) => a.severity === "critical" || a.severity === "warning").length,
        updatedAt: u.updatedAt
      };
    });
  }
  getAdminFranchiseDetail(userId) {
    const user = arenaStore.getPlayerById(userId);
    if (!user) return null;
    return this.getOverviewData(user);
  }
  getOverviewSummaryForHub(user) {
    const hq = this.getOverviewData(user);
    return {
      squadCount: hq.activeAssignments.length,
      maxSquadSize: hq.leagueRules.maxSquadSize,
      overallStrength: hq.balanceReport.overallStrength,
      chemistryScore: hq.chemistryReport.overallScore,
      remainingPurse: hq.financialSummary.remainingPurse,
      currency: hq.financialSummary.currency,
      hasPlayingXI: Boolean(hq.activeLineup && hq.activeLineup.validationErrors.length === 0)
    };
  }
};
var franchiseHqStore = new FranchiseHqStore();
registerFranchiseOverviewSummaryProvider((user) => franchiseHqStore.getOverviewSummaryForHub(user));

// server/matchSimulationEngine.ts
import crypto10 from "node:crypto";
function createSeededRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = state + 1831565813 | 0;
    let t = Math.imul(state ^ state >>> 15, 1 | state);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function hashSeed(input) {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0 || 1337;
}
function ballsToOversDisplay(legalBalls) {
  const safe = Math.max(0, Math.floor(legalBalls));
  const overs = Math.floor(safe / 6);
  const balls = safe % 6;
  return `${overs}.${balls}`;
}
function ballsToFloatOvers(legalBalls) {
  const safe = Math.max(0, Math.floor(legalBalls));
  return Math.floor(safe / 6) + safe % 6 / 6;
}
function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}
function pickTemplate(templates, rng, vars) {
  const raw = templates[Math.floor(rng() * templates.length)] ?? "{bowler} to {batter}.";
  return raw.replace(/\{bowler\}/g, vars.bowler ?? "Bowler").replace(/\{batter\}/g, vars.batter ?? "Batter").replace(/\{fielder\}/g, vars.fielder ?? "fielder").replace(/\{dismissal\}/g, vars.dismissal ?? "out");
}
function isSpinBowler(p) {
  const st = p.bowlingStyle.toLowerCase();
  return p.primaryRole === "Spin Bowler" || st.includes("spin") || st.includes("orthodox") || st.includes("leg") || st.includes("chinaman");
}
var MatchSimulationEngine = class {
  constructor() {
    this.venues = /* @__PURE__ */ new Map();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const defaultVenues = [
      {
        id: "ven-syd",
        code: "SYD",
        name: "Sydney Harbour Oval",
        city: "Sydney",
        country: "Australia",
        pitchType: "Balanced Deck",
        defaultWeather: "Clear Skies",
        paceAssist: 1.04,
        spinAssist: 0.98,
        battingEase: 1.04,
        boundaryFactor: 1.02,
        dewLikelihood: 0.25,
        isActive: true,
        updatedAt: now
      },
      {
        id: "ven-mum",
        code: "MUM",
        name: "Mumbai Marine Stadium",
        city: "Mumbai",
        country: "India",
        pitchType: "Batting Paradise",
        defaultWeather: "Humid Evening",
        paceAssist: 0.96,
        spinAssist: 0.97,
        battingEase: 1.12,
        boundaryFactor: 1.12,
        dewLikelihood: 0.65,
        isActive: true,
        updatedAt: now
      },
      {
        id: "ven-cpt",
        code: "CPT",
        name: "Cape Tablelands Ground",
        city: "Cape Town",
        country: "South Africa",
        pitchType: "Green Seam",
        defaultWeather: "Overcast & Swing",
        paceAssist: 1.14,
        spinAssist: 0.9,
        battingEase: 0.93,
        boundaryFactor: 0.98,
        dewLikelihood: 0.2,
        isActive: true,
        updatedAt: now
      },
      {
        id: "ven-che",
        code: "CHE",
        name: "Marina Chepauk Bowl",
        city: "Chennai",
        country: "India",
        pitchType: "Turning Track",
        defaultWeather: "Dry Heat",
        paceAssist: 0.92,
        spinAssist: 1.16,
        battingEase: 0.94,
        boundaryFactor: 0.94,
        dewLikelihood: 0.3,
        isActive: true,
        updatedAt: now
      },
      {
        id: "ven-lon",
        code: "LON",
        name: "Albion Pavilion Grounds",
        city: "London",
        country: "England",
        pitchType: "Green Seam",
        defaultWeather: "Overcast & Swing",
        paceAssist: 1.12,
        spinAssist: 0.95,
        battingEase: 0.96,
        boundaryFactor: 0.96,
        dewLikelihood: 0.15,
        isActive: true,
        updatedAt: now
      },
      {
        id: "ven-brb",
        code: "BRB",
        name: "Bridgetown Tradewind Park",
        city: "Bridgetown",
        country: "West Indies",
        pitchType: "Balanced Deck",
        defaultWeather: "Clear Skies",
        paceAssist: 1.02,
        spinAssist: 1.04,
        battingEase: 1.02,
        boundaryFactor: 1.05,
        dewLikelihood: 0.35,
        isActive: true,
        updatedAt: now
      }
    ];
    for (const v of defaultVenues) {
      this.venues.set(v.id, v);
    }
    this.config = {
      runRateScale: 1,
      wicketFrequencyScale: 1,
      pacePitchBias: 1,
      spinPitchBias: 1,
      weatherSwingFactor: 1,
      dewChaseFactor: 1,
      chemistryImpactWeight: 1,
      formatRules: {
        T20: {
          format: "T20",
          label: "Twenty20 (20 Overs)",
          maxOversPerInnings: 20,
          maxMatchOvers: 40,
          maxInnings: 2,
          maxOversPerBowler: 4,
          powerplayOvers: 6,
          allowSuperOverTieBreak: true,
          allowDraw: false,
          followOnMinimumLead: null
        },
        T10: {
          format: "T10",
          label: "Ten10 Sprint (10 Overs)",
          maxOversPerInnings: 10,
          maxMatchOvers: 20,
          maxInnings: 2,
          maxOversPerBowler: 2,
          powerplayOvers: 3,
          allowSuperOverTieBreak: true,
          allowDraw: false,
          followOnMinimumLead: null
        },
        ODI: {
          format: "ODI",
          label: "One-Day International (50 Overs)",
          maxOversPerInnings: 50,
          maxMatchOvers: 100,
          maxInnings: 2,
          maxOversPerBowler: 10,
          powerplayOvers: 10,
          allowSuperOverTieBreak: true,
          allowDraw: false,
          followOnMinimumLead: null
        },
        Test: {
          format: "Test",
          label: "First-Class / Test (4 Innings)",
          maxOversPerInnings: null,
          maxMatchOvers: 450,
          maxInnings: 4,
          maxOversPerBowler: null,
          powerplayOvers: 0,
          allowSuperOverTieBreak: false,
          allowDraw: true,
          followOnMinimumLead: 200
        }
      },
      commentaryTemplates: {
        dot: [
          "{bowler} hits a tight length; {batter} defends solidly to cover.",
          "Sharp delivery from {bowler}, beaten outside off by {batter}.",
          "{batter} punches crisply straight to mid-off, no run."
        ],
        single: [
          "{batter} nudges {bowler} into the leg-side pocket for a quick single.",
          "Driven firmly through mid-on by {batter}, rotating the strike.",
          "{batter} opens the bat face and steers past point for one."
        ],
        double: [
          "Placed into the deep gap by {batter}; hard running brings two.",
          "{batter} flicks {bowler} through midwicket and races back for a brace."
        ],
        four: [
          "FOUR! {batter} leans into the drive and threads cover cleanly to the fence.",
          "CRACKED FOR FOUR! {batter} punishes {bowler} wide of mid-off.",
          "FOUR! Timed to perfection off the pads by {batter}."
        ],
        six: [
          "SIX! {batter} launches {bowler} high over long-on into the upper tier!",
          "MAXIMUM! Clean swing of the bat from {batter} clears deep midwicket.",
          "HUGE SIX! {batter} steps down and deposits {bowler} straight down the ground!"
        ],
        wicket: [
          "OUT! {bowler} strikes \u2014 {batter} is {dismissal}! Major breakthrough.",
          "GONE! {dismissal} off {bowler} ({fielder} involved) \u2014 {batter} departs.",
          "WICKET! {bowler} outfoxes {batter}, {dismissal}!"
        ],
        extra: [
          "Straying down leg from {bowler}, called an extra.",
          "Overpitched and drifting wide \u2014 extra run added to the total."
        ]
      },
      updatedByEmail: null,
      updatedAt: now
    };
  }
  // ---- Venues & Admin Config Queries ----
  listVenues(includeInactive = false) {
    return Array.from(this.venues.values()).filter((v) => includeInactive || v.isActive);
  }
  getVenueById(id) {
    return this.venues.get(id) ?? null;
  }
  createVenue(input) {
    const created = {
      ...input,
      id: `ven-${crypto10.randomUUID().slice(0, 8)}`,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.venues.set(created.id, created);
    return created;
  }
  updateVenue(id, patch) {
    const existing = this.venues.get(id);
    if (!existing) return null;
    const updated = {
      ...existing,
      ...patch,
      id: existing.id,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.venues.set(id, updated);
    return updated;
  }
  getConfig() {
    return this.config;
  }
  updateGlobalConfig(patch, actorEmail) {
    this.config = {
      ...this.config,
      runRateScale: clamp(Number(patch.runRateScale ?? this.config.runRateScale), 0.7, 1.35),
      wicketFrequencyScale: clamp(Number(patch.wicketFrequencyScale ?? this.config.wicketFrequencyScale), 0.7, 1.35),
      pacePitchBias: clamp(Number(patch.pacePitchBias ?? this.config.pacePitchBias), 0.75, 1.3),
      spinPitchBias: clamp(Number(patch.spinPitchBias ?? this.config.spinPitchBias), 0.75, 1.3),
      weatherSwingFactor: clamp(Number(patch.weatherSwingFactor ?? this.config.weatherSwingFactor), 0.75, 1.35),
      dewChaseFactor: clamp(Number(patch.dewChaseFactor ?? this.config.dewChaseFactor), 0.75, 1.35),
      chemistryImpactWeight: clamp(Number(patch.chemistryImpactWeight ?? this.config.chemistryImpactWeight), 0, 2),
      updatedByEmail: actorEmail,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    return this.config;
  }
  updateFormatRule(format, patch, actorEmail) {
    const existing = this.config.formatRules[format];
    const updated = {
      ...existing,
      ...patch,
      format
    };
    this.config.formatRules[format] = updated;
    this.config.updatedByEmail = actorEmail;
    this.config.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    return updated;
  }
  updateCommentaryTemplates(patch, actorEmail) {
    const next = { ...this.config.commentaryTemplates };
    for (const key of ["dot", "single", "double", "four", "six", "wicket", "extra"]) {
      if (Array.isArray(patch[key]) && patch[key].length > 0) {
        next[key] = patch[key].map((s) => String(s).trim()).filter(Boolean);
      }
    }
    this.config.commentaryTemplates = next;
    this.config.updatedByEmail = actorEmail;
    this.config.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    return next;
  }
  // ---- Bowling Pool Selection ----
  selectBowlingPool(team) {
    const flagged = team.playingXI.filter(
      (p) => p.isBowlingOption || p.primaryRole === "Fast Bowler" || p.primaryRole === "Spin Bowler" || p.primaryRole === "Bowling All-rounder"
    );
    const ordered = [...flagged].sort((a, b) => b.bowlingRating - a.bowlingRating);
    if (ordered.length >= 5) return ordered.slice(0, 6);
    const others = team.playingXI.filter((p) => !ordered.some((o) => o.playerId === p.playerId)).sort((a, b) => b.bowlingRating - a.bowlingRating);
    return [...ordered, ...others].slice(0, 5);
  }
  pickBowlerForOver(params) {
    const {
      bowlingPool,
      oversBowledBy,
      lastBowlerId,
      maxOversPerBowler,
      overNumber,
      maxInningsOvers,
      pitchType,
      bowlingApproach,
      preferredNextBowlerId,
      rng
    } = params;
    const eligible = bowlingPool.filter((b) => {
      if (b.playerId === lastBowlerId && bowlingPool.length > 1) return false;
      if (maxOversPerBowler !== null && (oversBowledBy.get(b.playerId) ?? 0) >= maxOversPerBowler) {
        return false;
      }
      return true;
    });
    const candidates = eligible.length > 0 ? eligible : bowlingPool;
    if (preferredNextBowlerId) {
      const pref = candidates.find((c) => c.playerId === preferredNextBowlerId);
      if (pref) return pref;
    }
    const isPowerplay = maxInningsOvers !== null && overNumber <= Math.max(2, Math.round(maxInningsOvers * 0.3));
    const isDeath = maxInningsOvers !== null && overNumber >= Math.max(1, Math.round(maxInningsOvers * 0.75));
    const scored = candidates.map((b) => {
      const spin = isSpinBowler(b);
      let score = b.bowlingRating;
      if (isPowerplay) {
        score += (b.attributes.powerplayBowling - 65) * 0.45 + (spin ? -6 : 6);
      } else if (isDeath) {
        score += (b.attributes.deathBowling - 65) * 0.55 + (b.attributes.yorkerAbility - 65) * 0.25;
      } else {
        score += (b.attributes.economyControl - 65) * 0.35 + (spin ? 5 : 0);
      }
      if (pitchType === "Green Seam" && !spin) score += 8;
      if (pitchType === "Turning Track" && spin) score += 10;
      if (bowlingApproach === "Pace-focused" && !spin) score += 7;
      if (bowlingApproach === "Spin-focused" && spin) score += 8;
      score -= (oversBowledBy.get(b.playerId) ?? 0) * 1.4;
      score += (rng() - 0.5) * 6;
      return { bowler: b, score };
    });
    scored.sort((a, b) => b.score - a.score);
    return scored[0].bowler;
  }
  // ---- Simulate Full Match Deterministically ----
  simulateFullMatch(params) {
    const rng = createSeededRng(params.seed);
    const rules = this.config.formatRules[params.cricketFormat];
    const log = [];
    const tossWinner = params.tossWinnerKey === params.homeTeam.teamKey ? params.homeTeam : params.tossWinnerKey === params.awayTeam.teamKey ? params.awayTeam : rng() < 0.5 ? params.homeTeam : params.awayTeam;
    let tossDecision = params.tossDecision ?? "bat";
    if (!params.tossDecision) {
      if (params.cricketFormat === "Test") {
        tossDecision = params.pitchType === "Green Seam" && rng() < 0.65 ? "bowl" : "bat";
      } else {
        const chaseBias = params.weatherCondition === "Humid Evening" || params.venue.dewLikelihood > 0.45 ? 0.68 : 0.48;
        tossDecision = rng() < chaseBias ? "bowl" : "bat";
      }
    }
    const firstBatTeam = tossWinner.teamKey === params.homeTeam.teamKey && tossDecision === "bat" || tossWinner.teamKey === params.awayTeam.teamKey && tossDecision === "bowl" ? params.homeTeam : params.awayTeam;
    const secondBatTeam = firstBatTeam.teamKey === params.homeTeam.teamKey ? params.awayTeam : params.homeTeam;
    log.push(
      `Toss: ${tossWinner.franchiseName} won the toss and elected to ${tossDecision} first at ${params.venue.name} (${params.pitchType}, ${params.weatherCondition}).`
    );
    const inningsList = [];
    let totalMatchBallsUsed = 0;
    let lockedDeliveriesRemaining = params.resumeFromSnapshot?.revealedBallIndexInMatch ?? 0;
    const existingByInnings = /* @__PURE__ */ new Map();
    for (const inn of params.existingInnings ?? []) {
      existingByInnings.set(inn.inningsNumber, inn);
    }
    const simSingleInnings = (cfg) => {
      const battingXI = [...cfg.battingTeam.playingXI].sort((a, b) => a.battingOrder - b.battingOrder);
      const bowlingPool = this.selectBowlingPool(cfg.bowlingTeam);
      const keeper = cfg.bowlingTeam.playingXI.find((p) => p.isWicketkeeper) ?? cfg.bowlingTeam.playingXI[0];
      const batOrder = battingXI;
      const batCards = /* @__PURE__ */ new Map();
      for (const p of batOrder) {
        batCards.set(p.playerId, {
          battingOrder: p.battingOrder,
          playerId: p.playerId,
          playerName: p.fullName,
          primaryRole: p.primaryRole,
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          strikeRate: 0,
          isOut: false,
          dismissalText: "did not bat"
        });
      }
      const bowlCards = /* @__PURE__ */ new Map();
      for (const b of cfg.bowlingTeam.playingXI) {
        bowlCards.set(b.playerId, {
          playerId: b.playerId,
          playerName: b.fullName,
          bowlingStyle: b.bowlingStyle,
          legalBalls: 0,
          oversDisplay: "0.0",
          maidens: 0,
          runsConceded: 0,
          wickets: 0,
          economy: 0,
          wides: 0,
          noBalls: 0
        });
      }
      const deliveries = [];
      const overs = [];
      const fallOfWickets = [];
      const partnerships = [];
      let totalRuns = 0;
      let wicketsLost = 0;
      let legalBalls = 0;
      let extras = { wides: 0, noBalls: 0, byes: 0, legByes: 0, total: 0 };
      let strikerIdx = 0;
      let nonStrikerIdx = 1;
      let nextBatterIdx = 2;
      batCards.get(batOrder[strikerIdx].playerId).dismissalText = "not out";
      batCards.get(batOrder[nonStrikerIdx].playerId).dismissalText = "not out";
      let currentPartnership = {
        wicketNumber: 1,
        batter1Name: batOrder[strikerIdx].fullName,
        batter2Name: batOrder[nonStrikerIdx].fullName,
        runs: 0,
        balls: 0
      };
      const oversBowledBy = /* @__PURE__ */ new Map();
      let lastBowlerId = null;
      let sequenceIndex = 0;
      let declared = false;
      const batApproach = params.userTeamKey === cfg.battingTeam.teamKey && params.userTactics ? params.userTactics.battingApproach : cfg.battingTeam.battingApproach;
      const bowlApproach = params.userTeamKey === cfg.bowlingTeam.teamKey && params.userTactics ? params.userTactics.bowlingApproach : cfg.bowlingTeam.bowlingApproach;
      const prefixInnings = existingByInnings.get(cfg.inningsNumber);
      const lockedForThisInnings = prefixInnings && lockedDeliveriesRemaining > 0 ? Math.min(prefixInnings.deliveries.length, lockedDeliveriesRemaining) : 0;
      lockedDeliveriesRemaining = Math.max(0, lockedDeliveriesRemaining - lockedForThisInnings);
      if (prefixInnings && lockedForThisInnings > 0) {
        const prefixSlice = prefixInnings.deliveries.slice(0, lockedForThisInnings);
        const byOver = /* @__PURE__ */ new Map();
        for (const ev of prefixSlice) {
          deliveries.push(ev);
          sequenceIndex += 1;
          totalRuns += ev.runsBatter + ev.runsExtras;
          if (ev.isLegalDelivery) {
            legalBalls += 1;
            totalMatchBallsUsed += 1;
          }
          if (ev.extraType === "wide") {
            extras.wides += ev.runsExtras;
            extras.total += ev.runsExtras;
          } else if (ev.extraType === "no_ball") {
            extras.noBalls += ev.runsExtras;
            extras.total += ev.runsExtras;
          } else if (ev.extraType === "bye") {
            extras.byes += ev.runsExtras;
            extras.total += ev.runsExtras;
          } else if (ev.extraType === "leg_bye") {
            extras.legByes += ev.runsExtras;
            extras.total += ev.runsExtras;
          }
          const sc = batCards.get(ev.strikerId);
          if (sc) {
            if (ev.extraType !== "wide") sc.balls += 1;
            sc.runs += ev.runsBatter;
            if (ev.isBoundaryFour) sc.fours += 1;
            if (ev.isBoundarySix) sc.sixes += 1;
            sc.dismissalText = "not out";
          }
          const nsc = batCards.get(ev.nonStrikerId);
          if (nsc && nsc.dismissalText === "did not bat") {
            nsc.dismissalText = "not out";
          }
          const bc = bowlCards.get(ev.bowlerId);
          if (bc) {
            if (ev.isLegalDelivery) bc.legalBalls += 1;
            bc.runsConceded += ev.runsBatter + (ev.extraType === "wide" || ev.extraType === "no_ball" ? ev.runsExtras : 0);
            if (ev.extraType === "wide") bc.wides += 1;
            if (ev.extraType === "no_ball") bc.noBalls += 1;
            if (ev.isWicket && ev.dismissalType !== "run_out") bc.wickets += 1;
          }
          currentPartnership.runs += ev.runsBatter + ev.runsExtras;
          if (ev.isLegalDelivery) currentPartnership.balls += 1;
          if (ev.isWicket) {
            wicketsLost += 1;
            const outId = ev.dismissedPlayerId ?? ev.strikerId;
            const outCard = batCards.get(outId);
            if (outCard) {
              outCard.isOut = true;
              outCard.dismissalText = ev.dismissalType === "caught" ? `c ${ev.fielderName ?? "sub"} b ${ev.bowlerName}` : ev.dismissalType === "bowled" ? `b ${ev.bowlerName}` : ev.dismissalType === "lbw" ? `lbw b ${ev.bowlerName}` : ev.dismissalType === "stumped" ? `st ${keeper.displayName} b ${ev.bowlerName}` : `run out (${ev.fielderName ?? "sub"})`;
            }
            fallOfWickets.push({
              wicketNumber: wicketsLost,
              scoreAtFall: totalRuns,
              oversDisplay: ballsToOversDisplay(legalBalls),
              playerId: outId,
              playerName: ev.dismissedPlayerName ?? ev.strikerName,
              dismissalText: outCard?.dismissalText ?? "out"
            });
            partnerships.push(currentPartnership);
            if (nextBatterIdx < batOrder.length) {
              if (outId === batOrder[strikerIdx].playerId) {
                strikerIdx = nextBatterIdx;
              } else {
                nonStrikerIdx = nextBatterIdx;
              }
              nextBatterIdx += 1;
              batCards.get(batOrder[strikerIdx].playerId).dismissalText = "not out";
              batCards.get(batOrder[nonStrikerIdx].playerId).dismissalText = "not out";
              currentPartnership = {
                wicketNumber: wicketsLost + 1,
                batter1Name: batOrder[strikerIdx].fullName,
                batter2Name: batOrder[nonStrikerIdx].fullName,
                runs: 0,
                balls: 0
              };
            }
          }
          if ((ev.runsBatter + (ev.extraType === "bye" || ev.extraType === "leg_bye" ? ev.runsExtras : 0)) % 2 === 1) {
            const tmp = strikerIdx;
            strikerIdx = nonStrikerIdx;
            nonStrikerIdx = tmp;
          }
          if (ev.isLegalDelivery && ev.ballInOver === 6) {
            const tmp = strikerIdx;
            strikerIdx = nonStrikerIdx;
            nonStrikerIdx = tmp;
          }
          const arr = byOver.get(ev.overNumber) ?? [];
          arr.push(ev);
          byOver.set(ev.overNumber, arr);
        }
        for (const [overNum, arr] of byOver.entries()) {
          const legalCount = arr.filter((d) => d.isLegalDelivery).length;
          const bId = arr[0].bowlerId;
          const bName = arr[0].bowlerName;
          const runsInOver = arr.reduce((acc, d) => acc + d.runsBatter + d.runsExtras, 0);
          const wicketsInOver = arr.filter((d) => d.isWicket).length;
          if (legalCount === 6) {
            oversBowledBy.set(bId, (oversBowledBy.get(bId) ?? 0) + 1);
            lastBowlerId = bId;
            if (runsInOver === 0) {
              const bc = bowlCards.get(bId);
              if (bc) bc.maidens += 1;
            }
          }
          const lastEv = arr[arr.length - 1];
          overs.push({
            overNumber: overNum,
            inningsNumber: cfg.inningsNumber,
            bowlerId: bId,
            bowlerName: bName,
            runsInOver,
            wicketsInOver,
            scoreAfterOver: `${lastEv.cumulativeRuns}/${lastEv.cumulativeWickets}`,
            ballLabels: arr.map((d) => d.overBallLabel),
            deliveries: arr
          });
        }
      }
      const maxOversAllowed = cfg.maxOversForInnings ?? 150;
      const maxLegalBalls = maxOversAllowed * 6;
      const matchOversCapBalls = rules.maxMatchOvers ? rules.maxMatchOvers * 6 : 99999;
      while (wicketsLost < 10 && legalBalls < maxLegalBalls && totalMatchBallsUsed < matchOversCapBalls && (cfg.targetRuns === null || totalRuns < cfg.targetRuns)) {
        if (params.cricketFormat === "Test" && cfg.declareScoreLimit && totalRuns >= cfg.declareScoreLimit && legalBalls >= 180) {
          declared = true;
          log.push(`${cfg.battingTeam.franchiseName} declared their innings at ${totalRuns}/${wicketsLost}.`);
          break;
        }
        const currentOverNumber = Math.floor(legalBalls / 6) + 1;
        const existingIncompleteOver = overs.find((o) => o.overNumber === currentOverNumber);
        let bowler = existingIncompleteOver ? bowlingPool.find((b) => b.playerId === existingIncompleteOver.bowlerId) ?? bowlingPool[0] : this.pickBowlerForOver({
          bowlingPool,
          oversBowledBy,
          lastBowlerId,
          maxOversPerBowler: rules.maxOversPerBowler,
          overNumber: currentOverNumber,
          maxInningsOvers: cfg.maxOversForInnings,
          pitchType: params.pitchType,
          bowlingApproach: bowlApproach,
          preferredNextBowlerId: params.userTeamKey === cfg.bowlingTeam.teamKey ? params.userTactics?.preferredNextBowlerId ?? null : null,
          rng
        });
        const overDeliveries = existingIncompleteOver ? [...existingIncompleteOver.deliveries] : [];
        let overRuns = existingIncompleteOver ? existingIncompleteOver.runsInOver : 0;
        let overWickets = existingIncompleteOver ? existingIncompleteOver.wicketsInOver : 0;
        let legalInThisOver = overDeliveries.filter((d) => d.isLegalDelivery).length;
        let safetyLoop = 0;
        while (legalInThisOver < 6 && wicketsLost < 10 && totalMatchBallsUsed < matchOversCapBalls && (cfg.targetRuns === null || totalRuns < cfg.targetRuns) && safetyLoop < 14) {
          safetyLoop += 1;
          const striker = batOrder[strikerIdx];
          const nonStriker = batOrder[nonStrikerIdx];
          const fielder = cfg.bowlingTeam.playingXI[Math.floor(rng() * cfg.bowlingTeam.playingXI.length)] ?? keeper;
          const spin = isSpinBowler(bowler);
          const isPowerplay = rules.powerplayOvers > 0 && currentOverNumber <= rules.powerplayOvers;
          const isDeath = cfg.maxOversForInnings !== null && currentOverNumber >= Math.max(1, cfg.maxOversForInnings - Math.max(2, Math.round(cfg.maxOversForInnings * 0.2)));
          const strikerFitnessAdj = striker.fitnessCondition === "Recovering" ? -4.5 : striker.fitnessCondition === "Managed Workload" ? -1.5 : 0.8;
          const bowlerFitnessAdj = bowler.fitnessCondition === "Recovering" ? -4.5 : bowler.fitnessCondition === "Managed Workload" ? -1.5 : 0.8;
          const batMatchSkill = spin ? striker.attributes.againstSpin : striker.attributes.againstPace;
          const batScore = striker.battingRating * 0.42 + batMatchSkill * 0.25 + striker.attributes.timing * 0.18 + striker.currentForm * 0.15 + strikerFitnessAdj;
          const bowlPhaseBonus = isPowerplay ? bowler.attributes.powerplayBowling : isDeath ? bowler.attributes.deathBowling : bowler.attributes.economyControl;
          const bowlScore = bowler.bowlingRating * 0.44 + bowlPhaseBonus * 0.24 + bowler.attributes.wicketTakingAbility * 0.18 + bowler.currentForm * 0.14 + bowlerFitnessAdj;
          const chemDiff = (cfg.battingTeam.chemistryModifier - cfg.bowlingTeam.chemistryModifier) * this.config.chemistryImpactWeight * 0.8;
          const pitchBatMult = params.venue.battingEase * (params.pitchType === "Batting Paradise" ? 1.1 : params.pitchType === "Green Seam" ? spin ? 0.98 : 0.9 * (1 / this.config.pacePitchBias) : params.pitchType === "Turning Track" ? spin ? 0.88 * (1 / this.config.spinPitchBias) : 0.99 : 1);
          const pitchWktMult = (params.pitchType === "Green Seam" && !spin ? 1.14 * this.config.pacePitchBias : 1) * (params.pitchType === "Turning Track" && spin ? 1.15 * this.config.spinPitchBias : 1) * (params.pitchType === "Batting Paradise" ? 0.85 : 1);
          const weatherSwingMult = params.weatherCondition === "Overcast & Swing" && !spin ? 1.1 * this.config.weatherSwingFactor : 1;
          const dewMult = cfg.inningsNumber === 2 && (params.weatherCondition === "Humid Evening" || params.venue.dewLikelihood > 0.45) ? 1.07 * this.config.dewChaseFactor : 1;
          const formatRateBase = params.cricketFormat === "T10" ? 1.48 : params.cricketFormat === "T20" ? 1.24 : params.cricketFormat === "ODI" ? 0.86 : 0.56;
          const approachBatMult = batApproach === "Aggressive" ? 1.16 : batApproach === "Conservative" ? 0.86 : 1;
          const approachWktMult = batApproach === "Aggressive" ? 1.22 : batApproach === "Conservative" ? 0.78 : 1;
          let chasePressureMult = 1;
          let chaseWktMult = 1;
          if (cfg.targetRuns !== null && cfg.maxOversForInnings !== null) {
            const ballsLeft = Math.max(1, maxLegalBalls - legalBalls);
            const rrr = (cfg.targetRuns - totalRuns) * 6 / ballsLeft;
            if (rrr > 10.5) {
              chasePressureMult = 1.18;
              chaseWktMult = 1.18 - (striker.attributes.pressureHandling - 70) * 4e-3;
            }
          }
          const phaseScoringMult = params.cricketFormat === "Test" ? 1 : isPowerplay ? 1.12 : isDeath ? 1.26 : 0.94;
          const skillEdge = clamp((batScore - bowlScore + chemDiff) / 85, -0.32, 0.32);
          const wideProb = clamp(0.028 - (bowler.attributes.bowlingAccuracy - 70) * 5e-4, 0.01, 0.045);
          const noBallProb = 7e-3;
          const roll = rng();
          if (roll < wideProb + noBallProb) {
            const isWide = roll < wideProb;
            const extraType2 = isWide ? "wide" : "no_ball";
            const extraRuns = 1;
            totalRuns += extraRuns;
            overRuns += extraRuns;
            currentPartnership.runs += extraRuns;
            if (isWide) extras.wides += 1;
            else extras.noBalls += 1;
            extras.total += 1;
            const bc2 = bowlCards.get(bowler.playerId);
            bc2.runsConceded += 1;
            if (isWide) bc2.wides += 1;
            else bc2.noBalls += 1;
            const ev2 = {
              sequenceIndex: sequenceIndex++,
              inningsNumber: cfg.inningsNumber,
              overNumber: currentOverNumber,
              ballInOver: legalInThisOver + 1,
              strikerId: striker.playerId,
              strikerName: striker.fullName,
              nonStrikerId: nonStriker.playerId,
              nonStrikerName: nonStriker.fullName,
              bowlerId: bowler.playerId,
              bowlerName: bowler.fullName,
              runsBatter: 0,
              runsExtras: 1,
              extraType: extraType2,
              isLegalDelivery: false,
              isBoundaryFour: false,
              isBoundarySix: false,
              isWicket: false,
              dismissalType: null,
              dismissedPlayerId: null,
              dismissedPlayerName: null,
              fielderName: null,
              commentary: pickTemplate(this.config.commentaryTemplates.extra, rng, {
                bowler: bowler.displayName,
                batter: striker.displayName
              }),
              cumulativeRuns: totalRuns,
              cumulativeWickets: wicketsLost,
              overBallLabel: isWide ? "1wd" : "1nb"
            };
            deliveries.push(ev2);
            overDeliveries.push(ev2);
            continue;
          }
          legalInThisOver += 1;
          legalBalls += 1;
          totalMatchBallsUsed += 1;
          currentPartnership.balls += 1;
          const baseWicketProb = params.cricketFormat === "Test" ? 0.025 : params.cricketFormat === "ODI" ? 0.032 : params.cricketFormat === "T20" ? 0.045 : 0.056;
          const wicketProb = clamp(
            baseWicketProb * this.config.wicketFrequencyScale * pitchWktMult * weatherSwingMult * approachWktMult * chaseWktMult * (1 - skillEdge * 0.55) * (isDeath && params.cricketFormat !== "Test" ? 1.24 : 1),
            0.012,
            0.14
          );
          const scoringScale = clamp(
            formatRateBase * this.config.runRateScale * pitchBatMult * dewMult * phaseScoringMult * approachBatMult * chasePressureMult * (1 + skillEdge * 0.65),
            0.35,
            2.15
          );
          const sixProb = clamp(
            0.032 * scoringScale * params.venue.boundaryFactor * (0.75 + striker.attributes.powerHitting / 100 * 0.65) * (params.cricketFormat === "Test" ? 0.25 : 1),
            4e-3,
            0.18
          );
          const fourProb = clamp(
            0.088 * scoringScale * params.venue.boundaryFactor * (0.78 + striker.attributes.timing / 100 * 0.55),
            0.03,
            0.25
          );
          const twoProb = clamp(
            0.075 * scoringScale * (0.85 + striker.attributes.runningBetweenWickets / 100 * 0.4),
            0.03,
            0.16
          );
          const singleProb = clamp(0.32 * Math.pow(scoringScale, 0.45), 0.16, 0.46);
          const outcomeRoll = rng();
          const sc = batCards.get(striker.playerId);
          const bc = bowlCards.get(bowler.playerId);
          sc.balls += 1;
          bc.legalBalls += 1;
          let runsBatter = 0;
          let runsExtras = 0;
          let extraType = "none";
          let isWicket = false;
          let dismissalType = null;
          let dismissedPlayerId = null;
          let dismissedPlayerName = null;
          let fielderName = null;
          let commentary = "";
          let overBallLabel = "0";
          if (outcomeRoll < wicketProb) {
            isWicket = true;
            wicketsLost += 1;
            overWickets += 1;
            const dRoll = rng();
            if (dRoll < 0.46) {
              dismissalType = "caught";
              fielderName = fielder.displayName;
              sc.dismissalText = `c ${fielderName} b ${bowler.displayName}`;
            } else if (dRoll < 0.72) {
              dismissalType = "bowled";
              sc.dismissalText = `b ${bowler.displayName}`;
            } else if (dRoll < 0.88) {
              dismissalType = "lbw";
              sc.dismissalText = `lbw b ${bowler.displayName}`;
            } else if (spin && dRoll < 0.94) {
              dismissalType = "stumped";
              fielderName = keeper.displayName;
              sc.dismissalText = `st ${keeper.displayName} b ${bowler.displayName}`;
            } else {
              dismissalType = "run_out";
              fielderName = fielder.displayName;
              sc.dismissalText = `run out (${fielderName})`;
            }
            sc.isOut = true;
            if (dismissalType !== "run_out") {
              bc.wickets += 1;
            }
            dismissedPlayerId = striker.playerId;
            dismissedPlayerName = striker.fullName;
            overBallLabel = "W";
            commentary = pickTemplate(this.config.commentaryTemplates.wicket, rng, {
              bowler: bowler.displayName,
              batter: striker.displayName,
              fielder: fielderName ?? keeper.displayName,
              dismissal: sc.dismissalText
            });
            fallOfWickets.push({
              wicketNumber: wicketsLost,
              scoreAtFall: totalRuns,
              oversDisplay: ballsToOversDisplay(legalBalls),
              playerId: striker.playerId,
              playerName: striker.fullName,
              dismissalText: sc.dismissalText
            });
            partnerships.push({ ...currentPartnership });
          } else if (outcomeRoll < wicketProb + sixProb) {
            runsBatter = 6;
            sc.runs += 6;
            sc.sixes += 1;
            bc.runsConceded += 6;
            overBallLabel = "6";
            commentary = pickTemplate(this.config.commentaryTemplates.six, rng, {
              bowler: bowler.displayName,
              batter: striker.displayName
            });
          } else if (outcomeRoll < wicketProb + sixProb + fourProb) {
            runsBatter = 4;
            sc.runs += 4;
            sc.fours += 1;
            bc.runsConceded += 4;
            overBallLabel = "4";
            commentary = pickTemplate(this.config.commentaryTemplates.four, rng, {
              bowler: bowler.displayName,
              batter: striker.displayName
            });
          } else if (outcomeRoll < wicketProb + sixProb + fourProb + twoProb) {
            runsBatter = rng() < 0.08 ? 3 : 2;
            sc.runs += runsBatter;
            bc.runsConceded += runsBatter;
            overBallLabel = String(runsBatter);
            commentary = pickTemplate(this.config.commentaryTemplates.double, rng, {
              bowler: bowler.displayName,
              batter: striker.displayName
            });
          } else if (outcomeRoll < wicketProb + sixProb + fourProb + twoProb + singleProb) {
            runsBatter = 1;
            sc.runs += 1;
            bc.runsConceded += 1;
            overBallLabel = "1";
            commentary = pickTemplate(this.config.commentaryTemplates.single, rng, {
              bowler: bowler.displayName,
              batter: striker.displayName
            });
          } else {
            if (rng() < 0.04) {
              runsExtras = 1;
              extraType = "leg_bye";
              extras.legByes += 1;
              extras.total += 1;
              overBallLabel = "1lb";
              commentary = "Deflected off the thigh pad for a leg bye.";
            } else {
              overBallLabel = "0";
              commentary = pickTemplate(this.config.commentaryTemplates.dot, rng, {
                bowler: bowler.displayName,
                batter: striker.displayName
              });
            }
          }
          totalRuns += runsBatter + runsExtras;
          overRuns += runsBatter + runsExtras;
          currentPartnership.runs += runsBatter + runsExtras;
          const ev = {
            sequenceIndex: sequenceIndex++,
            inningsNumber: cfg.inningsNumber,
            overNumber: currentOverNumber,
            ballInOver: legalInThisOver,
            strikerId: striker.playerId,
            strikerName: striker.fullName,
            nonStrikerId: nonStriker.playerId,
            nonStrikerName: nonStriker.fullName,
            bowlerId: bowler.playerId,
            bowlerName: bowler.fullName,
            runsBatter,
            runsExtras,
            extraType,
            isLegalDelivery: true,
            isBoundaryFour: runsBatter === 4,
            isBoundarySix: runsBatter === 6,
            isWicket,
            dismissalType,
            dismissedPlayerId,
            dismissedPlayerName,
            fielderName,
            commentary,
            cumulativeRuns: totalRuns,
            cumulativeWickets: wicketsLost,
            overBallLabel
          };
          deliveries.push(ev);
          overDeliveries.push(ev);
          if (isWicket && nextBatterIdx < batOrder.length) {
            strikerIdx = nextBatterIdx;
            nextBatterIdx += 1;
            batCards.get(batOrder[strikerIdx].playerId).dismissalText = "not out";
            currentPartnership = {
              wicketNumber: wicketsLost + 1,
              batter1Name: batOrder[strikerIdx].fullName,
              batter2Name: batOrder[nonStrikerIdx].fullName,
              runs: 0,
              balls: 0
            };
          } else if (!isWicket && (runsBatter + runsExtras) % 2 === 1) {
            const tmp = strikerIdx;
            strikerIdx = nonStrikerIdx;
            nonStrikerIdx = tmp;
          }
        }
        if (overDeliveries.length > 0) {
          if (legalInThisOver === 6) {
            oversBowledBy.set(bowler.playerId, (oversBowledBy.get(bowler.playerId) ?? 0) + 1);
            lastBowlerId = bowler.playerId;
            if (overRuns === 0) {
              bowlCards.get(bowler.playerId).maidens += 1;
            }
            const tmp = strikerIdx;
            strikerIdx = nonStrikerIdx;
            nonStrikerIdx = tmp;
          }
          const summary = {
            overNumber: currentOverNumber,
            inningsNumber: cfg.inningsNumber,
            bowlerId: bowler.playerId,
            bowlerName: bowler.fullName,
            runsInOver: overRuns,
            wicketsInOver: overWickets,
            scoreAfterOver: `${totalRuns}/${wicketsLost}`,
            ballLabels: overDeliveries.map((d) => d.overBallLabel),
            deliveries: overDeliveries
          };
          const existingIdx = overs.findIndex((o) => o.overNumber === currentOverNumber);
          if (existingIdx >= 0) overs[existingIdx] = summary;
          else overs.push(summary);
        }
      }
      if (wicketsLost < 10 && currentPartnership.balls > 0) {
        partnerships.push(currentPartnership);
      }
      const battingCard = Array.from(batCards.values()).map((c) => ({
        ...c,
        strikeRate: c.balls > 0 ? Math.round(c.runs / c.balls * 1e3) / 10 : 0
      }));
      const bowlingCard = Array.from(bowlCards.values()).filter((b) => b.legalBalls > 0 || b.wides > 0 || b.noBalls > 0).map((b) => ({
        ...b,
        oversDisplay: ballsToOversDisplay(b.legalBalls),
        economy: b.legalBalls > 0 ? Math.round(b.runsConceded / (b.legalBalls / 6) * 100) / 100 : 0
      }));
      const floatOvers = Math.max(0.166, ballsToFloatOvers(legalBalls));
      const runRate = Math.round(totalRuns / floatOvers * 100) / 100;
      let requiredRunRate = null;
      if (cfg.targetRuns !== null && cfg.maxOversForInnings !== null) {
        const ballsRem = Math.max(1, maxLegalBalls - legalBalls);
        requiredRunRate = totalRuns >= cfg.targetRuns ? 0 : Math.round((cfg.targetRuns - totalRuns) * 6 / ballsRem * 100) / 100;
      }
      return {
        inningsNumber: cfg.inningsNumber,
        battingTeamKey: cfg.battingTeam.teamKey,
        battingTeamName: cfg.battingTeam.franchiseName,
        bowlingTeamKey: cfg.bowlingTeam.teamKey,
        bowlingTeamName: cfg.bowlingTeam.franchiseName,
        totalRuns,
        wicketsLost,
        legalBalls,
        oversDisplay: ballsToOversDisplay(legalBalls),
        extras,
        targetRuns: cfg.targetRuns,
        runRate,
        requiredRunRate,
        allOut: wicketsLost >= 10,
        declared,
        battingCard,
        bowlingCard,
        fallOfWickets,
        partnerships,
        overs,
        deliveries
      };
    };
    let winnerTeamKey = null;
    let winnerTeamName = null;
    let isTie = false;
    let isDraw = false;
    let superOverPlayed = false;
    let superOverSummary = null;
    let resultSummary = "";
    if (params.cricketFormat !== "Test") {
      const inn1 = simSingleInnings({
        inningsNumber: 1,
        battingTeam: firstBatTeam,
        bowlingTeam: secondBatTeam,
        targetRuns: null,
        maxOversForInnings: rules.maxOversPerInnings ?? 20
      });
      inningsList.push(inn1);
      log.push(
        `1st Innings Complete: ${firstBatTeam.franchiseName} posted ${inn1.totalRuns}/${inn1.wicketsLost} in ${inn1.oversDisplay} overs (Target: ${inn1.totalRuns + 1}).`
      );
      const inn2 = simSingleInnings({
        inningsNumber: 2,
        battingTeam: secondBatTeam,
        bowlingTeam: firstBatTeam,
        targetRuns: inn1.totalRuns + 1,
        maxOversForInnings: rules.maxOversPerInnings ?? 20
      });
      inningsList.push(inn2);
      log.push(
        `2nd Innings Complete: ${secondBatTeam.franchiseName} finished on ${inn2.totalRuns}/${inn2.wicketsLost} in ${inn2.oversDisplay} overs.`
      );
      if (inn2.totalRuns > inn1.totalRuns) {
        const wktsLeft = 10 - inn2.wicketsLost;
        winnerTeamKey = secondBatTeam.teamKey;
        winnerTeamName = secondBatTeam.franchiseName;
        resultSummary = `${secondBatTeam.franchiseName} won by ${wktsLeft} wicket${wktsLeft === 1 ? "" : "s"}`;
      } else if (inn1.totalRuns > inn2.totalRuns) {
        const runMargin = inn1.totalRuns - inn2.totalRuns;
        winnerTeamKey = firstBatTeam.teamKey;
        winnerTeamName = firstBatTeam.franchiseName;
        resultSummary = `${firstBatTeam.franchiseName} won by ${runMargin} run${runMargin === 1 ? "" : "s"}`;
      } else if (rules.allowSuperOverTieBreak) {
        superOverPlayed = true;
        const so1 = Math.max(4, Math.min(24, Math.round(7 + rng() * 11 + (secondBatTeam.battingStrength - firstBatTeam.bowlingStrength) * 0.08)));
        let so2 = Math.max(4, Math.min(24, Math.round(7 + rng() * 11 + (firstBatTeam.battingStrength - secondBatTeam.bowlingStrength) * 0.08)));
        if (so1 === so2) {
          so2 = so1 + (rng() < 0.5 ? 1 : -1);
        }
        if (so2 > so1) {
          winnerTeamKey = firstBatTeam.teamKey;
          winnerTeamName = firstBatTeam.franchiseName;
        } else {
          winnerTeamKey = secondBatTeam.teamKey;
          winnerTeamName = secondBatTeam.franchiseName;
        }
        superOverSummary = `Super Over: ${secondBatTeam.franchiseName} ${so1}/1 vs ${firstBatTeam.franchiseName} ${so2}/0`;
        resultSummary = `Match tied \u2014 ${winnerTeamName} won via Super Over (${so2} vs ${so1})`;
        log.push(superOverSummary);
      } else {
        isTie = true;
        resultSummary = `Match tied at ${inn1.totalRuns} runs apiece`;
      }
    } else {
      const inn1 = simSingleInnings({
        inningsNumber: 1,
        battingTeam: firstBatTeam,
        bowlingTeam: secondBatTeam,
        targetRuns: null,
        maxOversForInnings: 135,
        declareScoreLimit: 430
      });
      inningsList.push(inn1);
      const inn2 = simSingleInnings({
        inningsNumber: 2,
        battingTeam: secondBatTeam,
        bowlingTeam: firstBatTeam,
        targetRuns: null,
        maxOversForInnings: 130,
        declareScoreLimit: 420
      });
      inningsList.push(inn2);
      const leadAfterTwo = inn1.totalRuns - inn2.totalRuns;
      const followOnMin = rules.followOnMinimumLead ?? 200;
      const enforceFollowOn = leadAfterTwo >= followOnMin && rng() < 0.72;
      if (enforceFollowOn) {
        log.push(`${firstBatTeam.franchiseName} enforced the follow-on with a ${leadAfterTwo}-run lead.`);
        const inn3 = simSingleInnings({
          inningsNumber: 3,
          battingTeam: secondBatTeam,
          bowlingTeam: firstBatTeam,
          targetRuns: null,
          maxOversForInnings: 115
        });
        inningsList.push(inn3);
        const secondTotal = inn2.totalRuns + inn3.totalRuns;
        if (secondTotal < inn1.totalRuns) {
          const margin = inn1.totalRuns - secondTotal;
          winnerTeamKey = firstBatTeam.teamKey;
          winnerTeamName = firstBatTeam.franchiseName;
          resultSummary = `${firstBatTeam.franchiseName} won by an innings and ${margin} runs`;
        } else {
          const target = secondTotal - inn1.totalRuns + 1;
          const inn4 = simSingleInnings({
            inningsNumber: 4,
            battingTeam: firstBatTeam,
            bowlingTeam: secondBatTeam,
            targetRuns: target,
            maxOversForInnings: 95
          });
          inningsList.push(inn4);
          if (inn4.totalRuns >= target) {
            const wktsLeft = 10 - inn4.wicketsLost;
            winnerTeamKey = firstBatTeam.teamKey;
            winnerTeamName = firstBatTeam.franchiseName;
            resultSummary = `${firstBatTeam.franchiseName} won by ${wktsLeft} wicket${wktsLeft === 1 ? "" : "s"}`;
          } else if (inn4.allOut && inn4.totalRuns === target - 1) {
            isTie = true;
            resultSummary = "Historic Test Match Tied";
          } else if (inn4.allOut) {
            const margin = target - 1 - inn4.totalRuns;
            winnerTeamKey = secondBatTeam.teamKey;
            winnerTeamName = secondBatTeam.franchiseName;
            resultSummary = `${secondBatTeam.franchiseName} won by ${margin} run${margin === 1 ? "" : "s"}`;
          } else {
            isDraw = true;
            resultSummary = "Test Match Drawn \u2014 overs expired";
          }
        }
      } else {
        const inn3 = simSingleInnings({
          inningsNumber: 3,
          battingTeam: firstBatTeam,
          bowlingTeam: secondBatTeam,
          targetRuns: null,
          maxOversForInnings: 105,
          declareScoreLimit: Math.max(220, 380 - leadAfterTwo)
        });
        inningsList.push(inn3);
        const target = inn1.totalRuns + inn3.totalRuns - inn2.totalRuns + 1;
        if (target <= 0) {
          const margin = Math.abs(target - 1);
          winnerTeamKey = secondBatTeam.teamKey;
          winnerTeamName = secondBatTeam.franchiseName;
          resultSummary = `${secondBatTeam.franchiseName} won by an innings and ${margin} runs`;
        } else {
          const inn4 = simSingleInnings({
            inningsNumber: 4,
            battingTeam: secondBatTeam,
            bowlingTeam: firstBatTeam,
            targetRuns: target,
            maxOversForInnings: 95
          });
          inningsList.push(inn4);
          if (inn4.totalRuns >= target) {
            const wktsLeft = 10 - inn4.wicketsLost;
            winnerTeamKey = secondBatTeam.teamKey;
            winnerTeamName = secondBatTeam.franchiseName;
            resultSummary = `${secondBatTeam.franchiseName} won by ${wktsLeft} wicket${wktsLeft === 1 ? "" : "s"}`;
          } else if (inn4.allOut && inn4.totalRuns === target - 1) {
            isTie = true;
            resultSummary = "Historic Test Match Tied";
          } else if (inn4.allOut) {
            const margin = target - 1 - inn4.totalRuns;
            winnerTeamKey = firstBatTeam.teamKey;
            winnerTeamName = firstBatTeam.franchiseName;
            resultSummary = `${firstBatTeam.franchiseName} won by ${margin} run${margin === 1 ? "" : "s"}`;
          } else {
            isDraw = true;
            resultSummary = "Test Match Drawn \u2014 time expired";
          }
        }
      }
    }
    log.push(`Result: ${resultSummary}.`);
    const playerImpact = /* @__PURE__ */ new Map();
    for (const inn of inningsList) {
      for (const b of inn.battingCard) {
        if (b.balls === 0 && b.runs === 0) continue;
        const cur = playerImpact.get(b.playerId) ?? {
          playerId: b.playerId,
          playerName: b.playerName,
          teamKey: inn.battingTeamKey,
          teamName: inn.battingTeamName,
          runs: 0,
          balls: 0,
          wickets: 0,
          conceded: 0,
          score: 0
        };
        cur.runs += b.runs;
        cur.balls += b.balls;
        cur.score += b.runs * 1.15 + b.sixes * 3 + b.fours * 1.5 + (b.runs >= 50 ? 15 : 0) + (b.runs >= 100 ? 25 : 0);
        if (winnerTeamKey === inn.battingTeamKey) cur.score += 12;
        playerImpact.set(b.playerId, cur);
      }
      for (const bw of inn.bowlingCard) {
        const cur = playerImpact.get(bw.playerId) ?? {
          playerId: bw.playerId,
          playerName: bw.playerName,
          teamKey: inn.bowlingTeamKey,
          teamName: inn.bowlingTeamName,
          runs: 0,
          balls: 0,
          wickets: 0,
          conceded: 0,
          score: 0
        };
        cur.wickets += bw.wickets;
        cur.conceded += bw.runsConceded;
        cur.score += bw.wickets * 24 + (bw.wickets >= 3 ? 16 : 0) + Math.max(0, 7 - bw.economy) * 2.5;
        if (winnerTeamKey === inn.bowlingTeamKey) cur.score += 12;
        playerImpact.set(bw.playerId, cur);
      }
    }
    const sortedImpact = Array.from(playerImpact.values()).sort((a, b) => b.score - a.score);
    const top = sortedImpact[0];
    const playerOfMatch = top ? {
      playerId: top.playerId,
      playerName: top.playerName,
      teamKey: top.teamKey,
      teamName: top.teamName,
      summary: [
        top.runs > 0 ? `${top.runs} (${top.balls})` : null,
        top.wickets > 0 ? `${top.wickets}/${top.conceded}` : null
      ].filter(Boolean).join(" & ") || "Match Impact"
    } : null;
    return {
      tossWinnerKey: tossWinner.teamKey,
      tossWinnerName: tossWinner.franchiseName,
      tossDecision,
      innings: inningsList,
      winnerTeamKey,
      winnerTeamName,
      isTie,
      isDraw,
      superOverPlayed,
      superOverSummary,
      resultSummary,
      playerOfMatch,
      simulationLog: log
    };
  }
  // ---- Project Visible Slice Based on revealedBallIndex ----
  projectMatchState(params) {
    const rules = this.config.formatRules[params.cricketFormat];
    const totalDeliveries = params.computedInnings.reduce((acc, i) => acc + i.deliveries.length, 0);
    const revealed = clamp(params.revealedBallIndex, 0, totalDeliveries);
    if (params.status === "scheduled" || params.computedInnings.length === 0) {
      return {
        id: params.id,
        tournamentId: params.tournamentId,
        tournamentName: params.tournamentName,
        stageCode: params.stageCode,
        stageLabel: params.stageLabel,
        matchNumber: params.matchNumber,
        cricketFormat: params.cricketFormat,
        homeTeam: params.homeTeam,
        awayTeam: params.awayTeam,
        venue: params.venue,
        pitchType: params.pitchType,
        weatherCondition: params.weatherCondition,
        status: params.status,
        presentationMode: params.presentationMode,
        deterministicSeed: params.deterministicSeed,
        tossWinnerKey: params.tossWinnerKey,
        tossWinnerName: params.tossWinnerName,
        tossDecision: params.tossDecision,
        currentInningsNumber: 1,
        revealedBallIndex: 0,
        totalComputedDeliveries: totalDeliveries,
        isResultLocked: params.isResultLocked,
        winnerTeamKey: null,
        winnerTeamName: null,
        isTie: false,
        isDraw: false,
        superOverPlayed: false,
        superOverSummary: null,
        resultSummary: null,
        playerOfMatch: null,
        userTactics: params.userTactics,
        canAdjustTacticsNow: true,
        liveSnapshot: null,
        innings: [],
        simulationLog: params.simulationLog,
        completedAt: null,
        updatedAt: params.updatedAt
      };
    }
    let remaining = revealed;
    const visibleInnings = [];
    let currentInningsNumber = 1;
    let liveSnapshot = null;
    let canAdjustTacticsNow = params.status !== "completed";
    for (const fullInn of params.computedInnings) {
      if (remaining <= 0 && visibleInnings.length > 0) break;
      const takeCount = Math.min(fullInn.deliveries.length, Math.max(0, remaining));
      remaining -= takeCount;
      currentInningsNumber = fullInn.inningsNumber;
      if (takeCount === fullInn.deliveries.length && (revealed >= totalDeliveries || remaining > 0 || takeCount > 0)) {
      }
      const slice = fullInn.deliveries.slice(0, takeCount);
      if (takeCount === fullInn.deliveries.length) {
        visibleInnings.push(fullInn);
        if (slice.length > 0) {
          const last = slice[slice.length - 1];
          liveSnapshot = {
            inningsNumber: fullInn.inningsNumber,
            battingTeamKey: fullInn.battingTeamKey,
            battingTeamName: fullInn.battingTeamName,
            bowlingTeamKey: fullInn.bowlingTeamKey,
            bowlingTeamName: fullInn.bowlingTeamName,
            scoreDisplay: `${fullInn.totalRuns}/${fullInn.wicketsLost}`,
            oversDisplay: fullInn.oversDisplay,
            runRate: fullInn.runRate,
            targetRuns: fullInn.targetRuns,
            requiredRunRate: fullInn.requiredRunRate,
            runsNeeded: fullInn.targetRuns !== null ? Math.max(0, fullInn.targetRuns - fullInn.totalRuns) : null,
            ballsRemaining: rules.maxOversPerInnings !== null ? Math.max(0, rules.maxOversPerInnings * 6 - fullInn.legalBalls) : null,
            striker: fullInn.battingCard.find((b) => b.playerId === last.strikerId) ?? null,
            nonStriker: fullInn.battingCard.find((b) => b.playerId === last.nonStrikerId) ?? null,
            currentBowler: fullInn.bowlingCard.find((b) => b.playerId === last.bowlerId) ?? null,
            currentPartnership: fullInn.partnerships[fullInn.partnerships.length - 1] ?? null,
            recentBalls: slice.slice(-12),
            latestEvent: last
          };
        }
        continue;
      }
      const battingTeam = fullInn.battingTeamKey === params.homeTeam.teamKey ? params.homeTeam : params.awayTeam;
      const bowlingTeam = fullInn.bowlingTeamKey === params.homeTeam.teamKey ? params.homeTeam : params.awayTeam;
      const batCards = /* @__PURE__ */ new Map();
      for (const p of [...battingTeam.playingXI].sort((a, b) => a.battingOrder - b.battingOrder)) {
        batCards.set(p.playerId, {
          battingOrder: p.battingOrder,
          playerId: p.playerId,
          playerName: p.fullName,
          primaryRole: p.primaryRole,
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          strikeRate: 0,
          isOut: false,
          dismissalText: "did not bat"
        });
      }
      const bowlCards = /* @__PURE__ */ new Map();
      for (const b of bowlingTeam.playingXI) {
        bowlCards.set(b.playerId, {
          playerId: b.playerId,
          playerName: b.fullName,
          bowlingStyle: b.bowlingStyle,
          legalBalls: 0,
          oversDisplay: "0.0",
          maidens: 0,
          runsConceded: 0,
          wickets: 0,
          economy: 0,
          wides: 0,
          noBalls: 0
        });
      }
      let runs = 0;
      let wkts = 0;
      let legal = 0;
      const extras = { wides: 0, noBalls: 0, byes: 0, legByes: 0, total: 0 };
      const fow = [];
      const oversMap = /* @__PURE__ */ new Map();
      const partnerships = [];
      let curP = null;
      for (const ev of slice) {
        runs += ev.runsBatter + ev.runsExtras;
        if (ev.isLegalDelivery) legal += 1;
        if (ev.extraType === "wide") {
          extras.wides += ev.runsExtras;
          extras.total += ev.runsExtras;
        } else if (ev.extraType === "no_ball") {
          extras.noBalls += ev.runsExtras;
          extras.total += ev.runsExtras;
        } else if (ev.extraType === "bye") {
          extras.byes += ev.runsExtras;
          extras.total += ev.runsExtras;
        } else if (ev.extraType === "leg_bye") {
          extras.legByes += ev.runsExtras;
          extras.total += ev.runsExtras;
        }
        const sc = batCards.get(ev.strikerId);
        if (sc) {
          if (ev.extraType !== "wide") sc.balls += 1;
          sc.runs += ev.runsBatter;
          if (ev.isBoundaryFour) sc.fours += 1;
          if (ev.isBoundarySix) sc.sixes += 1;
          sc.dismissalText = "not out";
        }
        const nsc = batCards.get(ev.nonStrikerId);
        if (nsc && nsc.dismissalText === "did not bat") nsc.dismissalText = "not out";
        const bc = bowlCards.get(ev.bowlerId);
        if (bc) {
          if (ev.isLegalDelivery) bc.legalBalls += 1;
          bc.runsConceded += ev.runsBatter + (ev.extraType === "wide" || ev.extraType === "no_ball" ? ev.runsExtras : 0);
          if (ev.extraType === "wide") bc.wides += 1;
          if (ev.extraType === "no_ball") bc.noBalls += 1;
          if (ev.isWicket && ev.dismissalType !== "run_out") bc.wickets += 1;
        }
        if (!curP) {
          curP = {
            wicketNumber: wkts + 1,
            batter1Name: ev.strikerName,
            batter2Name: ev.nonStrikerName,
            runs: 0,
            balls: 0
          };
        }
        curP.runs += ev.runsBatter + ev.runsExtras;
        if (ev.isLegalDelivery) curP.balls += 1;
        if (ev.isWicket) {
          wkts += 1;
          const fullBat = fullInn.battingCard.find((b) => b.playerId === (ev.dismissedPlayerId ?? ev.strikerId));
          const card = batCards.get(ev.dismissedPlayerId ?? ev.strikerId);
          if (card) {
            card.isOut = true;
            card.dismissalText = fullBat?.dismissalText ?? "out";
          }
          fow.push({
            wicketNumber: wkts,
            scoreAtFall: runs,
            oversDisplay: ballsToOversDisplay(legal),
            playerId: ev.dismissedPlayerId ?? ev.strikerId,
            playerName: ev.dismissedPlayerName ?? ev.strikerName,
            dismissalText: card?.dismissalText ?? "out"
          });
          partnerships.push(curP);
          curP = null;
        }
        const arr = oversMap.get(ev.overNumber) ?? [];
        arr.push(ev);
        oversMap.set(ev.overNumber, arr);
      }
      if (curP) partnerships.push(curP);
      const overs = Array.from(oversMap.entries()).map(([oNum, list]) => {
        const lastEv2 = list[list.length - 1];
        const oRuns = list.reduce((acc, d) => acc + d.runsBatter + d.runsExtras, 0);
        const oWkts = list.filter((d) => d.isWicket).length;
        const legalInO = list.filter((d) => d.isLegalDelivery).length;
        if (legalInO === 6 && oRuns === 0) {
          const bc = bowlCards.get(list[0].bowlerId);
          if (bc) bc.maidens += 1;
        }
        return {
          overNumber: oNum,
          inningsNumber: fullInn.inningsNumber,
          bowlerId: list[0].bowlerId,
          bowlerName: list[0].bowlerName,
          runsInOver: oRuns,
          wicketsInOver: oWkts,
          scoreAfterOver: `${lastEv2.cumulativeRuns}/${lastEv2.cumulativeWickets}`,
          ballLabels: list.map((d) => d.overBallLabel),
          deliveries: list
        };
      });
      const battingCard = Array.from(batCards.values()).map((c) => ({
        ...c,
        strikeRate: c.balls > 0 ? Math.round(c.runs / c.balls * 1e3) / 10 : 0
      }));
      const bowlingCard = Array.from(bowlCards.values()).filter((b) => b.legalBalls > 0 || b.wides > 0 || b.noBalls > 0).map((b) => ({
        ...b,
        oversDisplay: ballsToOversDisplay(b.legalBalls),
        economy: b.legalBalls > 0 ? Math.round(b.runsConceded / (b.legalBalls / 6) * 100) / 100 : 0
      }));
      const floatOvers = Math.max(0.166, ballsToFloatOvers(legal));
      const runRate = Math.round(runs / floatOvers * 100) / 100;
      let requiredRunRate = null;
      let ballsRemaining = null;
      if (fullInn.targetRuns !== null && rules.maxOversPerInnings !== null) {
        ballsRemaining = Math.max(0, rules.maxOversPerInnings * 6 - legal);
        requiredRunRate = runs >= fullInn.targetRuns ? 0 : Math.round((fullInn.targetRuns - runs) * 6 / Math.max(1, ballsRemaining) * 100) / 100;
      } else if (rules.maxOversPerInnings !== null) {
        ballsRemaining = Math.max(0, rules.maxOversPerInnings * 6 - legal);
      }
      const partialInn = {
        inningsNumber: fullInn.inningsNumber,
        battingTeamKey: fullInn.battingTeamKey,
        battingTeamName: fullInn.battingTeamName,
        bowlingTeamKey: fullInn.bowlingTeamKey,
        bowlingTeamName: fullInn.bowlingTeamName,
        totalRuns: runs,
        wicketsLost: wkts,
        legalBalls: legal,
        oversDisplay: ballsToOversDisplay(legal),
        extras,
        targetRuns: fullInn.targetRuns,
        runRate,
        requiredRunRate,
        allOut: wkts >= 10,
        declared: false,
        battingCard,
        bowlingCard,
        fallOfWickets: fow,
        partnerships,
        overs,
        deliveries: slice
      };
      visibleInnings.push(partialInn);
      const lastEv = slice[slice.length - 1] ?? null;
      canAdjustTacticsNow = params.status !== "completed" && legal % 6 === 0;
      liveSnapshot = {
        inningsNumber: partialInn.inningsNumber,
        battingTeamKey: partialInn.battingTeamKey,
        battingTeamName: partialInn.battingTeamName,
        bowlingTeamKey: partialInn.bowlingTeamKey,
        bowlingTeamName: partialInn.bowlingTeamName,
        scoreDisplay: `${runs}/${wkts}`,
        oversDisplay: partialInn.oversDisplay,
        runRate,
        targetRuns: partialInn.targetRuns,
        requiredRunRate,
        runsNeeded: partialInn.targetRuns !== null ? Math.max(0, partialInn.targetRuns - runs) : null,
        ballsRemaining,
        striker: lastEv ? battingCard.find((b) => b.playerId === lastEv.strikerId) ?? null : battingCard[0] ?? null,
        nonStriker: lastEv ? battingCard.find((b) => b.playerId === lastEv.nonStrikerId) ?? null : battingCard[1] ?? null,
        currentBowler: lastEv ? bowlingCard.find((b) => b.playerId === lastEv.bowlerId) ?? null : null,
        currentPartnership: partnerships[partnerships.length - 1] ?? null,
        recentBalls: slice.slice(-12),
        latestEvent: lastEv
      };
    }
    const isCompleted = params.status === "completed";
    return {
      id: params.id,
      tournamentId: params.tournamentId,
      tournamentName: params.tournamentName,
      stageCode: params.stageCode,
      stageLabel: params.stageLabel,
      matchNumber: params.matchNumber,
      cricketFormat: params.cricketFormat,
      homeTeam: params.homeTeam,
      awayTeam: params.awayTeam,
      venue: params.venue,
      pitchType: params.pitchType,
      weatherCondition: params.weatherCondition,
      status: params.status,
      presentationMode: params.presentationMode,
      deterministicSeed: params.deterministicSeed,
      tossWinnerKey: params.tossWinnerKey,
      tossWinnerName: params.tossWinnerName,
      tossDecision: params.tossDecision,
      currentInningsNumber,
      revealedBallIndex: revealed,
      totalComputedDeliveries: totalDeliveries,
      isResultLocked: params.isResultLocked,
      winnerTeamKey: isCompleted ? params.winnerTeamKey : null,
      winnerTeamName: isCompleted ? params.winnerTeamName : null,
      isTie: isCompleted ? params.isTie : false,
      isDraw: isCompleted ? params.isDraw : false,
      superOverPlayed: isCompleted ? params.superOverPlayed : false,
      superOverSummary: isCompleted ? params.superOverSummary : null,
      resultSummary: isCompleted ? params.resultSummary : null,
      playerOfMatch: isCompleted ? params.playerOfMatch : null,
      userTactics: params.userTactics,
      canAdjustTacticsNow,
      liveSnapshot,
      innings: visibleInnings,
      simulationLog: isCompleted ? params.simulationLog : params.simulationLog.slice(0, 1),
      completedAt: params.completedAt,
      updatedAt: params.updatedAt
    };
  }
};
var matchSimulationEngine = new MatchSimulationEngine();

// server/tournamentStore.ts
import crypto11 from "node:crypto";
function isSpinPlayer(p) {
  const st = p.bowlingStyle.toLowerCase();
  return p.primaryRole === "Spin Bowler" || st.includes("spin") || st.includes("orthodox") || st.includes("leg") || st.includes("chinaman");
}
function isBowlingCapable(p) {
  return p.primaryRole === "Fast Bowler" || p.primaryRole === "Spin Bowler" || p.primaryRole === "Bowling All-rounder" || p.primaryRole === "Batting All-rounder" || p.ratings.bowlingRating >= 58;
}
function toMatchLineupPlayer(p, battingOrder, opts) {
  const spin = isSpinPlayer(p);
  return {
    playerId: p.id,
    fullName: p.fullName,
    displayName: p.displayName,
    primaryRole: p.primaryRole,
    battingHand: p.battingHand,
    bowlingStyle: p.bowlingStyle,
    nationality: p.nationality,
    isWicketkeeper: opts?.isWicketkeeper ?? (p.primaryRole === "Wicketkeeper Batter" || p.secondaryRole === "Wicketkeeper Batter"),
    isCaptain: Boolean(opts?.isCaptain),
    isBowlingOption: opts?.isBowlingOption ?? isBowlingCapable(p),
    battingOrder,
    overallRating: p.ratings.overallRating,
    battingRating: p.ratings.battingRating,
    bowlingRating: p.ratings.bowlingRating,
    fieldingRating: p.ratings.fieldingRating,
    currentForm: p.form.currentForm,
    fitnessCondition: p.form.fitnessCondition,
    attributes: {
      battingSkill: p.attributes.battingSkill,
      powerHitting: p.attributes.powerHitting,
      battingConsistency: p.attributes.battingConsistency,
      timing: p.attributes.timing,
      againstPace: p.attributes.againstPace,
      againstSpin: p.attributes.againstSpin,
      finishingAbility: p.attributes.finishingAbility,
      runningBetweenWickets: p.attributes.runningBetweenWickets,
      bowlingSkill: p.attributes.bowlingSkill,
      paceOrSpinQuality: p.attributes.paceOrSpinQuality,
      bowlingAccuracy: p.attributes.bowlingAccuracy,
      swing: p.attributes.swing,
      seam: p.attributes.seam,
      variations: p.attributes.variations,
      yorkerAbility: p.attributes.yorkerAbility,
      deathBowling: p.attributes.deathBowling,
      powerplayBowling: p.attributes.powerplayBowling,
      economyControl: p.attributes.economyControl,
      wicketTakingAbility: p.attributes.wicketTakingAbility,
      catching: p.attributes.catching,
      wicketkeeping: p.attributes.wicketkeepingSkill,
      pressureHandling: p.attributes.pressureHandling,
      matchAwareness: Math.round((p.attributes.experience + p.attributes.leadership) / 2)
    }
  };
}
function orderXiIntelligently(players) {
  const scoreForTop = (p) => {
    if (p.primaryRole === "Batter" || p.primaryRole === "Wicketkeeper Batter") {
      return p.battingRating * 1.25 + p.attributes.timing * 0.4;
    }
    if (p.primaryRole === "Batting All-rounder") return p.battingRating * 1.1;
    if (p.primaryRole === "Bowling All-rounder") return p.battingRating * 0.9;
    return p.battingRating * 0.65;
  };
  const sorted = [...players].sort((a, b) => scoreForTop(b) - scoreForTop(a));
  return sorted.map((p, idx) => ({ ...p, battingOrder: idx + 1 }));
}
function summarizeTeamRatings(xi) {
  const n = Math.max(1, xi.length);
  const ovr = Math.round(xi.reduce((acc, p) => acc + p.overallRating, 0) / n);
  const bat = Math.round(
    xi.slice(0, 7).reduce((acc, p) => acc + p.battingRating, 0) / Math.max(1, Math.min(7, xi.length))
  );
  const bowlers = xi.filter((p) => p.isBowlingOption);
  const bowlPool = bowlers.length >= 4 ? bowlers : [...xi].sort((a, b) => b.bowlingRating - a.bowlingRating).slice(0, 5);
  const bowl = Math.round(bowlPool.reduce((acc, p) => acc + p.bowlingRating, 0) / Math.max(1, bowlPool.length));
  return { overallRating: ovr, battingStrength: bat, bowlingStrength: bowl };
}
var TournamentStore = class {
  constructor() {
    this.tournaments = /* @__PURE__ */ new Map();
    this.matchesIndex = /* @__PURE__ */ new Map();
    // matchId -> tournamentId
    this.rewardedKeys = /* @__PURE__ */ new Set();
    this.tournamentListeners = /* @__PURE__ */ new Set();
    this.matchCompletedListeners = /* @__PURE__ */ new Set();
    this.seedInitialTournaments();
  }
  onTournamentUpdated(listener) {
    this.tournamentListeners.add(listener);
    return () => this.tournamentListeners.delete(listener);
  }
  onMatchCompleted(listener) {
    this.matchCompletedListeners.add(listener);
    return () => this.matchCompletedListeners.delete(listener);
  }
  emitTournamentUpdated(t) {
    const projected = this.toTournamentRecord(t, t.createdByUserId);
    for (const listener of this.tournamentListeners) {
      try {
        listener(projected);
      } catch {
      }
    }
  }
  getPublishedPool() {
    return playerStore.queryPublicPlayers({ page: 1, pageSize: 36 }).items.concat(
      playerStore.queryPublicPlayers({ page: 2, pageSize: 36 }).items,
      playerStore.queryPublicPlayers({ page: 3, pageSize: 36 }).items
    );
  }
  buildAiTeamEntries(count, excludedTeamNames, usedPlayerIds, groupSplit) {
    const pool = this.getPublishedPool();
    const personas = aiPersonalityService.listPersonas(false);
    const availableFranchises = NEUTRAL_FRANCHISE_POOL.filter(
      (f) => !excludedTeamNames.has(f.name.toLowerCase())
    );
    const teams = [];
    for (let i = 0; i < count; i += 1) {
      const template = availableFranchises[i % availableFranchises.length] ?? {
        code: `AI${i + 1}`,
        name: `Metro Challengers ${i + 1}`,
        city: "Global",
        accentHex: "#1E40AF"
      };
      const persona = personas[i % Math.max(1, personas.length)];
      const teamUsed = /* @__PURE__ */ new Set();
      const picked = [];
      const pickByPredicate = (pred, targetCount) => {
        for (const pass of [0, 1]) {
          for (const p of pool) {
            if (picked.length >= 11 || targetCount <= 0) break;
            if (teamUsed.has(p.id)) continue;
            if (pass === 0 && usedPlayerIds.has(p.id)) continue;
            if (pred(p)) {
              picked.push(p);
              teamUsed.add(p.id);
              usedPlayerIds.add(p.id);
              targetCount -= 1;
            }
          }
        }
      };
      pickByPredicate((p) => p.primaryRole === "Wicketkeeper Batter", 1);
      pickByPredicate((p) => p.primaryRole === "Batter", 3);
      pickByPredicate(
        (p) => p.primaryRole === "Batting All-rounder" || p.primaryRole === "Bowling All-rounder",
        2
      );
      pickByPredicate((p) => p.primaryRole === "Fast Bowler", 3);
      pickByPredicate((p) => p.primaryRole === "Spin Bowler", 1);
      pickByPredicate(() => true, 11 - picked.length);
      let lineup = picked.map(
        (p, idx) => toMatchLineupPlayer(p, idx + 1, {
          isCaptain: idx === 0
        })
      );
      lineup = orderXiIntelligently(lineup);
      if (lineup.length > 0 && !lineup.some((l) => l.isCaptain)) {
        lineup[0].isCaptain = true;
      }
      const ratings = summarizeTeamRatings(lineup);
      const batApproach = persona?.code === "AGGRESSIVE_OWNER" ? "Aggressive" : persona?.code === "BUDGET_CONTROLLER" ? "Conservative" : "Balanced";
      const bowlApproach = persona?.code === "BOWLING_SPECIALIST" ? "Pace-focused" : "Balanced";
      teams.push({
        teamKey: `ai-${template.code.toLowerCase()}-${i + 1}`,
        franchiseName: template.name,
        city: template.city,
        accentHex: template.accentHex,
        controllerType: "ai",
        ownerUserId: null,
        aiPersonaId: persona?.id ?? null,
        groupName: groupSplit ? i % 2 === 0 ? "Group A" : "Group B" : "League",
        chemistryScore: 72 + i * 5 % 15,
        chemistryModifier: 0.7 + i % 4 * 0.4,
        battingApproach: batApproach,
        bowlingApproach: bowlApproach,
        overallRating: ratings.overallRating,
        battingStrength: ratings.battingStrength,
        bowlingStrength: ratings.bowlingStrength,
        playingXI: lineup,
        usingLoanFillersCount: 0
      });
    }
    return teams;
  }
  buildHumanTeamEntry(user, groupName = "Group A") {
    const overview = franchiseHqStore.getOverviewData(user);
    const pool = this.getPublishedPool();
    const usedIds = /* @__PURE__ */ new Set();
    const lineup = [];
    if (overview.activeLineup && overview.activeLineup.slots.length > 0) {
      const byAssignId = new Map(overview.activeAssignments.map((a) => [a.id, a]));
      for (const slot of [...overview.activeLineup.slots].sort((a, b) => a.order - b.order)) {
        const assign = byAssignId.get(slot.assignmentId);
        if (!assign) continue;
        usedIds.add(assign.player.id);
        lineup.push(
          toMatchLineupPlayer(assign.player, lineup.length + 1, {
            isCaptain: slot.isCaptain,
            isWicketkeeper: slot.isWicketkeeper,
            isBowlingOption: slot.isBowlingOption
          })
        );
      }
    } else {
      for (const assign of overview.activeAssignments.slice(0, 11)) {
        usedIds.add(assign.player.id);
        lineup.push(
          toMatchLineupPlayer(assign.player, lineup.length + 1, {
            isCaptain: lineup.length === 0
          })
        );
      }
    }
    const realCount = lineup.length;
    const fillerNeeded = Math.max(0, 11 - lineup.length);
    if (fillerNeeded > 0) {
      const hasKeeper = lineup.some((l) => l.isWicketkeeper);
      let bowlingCount = lineup.filter((l) => l.isBowlingOption).length;
      if (!hasKeeper) {
        const wk = pool.find((p) => !usedIds.has(p.id) && p.primaryRole === "Wicketkeeper Batter");
        if (wk) {
          usedIds.add(wk.id);
          lineup.push(toMatchLineupPlayer(wk, lineup.length + 1, { isWicketkeeper: true }));
        }
      }
      while (lineup.length < 11 && bowlingCount < 5) {
        const bwl = pool.find(
          (p) => !usedIds.has(p.id) && (p.primaryRole === "Fast Bowler" || p.primaryRole === "Spin Bowler" || p.primaryRole === "Bowling All-rounder")
        );
        if (!bwl) break;
        usedIds.add(bwl.id);
        lineup.push(toMatchLineupPlayer(bwl, lineup.length + 1, { isBowlingOption: true }));
        bowlingCount += 1;
      }
      for (const p of pool) {
        if (lineup.length >= 11) break;
        if (usedIds.has(p.id)) continue;
        usedIds.add(p.id);
        lineup.push(toMatchLineupPlayer(p, lineup.length + 1));
      }
      const ordered = orderXiIntelligently(lineup);
      if (!ordered.some((l) => l.isCaptain) && ordered.length > 0) {
        ordered[0].isCaptain = true;
      }
      lineup.splice(0, lineup.length, ...ordered);
    }
    const ratings = summarizeTeamRatings(lineup);
    return {
      team: {
        teamKey: `user-${user.id}`,
        franchiseName: user.franchiseName || `${user.displayName} XI`,
        city: user.franchiseCity || "Home Ground",
        accentHex: "#D4AF37",
        controllerType: "human",
        ownerUserId: user.id,
        aiPersonaId: null,
        groupName,
        chemistryScore: overview.chemistryReport.overallScore,
        chemistryModifier: overview.chemistryReport.ratingModifier,
        battingApproach: overview.strategy.battingApproach,
        bowlingApproach: overview.strategy.bowlingApproach,
        overallRating: ratings.overallRating,
        battingStrength: ratings.battingStrength,
        bowlingStrength: ratings.bowlingStrength,
        playingXI: lineup,
        usingLoanFillersCount: Math.max(0, 11 - realCount)
      },
      usedPlayerIds: usedIds
    };
  }
  generateRoundRobinPairs(teamKeys, doubleRound) {
    const list = [...teamKeys];
    if (list.length % 2 === 1) list.push("__BYE__");
    const n = list.length;
    const rounds = n - 1;
    const pairs = [];
    const working = [...list];
    for (let r = 0; r < rounds; r += 1) {
      for (let i = 0; i < n / 2; i += 1) {
        const t1 = working[i];
        const t2 = working[n - 1 - i];
        if (t1 !== "__BYE__" && t2 !== "__BYE__") {
          pairs.push(r % 2 === 0 ? [t1, t2] : [t2, t1]);
        }
      }
      const fixed = working[0];
      const rotated = [working[n - 1], ...working.slice(1, n - 1)];
      working.splice(0, working.length, fixed, ...rotated);
    }
    if (doubleRound) {
      const returnLegs = pairs.map(([h, a]) => [a, h]);
      return [...pairs, ...returnLegs];
    }
    return pairs;
  }
  createMatchRecord(params) {
    const id = `mat-${crypto11.randomUUID().slice(0, 8)}`;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const record = {
      id,
      tournamentId: params.tournamentId,
      stageCode: params.stageCode,
      stageLabel: params.stageLabel,
      matchNumber: params.matchNumber,
      isPlayoffMatch: params.isPlayoffMatch,
      cricketFormat: params.cricketFormat,
      homeTeamKey: params.homeTeamKey,
      awayTeamKey: params.awayTeamKey,
      venueId: params.venue.id,
      pitchType: params.pitchOverride ?? params.venue.pitchType,
      weatherCondition: params.weatherOverride ?? params.venue.defaultWeather,
      status: "scheduled",
      presentationMode: "over_by_over",
      deterministicSeed: hashSeed(`${params.tournamentId}:${params.stageCode}:${params.matchNumber}:${id}`),
      tossWinnerKey: null,
      tossWinnerName: null,
      tossDecision: null,
      computedInnings: [],
      revealedBallIndex: 0,
      isResultLocked: false,
      winnerTeamKey: null,
      winnerTeamName: null,
      isTie: false,
      isDraw: false,
      superOverPlayed: false,
      superOverSummary: null,
      resultSummary: null,
      playerOfMatch: null,
      userTactics: null,
      simulationLog: [],
      completedAt: null,
      updatedAt: now
    };
    this.matchesIndex.set(id, params.tournamentId);
    return record;
  }
  generateInitialFixtures(t) {
    const venues = matchSimulationEngine.listVenues(false);
    const keys = t.teams.map((tm) => tm.teamKey);
    const fixtures = [];
    let matchNumber = 1;
    const pushPair = (pair, stageCode, stageLabel, isPlayoff) => {
      const venue = venues[(matchNumber - 1) % venues.length];
      fixtures.push(
        this.createMatchRecord({
          tournamentId: t.id,
          stageCode,
          stageLabel,
          matchNumber: matchNumber++,
          isPlayoffMatch: isPlayoff,
          cricketFormat: t.cricketFormat,
          homeTeamKey: pair[0],
          awayTeamKey: pair[1],
          venue
        })
      );
    };
    if (t.tournamentFormat === "playoffs" || t.tournamentFormat === "semi_final_final") {
      if (keys.length >= 4) {
        pushPair([keys[0], keys[3]], "SF1", "Semi-Final 1", true);
        pushPair([keys[1], keys[2]], "SF2", "Semi-Final 2", true);
      } else if (keys.length >= 2) {
        pushPair([keys[0], keys[1]], "FINAL", "Championship Final", true);
      }
      t.status = "playoffs";
      return fixtures;
    }
    if (t.tournamentFormat === "group_stage" && keys.length >= 4) {
      const groupA = t.teams.filter((tm) => tm.groupName === "Group A").map((tm) => tm.teamKey);
      const groupB = t.teams.filter((tm) => tm.groupName !== "Group A").map((tm) => tm.teamKey);
      const pairsA = this.generateRoundRobinPairs(groupA, false);
      const pairsB = this.generateRoundRobinPairs(groupB, false);
      const maxLen = Math.max(pairsA.length, pairsB.length);
      for (let i = 0; i < maxLen; i += 1) {
        if (pairsA[i]) pushPair(pairsA[i], "GRP_A", "Group A", false);
        if (pairsB[i]) pushPair(pairsB[i], "GRP_B", "Group B", false);
      }
      t.status = "league_stage";
      return fixtures;
    }
    const doubleRound = t.tournamentFormat === "double_round_robin";
    const pairs = this.generateRoundRobinPairs(keys, doubleRound);
    for (const pair of pairs) {
      pushPair(pair, "LEAGUE", "League Stage", false);
    }
    t.status = "league_stage";
    return fixtures;
  }
  seedInitialTournaments() {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const makeSeedTournament = (cfg) => {
      const league = GLOBAL_LEAGUES_PREVIEW.find((l) => l.code === cfg.leagueCode) ?? GLOBAL_LEAGUES_PREVIEW[2];
      const usedIds = /* @__PURE__ */ new Set();
      const teams = this.buildAiTeamEntries(
        cfg.teamCount,
        /* @__PURE__ */ new Set(),
        usedIds,
        cfg.tournamentFormat === "group_stage"
      );
      const t = {
        id: cfg.id,
        code: cfg.code,
        name: cfg.name,
        seasonLabel: cfg.seasonLabel,
        leagueCode: league.code,
        leagueName: league.name,
        cricketFormat: cfg.cricketFormat,
        tournamentFormat: cfg.tournamentFormat,
        status: "upcoming",
        pointsConfig: { win: 2, tie: 1, nr: 1, loss: 0 },
        tieBreakerOrder: ["nrr", "wins", "head_to_head"],
        qualificationSlots: cfg.qualificationSlots,
        teams,
        matches: [],
        championTeamKey: null,
        championTeamName: null,
        playerOfTournament: null,
        createdByUserId: null,
        competitionMode: "online_casual",
        onlineLeagueSeasonId: null,
        createdAt: now,
        updatedAt: now
      };
      t.matches = this.generateInitialFixtures(t);
      this.tournaments.set(t.id, t);
    };
    makeSeedTournament({
      id: "tour-southern-t20",
      code: "SB-T20-S1",
      name: "Southern Bash T20 Championship",
      seasonLabel: "Season I",
      leagueCode: "AUS",
      cricketFormat: "T20",
      tournamentFormat: "league_playoffs",
      teamCount: 4,
      qualificationSlots: 4
    });
    makeSeedTournament({
      id: "tour-sprint-t10",
      code: "GC-T10-S1",
      name: "Global Challengers T10 Cup",
      seasonLabel: "Season I",
      leagueCode: "WI",
      cricketFormat: "T10",
      tournamentFormat: "double_round_robin",
      teamCount: 4,
      qualificationSlots: 2
    });
    makeSeedTournament({
      id: "tour-heritage-odi",
      code: "PH-ODI-S1",
      name: "Premier Heritage ODI Trophy",
      seasonLabel: "Season I",
      leagueCode: "IND",
      cricketFormat: "ODI",
      tournamentFormat: "round_robin",
      teamCount: 4,
      qualificationSlots: 2
    });
  }
  // ---- Standings, NRR & Tie-Breakers ----
  computeStandings(t) {
    const rules = matchSimulationEngine.getConfig().formatRules[t.cricketFormat];
    const maxBallsPerInnings = rules.maxOversPerInnings ? rules.maxOversPerInnings * 6 : null;
    const accMap = /* @__PURE__ */ new Map();
    for (const tm of t.teams) {
      accMap.set(tm.teamKey, {
        team: tm,
        matchesPlayed: 0,
        wins: 0,
        losses: 0,
        tiesOrNr: 0,
        draws: 0,
        points: 0,
        runsFor: 0,
        ballsFor: 0,
        runsAgainst: 0,
        ballsAgainst: 0,
        recentForm: []
      });
    }
    const leagueMatches = t.matches.filter((m) => m.status === "completed" && !m.isPlayoffMatch);
    for (const m of leagueMatches) {
      const homeAcc = accMap.get(m.homeTeamKey);
      const awayAcc = accMap.get(m.awayTeamKey);
      if (!homeAcc || !awayAcc) continue;
      homeAcc.matchesPlayed += 1;
      awayAcc.matchesPlayed += 1;
      if (m.winnerTeamKey === m.homeTeamKey) {
        homeAcc.wins += 1;
        homeAcc.points += t.pointsConfig.win;
        homeAcc.recentForm.push("W");
        awayAcc.losses += 1;
        awayAcc.points += t.pointsConfig.loss;
        awayAcc.recentForm.push("L");
      } else if (m.winnerTeamKey === m.awayTeamKey) {
        awayAcc.wins += 1;
        awayAcc.points += t.pointsConfig.win;
        awayAcc.recentForm.push("W");
        homeAcc.losses += 1;
        homeAcc.points += t.pointsConfig.loss;
        homeAcc.recentForm.push("L");
      } else if (m.isDraw) {
        homeAcc.draws += 1;
        awayAcc.draws += 1;
        homeAcc.points += t.pointsConfig.tie;
        awayAcc.points += t.pointsConfig.tie;
        homeAcc.recentForm.push("D");
        awayAcc.recentForm.push("D");
      } else {
        homeAcc.tiesOrNr += 1;
        awayAcc.tiesOrNr += 1;
        homeAcc.points += t.pointsConfig.tie;
        awayAcc.points += t.pointsConfig.tie;
        homeAcc.recentForm.push("T");
        awayAcc.recentForm.push("T");
      }
      for (const inn of m.computedInnings) {
        const batAcc = accMap.get(inn.battingTeamKey);
        const bowlAcc = accMap.get(inn.bowlingTeamKey);
        if (!batAcc || !bowlAcc) continue;
        const effectiveBalls = inn.allOut && maxBallsPerInnings !== null ? maxBallsPerInnings : Math.max(1, inn.legalBalls);
        batAcc.runsFor += inn.totalRuns;
        batAcc.ballsFor += effectiveBalls;
        bowlAcc.runsAgainst += inn.totalRuns;
        bowlAcc.ballsAgainst += effectiveBalls;
      }
    }
    const headToHeadEdge = (keyA, keyB) => {
      let diff = 0;
      for (const m of leagueMatches) {
        if (m.homeTeamKey === keyA && m.awayTeamKey === keyB || m.homeTeamKey === keyB && m.awayTeamKey === keyA) {
          if (m.winnerTeamKey === keyA) diff += 1;
          else if (m.winnerTeamKey === keyB) diff -= 1;
        }
      }
      return diff;
    };
    const rows = Array.from(accMap.values()).map((a) => {
      const rateFor = a.ballsFor > 0 ? a.runsFor / (a.ballsFor / 6) : 0;
      const rateAgainst = a.ballsAgainst > 0 ? a.runsAgainst / (a.ballsAgainst / 6) : 0;
      const nrr = a.ballsFor > 0 || a.ballsAgainst > 0 ? Math.round((rateFor - rateAgainst) * 1e3) / 1e3 : 0;
      return {
        team: a.team,
        matchesPlayed: a.matchesPlayed,
        wins: a.wins,
        losses: a.losses,
        tiesOrNr: a.tiesOrNr,
        draws: a.draws,
        points: a.points,
        runsFor: a.runsFor,
        oversForDisplay: ballsToOversDisplay(a.ballsFor),
        runsAgainst: a.runsAgainst,
        oversAgainstDisplay: ballsToOversDisplay(a.ballsAgainst),
        netRunRate: nrr,
        recentForm: a.recentForm.slice(-5)
      };
    });
    rows.sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      for (const tb of t.tieBreakerOrder) {
        if (tb === "wins" && b.wins !== a.wins) return b.wins - a.wins;
        if (tb === "nrr" && b.netRunRate !== a.netRunRate) return b.netRunRate - a.netRunRate;
        if (tb === "head_to_head") {
          const h2h = headToHeadEdge(b.team.teamKey, a.team.teamKey);
          if (h2h !== 0) return h2h;
        }
      }
      if (b.netRunRate !== a.netRunRate) return b.netRunRate - a.netRunRate;
      return b.team.overallRating - a.team.overallRating;
    });
    return rows.map((r, idx) => ({
      position: idx + 1,
      teamKey: r.team.teamKey,
      franchiseName: r.team.franchiseName,
      accentHex: r.team.accentHex,
      controllerType: r.team.controllerType,
      groupName: r.team.groupName,
      matchesPlayed: r.matchesPlayed,
      wins: r.wins,
      losses: r.losses,
      tiesOrNr: r.tiesOrNr,
      draws: r.draws,
      points: r.points,
      runsFor: r.runsFor,
      oversForDisplay: r.oversForDisplay,
      runsAgainst: r.runsAgainst,
      oversAgainstDisplay: r.oversAgainstDisplay,
      netRunRate: r.netRunRate,
      qualified: idx + 1 <= t.qualificationSlots,
      recentForm: r.recentForm
    }));
  }
  // ---- Player Tournament Stats & Leaderboards ----
  computePlayerStats(t) {
    const teamByKey = new Map(t.teams.map((tm) => [tm.teamKey, tm]));
    const stats = /* @__PURE__ */ new Map();
    const ensureRow = (playerId, playerName, teamKey, primaryRole) => {
      let row = stats.get(playerId);
      if (!row) {
        const tm = teamByKey.get(teamKey);
        row = {
          playerId,
          playerName,
          teamKey,
          teamName: tm?.franchiseName ?? "Franchise",
          primaryRole,
          matches: 0,
          runs: 0,
          ballsFaced: 0,
          strikeRate: 0,
          battingAverage: 0,
          highestScore: 0,
          fifties: 0,
          hundreds: 0,
          fours: 0,
          sixes: 0,
          wickets: 0,
          oversDisplay: "0.0",
          runsConceded: 0,
          economy: 0,
          bestBowling: "-",
          mvpPoints: 0,
          dismissals: 0,
          legalBallsBowled: 0,
          bestW: -1,
          bestR: 999
        };
        stats.set(playerId, row);
      }
      return row;
    };
    for (const m of t.matches) {
      if (m.status !== "completed") continue;
      const appearedInMatch = /* @__PURE__ */ new Set();
      const roleByPlayer = /* @__PURE__ */ new Map();
      for (const tm of [teamByKey.get(m.homeTeamKey), teamByKey.get(m.awayTeamKey)]) {
        if (!tm) continue;
        for (const p of tm.playingXI) roleByPlayer.set(p.playerId, p.primaryRole);
      }
      for (const inn of m.computedInnings) {
        for (const b of inn.battingCard) {
          if (b.balls === 0 && b.runs === 0 && !b.isOut) continue;
          const r = ensureRow(b.playerId, b.playerName, inn.battingTeamKey, b.primaryRole);
          appearedInMatch.add(b.playerId);
          r.runs += b.runs;
          r.ballsFaced += b.balls;
          r.fours += b.fours;
          r.sixes += b.sixes;
          if (b.isOut) r.dismissals += 1;
          if (b.runs > r.highestScore) r.highestScore = b.runs;
          if (b.runs >= 100) r.hundreds += 1;
          else if (b.runs >= 50) r.fifties += 1;
        }
        for (const bw of inn.bowlingCard) {
          const r = ensureRow(
            bw.playerId,
            bw.playerName,
            inn.bowlingTeamKey,
            roleByPlayer.get(bw.playerId) ?? "Fast Bowler"
          );
          appearedInMatch.add(bw.playerId);
          r.wickets += bw.wickets;
          r.legalBallsBowled += bw.legalBalls;
          r.runsConceded += bw.runsConceded;
          if (bw.wickets > r.bestW || bw.wickets === r.bestW && bw.runsConceded < r.bestR) {
            r.bestW = bw.wickets;
            r.bestR = bw.runsConceded;
            r.bestBowling = `${bw.wickets}/${bw.runsConceded}`;
          }
        }
      }
      for (const pid of appearedInMatch) {
        const r = stats.get(pid);
        if (r) r.matches += 1;
      }
    }
    return Array.from(stats.values()).map((r) => {
      const strikeRate = r.ballsFaced > 0 ? Math.round(r.runs / r.ballsFaced * 1e3) / 10 : 0;
      const battingAverage = r.dismissals > 0 ? Math.round(r.runs / r.dismissals * 100) / 100 : r.runs;
      const economy = r.legalBallsBowled > 0 ? Math.round(r.runsConceded / (r.legalBallsBowled / 6) * 100) / 100 : 0;
      const mvpPoints = Math.round(
        r.runs * 1 + r.fours * 1.5 + r.sixes * 3 + r.wickets * 24 + r.fifties * 10 + r.hundreds * 20
      );
      return {
        playerId: r.playerId,
        playerName: r.playerName,
        teamKey: r.teamKey,
        teamName: r.teamName,
        primaryRole: r.primaryRole,
        matches: r.matches,
        runs: r.runs,
        ballsFaced: r.ballsFaced,
        strikeRate,
        battingAverage,
        highestScore: r.highestScore,
        fifties: r.fifties,
        hundreds: r.hundreds,
        fours: r.fours,
        sixes: r.sixes,
        wickets: r.wickets,
        oversDisplay: ballsToOversDisplay(r.legalBallsBowled),
        runsConceded: r.runsConceded,
        economy,
        bestBowling: r.bestBowling,
        mvpPoints
      };
    });
  }
  toTournamentRecord(t, requestingUserId) {
    const teamByKey = new Map(t.teams.map((tm) => [tm.teamKey, tm]));
    const standings = this.computeStandings(t);
    const playerStats = this.computePlayerStats(t);
    const venues = new Map(matchSimulationEngine.listVenues(true).map((v) => [v.id, v]));
    const humanTeam = requestingUserId ? t.teams.find((tm) => tm.ownerUserId === requestingUserId) ?? null : null;
    const matches = t.matches.map((m) => {
      const home = teamByKey.get(m.homeTeamKey);
      const away = teamByKey.get(m.awayTeamKey);
      const venue = venues.get(m.venueId);
      const getScoreStr = (teamKey) => {
        if (m.status !== "completed" && m.revealedBallIndex === 0) return null;
        const proj = matchSimulationEngine.projectMatchState({
          id: m.id,
          tournamentId: t.id,
          tournamentName: t.name,
          stageCode: m.stageCode,
          stageLabel: m.stageLabel,
          matchNumber: m.matchNumber,
          cricketFormat: m.cricketFormat,
          homeTeam: home,
          awayTeam: away,
          venue: venue ?? matchSimulationEngine.listVenues(true)[0],
          pitchType: m.pitchType,
          weatherCondition: m.weatherCondition,
          status: m.status,
          presentationMode: m.presentationMode,
          deterministicSeed: m.deterministicSeed,
          tossWinnerKey: m.tossWinnerKey,
          tossWinnerName: m.tossWinnerName,
          tossDecision: m.tossDecision,
          computedInnings: m.computedInnings,
          revealedBallIndex: m.revealedBallIndex,
          isResultLocked: m.isResultLocked,
          winnerTeamKey: m.winnerTeamKey,
          winnerTeamName: m.winnerTeamName,
          isTie: m.isTie,
          isDraw: m.isDraw,
          superOverPlayed: m.superOverPlayed,
          superOverSummary: m.superOverSummary,
          resultSummary: m.resultSummary,
          playerOfMatch: m.playerOfMatch,
          userTactics: m.userTactics,
          simulationLog: m.simulationLog,
          completedAt: m.completedAt,
          updatedAt: m.updatedAt
        });
        const inns = proj.innings.filter((i) => i.battingTeamKey === teamKey);
        if (inns.length === 0) return null;
        return inns.map((i) => `${i.totalRuns}/${i.wicketsLost} (${i.oversDisplay})`).join(" & ");
      };
      return {
        id: m.id,
        tournamentId: t.id,
        stageCode: m.stageCode,
        stageLabel: m.stageLabel,
        matchNumber: m.matchNumber,
        cricketFormat: m.cricketFormat,
        homeTeamKey: home.teamKey,
        homeTeamName: home.franchiseName,
        homeAccentHex: home.accentHex,
        awayTeamKey: away.teamKey,
        awayTeamName: away.franchiseName,
        awayAccentHex: away.accentHex,
        venueName: venue?.name ?? "International Stadium",
        venueCity: venue?.city ?? "Global",
        pitchType: m.pitchType,
        weatherCondition: m.weatherCondition,
        status: m.status,
        homeScoreDisplay: getScoreStr(home.teamKey),
        awayScoreDisplay: getScoreStr(away.teamKey),
        winnerTeamKey: m.status === "completed" ? m.winnerTeamKey : null,
        resultSummary: m.status === "completed" ? m.resultSummary : null,
        playerOfMatchName: m.status === "completed" ? m.playerOfMatch?.playerName ?? null : null,
        involvesHuman: Boolean(humanTeam && (home.teamKey === humanTeam.teamKey || away.teamKey === humanTeam.teamKey)),
        isPlayoffMatch: m.isPlayoffMatch,
        completedAt: m.completedAt
      };
    });
    const highestTeamTotals = [];
    for (const m of t.matches) {
      if (m.status !== "completed") continue;
      for (const inn of m.computedInnings) {
        highestTeamTotals.push({
          matchId: m.id,
          teamName: inn.battingTeamName,
          scoreDisplay: `${inn.totalRuns}/${inn.wicketsLost} (${inn.oversDisplay})`,
          opponentName: inn.bowlingTeamName
        });
      }
    }
    highestTeamTotals.sort((a, b) => {
      const ra = Number.parseInt(a.scoreDisplay.split("/")[0] || "0", 10);
      const rb = Number.parseInt(b.scoreDisplay.split("/")[0] || "0", 10);
      return rb - ra;
    });
    const nextPending = t.matches.find((m) => m.status !== "completed") ?? null;
    const nextHuman = humanTeam ? t.matches.find(
      (m) => m.status !== "completed" && (m.homeTeamKey === humanTeam.teamKey || m.awayTeamKey === humanTeam.teamKey)
    ) ?? null : null;
    return {
      id: t.id,
      code: t.code,
      name: t.name,
      seasonLabel: t.seasonLabel,
      leagueCode: t.leagueCode,
      leagueName: t.leagueName,
      cricketFormat: t.cricketFormat,
      tournamentFormat: t.tournamentFormat,
      status: t.status,
      pointsConfig: t.pointsConfig,
      tieBreakerOrder: t.tieBreakerOrder,
      qualificationSlots: t.qualificationSlots,
      teams: t.teams,
      standings,
      matches,
      playerStats,
      leaderboards: {
        leadingRunScorers: [...playerStats].sort((a, b) => b.runs - a.runs || b.strikeRate - a.strikeRate).slice(0, 8),
        leadingWicketTakers: [...playerStats].sort((a, b) => b.wickets - a.wickets || a.economy - b.economy).slice(0, 8),
        mvpLeaders: [...playerStats].sort((a, b) => b.mvpPoints - a.mvpPoints).slice(0, 8),
        highestTeamTotals: highestTeamTotals.slice(0, 5)
      },
      championTeamKey: t.championTeamKey,
      championTeamName: t.championTeamName,
      playerOfTournament: t.playerOfTournament,
      humanTeamKey: humanTeam?.teamKey ?? null,
      nextHumanMatchId: nextHuman?.id ?? null,
      nextPendingMatchId: nextPending?.id ?? null,
      competitionMode: t.competitionMode ?? "online_casual",
      onlineLeagueSeasonId: t.onlineLeagueSeasonId ?? null,
      createdByUserId: t.createdByUserId,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt
    };
  }
  // ---- Progression & Idempotent Rewards ----
  finalizeCompletedMatch(t, m) {
    let rewardSummary = null;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    m.status = "completed";
    m.isResultLocked = true;
    m.completedAt = m.completedAt ?? now;
    m.updatedAt = now;
    t.updatedAt = now;
    const homeTeam = t.teams.find((tm) => tm.teamKey === m.homeTeamKey);
    const awayTeam = t.teams.find((tm) => tm.teamKey === m.awayTeamKey);
    if (t.competitionMode === "online_ranked" && homeTeam?.controllerType === "human" && homeTeam.ownerUserId && awayTeam?.controllerType === "human" && awayTeam.ownerUserId && homeTeam.ownerUserId !== awayTeam.ownerUserId) {
      competitiveRankStore.recordCompetitiveMatchResult({
        outcomeId: m.id,
        competitionMode: t.competitionMode,
        results: [
          {
            userId: homeTeam.ownerUserId,
            opponentUserId: awayTeam.ownerUserId,
            outcome: m.isTie ? "tie" : m.winnerTeamKey === homeTeam.teamKey ? "win" : "loss"
          },
          {
            userId: awayTeam.ownerUserId,
            opponentUserId: homeTeam.ownerUserId,
            outcome: m.isTie ? "tie" : m.winnerTeamKey === awayTeam.teamKey ? "win" : "loss"
          }
        ]
      });
    }
    for (const participant of [homeTeam, awayTeam]) {
      if (!participant || participant.controllerType !== "human" || !participant.ownerUserId) continue;
      const userId = participant.ownerUserId;
      const rewardKey = `match:${m.id}:${userId}`;
      if (!this.rewardedKeys.has(rewardKey)) {
        this.rewardedKeys.add(rewardKey);
        const won = m.winnerTeamKey === participant.teamKey;
        const xp = won ? 180 : 90;
        const rep = won ? 75 : 30;
        arenaStore.grantPlayerChallengeReward(userId, xp, rep);
        gameHubStore.pushNotification({
          userId,
          category: "system",
          title: won ? `Match Victory: ${t.name}` : `Match Concluded: ${t.name}`,
          message: `${m.resultSummary ?? "Match complete"}. +${xp} XP & +${rep} Reputation earned.`,
          actionRoute: `/matches/${m.id}`,
          actionLabel: "View Scorecard"
        });
        rewardSummary = {
          xpGranted: xp,
          reputationGranted: rep,
          reason: won ? "Match Victory Bonus" : "Match Participation XP",
          alreadyClaimed: false
        };
      } else {
        rewardSummary = {
          xpGranted: 0,
          reputationGranted: 0,
          reason: "Match rewards already granted",
          alreadyClaimed: true
        };
      }
    }
    const standings = this.computeStandings(t);
    const venues = matchSimulationEngine.listVenues(false);
    const nextMatchNumber = t.matches.reduce((max, x) => Math.max(max, x.matchNumber), 0) + 1;
    const leagueMatches = t.matches.filter((x) => !x.isPlayoffMatch);
    const allLeagueDone = leagueMatches.length === 0 || leagueMatches.every((x) => x.status === "completed");
    const semiMatches = t.matches.filter((x) => x.stageCode === "SF1" || x.stageCode === "SF2");
    const finalMatch = t.matches.find((x) => x.stageCode === "FINAL");
    const wantsPlayoffs = t.tournamentFormat === "league_playoffs" || t.tournamentFormat === "group_stage" || t.tournamentFormat === "playoffs" || t.tournamentFormat === "semi_final_final" || t.tournamentFormat === "custom" && t.qualificationSlots >= 2 && t.teams.length >= 4;
    if (allLeagueDone && wantsPlayoffs && semiMatches.length === 0 && !finalMatch) {
      if (t.teams.length >= 4 && t.qualificationSlots >= 4) {
        const s1 = standings[0];
        const s2 = standings[1];
        const s3 = standings[2];
        const s4 = standings[3];
        t.matches.push(
          this.createMatchRecord({
            tournamentId: t.id,
            stageCode: "SF1",
            stageLabel: "Semi-Final 1",
            matchNumber: nextMatchNumber,
            isPlayoffMatch: true,
            cricketFormat: t.cricketFormat,
            homeTeamKey: s1.teamKey,
            awayTeamKey: s4.teamKey,
            venue: venues[0]
          }),
          this.createMatchRecord({
            tournamentId: t.id,
            stageCode: "SF2",
            stageLabel: "Semi-Final 2",
            matchNumber: nextMatchNumber + 1,
            isPlayoffMatch: true,
            cricketFormat: t.cricketFormat,
            homeTeamKey: s2.teamKey,
            awayTeamKey: s3.teamKey,
            venue: venues[1 % venues.length]
          })
        );
        t.status = "playoffs";
      } else if (standings.length >= 2) {
        t.matches.push(
          this.createMatchRecord({
            tournamentId: t.id,
            stageCode: "FINAL",
            stageLabel: "Championship Final",
            matchNumber: nextMatchNumber,
            isPlayoffMatch: true,
            cricketFormat: t.cricketFormat,
            homeTeamKey: standings[0].teamKey,
            awayTeamKey: standings[1].teamKey,
            venue: venues[0]
          })
        );
        t.status = "playoffs";
      }
    } else if (semiMatches.length > 0 && semiMatches.every((s) => s.status === "completed") && !finalMatch) {
      const winnerOf = (sf) => sf.winnerTeamKey ?? sf.homeTeamKey;
      const f1 = winnerOf(semiMatches[0]);
      const f2 = semiMatches[1] ? winnerOf(semiMatches[1]) : standings[1]?.teamKey ?? semiMatches[0].awayTeamKey;
      t.matches.push(
        this.createMatchRecord({
          tournamentId: t.id,
          stageCode: "FINAL",
          stageLabel: "Championship Final",
          matchNumber: nextMatchNumber,
          isPlayoffMatch: true,
          cricketFormat: t.cricketFormat,
          homeTeamKey: f1,
          awayTeamKey: f2,
          venue: venues[venues.length - 1]
        })
      );
      t.status = "playoffs";
    }
    const allDoneNow = t.matches.every((x) => x.status === "completed");
    if (allDoneNow && t.status !== "completed") {
      const finalRef = t.matches.find((x) => x.stageCode === "FINAL");
      const champKey = finalRef?.winnerTeamKey ?? standings[0]?.teamKey ?? null;
      const champTeam = t.teams.find((tm) => tm.teamKey === champKey) ?? null;
      t.status = "completed";
      t.championTeamKey = champTeam?.teamKey ?? null;
      t.championTeamName = champTeam?.franchiseName ?? null;
      const stats = this.computePlayerStats(t);
      const topMvp = [...stats].sort((a, b) => b.mvpPoints - a.mvpPoints)[0];
      t.playerOfTournament = topMvp ? {
        playerId: topMvp.playerId,
        playerName: topMvp.playerName,
        teamName: topMvp.teamName,
        mvpPoints: topMvp.mvpPoints
      } : null;
      for (const tm of t.teams) {
        if (tm.controllerType !== "human" || !tm.ownerUserId) continue;
        const champKeyReward = `tournament_champ:${t.id}:${tm.ownerUserId}`;
        if (!this.rewardedKeys.has(champKeyReward)) {
          this.rewardedKeys.add(champKeyReward);
          const isChamp = tm.teamKey === t.championTeamKey;
          const xp = isChamp ? 500 : 200;
          const rep = isChamp ? 220 : 80;
          arenaStore.grantPlayerChallengeReward(tm.ownerUserId, xp, rep);
          gameHubStore.pushNotification({
            userId: tm.ownerUserId,
            category: isChamp ? "challenge_completed" : "system",
            title: isChamp ? `CHAMPIONS: ${t.name}` : `Season Finished: ${t.name}`,
            message: isChamp ? `${tm.franchiseName} lifted the ${t.name} trophy! +${xp} XP & +${rep} Reputation.` : `${t.championTeamName} claimed the ${t.name} title. +${xp} XP & +${rep} Reputation.`,
            actionRoute: `/tournaments/${t.id}`,
            actionLabel: "View Trophy & Awards"
          });
        }
      }
      if (t.competitionMode === "online_ranked") {
        const humanIds = t.teams.filter((tm) => tm.controllerType === "human" && tm.ownerUserId).map((tm) => tm.ownerUserId);
        const champTeamObj = t.teams.find((tm) => tm.teamKey === t.championTeamKey);
        competitiveRankStore.recordCompetitiveTournamentCompletion({
          outcomeId: t.id,
          competitionMode: t.competitionMode,
          championUserId: champTeamObj?.controllerType === "human" ? champTeamObj.ownerUserId : null,
          participantUserIds: humanIds
        });
      }
    }
    for (const listener of this.matchCompletedListeners) {
      try {
        listener({ tournament: t, match: m });
      } catch {
      }
    }
    return rewardSummary;
  }
  listCompletedMatchesForAnalytics(userId) {
    const out = [];
    for (const t of this.tournaments.values()) {
      const humanTeam = t.teams.find((tm) => tm.ownerUserId === userId);
      if (!humanTeam) continue;
      for (const m of t.matches) {
        if (m.status !== "completed") continue;
        if (m.homeTeamKey !== humanTeam.teamKey && m.awayTeamKey !== humanTeam.teamKey) continue;
        const oppKey = m.homeTeamKey === humanTeam.teamKey ? m.awayTeamKey : m.homeTeamKey;
        const opp = t.teams.find((tm) => tm.teamKey === oppKey);
        const myInn = m.computedInnings.filter((inn) => inn.battingTeamKey === humanTeam.teamKey);
        const oppInn = m.computedInnings.filter((inn) => inn.battingTeamKey === oppKey);
        const runsScored = myInn.reduce((a, i) => a + i.totalRuns, 0);
        const runsConceded = oppInn.reduce((a, i) => a + i.totalRuns, 0);
        const balls = Math.max(1, myInn.reduce((a, i) => a + i.legalBalls, 0));
        const runRate = Math.round(runsScored * 6 / balls * 100) / 100;
        const result = m.isDraw ? "D" : m.isTie ? "T" : m.winnerTeamKey === humanTeam.teamKey ? "W" : "L";
        out.push({
          matchId: m.id,
          label: `vs ${opp?.franchiseName?.split(" ")[0] || "Rival"}`,
          format: m.cricketFormat,
          result,
          runsScored,
          runsConceded,
          runRate
        });
      }
    }
    return out.slice(-12);
  }
  // ---- Public API Operations ----
  countActiveTournaments() {
    let c = 0;
    for (const t of this.tournaments.values()) {
      if (t.status === "upcoming" || t.status === "league_stage" || t.status === "playoffs") {
        c += 1;
      }
    }
    return c;
  }
  canUserAccessTournament(t, userId) {
    if (!t.createdByUserId && !t.careerId) return true;
    if (!userId) return false;
    return t.createdByUserId === userId || t.teams.some((tm) => tm.ownerUserId === userId);
  }
  canUserControlTournament(t, userId) {
    if (!t.createdByUserId && !t.careerId) return true;
    return t.createdByUserId === userId || t.teams.some((tm) => tm.ownerUserId === userId);
  }
  listTournamentsForUser(user) {
    return Array.from(this.tournaments.values()).filter((t) => t.status !== "archived" && this.canUserAccessTournament(t, user.id)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map((t) => this.toTournamentRecord(t, user.id));
  }
  getActiveTournamentSummaryForHub(user) {
    const all = this.listTournamentsForUser(user);
    const preferred = all.find((t) => t.humanTeamKey && t.status !== "completed") ?? all.find((t) => t.status !== "completed") ?? all[0] ?? null;
    if (!preferred) return null;
    const myStanding = preferred.humanTeamKey ? preferred.standings.find((s) => s.teamKey === preferred.humanTeamKey) ?? null : null;
    const nextMatchId = preferred.nextHumanMatchId ?? preferred.nextPendingMatchId;
    const nextMatch = nextMatchId ? preferred.matches.find((m) => m.id === nextMatchId) ?? null : null;
    return {
      id: preferred.id,
      name: preferred.name,
      cricketFormat: preferred.cricketFormat,
      status: preferred.status,
      humanPosition: myStanding?.position ?? null,
      humanPoints: myStanding?.points ?? null,
      nextMatchId,
      nextMatchLabel: nextMatch ? `${nextMatch.homeTeamName} vs ${nextMatch.awayTeamName} (${nextMatch.stageLabel})` : null
    };
  }
  getActiveTournamentsListForHub(user) {
    const all = this.listTournamentsForUser(user);
    return all.slice(0, 6).map((t) => {
      const completed = t.matches.filter((m) => m.status === "completed").length;
      const total = Math.max(1, t.matches.length);
      const progressPct = Math.round(completed / total * 100);
      const myStanding = t.humanTeamKey ? t.standings.find((s) => s.teamKey === t.humanTeamKey) ?? null : null;
      const nextMatchId = t.nextHumanMatchId ?? t.nextPendingMatchId;
      const nextMatch = nextMatchId ? t.matches.find((m) => m.id === nextMatchId) ?? null : null;
      const stageLabel = t.status === "completed" ? t.championTeamName ? `Champion: ${t.championTeamName}` : "Completed" : t.status === "playoffs" ? "Playoffs Stage" : t.status === "league_stage" ? "League Stage" : "Open Enrollment";
      return {
        id: t.id,
        name: t.name,
        leagueName: t.leagueName,
        cricketFormat: t.cricketFormat,
        status: t.status,
        stageLabel,
        progressPct,
        humanPosition: myStanding?.position ?? null,
        nextMatchId,
        nextMatchLabel: nextMatch ? `${nextMatch.homeTeamName} vs ${nextMatch.awayTeamName}` : null
      };
    });
  }
  getTournament(id, userId) {
    const t = this.tournaments.get(id);
    if (!t) return null;
    if (userId && !this.canUserAccessTournament(t, userId)) {
      throw new Error("TOURNAMENT_FORBIDDEN");
    }
    return this.toTournamentRecord(t, userId);
  }
  enrollUserInTournament(tournamentId, user) {
    const t = this.tournaments.get(tournamentId);
    if (!t) throw new Error("TOURNAMENT_NOT_FOUND");
    if (!this.canUserControlTournament(t, user.id)) {
      throw new Error("TOURNAMENT_FORBIDDEN");
    }
    const existing = t.teams.find((tm) => tm.ownerUserId === user.id);
    if (existing) {
      return this.toTournamentRecord(t, user.id);
    }
    const { team: humanTeam } = this.buildHumanTeamEntry(user, t.teams[0]?.groupName ?? "League");
    const anyPlayed = t.matches.some((m) => m.status !== "scheduled");
    if (anyPlayed) {
      throw new Error("TOURNAMENT_ALREADY_STARTED");
    }
    const aiIdx = t.teams.findIndex((tm) => tm.controllerType === "ai");
    if (aiIdx >= 0) {
      const replacedKey = t.teams[aiIdx].teamKey;
      humanTeam.groupName = t.teams[aiIdx].groupName;
      t.teams[aiIdx] = humanTeam;
      for (const m of t.matches) {
        if (m.homeTeamKey === replacedKey) m.homeTeamKey = humanTeam.teamKey;
        if (m.awayTeamKey === replacedKey) m.awayTeamKey = humanTeam.teamKey;
      }
    } else {
      t.teams.push(humanTeam);
      t.matches = this.generateInitialFixtures(t);
    }
    t.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    return this.toTournamentRecord(t, user.id);
  }
  createTournamentByUser(user, input) {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const reqCode = (input.leagueCode || "BBL").toUpperCase();
    const officialMatch = OFFICIAL_LEAGUES_CATALOG.find((l) => l.code === reqCode);
    const previewMatch = GLOBAL_LEAGUES_PREVIEW.find((l) => l.code === reqCode);
    const leagueCode = officialMatch?.code ?? previewMatch?.code ?? "BBL";
    const leagueName = officialMatch?.name ?? previewMatch?.name ?? "Big Bash League";
    const teamCount = Math.max(2, Math.min(20, Math.round(input.teamCount ?? 4)));
    const { team: humanTeam, usedPlayerIds } = this.buildHumanTeamEntry(user, "Group A");
    const excluded = /* @__PURE__ */ new Set([humanTeam.franchiseName.toLowerCase()]);
    const aiTeams = this.buildAiTeamEntries(
      teamCount - 1,
      excluded,
      usedPlayerIds,
      input.tournamentFormat === "group_stage"
    );
    const teams = [humanTeam, ...aiTeams];
    const id = `tour-${crypto11.randomUUID().slice(0, 8)}`;
    const t = {
      id,
      code: `${leagueCode}-${input.cricketFormat}-${Date.now().toString().slice(-4)}`,
      name: input.name.trim() || `${leagueName} ${input.cricketFormat}`,
      seasonLabel: "Season I",
      leagueCode,
      leagueName,
      cricketFormat: input.cricketFormat,
      tournamentFormat: input.tournamentFormat,
      status: "upcoming",
      pointsConfig: {
        win: Math.max(1, Math.round(input.winPoints ?? 2)),
        tie: Math.max(0, Math.round(input.tiePoints ?? 1)),
        nr: Math.max(0, Math.round(input.tiePoints ?? 1)),
        loss: 0
      },
      tieBreakerOrder: input.tieBreakerOrder && input.tieBreakerOrder.length > 0 ? input.tieBreakerOrder : ["nrr", "wins", "head_to_head"],
      qualificationSlots: Math.max(
        2,
        Math.min(teamCount, Math.round(input.qualificationSlots ?? (teamCount >= 4 ? 4 : 2)))
      ),
      teams,
      matches: [],
      championTeamKey: null,
      championTeamName: null,
      playerOfTournament: null,
      createdByUserId: user.id,
      competitionMode: input.competitionMode ?? "online_casual",
      onlineLeagueSeasonId: input.onlineLeagueSeasonId ?? null,
      createdAt: now,
      updatedAt: now
    };
    t.matches = this.generateInitialFixtures(t);
    this.tournaments.set(id, t);
    return this.toTournamentRecord(t, user.id);
  }
  createCareerTournament(user, input) {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const pool = this.getPublishedPool();
    const squadById = new Map(input.humanTeam.squadPlayers.map((p) => [p.id, p]));
    const pickedHuman = [];
    const pickedIds = /* @__PURE__ */ new Set();
    for (const pid of input.humanTeam.playingXIIds) {
      const p = squadById.get(pid);
      if (p && !pickedIds.has(p.id) && pickedHuman.length < 11) {
        pickedHuman.push(p);
        pickedIds.add(p.id);
      }
    }
    for (const p of input.humanTeam.squadPlayers) {
      if (pickedHuman.length >= 11) break;
      if (!pickedIds.has(p.id)) {
        pickedHuman.push(p);
        pickedIds.add(p.id);
      }
    }
    const realHumanCount = pickedHuman.length;
    for (const p of pool) {
      if (pickedHuman.length >= 11) break;
      if (!pickedIds.has(p.id)) {
        pickedHuman.push(p);
        pickedIds.add(p.id);
      }
    }
    let humanLineup = pickedHuman.map(
      (p, idx) => toMatchLineupPlayer(p, idx + 1, {
        isCaptain: input.humanTeam.captainId ? p.id === input.humanTeam.captainId : idx === 0
      })
    );
    humanLineup = orderXiIntelligently(humanLineup);
    if (humanLineup.length > 0 && !humanLineup.some((l) => l.isCaptain)) {
      humanLineup[0].isCaptain = true;
    }
    const humanRatings = summarizeTeamRatings(humanLineup);
    const humanEntry = {
      teamKey: `career-human-${input.careerId.slice(0, 8)}`,
      franchiseName: input.humanTeam.franchiseName,
      city: input.humanTeam.city,
      accentHex: input.humanTeam.accentHex,
      controllerType: "human",
      ownerUserId: user.id,
      aiPersonaId: null,
      groupName: input.tournamentFormat === "group_stage" ? "Group A" : "League",
      chemistryScore: 80,
      chemistryModifier: 1.2,
      battingApproach: input.humanTeam.battingApproach,
      bowlingApproach: input.humanTeam.bowlingApproach,
      overallRating: humanRatings.overallRating,
      battingStrength: humanRatings.battingStrength,
      bowlingStrength: humanRatings.bowlingStrength,
      playingXI: humanLineup,
      usingLoanFillersCount: Math.max(0, 11 - realHumanCount)
    };
    const usedAcrossTeams = new Set(pickedIds);
    const aiEntries = input.aiTeams.map((ai, i) => {
      const pickedAi = [];
      const localUsed = /* @__PURE__ */ new Set();
      for (const p of ai.squadPlayers) {
        if (pickedAi.length >= 11) break;
        if (!localUsed.has(p.id)) {
          pickedAi.push(p);
          localUsed.add(p.id);
          usedAcrossTeams.add(p.id);
        }
      }
      for (const p of pool) {
        if (pickedAi.length >= 11) break;
        if (!localUsed.has(p.id) && !usedAcrossTeams.has(p.id)) {
          pickedAi.push(p);
          localUsed.add(p.id);
          usedAcrossTeams.add(p.id);
        }
      }
      for (const p of pool) {
        if (pickedAi.length >= 11) break;
        if (!localUsed.has(p.id)) {
          pickedAi.push(p);
          localUsed.add(p.id);
        }
      }
      let aiLineup = pickedAi.map(
        (p, idx) => toMatchLineupPlayer(p, idx + 1, { isCaptain: idx === 0 })
      );
      aiLineup = orderXiIntelligently(aiLineup);
      if (aiLineup.length > 0 && !aiLineup.some((l) => l.isCaptain)) {
        aiLineup[0].isCaptain = true;
      }
      const aiRatings = summarizeTeamRatings(aiLineup);
      return {
        teamKey: `career-ai-${ai.franchiseKey}`,
        franchiseName: ai.franchiseName,
        city: ai.city,
        accentHex: ai.accentHex,
        controllerType: "ai",
        ownerUserId: null,
        aiPersonaId: ai.aiPersonaId,
        groupName: input.tournamentFormat === "group_stage" ? i % 2 === 0 ? "Group B" : "Group A" : "League",
        chemistryScore: 76 + i * 3 % 12,
        chemistryModifier: 0.9,
        battingApproach: i % 2 === 0 ? "Balanced" : "Aggressive",
        bowlingApproach: i % 3 === 0 ? "Pace-focused" : "Balanced",
        overallRating: aiRatings.overallRating,
        battingStrength: aiRatings.battingStrength,
        bowlingStrength: aiRatings.bowlingStrength,
        playingXI: aiLineup,
        usingLoanFillersCount: Math.max(0, 11 - ai.squadPlayers.length)
      };
    });
    const teams = [humanEntry, ...aiEntries];
    const id = `tour-car-${crypto11.randomUUID().slice(0, 8)}`;
    const t = {
      id,
      code: `${input.leagueCode}-S${input.seasonNumber}`,
      name: input.name,
      seasonLabel: `Season ${input.seasonNumber}`,
      leagueCode: input.leagueCode,
      leagueName: input.leagueName,
      cricketFormat: input.cricketFormat,
      tournamentFormat: input.tournamentFormat,
      status: "upcoming",
      pointsConfig: { win: 2, tie: 1, nr: 1, loss: 0 },
      tieBreakerOrder: ["nrr", "wins", "head_to_head"],
      qualificationSlots: teams.length >= 4 ? 4 : 2,
      teams,
      matches: [],
      championTeamKey: null,
      championTeamName: null,
      playerOfTournament: null,
      createdByUserId: user.id,
      competitionMode: "online_casual",
      onlineLeagueSeasonId: null,
      createdAt: now,
      updatedAt: now,
      isCareerLocked: true,
      careerId: input.careerId
    };
    t.matches = this.generateInitialFixtures(t);
    this.tournaments.set(id, t);
    return this.toTournamentRecord(t, user.id);
  }
  simulateCareerTournamentStage(tournamentId, user, scope) {
    const t = this.tournaments.get(tournamentId);
    if (!t) throw new Error("TOURNAMENT_NOT_FOUND");
    if (scope === "next_match") {
      const next = t.matches.find((m) => m.status !== "completed");
      if (next) {
        this.runMatchAction(next.id, user, { action: "instant", mode: "instant" });
      }
      return this.toTournamentRecord(t, user.id);
    }
    if (scope === "league_stage") {
      const pendingLeague = t.matches.filter((m) => !m.isPlayoffMatch && m.status !== "completed");
      for (const m of pendingLeague) {
        this.runMatchAction(m.id, user, { action: "instant", mode: "instant" });
      }
      return this.toTournamentRecord(t, user.id);
    }
    let guard = 0;
    while (guard < 40) {
      guard += 1;
      const next = t.matches.find((m) => m.status !== "completed");
      if (!next) break;
      this.runMatchAction(next.id, user, { action: "instant", mode: "instant" });
    }
    return this.toTournamentRecord(t, user.id);
  }
  // ---- Match Center & Simulation Actions ----
  findMatch(matchId) {
    const tid = this.matchesIndex.get(matchId);
    if (!tid) return null;
    const t = this.tournaments.get(tid);
    if (!t) return null;
    const m = t.matches.find((x) => x.id === matchId);
    if (!m) return null;
    return { tournament: t, match: m };
  }
  refreshHumanTeamBeforeMatchStart(t, m, user) {
    if (t.isCareerLocked) return;
    if (m.status !== "scheduled" || m.computedInnings.length > 0) return;
    for (let i = 0; i < t.teams.length; i += 1) {
      if (t.teams[i].ownerUserId === user.id) {
        const refreshed = this.buildHumanTeamEntry(user, t.teams[i].groupName).team;
        refreshed.teamKey = t.teams[i].teamKey;
        t.teams[i] = refreshed;
      }
    }
  }
  getMatchCenterState(matchId, user) {
    const found = this.findMatch(matchId);
    if (!found) return null;
    const { tournament: t, match: m } = found;
    if (user && !this.canUserAccessTournament(t, user.id)) {
      throw new Error("MATCH_FORBIDDEN");
    }
    const home = t.teams.find((tm) => tm.teamKey === m.homeTeamKey);
    const away = t.teams.find((tm) => tm.teamKey === m.awayTeamKey);
    const venue = matchSimulationEngine.getVenueById(m.venueId) ?? matchSimulationEngine.listVenues(true)[0];
    return matchSimulationEngine.projectMatchState({
      id: m.id,
      tournamentId: t.id,
      tournamentName: t.name,
      stageCode: m.stageCode,
      stageLabel: m.stageLabel,
      matchNumber: m.matchNumber,
      cricketFormat: m.cricketFormat,
      homeTeam: home,
      awayTeam: away,
      venue,
      pitchType: m.pitchType,
      weatherCondition: m.weatherCondition,
      status: m.status,
      presentationMode: m.presentationMode,
      deterministicSeed: m.deterministicSeed,
      tossWinnerKey: m.tossWinnerKey,
      tossWinnerName: m.tossWinnerName,
      tossDecision: m.tossDecision,
      computedInnings: m.computedInnings,
      revealedBallIndex: m.revealedBallIndex,
      isResultLocked: m.isResultLocked,
      winnerTeamKey: m.winnerTeamKey,
      winnerTeamName: m.winnerTeamName,
      isTie: m.isTie,
      isDraw: m.isDraw,
      superOverPlayed: m.superOverPlayed,
      superOverSummary: m.superOverSummary,
      resultSummary: m.resultSummary,
      playerOfMatch: m.playerOfMatch,
      userTactics: m.userTactics,
      simulationLog: m.simulationLog,
      completedAt: m.completedAt,
      updatedAt: m.updatedAt
    });
  }
  ensureMatchComputed(t, m, user) {
    if (m.computedInnings.length > 0) return;
    if (user) this.refreshHumanTeamBeforeMatchStart(t, m, user);
    const home = t.teams.find((tm) => tm.teamKey === m.homeTeamKey);
    const away = t.teams.find((tm) => tm.teamKey === m.awayTeamKey);
    const venue = matchSimulationEngine.getVenueById(m.venueId) ?? matchSimulationEngine.listVenues(true)[0];
    const humanKey = user ? t.teams.find((tm) => tm.ownerUserId === user.id)?.teamKey ?? null : null;
    const sim = matchSimulationEngine.simulateFullMatch({
      seed: m.deterministicSeed,
      cricketFormat: m.cricketFormat,
      homeTeam: home,
      awayTeam: away,
      venue,
      pitchType: m.pitchType,
      weatherCondition: m.weatherCondition,
      userTeamKey: humanKey,
      userTactics: m.userTactics
    });
    m.tossWinnerKey = sim.tossWinnerKey;
    m.tossWinnerName = sim.tossWinnerName;
    m.tossDecision = sim.tossDecision;
    m.computedInnings = sim.innings;
    m.winnerTeamKey = sim.winnerTeamKey;
    m.winnerTeamName = sim.winnerTeamName;
    m.isTie = sim.isTie;
    m.isDraw = sim.isDraw;
    m.superOverPlayed = sim.superOverPlayed;
    m.superOverSummary = sim.superOverSummary;
    m.resultSummary = sim.resultSummary;
    m.playerOfMatch = sim.playerOfMatch;
    m.simulationLog = sim.simulationLog;
    m.status = "in_progress";
  }
  runMatchAction(matchId, user, payload) {
    const found = this.findMatch(matchId);
    if (!found) throw new Error("MATCH_NOT_FOUND");
    const { tournament: t, match: m } = found;
    if (!this.canUserControlTournament(t, user.id)) {
      throw new Error("MATCH_FORBIDDEN");
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    if (payload.mode && ["instant", "over_by_over", "ball_by_ball"].includes(payload.mode)) {
      m.presentationMode = payload.mode;
    }
    if (m.status === "completed" || m.isResultLocked) {
      if (payload.action === "set_mode") {
        m.updatedAt = now;
        return {
          match: this.getMatchCenterState(matchId, user),
          tournament: this.toTournamentRecord(t, user.id),
          rewardSummary: null
        };
      }
      if (payload.action === "set_tactics") {
        throw new Error("MATCH_ALREADY_LOCKED");
      }
      return {
        match: this.getMatchCenterState(matchId, user),
        tournament: this.toTournamentRecord(t, user.id),
        rewardSummary: null
      };
    }
    if (payload.action === "set_mode") {
      m.updatedAt = now;
      return {
        match: this.getMatchCenterState(matchId, user),
        tournament: this.toTournamentRecord(t, user.id),
        rewardSummary: null
      };
    }
    if (payload.action === "set_tactics" && payload.tactics) {
      const currentState = this.getMatchCenterState(matchId, user);
      if (!currentState.canAdjustTacticsNow) {
        throw new Error("TACTICS_ONLY_BETWEEN_OVERS");
      }
      m.userTactics = {
        battingApproach: payload.tactics.battingApproach,
        bowlingApproach: payload.tactics.bowlingApproach,
        preferredNextBowlerId: payload.tactics.preferredNextBowlerId ?? null
      };
      if (m.computedInnings.length > 0) {
        const home = t.teams.find((tm) => tm.teamKey === m.homeTeamKey);
        const away = t.teams.find((tm) => tm.teamKey === m.awayTeamKey);
        const venue = matchSimulationEngine.getVenueById(m.venueId) ?? matchSimulationEngine.listVenues(true)[0];
        const humanKey = t.teams.find((tm) => tm.ownerUserId === user.id)?.teamKey ?? null;
        const sim = matchSimulationEngine.simulateFullMatch({
          seed: m.deterministicSeed,
          cricketFormat: m.cricketFormat,
          homeTeam: home,
          awayTeam: away,
          venue,
          pitchType: m.pitchType,
          weatherCondition: m.weatherCondition,
          existingInnings: m.computedInnings,
          tossWinnerKey: m.tossWinnerKey ?? void 0,
          tossDecision: m.tossDecision ?? void 0,
          userTeamKey: humanKey,
          userTactics: m.userTactics,
          resumeFromSnapshot: {
            inningsNumber: currentState.currentInningsNumber,
            revealedBallIndexInMatch: m.revealedBallIndex
          }
        });
        m.computedInnings = sim.innings;
        m.winnerTeamKey = sim.winnerTeamKey;
        m.winnerTeamName = sim.winnerTeamName;
        m.isTie = sim.isTie;
        m.isDraw = sim.isDraw;
        m.superOverPlayed = sim.superOverPlayed;
        m.superOverSummary = sim.superOverSummary;
        m.resultSummary = sim.resultSummary;
        m.playerOfMatch = sim.playerOfMatch;
        m.simulationLog = sim.simulationLog;
      }
      m.updatedAt = now;
      return {
        match: this.getMatchCenterState(matchId, user),
        tournament: this.toTournamentRecord(t, user.id),
        rewardSummary: null
      };
    }
    this.ensureMatchComputed(t, m, user);
    const allDeliveries = m.computedInnings.flatMap((inn) => inn.deliveries);
    const totalDeliveries = allDeliveries.length;
    if (payload.action === "instant" || payload.action === "skip_to_end") {
      if (payload.action === "instant") m.presentationMode = "instant";
      m.revealedBallIndex = totalDeliveries;
    } else if (payload.action === "step_ball") {
      m.presentationMode = "ball_by_ball";
      m.revealedBallIndex = Math.min(totalDeliveries, m.revealedBallIndex + 1);
    } else if (payload.action === "step_over") {
      m.presentationMode = "over_by_over";
      if (m.revealedBallIndex < totalDeliveries) {
        const curDelivery = allDeliveries[m.revealedBallIndex];
        const targetInn = curDelivery.inningsNumber;
        const targetOver = curDelivery.overNumber;
        let nextIdx = m.revealedBallIndex + 1;
        while (nextIdx < totalDeliveries && allDeliveries[nextIdx].inningsNumber === targetInn && allDeliveries[nextIdx].overNumber === targetOver) {
          nextIdx += 1;
        }
        m.revealedBallIndex = nextIdx;
      }
    } else if (payload.action === "step_innings") {
      if (m.revealedBallIndex < totalDeliveries) {
        const targetInn = allDeliveries[m.revealedBallIndex].inningsNumber;
        let nextIdx = m.revealedBallIndex + 1;
        while (nextIdx < totalDeliveries && allDeliveries[nextIdx].inningsNumber === targetInn) {
          nextIdx += 1;
        }
        m.revealedBallIndex = nextIdx;
      }
    }
    m.updatedAt = now;
    let rewardSummary = null;
    if (m.revealedBallIndex >= totalDeliveries) {
      rewardSummary = this.finalizeCompletedMatch(t, m);
      this.emitTournamentUpdated(t);
    }
    return {
      match: this.getMatchCenterState(matchId, user),
      tournament: this.toTournamentRecord(t, user.id),
      rewardSummary
    };
  }
  simulateNextPendingMatch(tournamentId, user) {
    const t = this.tournaments.get(tournamentId);
    if (!t) throw new Error("TOURNAMENT_NOT_FOUND");
    if (!this.canUserControlTournament(t, user.id)) {
      throw new Error("TOURNAMENT_FORBIDDEN");
    }
    const nextMatch = t.matches.find((m) => m.status !== "completed") ?? null;
    if (!nextMatch) throw new Error("NO_PENDING_MATCHES");
    return this.runMatchAction(nextMatch.id, user, { action: "instant", mode: "instant" });
  }
  // ---- Admin Tournament Governance ----
  listTournamentsForAdmin() {
    return Array.from(this.tournaments.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map((t) => this.toTournamentRecord(t, null));
  }
  createTournamentByAdmin(input) {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const league = GLOBAL_LEAGUES_PREVIEW.find((l) => l.code === (input.leagueCode || "AUS")) ?? GLOBAL_LEAGUES_PREVIEW[2];
    const teamCount = Math.max(2, Math.min(20, Math.round(input.teamCount ?? 4)));
    const usedIds = /* @__PURE__ */ new Set();
    const teams = this.buildAiTeamEntries(
      teamCount,
      /* @__PURE__ */ new Set(),
      usedIds,
      input.tournamentFormat === "group_stage"
    );
    const id = `tour-${crypto11.randomUUID().slice(0, 8)}`;
    const t = {
      id,
      code: `${league.code}-${input.cricketFormat}-${Date.now().toString().slice(-4)}`,
      name: input.name.trim(),
      seasonLabel: input.seasonLabel?.trim() || "Season I",
      leagueCode: league.code,
      leagueName: league.name,
      cricketFormat: input.cricketFormat,
      tournamentFormat: input.tournamentFormat,
      status: "upcoming",
      pointsConfig: {
        win: Math.max(1, Math.round(input.winPoints ?? 2)),
        tie: Math.max(0, Math.round(input.tiePoints ?? 1)),
        nr: Math.max(0, Math.round(input.tiePoints ?? 1)),
        loss: 0
      },
      tieBreakerOrder: input.tieBreakerOrder && input.tieBreakerOrder.length > 0 ? input.tieBreakerOrder : ["nrr", "wins", "head_to_head"],
      qualificationSlots: Math.max(
        2,
        Math.min(teamCount, Math.round(input.qualificationSlots ?? (teamCount >= 4 ? 4 : 2)))
      ),
      teams,
      matches: [],
      championTeamKey: null,
      championTeamName: null,
      playerOfTournament: null,
      createdByUserId: null,
      competitionMode: "online_casual",
      onlineLeagueSeasonId: null,
      createdAt: now,
      updatedAt: now
    };
    t.matches = this.generateInitialFixtures(t);
    this.tournaments.set(id, t);
    return this.toTournamentRecord(t, null);
  }
  updateTournamentByAdmin(id, patch) {
    const t = this.tournaments.get(id);
    if (!t) return null;
    if (typeof patch.name === "string" && patch.name.trim().length >= 3) t.name = patch.name.trim();
    if (typeof patch.seasonLabel === "string" && patch.seasonLabel.trim()) {
      t.seasonLabel = patch.seasonLabel.trim();
    }
    if (typeof patch.qualificationSlots === "number") {
      t.qualificationSlots = Math.max(1, Math.min(t.teams.length, Math.round(patch.qualificationSlots)));
    }
    if (patch.pointsConfig) {
      t.pointsConfig = { ...t.pointsConfig, ...patch.pointsConfig };
    }
    if (Array.isArray(patch.tieBreakerOrder) && patch.tieBreakerOrder.length > 0) {
      t.tieBreakerOrder = patch.tieBreakerOrder;
    }
    t.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    return this.toTournamentRecord(t, null);
  }
  regenerateFixturesByAdmin(id) {
    const t = this.tournaments.get(id);
    if (!t) throw new Error("TOURNAMENT_NOT_FOUND");
    const anyCompletedOrLive = t.matches.some((m) => m.status !== "scheduled");
    if (anyCompletedOrLive) {
      throw new Error("CANNOT_REGENERATE_AFTER_PLAY");
    }
    for (const old of t.matches) this.matchesIndex.delete(old.id);
    t.matches = this.generateInitialFixtures(t);
    t.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    return this.toTournamentRecord(t, null);
  }
  archiveTournamentByAdmin(id) {
    const t = this.tournaments.get(id);
    if (!t) return null;
    t.status = "archived";
    t.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    return this.toTournamentRecord(t, null);
  }
  getAdminMatchAuditDetail(matchId) {
    return this.getMatchCenterState(matchId, null);
  }
  assertMatchNotLockedForAdminEdit(matchId) {
    const found = this.findMatch(matchId);
    if (!found) throw new Error("MATCH_NOT_FOUND");
    if (found.match.isResultLocked || found.match.status === "completed") {
      throw new Error("MATCH_RESULT_LOCKED");
    }
  }
};
var tournamentStore = new TournamentStore();
registerActiveTournamentProvider((user) => tournamentStore.getActiveTournamentSummaryForHub(user));
registerTournamentListProvider((user) => tournamentStore.getActiveTournamentsListForHub(user));
registerActiveTournamentCountProvider(() => tournamentStore.countActiveTournaments());

// server/careerStore.ts
import crypto13 from "node:crypto";

// server/careerPlayerLifecycle.ts
import crypto12 from "node:crypto";
var DEFAULT_CAREER_ADMIN_CONFIG = {
  seasonMatchXpWin: 140,
  seasonMatchXpLoss: 55,
  championshipReputationBonus: 320,
  playoffReputationBonus: 130,
  woodenSpoonReputationPenalty: -45,
  allowManualSeasonAdvance: true,
  lifecycle: {
    developmentAgeMin: 17,
    developmentAgeMax: 24,
    peakAgeMin: 25,
    peakAgeMax: 30,
    declineAgeMin: 31,
    declineAgeMax: 38,
    retirementAgeMin: 34,
    retirementAgeMax: 41,
    maxAnnualGain: 6,
    maxAnnualDecline: 5,
    trainingImpactWeight: 1,
    matchParticipationWeight: 1,
    autoRetireOnExtremeAge: true
  },
  youthIntake: {
    enabled: true,
    prospectsPerIntake: 4,
    minAge: 17,
    maxAge: 21,
    maxStartingOvr: 68,
    minPotential: 76,
    maxPotential: 92,
    requireAdminApproval: true
  },
  franchiseTiers: [
    {
      tier: "Emerging Franchise",
      minReputation: 0,
      minSeasonsPlayed: 0,
      minChampionships: 0,
      badgeLabel: "Tier I \xB7 Expansion Charter"
    },
    {
      tier: "Rising Contender",
      minReputation: 250,
      minSeasonsPlayed: 1,
      minChampionships: 0,
      badgeLabel: "Tier II \xB7 Playoff Challenger"
    },
    {
      tier: "Established Franchise",
      minReputation: 650,
      minSeasonsPlayed: 2,
      minChampionships: 0,
      badgeLabel: "Tier III \xB7 League Regular"
    },
    {
      tier: "Elite Franchise",
      minReputation: 1200,
      minSeasonsPlayed: 3,
      minChampionships: 1,
      badgeLabel: "Tier IV \xB7 Title Powerhouse"
    },
    {
      tier: "Legendary Franchise",
      minReputation: 2100,
      minSeasonsPlayed: 5,
      minChampionships: 2,
      badgeLabel: "Tier V \xB7 Hall of Dynasty"
    }
  ],
  retentionRules: [
    {
      leagueCode: "AUS",
      leagueName: "Southern Bash Championship",
      maxRetentions: 4,
      retentionFeePct: 12,
      baseContractSeasons: 2,
      allowRtm: true,
      purseRolloverPct: 20
    },
    {
      leagueCode: "WI",
      leagueName: "Caribbean Isles Trophy",
      maxRetentions: 3,
      retentionFeePct: 10,
      baseContractSeasons: 2,
      allowRtm: true,
      purseRolloverPct: 25
    },
    {
      leagueCode: "ZAF",
      leagueName: "Cape Diamond Twenty",
      maxRetentions: 4,
      retentionFeePct: 11,
      baseContractSeasons: 2,
      allowRtm: true,
      purseRolloverPct: 20
    },
    {
      leagueCode: "PAK",
      leagueName: "Crescent Super League",
      maxRetentions: 4,
      retentionFeePct: 12,
      baseContractSeasons: 2,
      allowRtm: true,
      purseRolloverPct: 20
    },
    {
      leagueCode: "ENG",
      leagueName: "Albion 100-Ball Series",
      maxRetentions: 3,
      retentionFeePct: 14,
      baseContractSeasons: 2,
      allowRtm: false,
      purseRolloverPct: 15
    },
    {
      leagueCode: "IND",
      leagueName: "Premier Heritage League",
      maxRetentions: 5,
      retentionFeePct: 12,
      baseContractSeasons: 3,
      allowRtm: true,
      purseRolloverPct: 25
    }
  ],
  leagueUnlockRules: [
    {
      leagueCode: "AUS",
      leagueName: "Southern Bash Championship",
      conditionType: "starter",
      targetValue: 0,
      description: "Open starter circuit available immediately for new franchise owners.",
      isActive: true
    },
    {
      leagueCode: "WI",
      leagueName: "Caribbean Isles Trophy",
      conditionType: "season_complete",
      targetValue: 1,
      description: "Complete at least 1 full Career Season in any circuit.",
      isActive: true
    },
    {
      leagueCode: "ZAF",
      leagueName: "Cape Diamond Twenty",
      conditionType: "qualify_playoffs",
      targetValue: 1,
      description: "Qualify for the Playoffs in at least 1 Career Season.",
      isActive: true
    },
    {
      leagueCode: "PAK",
      leagueName: "Crescent Super League",
      conditionType: "reputation_threshold",
      targetValue: 450,
      description: "Reach 450 Franchise Reputation within your career.",
      isActive: true
    },
    {
      leagueCode: "ENG",
      leagueName: "Albion 100-Ball Series",
      conditionType: "win_championship",
      targetValue: 1,
      description: "Lift at least 1 Career League Championship trophy.",
      isActive: true
    },
    {
      leagueCode: "IND",
      leagueName: "Premier Heritage League",
      conditionType: "career_level",
      targetValue: 4,
      description: "Reach Owner Career Level 4 (or win 2 championships) to enter the flagship tier.",
      isActive: true
    }
  ],
  updatedByEmail: null,
  updatedAt: (/* @__PURE__ */ new Date()).toISOString()
};
function deterministicFloat(seed) {
  const hash = crypto12.createHash("sha256").update(seed).digest();
  const intVal = hash.readUInt32BE(0);
  return intVal / 4294967295;
}
function evaluateFranchiseTier(reputation, seasonsPlayed, championships, tiers) {
  const sorted = [...tiers].sort((a, b) => b.minReputation - a.minReputation);
  for (const rule of sorted) {
    if (reputation >= rule.minReputation && seasonsPlayed >= rule.minSeasonsPlayed && championships >= rule.minChampionships) {
      return rule.tier;
    }
  }
  return "Emerging Franchise";
}
function createInitialPlayerLifecycleState(player) {
  return {
    playerId: player.id,
    playerName: player.fullName,
    primaryRole: player.primaryRole,
    nationality: player.nationality,
    baseAge: Math.max(17, player.age || 23),
    effectiveAge: Math.max(17, player.age || 23),
    attributeDeltas: {},
    currentOverallRating: player.ratings.overallRating,
    currentBattingRating: player.ratings.battingRating,
    currentBowlingRating: player.ratings.bowlingRating,
    currentFieldingRating: player.ratings.fieldingRating,
    potential: player.form.potential || Math.min(96, player.ratings.overallRating + 8),
    formModifier: 0,
    experienceAdded: 0,
    injuryCount: 0,
    seasonsPlayed: 0,
    franchisesRepresented: [],
    auctionPurchaseHistory: [],
    careerMatches: 0,
    careerRuns: 0,
    careerBallsFaced: 0,
    careerWickets: 0,
    careerRunsConceded: 0,
    careerLegalBallsBowled: 0,
    highestScore: 0,
    bestBowlingWickets: 0,
    bestBowlingRuns: 0,
    championshipsWon: 0,
    awards: [],
    seasonHistory: [],
    developmentLogs: [],
    isRetired: false,
    retiredSeason: null,
    retirementReason: null,
    tributeSummary: null
  };
}
function applyDeltasToPlayerProfile(player, state, ratingConfig) {
  if (!state) return player;
  const mergedAttrs = { ...player.attributes };
  for (const [k, delta] of Object.entries(state.attributeDeltas)) {
    const key = k;
    const baseVal = Number(player.attributes[key] ?? 50);
    mergedAttrs[key] = Math.max(5, Math.min(99, Math.round(baseVal + Number(delta ?? 0))));
  }
  const normalized = normalizeAttributes(mergedAttrs, player.primaryRole);
  const ratings = calculatePlayerRatings(player.primaryRole, normalized, ratingConfig);
  return {
    ...player,
    age: state.effectiveAge,
    attributes: normalized,
    ratings
  };
}
var ATTRIBUTE_LABELS = {
  battingSkill: "Batting Skill",
  powerHitting: "Power Hitting",
  battingConsistency: "Batting Consistency",
  timing: "Shot Timing",
  finishingAbility: "Finishing Ability",
  bowlingSkill: "Bowling Skill",
  bowlingAccuracy: "Bowling Accuracy",
  variations: "Bowling Variations",
  economyControl: "Economy Control",
  wicketTakingAbility: "Strike Wicket Threat",
  fitness: "Physical Fitness",
  stamina: "Match Stamina",
  experience: "Match Experience",
  pressureHandling: "Pressure Composure",
  leadership: "On-Field Leadership"
};
function evaluatePlayerSeasonProgression(params) {
  const { player, state, seasonEntry, philosophy, config, ratingConfig, seasonNumber, careerId } = params;
  const prevProfile = applyDeltasToPlayerProfile(player, state, ratingConfig);
  const ageBefore = state.effectiveAge;
  const ageNext = ageBefore + 1;
  const lc = config.lifecycle;
  const isDev = ageBefore <= lc.developmentAgeMax;
  const isPeak = ageBefore >= lc.peakAgeMin && ageBefore <= lc.peakAgeMax;
  const phaseLabel = isDev ? "Developing" : isPeak ? "Peak" : ageBefore >= lc.retirementAgeMin ? "Retiring" : "Declining";
  const matches = seasonEntry?.matches ?? 0;
  const runs = seasonEntry?.runs ?? 0;
  const wickets = seasonEntry?.wickets ?? 0;
  const roll = deterministicFloat(`${careerId}:${seasonNumber}:${player.id}:prog`);
  const potentialGap = Math.max(0, state.potential - prevProfile.ratings.overallRating);
  const roleAttrs = player.primaryRole === "Batter" || player.primaryRole === "Wicketkeeper Batter" ? ["battingSkill", "timing", "battingConsistency", "powerHitting", "pressureHandling"] : player.primaryRole === "Fast Bowler" || player.primaryRole === "Spin Bowler" ? ["bowlingSkill", "bowlingAccuracy", "wicketTakingAbility", "economyControl", "variations"] : ["battingSkill", "bowlingSkill", "timing", "economyControl", "pressureHandling"];
  const nextDeltas = { ...state.attributeDeltas };
  const changes = [];
  const adjustAttr = (attr, delta, reason) => {
    if (delta === 0) return;
    const prevAttrVal = prevProfile.attributes[attr];
    const boundedDelta = delta > 0 ? Math.min(lc.maxAnnualGain, delta) : -Math.min(lc.maxAnnualDecline, Math.abs(delta));
    const currentShift = Number(nextDeltas[attr] ?? 0);
    const nextAttrVal = Math.max(8, Math.min(98, prevAttrVal + boundedDelta));
    const actualDiff = nextAttrVal - prevAttrVal;
    if (actualDiff === 0) return;
    nextDeltas[attr] = currentShift + actualDiff;
    changes.push({
      attribute: attr,
      label: ATTRIBUTE_LABELS[attr] ?? attr,
      before: prevAttrVal,
      after: nextAttrVal,
      reason
    });
  };
  if (matches >= 2) {
    adjustAttr(
      "experience",
      matches >= 5 ? 2 : 1,
      `Gained tactical composure across ${matches} competitive appearances.`
    );
  }
  const youthBoost = philosophy === "Youth development" ? 1.25 : 1;
  const perfBonus = runs >= 180 || wickets >= 8 ? 2 : runs >= 90 || wickets >= 4 ? 1 : 0;
  if (isDev) {
    if (potentialGap <= 1 && roll < 0.45 && perfBonus === 0) {
      adjustAttr("fitness", roll < 0.2 ? -1 : 1, "Off-season conditioning cycle with minor variance.");
    } else {
      const baseGain = Math.max(
        1,
        Math.min(
          lc.maxAnnualGain,
          Math.round((1 + (potentialGap >= 10 ? 2 : 1) * youthBoost * lc.trainingImpactWeight + perfBonus * 0.6) * (0.7 + roll * 0.5))
        )
      );
      const primary = roleAttrs[0];
      const secondary = roleAttrs[1];
      adjustAttr(primary, Math.min(lc.maxAnnualGain, baseGain), "Structured youth academy skill progression.");
      if (matches > 0 || roll > 0.35) {
        adjustAttr(
          secondary,
          Math.max(1, Math.round(baseGain * 0.65)),
          matches > 0 ? "Match-exposure refinement in primary discipline." : "Pre-season technical camp."
        );
      }
      if (perfBonus > 0) {
        adjustAttr("pressureHandling", perfBonus, "Standout seasonal output under pressure.");
      }
    }
  } else if (isPeak) {
    if (perfBonus > 0) {
      adjustAttr(roleAttrs[0], 1, "Strong seasonal form honed core execution.");
      adjustAttr("pressureHandling", 1, "Peak-year match awareness.");
    } else if (roll < 0.28) {
      adjustAttr("fitness", -1, "Minor workload fatigue during peak schedule.");
    } else {
      adjustAttr("leadership", roll > 0.65 ? 1 : 0, "Senior squad leadership presence.");
    }
  } else {
    const isFastBowler = player.primaryRole === "Fast Bowler";
    const wearSeverity = Math.min(
      lc.maxAnnualDecline,
      Math.max(1, Math.round((ageBefore - lc.declineAgeMin + 1) * (isFastBowler ? 0.75 : 0.55) + roll * 1.4))
    );
    adjustAttr("fitness", -wearSeverity, "Natural physical wear & recovery slowdown.");
    adjustAttr("stamina", -Math.max(1, Math.round(wearSeverity * 0.85)), "Reduced endurance across back-to-back fixtures.");
    if (ageBefore >= lc.declineAgeMin + 2 || roll < 0.65) {
      adjustAttr(
        roleAttrs[2],
        -Math.max(1, Math.min(lc.maxAnnualDecline, Math.round(wearSeverity * 0.7))),
        isFastBowler ? "Pace & workload taper in veteran phase." : "Gradual aging adjustment."
      );
    }
    if (matches >= 3) {
      adjustAttr("experience", 1, "Veteran craft sharpened through match leadership.");
    }
  }
  const nextStateDraft = {
    ...state,
    effectiveAge: ageNext,
    attributeDeltas: nextDeltas,
    experienceAdded: state.experienceAdded + (matches >= 2 ? 1 : 0),
    formModifier: perfBonus > 0 ? 2 : roll < 0.25 ? -2 : 0
  };
  const nextProfile = applyDeltasToPlayerProfile(player, nextStateDraft, ratingConfig);
  const ovrBefore = prevProfile.ratings.overallRating;
  const ovrAfter = nextProfile.ratings.overallRating;
  const explanation = changes.length > 0 ? changes.map((c) => `${c.label} (${c.after > c.before ? "+" : ""}${c.after - c.before})`).join(" \xB7 ") : `${player.displayName} maintained steady ${phaseLabel.toLowerCase()} baseline at age ${ageNext}.`;
  const devLog = {
    id: crypto12.randomUUID(),
    seasonNumber,
    playerId: player.id,
    playerName: player.fullName,
    primaryRole: player.primaryRole,
    effectiveAge: ageNext,
    phaseLabel,
    overallBefore: ovrBefore,
    overallAfter: ovrAfter,
    deltas: changes,
    explanation,
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  const nextState = {
    ...nextStateDraft,
    currentOverallRating: ovrAfter,
    currentBattingRating: nextProfile.ratings.battingRating,
    currentBowlingRating: nextProfile.ratings.bowlingRating,
    currentFieldingRating: nextProfile.ratings.fieldingRating,
    developmentLogs: [devLog, ...state.developmentLogs].slice(0, 12)
  };
  return { nextState, devLog };
}
function evaluatePlayerRetirement(params) {
  const { player, state, config, seasonNumber, careerId } = params;
  if (state.isRetired) {
    return { retired: false, nextState: state };
  }
  const lc = config.lifecycle;
  const age = state.effectiveAge;
  const isFastBowler = player.primaryRole === "Fast Bowler";
  const effectiveRetirementThreshold = isFastBowler ? Math.max(lc.retirementAgeMin - 1, 32) : lc.retirementAgeMin;
  let shouldRetire = false;
  let reason = "";
  if (lc.autoRetireOnExtremeAge && age >= lc.retirementAgeMax) {
    shouldRetire = true;
    reason = `Reached mandatory league retirement ceiling at age ${age}.`;
  } else if (age >= effectiveRetirementThreshold) {
    const roll = deterministicFloat(`${careerId}:${seasonNumber}:${player.id}:retire`);
    const overThreshold = age - effectiveRetirementThreshold;
    const fitnessPenalty = state.currentOverallRating < 64 ? 0.18 : 0;
    const roleWearBonus = isFastBowler ? 0.12 : 0;
    const probability = Math.min(0.92, 0.22 + overThreshold * 0.16 + fitnessPenalty + roleWearBonus);
    if (roll <= probability) {
      shouldRetire = true;
      reason = isFastBowler ? `Concluded an accomplished pace-bowling career at age ${age} after cumulative fast-bowling workload.` : state.championshipsWon > 0 ? `Stepped away on a high note at age ${age} as a ${state.championshipsWon}-time champion.` : `Announced retirement from franchise cricket at age ${age}.`;
    }
  }
  if (!shouldRetire) {
    return { retired: false, nextState: state };
  }
  const bestBowl = state.bestBowlingWickets > 0 ? `${state.bestBowlingWickets}/${state.bestBowlingRuns}` : "\u2014";
  const tributeSummary = state.careerMatches > 0 ? `${player.fullName} departs after ${state.seasonsPlayed} career season(s), ${state.careerMatches} matches, ${state.careerRuns} runs, and ${state.careerWickets} wickets across ${state.franchisesRepresented.join(", ") || "franchise cricket"}.` : `${player.fullName} retires from professional franchise competition at age ${age} following a respected multi-circuit career.`;
  const retirementRecord = {
    playerId: player.id,
    playerName: player.fullName,
    primaryRole: player.primaryRole,
    nationality: player.nationality,
    retiredSeason: seasonNumber,
    ageAtRetirement: age,
    seasonsPlayed: state.seasonsPlayed,
    franchisesRepresented: state.franchisesRepresented,
    totalMatches: state.careerMatches,
    totalRuns: state.careerRuns,
    totalWickets: state.careerWickets,
    highestScore: state.highestScore,
    bestBowling: bestBowl,
    championshipsWon: state.championshipsWon,
    reason,
    tributeSummary,
    retiredAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  const nextState = {
    ...state,
    isRetired: true,
    retiredSeason: seasonNumber,
    retirementReason: reason,
    tributeSummary
  };
  return { retired: true, retirementRecord, nextState };
}
var YOUTH_FIRST_NAMES = [
  "Aarav",
  "Callum",
  "Zain",
  "Thabo",
  "Shamar",
  "Ollie",
  "Rohan",
  "Lachie",
  "Kusal",
  "Mehedi",
  "Finn",
  "Devon",
  "Pranav",
  "Hamza",
  "Tristan",
  "Reece"
];
var YOUTH_LAST_NAMES = [
  "Kulkarni",
  "Fraser",
  "Qureshi",
  "Mokoena",
  "Joseph",
  "Pope",
  "Deshmukh",
  "Sutherland",
  "Mendis",
  "Miraz",
  "Allen",
  "Conway",
  "Garg",
  "Sohail",
  "Stubbs",
  "Topley"
];
function generateYouthIntakeBatch(params) {
  const { config, actor } = params;
  const count = Math.max(1, Math.min(12, Math.round(params.count ?? config.youthIntake.prospectsPerIntake)));
  const minAge = Math.max(16, Math.min(22, config.youthIntake.minAge));
  const maxAge = Math.max(minAge, Math.min(24, config.youthIntake.maxAge));
  const maxStartingOvr = Math.max(52, Math.min(76, config.youthIntake.maxStartingOvr));
  const minPotential = Math.max(maxStartingOvr + 4, Math.min(95, config.youthIntake.minPotential));
  const maxPotential = Math.max(minPotential, Math.min(98, config.youthIntake.maxPotential));
  const created = [];
  const leagues = params.targetLeagues && params.targetLeagues.length > 0 ? params.targetLeagues : GLOBAL_LEAGUES_PREVIEW.map((l) => l.code);
  const nowYear = (/* @__PURE__ */ new Date()).getUTCFullYear();
  const ratingCfg = playerStore.getRatingConfig();
  for (let i = 0; i < count; i += 1) {
    const role = PLAYER_ROLES[(i + crypto12.randomInt(0, PLAYER_ROLES.length)) % PLAYER_ROLES.length];
    const age = minAge + crypto12.randomInt(0, maxAge - minAge + 1);
    const dobYear = nowYear - age;
    const dob = `${dobYear}-${String(crypto12.randomInt(1, 13)).padStart(2, "0")}-${String(crypto12.randomInt(10, 28)).padStart(2, "0")}`;
    const country = CRICKET_COUNTRIES[crypto12.randomInt(0, Math.min(8, CRICKET_COUNTRIES.length))];
    let fullName = "";
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const fn = YOUTH_FIRST_NAMES[crypto12.randomInt(0, YOUTH_FIRST_NAMES.length)];
      const ln = YOUTH_LAST_NAMES[crypto12.randomInt(0, YOUTH_LAST_NAMES.length)];
      const suffix = attempt >= 4 ? ` ${String.fromCharCode(65 + crypto12.randomInt(0, 26))}.` : "";
      fullName = `${fn}${suffix} ${ln}`;
      break;
    }
    const battingHand = crypto12.randomInt(0, 3) === 0 ? "Left-handed" : "Right-handed";
    const isSpin = role === "Spin Bowler";
    const isPace = role === "Fast Bowler" || role === "Bowling All-rounder";
    const bowlingArm = role === "Wicketkeeper Batter" ? "None" : crypto12.randomInt(0, 3) === 0 ? "Left-arm" : "Right-arm";
    const bowlingStyle = role === "Wicketkeeper Batter" ? "None" : isSpin ? bowlingArm === "Left-arm" ? "Left-arm orthodox" : "Right-arm leg-break" : isPace ? `${bowlingArm} fast-medium` : `${bowlingArm} medium`;
    const scaleTarget = maxStartingOvr - crypto12.randomInt(2, 9);
    const baseAttrs = normalizeAttributes(void 0, role);
    const scaled = {};
    for (const [k, v] of Object.entries(baseAttrs)) {
      const key = k;
      const num = Number(v);
      const ratio = scaleTarget / 72;
      scaled[key] = Math.max(12, Math.min(82, Math.round(num * ratio + crypto12.randomInt(-3, 4))));
    }
    scaled.experience = crypto12.randomInt(18, 36);
    scaled.fitness = crypto12.randomInt(74, 88);
    scaled.stamina = crypto12.randomInt(72, 86);
    const checkRatings = calculatePlayerRatings(role, scaled, ratingCfg);
    if (checkRatings.overallRating > maxStartingOvr) {
      const trim = checkRatings.overallRating - maxStartingOvr + 1;
      for (const k of Object.keys(scaled)) {
        scaled[k] = Math.max(10, Number(scaled[k]) - trim);
      }
    }
    const potential = minPotential + crypto12.randomInt(0, maxPotential - minPotential + 1);
    const pubStatus = config.youthIntake.requireAdminApproval ? "pending_review" : "published";
    try {
      const rec = playerStore.createPlayer(
        {
          fullName,
          displayName: fullName,
          dateOfBirth: dob,
          nationality: country,
          countryOfOrigin: country,
          primaryRole: role,
          secondaryRole: age <= 19 ? "Academy Graduate" : "Emerging Talent",
          battingHand,
          bowlingArm,
          bowlingStyle,
          description: `Youth academy intake prospect (${age} yrs) with ${potential} ceiling rating.`,
          biography: `Promoted via the Arena Youth Intake scouting pipeline at age ${age}.`,
          isActive: true,
          publicationStatus: pubStatus,
          adminNotes: `Generated by Youth Intake pipeline (${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}).`,
          attributes: scaled,
          market: {
            basePriceAmount: 1e5,
            basePriceCurrency: "USD",
            estimatedMarketValue: 22e4,
            expectedAuctionDemand: "Moderate",
            playerTier: "Standard",
            auctionAvailable: !config.youthIntake.requireAdminApproval,
            preferredFormats: ["T20", "ODI"],
            overseasClassification: country === "Australia" || country === "India" ? "Domestic" : "Overseas",
            contractEligibilityNote: "Youth academy rookie contract eligible."
          },
          form: {
            currentForm: crypto12.randomInt(58, 72),
            recentPerformance: crypto12.randomInt(56, 70),
            potential,
            fitnessCondition: "Match Fit",
            injuryRisk: "Low"
          },
          eligibleLeagues: leagues
        },
        actor
      );
      created.push(rec);
    } catch {
    }
  }
  return created;
}

// server/careerStore.ts
var CAREER_STAGE_ORDER = [
  "season_announcement",
  "pre_season_prep",
  "retention_release",
  "auction_preparation",
  "player_auction",
  "squad_finalization",
  "tournament_fixtures",
  "league_competition",
  "playoffs",
  "championship_final",
  "season_awards",
  "financial_settlement",
  "season_review",
  "off_season",
  "next_season_prep"
];
var STAGE_NEXT_LABELS = {
  season_announcement: "Confirm Season Entry & Advance",
  pre_season_prep: "Proceed to Retention & Release",
  retention_release: "Finalize Retentions & Prep Auction",
  auction_preparation: "Enter Season Auction Stage",
  player_auction: "Proceed to Squad Finalization",
  squad_finalization: "Proceed to Tournament Fixtures",
  tournament_fixtures: "Start League Competition",
  league_competition: "Advance to Playoffs",
  playoffs: "Advance to Championship Final",
  championship_final: "Proceed to Season Awards",
  season_awards: "Proceed to Financial Settlement",
  financial_settlement: "Open Season Review",
  season_review: "Begin Off-Season Progression",
  off_season: "Prepare Next Season",
  next_season_prep: "Launch Next Season"
};
function emptyRecords() {
  return {
    mostRunsInSeason: null,
    mostWicketsInSeason: null,
    highestIndividualScore: null,
    bestBowlingFigures: null,
    highestPartnership: null,
    highestTeamTotal: null,
    biggestVictory: null,
    mostConsecutiveWins: 0,
    longestChampionshipDrought: 0,
    mostSuccessfulSeason: null,
    mostExpensiveAcquisition: null,
    bestBargainAcquisition: null
  };
}
var CareerStoreManager = class {
  constructor() {
    this.careers = /* @__PURE__ */ new Map();
    this.adminConfig = JSON.parse(
      JSON.stringify(DEFAULT_CAREER_ADMIN_CONFIG)
    );
    auctionEngine.onAuctionCompleted((room) => {
      const link = auctionEngine.getRoomCareerLink(room.summary.id);
      if (link) {
        try {
          this.syncAuctionRoomIntoCareer(link.careerId, room);
        } catch {
        }
      }
    });
    tournamentStore.onTournamentUpdated((tournament) => {
      for (const career of this.careers.values()) {
        if (career.activeTournamentId === tournament.id) {
          try {
            this.syncTournamentProgressIntoCareer(career, tournament);
          } catch {
          }
        }
      }
    });
  }
  // ---- Config Helpers ----
  getAdminConfig() {
    return JSON.parse(JSON.stringify(this.adminConfig));
  }
  updateAdminConfig(patch, actor) {
    const next = {
      ...this.adminConfig,
      seasonMatchXpWin: typeof patch.seasonMatchXpWin === "number" ? Math.max(20, Math.min(2e3, Math.round(patch.seasonMatchXpWin))) : this.adminConfig.seasonMatchXpWin,
      seasonMatchXpLoss: typeof patch.seasonMatchXpLoss === "number" ? Math.max(5, Math.min(1e3, Math.round(patch.seasonMatchXpLoss))) : this.adminConfig.seasonMatchXpLoss,
      championshipReputationBonus: typeof patch.championshipReputationBonus === "number" ? Math.max(50, Math.min(2e3, Math.round(patch.championshipReputationBonus))) : this.adminConfig.championshipReputationBonus,
      playoffReputationBonus: typeof patch.playoffReputationBonus === "number" ? Math.max(10, Math.min(1e3, Math.round(patch.playoffReputationBonus))) : this.adminConfig.playoffReputationBonus,
      woodenSpoonReputationPenalty: typeof patch.woodenSpoonReputationPenalty === "number" ? Math.max(-500, Math.min(0, Math.round(patch.woodenSpoonReputationPenalty))) : this.adminConfig.woodenSpoonReputationPenalty,
      allowManualSeasonAdvance: typeof patch.allowManualSeasonAdvance === "boolean" ? patch.allowManualSeasonAdvance : this.adminConfig.allowManualSeasonAdvance,
      lifecycle: patch.lifecycle ? {
        ...this.adminConfig.lifecycle,
        ...patch.lifecycle,
        maxAnnualGain: Math.max(1, Math.min(12, Math.round(patch.lifecycle.maxAnnualGain ?? this.adminConfig.lifecycle.maxAnnualGain))),
        maxAnnualDecline: Math.max(1, Math.min(12, Math.round(patch.lifecycle.maxAnnualDecline ?? this.adminConfig.lifecycle.maxAnnualDecline)))
      } : this.adminConfig.lifecycle,
      youthIntake: patch.youthIntake ? {
        ...this.adminConfig.youthIntake,
        ...patch.youthIntake,
        prospectsPerIntake: Math.max(1, Math.min(12, Math.round(patch.youthIntake.prospectsPerIntake ?? this.adminConfig.youthIntake.prospectsPerIntake)))
      } : this.adminConfig.youthIntake,
      franchiseTiers: Array.isArray(patch.franchiseTiers) && patch.franchiseTiers.length > 0 ? patch.franchiseTiers : this.adminConfig.franchiseTiers,
      retentionRules: Array.isArray(patch.retentionRules) && patch.retentionRules.length > 0 ? patch.retentionRules : this.adminConfig.retentionRules,
      leagueUnlockRules: Array.isArray(patch.leagueUnlockRules) && patch.leagueUnlockRules.length > 0 ? patch.leagueUnlockRules : this.adminConfig.leagueUnlockRules,
      updatedByEmail: actor.email,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.adminConfig = next;
    return this.getAdminConfig();
  }
  triggerYouthIntakeByAdmin(actor, count) {
    const players = generateYouthIntakeBatch({
      config: this.adminConfig,
      actor,
      count
    });
    return {
      createdCount: players.length,
      requireAdminApproval: this.adminConfig.youthIntake.requireAdminApproval,
      players
    };
  }
  listCareersForAdminInspector() {
    const list = Array.from(this.careers.values()).sort(
      (a, b) => b.updatedAt.localeCompare(a.updatedAt)
    );
    return list.map((c) => {
      const owner = arenaStore.getPlayerById(c.userId);
      const devLogs = Object.values(c.playerStates).flatMap((ps) => ps.developmentLogs).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 12);
      return {
        id: c.id,
        careerName: c.careerName,
        ownerDisplayName: owner?.displayName ?? "Owner",
        ownerEmail: owner?.email ?? "",
        franchiseName: c.franchiseIdentity.name,
        leagueCode: c.leagueCode,
        leagueName: c.leagueName,
        status: c.status,
        currentSeasonNumber: c.currentSeasonNumber,
        currentStage: c.currentStage,
        franchiseTier: c.franchiseTier,
        reputationScore: c.reputationScore,
        careerXp: c.careerXp,
        totalChampionships: c.legacy.totalChampionships,
        retiredCount: c.retiredPlayers.length,
        unlockedLeaguesCount: c.unlockedLeagueCodes.length,
        recentDevelopmentLogs: devLogs,
        updatedAt: c.updatedAt
      };
    });
  }
  getRetentionRule(leagueCode) {
    return this.adminConfig.retentionRules.find((r) => r.leagueCode === leagueCode) ?? this.adminConfig.retentionRules[0];
  }
  getLeaguePreset(leagueCode) {
    return LEAGUE_AUCTION_PRESETS[leagueCode] ?? LEAGUE_AUCTION_PRESETS.AUS;
  }
  pushStageEvent(career, title, detail) {
    career.stageEvents.unshift({
      id: crypto13.randomUUID(),
      seasonNumber: career.currentSeasonNumber,
      stage: career.currentStage,
      title,
      detail,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    });
    if (career.stageEvents.length > 80) career.stageEvents.length = 80;
  }
  pushFinancialEntry(career, params) {
    const amt = Math.max(0, Math.round(params.amount));
    if (params.direction === "debit") {
      career.financialState.currentPurse = Math.max(0, career.financialState.currentPurse - amt);
      career.financialState.totalSpentAllTime += amt;
    } else {
      career.financialState.currentPurse += amt;
      if (params.type === "prize_money" || params.type === "match_revenue") {
        career.financialState.totalRewardsAllTime += amt;
      }
    }
    career.financialState.ledger.unshift({
      id: crypto13.randomUUID(),
      seasonNumber: career.currentSeasonNumber,
      type: params.type,
      direction: params.direction,
      amount: amt,
      balanceAfter: career.financialState.currentPurse,
      currency: career.financialState.currency,
      description: params.description,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    });
    if (career.financialState.ledger.length > 200) {
      career.financialState.ledger.length = 200;
    }
  }
  ensurePlayerState(career, player) {
    if (!career.playerStates[player.id]) {
      career.playerStates[player.id] = createInitialPlayerLifecycleState(player);
    }
    return career.playerStates[player.id];
  }
  getCareerEffectivePlayerProfile(career, playerId) {
    const base = playerStore.getPublicPlayerById(playerId);
    if (!base) return null;
    const state = career.playerStates[playerId];
    return applyDeltasToPlayerProfile(base, state, playerStore.getRatingConfig());
  }
  refreshCareerSquadRatings(career) {
    const ratingCfg = playerStore.getRatingConfig();
    career.squad = career.squad.map((m) => {
      const base = playerStore.getPublicPlayerById(m.playerId);
      const st = career.playerStates[m.playerId];
      if (!base || !st) return m;
      const eff = applyDeltasToPlayerProfile(base, st, ratingCfg);
      return {
        ...m,
        overallRating: eff.ratings.overallRating,
        battingRating: eff.ratings.battingRating,
        bowlingRating: eff.ratings.bowlingRating,
        fieldingRating: eff.ratings.fieldingRating,
        effectiveAge: st.effectiveAge,
        status: st.isRetired ? "retired" : m.status
      };
    });
  }
  evaluateLeagueUnlocks(career, user) {
    const newlyUnlocked = [];
    for (const rule of this.adminConfig.leagueUnlockRules) {
      if (!rule.isActive) continue;
      if (career.unlockedLeagueCodes.includes(rule.leagueCode)) continue;
      let satisfied = false;
      const seasonsCompleted = career.seasonSummaries.length;
      const playoffCount = career.seasonSummaries.filter((s) => s.qualifiedPlayoffs).length;
      const champCount = career.legacy.totalChampionships;
      if (rule.conditionType === "starter") satisfied = true;
      else if (rule.conditionType === "season_complete") satisfied = seasonsCompleted >= rule.targetValue;
      else if (rule.conditionType === "qualify_playoffs") satisfied = playoffCount >= rule.targetValue;
      else if (rule.conditionType === "win_championship") satisfied = champCount >= rule.targetValue;
      else if (rule.conditionType === "reputation_threshold") satisfied = career.reputationScore >= rule.targetValue;
      else if (rule.conditionType === "career_level") {
        satisfied = user.careerLevel >= rule.targetValue || champCount >= 2;
      }
      if (satisfied) {
        career.unlockedLeagueCodes.push(rule.leagueCode);
        newlyUnlocked.push(rule.leagueCode);
        this.grantCareerRewardIdempotent(career, {
          rewardKey: `league_unlock:${rule.leagueCode}`,
          category: "League Unlock",
          title: `${rule.leagueName} License`,
          description: `Unlocked entry into ${rule.leagueName} (${rule.leagueCode}).`
        });
      }
    }
    return newlyUnlocked;
  }
  grantCareerRewardIdempotent(career, input) {
    if (career.rewards.some((r) => r.rewardKey === input.rewardKey)) {
      return false;
    }
    career.rewards.unshift({
      ...input,
      id: crypto13.randomUUID(),
      seasonNumber: career.currentSeasonNumber,
      claimedAt: (/* @__PURE__ */ new Date()).toISOString()
    });
    return true;
  }
  seedSeasonObjectives(career) {
    const season = career.currentSeasonNumber;
    const seasonTag = `s${season}`;
    const candidates = [
      {
        code: `${seasonTag}_complete_auction`,
        seasonNumber: season,
        horizon: "short_term",
        title: `Complete Season ${season} Player Auction`,
        description: `Draft a competitive squad in the ${career.leagueName} auction room.`,
        targetValue: 1,
        rewardXp: 120,
        rewardReputation: 45
      },
      {
        code: `${seasonTag}_win_matches`,
        seasonNumber: season,
        horizon: "seasonal",
        title: `Win 2+ Matches in Season ${season}`,
        description: "Build momentum across league fixtures and tactical matchups.",
        targetValue: 2,
        rewardXp: 180,
        rewardReputation: 70
      },
      {
        code: `${seasonTag}_playoff_berth`,
        seasonNumber: season,
        horizon: "seasonal",
        title: `Qualify for Season ${season} Playoffs`,
        description: "Finish in the qualification zone to compete for the title.",
        targetValue: 1,
        rewardXp: 240,
        rewardReputation: 110
      }
    ];
    if (season === 1) {
      candidates.push({
        code: "career_first_trophy",
        seasonNumber: season,
        horizon: "long_term",
        title: "Claim Inaugural Franchise Championship",
        description: "Lift your club\u2019s first league trophy and engrave it in the Trophy Cabinet.",
        targetValue: 1,
        rewardXp: 450,
        rewardReputation: 200
      });
      candidates.push({
        code: "career_established_tier",
        seasonNumber: season,
        horizon: "long_term",
        title: "Reach Established Franchise Tier",
        description: "Grow your club through multiple seasons and sustained reputation.",
        targetValue: 1,
        rewardXp: 350,
        rewardReputation: 150
      });
    }
    for (const c of candidates) {
      if (!career.objectives.some((o) => o.code === c.code)) {
        career.objectives.push({
          ...c,
          id: crypto13.randomUUID(),
          currentValue: 0,
          completed: false,
          rewardClaimed: false
        });
      }
    }
  }
  evaluateObjectivesAndRewards(career) {
    const sNum = career.currentSeasonNumber;
    const seasonTag = `s${sNum}`;
    const auctionDone = career.activeAuctionRoomId && career.syncedAuctionIds.has(career.activeAuctionRoomId) ? 1 : 0;
    const tour = career.activeTournamentId ? tournamentStore.getTournament(career.activeTournamentId, career.userId) : null;
    const myStanding = tour?.humanTeamKey ? tour.standings.find((st) => st.teamKey === tour.humanTeamKey) : null;
    const seasonSummary = career.seasonSummaries.find((s) => s.seasonNumber === sNum);
    for (const obj of career.objectives) {
      if (obj.code === `${seasonTag}_complete_auction`) {
        obj.currentValue = Math.max(obj.currentValue, auctionDone);
      } else if (obj.code === `${seasonTag}_win_matches`) {
        obj.currentValue = Math.max(obj.currentValue, myStanding?.wins ?? seasonSummary?.wins ?? 0);
      } else if (obj.code === `${seasonTag}_playoff_berth`) {
        const qualified = seasonSummary?.qualifiedPlayoffs || tour?.status === "completed" && myStanding && myStanding.position <= tour.qualificationSlots;
        obj.currentValue = Math.max(obj.currentValue, qualified ? 1 : 0);
      } else if (obj.code === "career_first_trophy") {
        obj.currentValue = Math.max(obj.currentValue, career.legacy.totalChampionships >= 1 ? 1 : 0);
      } else if (obj.code === "career_established_tier") {
        const tierOrder = [
          "Emerging Franchise",
          "Rising Contender",
          "Established Franchise",
          "Elite Franchise",
          "Legendary Franchise"
        ];
        obj.currentValue = tierOrder.indexOf(career.franchiseTier) >= 2 ? 1 : 0;
      }
      if (!obj.completed && obj.currentValue >= obj.targetValue) {
        obj.completed = true;
      }
      if (obj.completed && !obj.rewardClaimed) {
        obj.rewardClaimed = true;
        career.careerXp += obj.rewardXp;
        career.reputationScore += obj.rewardReputation;
        arenaStore.grantPlayerChallengeReward(career.userId, obj.rewardXp, obj.rewardReputation);
        this.grantCareerRewardIdempotent(career, {
          rewardKey: `obj_badge:${obj.code}`,
          category: "Profile Badge",
          title: `${obj.title} Distinction`,
          description: `Earned for completing objective: ${obj.title}.`
        });
      }
    }
    career.franchiseTier = evaluateFranchiseTier(
      career.reputationScore,
      career.legacy.totalSeasonsPlayed,
      career.legacy.totalChampionships,
      this.adminConfig.franchiseTiers
    );
  }
  getOwnedCareerOrThrow(userId, careerId) {
    const career = this.careers.get(careerId);
    if (!career) throw new Error("CAREER_NOT_FOUND");
    if (career.userId !== userId) throw new Error("CAREER_FORBIDDEN");
    return career;
  }
  // ---- Stage Eligibility Guards ----
  evaluateStageAdvanceCondition(career) {
    const blockingReasons = [];
    const s = career.currentStage;
    if (career.status === "archived") {
      blockingReasons.push("Restore this archived career save before advancing seasons.");
    }
    if (s === "player_auction") {
      const room = career.activeAuctionRoomId ? auctionEngine.getRoomStateForUser(career.activeAuctionRoomId, career.userId) : null;
      if (!room) {
        blockingReasons.push("Launch the Season Auction before advancing.");
      } else if (room.summary.status !== "completed") {
        blockingReasons.push("Complete or Quick-Resolve the active Season Auction before finalizing your squad.");
      }
    }
    if (s === "squad_finalization") {
      const activeCount = career.squad.filter((m) => m.status === "active").length;
      if (activeCount > 0 && career.playingXIPlayerIds.length === 0) {
        blockingReasons.push("Confirm your Playing XI (or use Auto-Pick XI) before generating fixtures.");
      }
    }
    if (s === "tournament_fixtures") {
      if (!career.activeTournamentId) {
        blockingReasons.push("Generate the Season Tournament schedule before entering league play.");
      }
    }
    if (s === "league_competition") {
      const tour = career.activeTournamentId ? tournamentStore.getTournament(career.activeTournamentId, career.userId) : null;
      if (!tour) {
        blockingReasons.push("Launch Season Tournament first.");
      } else {
        const pendingLeague = tour.matches.some((m) => !m.isPlayoffMatch && m.status !== "completed");
        if (pendingLeague) {
          blockingReasons.push("Complete all League Stage fixtures before advancing to Playoffs.");
        }
      }
    }
    if (s === "playoffs") {
      const tour = career.activeTournamentId ? tournamentStore.getTournament(career.activeTournamentId, career.userId) : null;
      if (tour) {
        const pendingPlayoffs = tour.matches.some(
          (m) => m.isPlayoffMatch && m.stageCode !== "FINAL" && m.status !== "completed"
        );
        if (pendingPlayoffs) {
          blockingReasons.push("Complete all Playoff qualifiers/semifinals before the Championship Final.");
        }
      }
    }
    if (s === "championship_final") {
      const tour = career.activeTournamentId ? tournamentStore.getTournament(career.activeTournamentId, career.userId) : null;
      if (!tour || tour.status !== "completed") {
        blockingReasons.push("Simulate or complete the Championship Final before Season Awards.");
      }
    }
    return {
      canAdvance: blockingReasons.length === 0,
      blockingReasons,
      recommendedActionLabel: STAGE_NEXT_LABELS[s]
    };
  }
  toSlotSummary(c) {
    return {
      id: c.id,
      userId: c.userId,
      careerName: c.careerName,
      status: c.status,
      franchiseName: c.franchiseIdentity.name,
      franchiseCity: c.franchiseIdentity.city,
      franchiseEmblem: c.franchiseIdentity.emblem,
      franchiseAccentHex: c.franchiseIdentity.accentHex,
      leagueCode: c.leagueCode,
      leagueName: c.leagueName,
      currentSeasonNumber: c.currentSeasonNumber,
      currentStage: c.currentStage,
      franchiseTier: c.franchiseTier,
      reputationScore: c.reputationScore,
      careerXp: c.careerXp,
      totalChampionships: c.legacy.totalChampionships,
      squadCount: c.squad.filter((m) => m.status === "active").length,
      remainingPurse: c.financialState.currentPurse,
      currency: c.financialState.currency,
      updatedAt: c.updatedAt,
      createdAt: c.createdAt
    };
  }
  toCareerSaveRecord(c, user) {
    const condition = this.evaluateStageAdvanceCondition(c);
    return {
      id: c.id,
      userId: c.userId,
      careerName: c.careerName,
      status: c.status,
      franchiseIdentity: { ...c.franchiseIdentity },
      leagueCode: c.leagueCode,
      leagueName: c.leagueName,
      currentSeasonNumber: c.currentSeasonNumber,
      currentStage: c.currentStage,
      currentStageCondition: condition,
      franchiseTier: c.franchiseTier,
      reputationScore: c.reputationScore,
      careerXp: c.careerXp,
      financialState: {
        ...c.financialState,
        ledger: c.financialState.ledger.slice(0, 60)
      },
      squad: [...c.squad],
      playingXIPlayerIds: [...c.playingXIPlayerIds],
      captainPlayerId: c.captainPlayerId,
      viceCaptainPlayerId: c.viceCaptainPlayerId,
      aiFranchises: c.aiFranchises.map((a) => ({ ...a, decisionLog: a.decisionLog.slice(0, 10) })),
      activeAuctionRoomId: c.activeAuctionRoomId,
      activeTournamentId: c.activeTournamentId,
      pendingRetentionDecisions: [...c.pendingRetentionDecisions],
      seasonSummaries: [...c.seasonSummaries],
      stageEvents: c.stageEvents.slice(0, 30),
      playerStates: c.playerStates,
      retiredPlayers: [...c.retiredPlayers],
      legacy: {
        ...c.legacy,
        trophies: [...c.legacy.trophies],
        reputationHistory: c.legacy.reputationHistory.slice(0, 25)
      },
      objectives: [...c.objectives],
      rewards: [...c.rewards],
      unlockedLeagueCodes: [...c.unlockedLeagueCodes],
      leagueUnlockStatus: this.adminConfig.leagueUnlockRules.map((rule) => ({
        leagueCode: rule.leagueCode,
        leagueName: rule.leagueName,
        unlocked: c.unlockedLeagueCodes.includes(rule.leagueCode) || rule.conditionType === "career_level" && user.careerLevel >= rule.targetValue,
        conditionType: rule.conditionType,
        targetValue: rule.targetValue,
        description: rule.description
      })),
      createdAt: c.createdAt,
      updatedAt: c.updatedAt
    };
  }
  // ---- CRUD Operations ----
  listCareersForUser(userId) {
    return Array.from(this.careers.values()).filter((c) => c.userId === userId).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map((c) => this.toSlotSummary(c));
  }
  getCareer(userId, careerId) {
    const c = this.getOwnedCareerOrThrow(userId, careerId);
    const user = arenaStore.getPlayerById(userId);
    if (!user) throw new Error("CAREER_FORBIDDEN");
    return this.toCareerSaveRecord(c, user);
  }
  createCareer(user, input) {
    const requestedLeague = input.leagueCode || "BBL";
    const unlockRule = this.adminConfig.leagueUnlockRules.find((r) => r.leagueCode === requestedLeague);
    const isStarter = !unlockRule || unlockRule.conditionType === "starter" || ["AUS", "BBL", "IPL", "WPL", "PSL", "SA20", "CPL", "THE_HUNDRED", "MLC"].includes(requestedLeague);
    const hasLevelUnlock = unlockRule?.conditionType === "career_level" && user.careerLevel >= ruleTarget(unlockRule);
    if (!isStarter && !hasLevelUnlock) {
      throw new Error("STARTING_LEAGUE_LOCKED");
    }
    function ruleTarget(rule) {
      return rule.targetValue;
    }
    const leaguePreset = this.getLeaguePreset(requestedLeague);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const id = `car-${crypto13.randomUUID().slice(0, 10)}`;
    const personas = aiPersonalityService.listPersonas(false);
    const aiPool = NEUTRAL_FRANCHISE_POOL.filter(
      (f) => f.name.toLowerCase() !== input.franchiseName.trim().toLowerCase()
    ).slice(0, 5);
    const aiFranchises = aiPool.map((tpl, idx) => {
      const persona = personas[idx % Math.max(1, personas.length)];
      return {
        franchiseKey: `${tpl.code.toLowerCase()}-${idx + 1}`,
        franchiseName: tpl.name,
        city: tpl.city,
        accentHex: tpl.accentHex,
        aiPersonaId: persona?.id ?? `persona-${idx + 1}`,
        aiPersonaName: persona?.name ?? "Balanced Tactician",
        archetype: persona?.archetype ?? "Balanced Builder",
        currentPurse: leaguePreset.defaultPurse,
        squadPlayerIds: [],
        championships: 0,
        allTimeWins: 0,
        allTimeLosses: 0,
        strategyNote: persona?.description ?? "Sustained competitive roster building.",
        decisionLog: []
      };
    });
    const cleanName = input.franchiseName.trim();
    const cleanCity = input.franchiseCity.trim() || "Home Ground";
    const shortCode = (input.shortCode?.trim() || cleanName.slice(0, 3)).toUpperCase().slice(0, 4);
    const career = {
      id,
      userId: user.id,
      careerName: input.careerName.trim() || `${cleanName} Dynasty`,
      status: "active",
      franchiseIdentity: {
        name: cleanName,
        city: cleanCity,
        shortCode,
        emblem: input.emblem || "crown",
        accentHex: input.accentHex || "#D4AF37",
        philosophy: input.philosophy || "Balanced",
        battingApproach: input.battingApproach || "Balanced",
        bowlingApproach: input.bowlingApproach || "Balanced"
      },
      leagueCode: leaguePreset.leagueCode,
      leagueName: leaguePreset.leagueName,
      currentSeasonNumber: 1,
      currentStage: "season_announcement",
      franchiseTier: "Emerging Franchise",
      reputationScore: 100,
      careerXp: 0,
      financialState: {
        startingPurse: leaguePreset.defaultPurse,
        currentPurse: leaguePreset.defaultPurse,
        totalSpentAllTime: 0,
        totalRewardsAllTime: 0,
        seasonAuctionSpend: 0,
        seasonRetentionSpend: 0,
        currency: leaguePreset.currency,
        ledger: [
          {
            id: crypto13.randomUUID(),
            seasonNumber: 1,
            type: "budget_allocation",
            direction: "credit",
            amount: leaguePreset.defaultPurse,
            balanceAfter: leaguePreset.defaultPurse,
            currency: leaguePreset.currency,
            description: `Season 1 Inaugural Board Purse for ${leaguePreset.leagueName}.`,
            createdAt: now
          }
        ]
      },
      squad: [],
      playingXIPlayerIds: [],
      captainPlayerId: null,
      viceCaptainPlayerId: null,
      aiFranchises,
      activeAuctionRoomId: null,
      activeTournamentId: null,
      pendingRetentionDecisions: [],
      seasonSummaries: [],
      stageEvents: [],
      playerStates: {},
      retiredPlayers: [],
      legacy: {
        foundingSeason: 1,
        foundingYear: (/* @__PURE__ */ new Date()).getUTCFullYear(),
        totalSeasonsPlayed: 0,
        totalChampionships: 0,
        tournamentAppearances: 0,
        finalsAppearances: 0,
        allTimeWins: 0,
        allTimeLosses: 0,
        allTimeTiesOrNr: 0,
        historicalPositions: [],
        identityHistory: [
          {
            seasonNumber: 1,
            name: cleanName,
            city: cleanCity,
            emblem: input.emblem || "crown",
            accentHex: input.accentHex || "#D4AF37",
            changedAt: now
          }
        ],
        trophies: [],
        reputationHistory: [
          {
            id: crypto13.randomUUID(),
            seasonNumber: 1,
            delta: 100,
            reputationAfter: 100,
            tierAfter: "Emerging Franchise",
            reason: "Franchise Charter Approved",
            createdAt: now
          }
        ],
        records: emptyRecords(),
        legendaryCaptains: [],
        longestServingPlayers: [],
        mostSuccessfulPlayers: []
      },
      objectives: [],
      rewards: [],
      unlockedLeagueCodes: [leaguePreset.leagueCode === "AUS" ? "AUS" : leaguePreset.leagueCode, "AUS"].filter(
        (v, i, arr) => arr.indexOf(v) === i
      ),
      appliedStageKeys: /* @__PURE__ */ new Set(),
      syncedAuctionIds: /* @__PURE__ */ new Set(),
      syncedTournamentIds: /* @__PURE__ */ new Set(),
      consecutiveWinsCurrent: 0,
      droughtCounterCurrent: 0,
      seasonMatchRevenue: 0,
      seasonPrizeRevenue: 0,
      lastAuctionUnsoldIds: [],
      createdAt: now,
      updatedAt: now
    };
    this.seedSeasonObjectives(career);
    this.pushStageEvent(
      career,
      "Season 1 Charter Announced",
      `${cleanName} (${cleanCity}) enters ${leaguePreset.leagueName}. Build your inaugural franchise legacy.`
    );
    this.careers.set(id, career);
    return this.toCareerSaveRecord(career, user);
  }
  updateCareerMetadata(user, careerId, patch) {
    const career = this.getOwnedCareerOrThrow(user.id, careerId);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    if (typeof patch.careerName === "string" && patch.careerName.trim().length >= 2) {
      career.careerName = patch.careerName.trim().slice(0, 80);
    }
    if (patch.status && (patch.status === "active" || patch.status === "archived")) {
      career.status = patch.status;
    }
    if (patch.franchiseIdentity) {
      const fi = patch.franchiseIdentity;
      const prevName = career.franchiseIdentity.name;
      const prevCity = career.franchiseIdentity.city;
      const prevEmblem = career.franchiseIdentity.emblem;
      const prevAccent = career.franchiseIdentity.accentHex;
      career.franchiseIdentity = {
        ...career.franchiseIdentity,
        name: typeof fi.name === "string" && fi.name.trim().length >= 2 ? fi.name.trim() : career.franchiseIdentity.name,
        city: typeof fi.city === "string" && fi.city.trim().length >= 2 ? fi.city.trim() : career.franchiseIdentity.city,
        shortCode: typeof fi.shortCode === "string" && fi.shortCode.trim() ? fi.shortCode.trim().toUpperCase().slice(0, 4) : career.franchiseIdentity.shortCode,
        emblem: typeof fi.emblem === "string" ? fi.emblem : career.franchiseIdentity.emblem,
        accentHex: typeof fi.accentHex === "string" ? fi.accentHex : career.franchiseIdentity.accentHex,
        philosophy: fi.philosophy ?? career.franchiseIdentity.philosophy,
        battingApproach: fi.battingApproach ?? career.franchiseIdentity.battingApproach,
        bowlingApproach: fi.bowlingApproach ?? career.franchiseIdentity.bowlingApproach
      };
      if (prevName !== career.franchiseIdentity.name || prevCity !== career.franchiseIdentity.city || prevEmblem !== career.franchiseIdentity.emblem || prevAccent !== career.franchiseIdentity.accentHex) {
        career.legacy.identityHistory.push({
          seasonNumber: career.currentSeasonNumber,
          name: career.franchiseIdentity.name,
          city: career.franchiseIdentity.city,
          emblem: career.franchiseIdentity.emblem,
          accentHex: career.franchiseIdentity.accentHex,
          changedAt: now
        });
      }
    }
    career.updatedAt = now;
    return this.toCareerSaveRecord(career, user);
  }
  deleteCareer(userId, careerId) {
    const career = this.getOwnedCareerOrThrow(userId, careerId);
    this.careers.delete(career.id);
    return true;
  }
  // ---- Stage Operations ----
  prepareRetentionsForSeason(career) {
    const rule = this.getRetentionRule(career.leagueCode);
    const activeSquad = career.squad.filter((m) => m.status === "active");
    if (career.currentSeasonNumber === 1 || activeSquad.length === 0) {
      career.pendingRetentionDecisions = [];
      return;
    }
    const sorted = [...activeSquad].sort((a, b) => b.overallRating - a.overallRating);
    career.pendingRetentionDecisions = sorted.map((m, idx) => {
      const feeBase = Math.max(m.purchasePrice, 25e4);
      const retentionCost = Math.round(feeBase * rule.retentionFeePct / 100);
      return {
        playerId: m.playerId,
        playerName: m.playerName,
        role: m.primaryRole,
        ovr: m.overallRating,
        effectiveAge: m.effectiveAge,
        retentionCost,
        retained: idx < Math.min(2, rule.maxRetentions),
        contractExpired: m.contractSeasonsRemaining <= 0
      };
    });
  }
  saveRetentionDecisions(user, careerId, retainedPlayerIds) {
    const career = this.getOwnedCareerOrThrow(user.id, careerId);
    if (career.status === "archived") throw new Error("CAREER_ARCHIVED");
    if (career.currentStage !== "retention_release") {
      throw new Error("INVALID_STAGE_FOR_RETENTION");
    }
    const rule = this.getRetentionRule(career.leagueCode);
    const uniqueRetained = Array.from(new Set(retainedPlayerIds));
    if (uniqueRetained.length > rule.maxRetentions) {
      throw new Error("RETENTION_CAP_EXCEEDED");
    }
    const retainedSet = new Set(uniqueRetained);
    let totalRetentionCost = 0;
    for (const item of career.pendingRetentionDecisions) {
      item.retained = retainedSet.has(item.playerId);
      if (item.retained) {
        totalRetentionCost += item.retentionCost;
      }
    }
    if (totalRetentionCost > career.financialState.currentPurse) {
      throw new Error("INSUFFICIENT_PURSE_FOR_RETENTION");
    }
    const applyKey = `s${career.currentSeasonNumber}:retentions_applied`;
    if (!career.appliedStageKeys.has(applyKey)) {
      career.appliedStageKeys.add(applyKey);
      const nextSquad = [];
      for (const m of career.squad) {
        if (m.status !== "active") continue;
        if (retainedSet.has(m.playerId)) {
          nextSquad.push({
            ...m,
            contractSeasonsRemaining: rule.baseContractSeasons,
            retainedSeasonsCount: m.retainedSeasonsCount + 1
          });
        }
      }
      career.squad = nextSquad;
      career.playingXIPlayerIds = career.playingXIPlayerIds.filter((id) => retainedSet.has(id));
      if (career.captainPlayerId && !retainedSet.has(career.captainPlayerId)) {
        career.captainPlayerId = null;
      }
      if (career.viceCaptainPlayerId && !retainedSet.has(career.viceCaptainPlayerId)) {
        career.viceCaptainPlayerId = null;
      }
      if (totalRetentionCost > 0) {
        career.financialState.seasonRetentionSpend += totalRetentionCost;
        this.pushFinancialEntry(career, {
          type: "retention_fee",
          direction: "debit",
          amount: totalRetentionCost,
          description: `Season ${career.currentSeasonNumber} retention fee for ${uniqueRetained.length} player(s).`
        });
      }
      const retiredIds = new Set(career.retiredPlayers.map((r) => r.playerId));
      for (const ai of career.aiFranchises) {
        const eligibleIds = ai.squadPlayerIds.filter((pid) => !retiredIds.has(pid));
        const rated = eligibleIds.map((pid) => this.getCareerEffectivePlayerProfile(career, pid)).filter((p) => Boolean(p)).sort((a, b) => b.ratings.overallRating - a.ratings.overallRating);
        const aiKeepCount = Math.min(
          Math.max(1, Math.min(rule.maxRetentions, 3)),
          rated.length
        );
        const kept = rated.slice(0, aiKeepCount);
        const released = rated.slice(aiKeepCount);
        const aiCost = kept.reduce(
          (acc, p) => acc + Math.round(Math.max(p.market.basePriceAmount, 25e4) * rule.retentionFeePct / 100),
          0
        );
        ai.currentPurse = Math.max(5e5, ai.currentPurse - aiCost);
        ai.squadPlayerIds = kept.map((p) => p.id);
        ai.decisionLog.unshift({
          seasonNumber: career.currentSeasonNumber,
          action: "RETENTION_CYCLE",
          summary: `Retained ${kept.map((k) => k.displayName).join(", ") || "none"}; released ${released.length} into pool (${ai.aiPersonaName}).`,
          createdAt: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      this.pushStageEvent(
        career,
        "Retentions Locked",
        `Retained ${uniqueRetained.length} core player(s); released players returned to the Season ${career.currentSeasonNumber} auction pool.`
      );
    }
    career.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    return this.toCareerSaveRecord(career, user);
  }
  launchSeasonAuction(user, careerId, opts) {
    const career = this.getOwnedCareerOrThrow(user.id, careerId);
    if (career.status === "archived") throw new Error("CAREER_ARCHIVED");
    if (career.currentStage === "auction_preparation") {
      career.currentStage = "player_auction";
    }
    if (career.currentStage !== "player_auction") {
      throw new Error("INVALID_STAGE_FOR_AUCTION");
    }
    if (career.activeAuctionRoomId) {
      const existing = auctionEngine.getRoomStateForUser(career.activeAuctionRoomId, user.id);
      if (existing) {
        return { career: this.toCareerSaveRecord(career, user), room: existing };
      }
    }
    if (career.currentSeasonNumber > 1 && !career.appliedStageKeys.has(`s${career.currentSeasonNumber}:retentions_applied`)) {
      const defaultRetained = career.pendingRetentionDecisions.filter((r) => r.retained).map((r) => r.playerId);
      career.currentStage = "retention_release";
      this.saveRetentionDecisions(user, careerId, defaultRetained);
      career.currentStage = "player_auction";
    }
    const retiredIds = career.retiredPlayers.map((r) => r.playerId);
    const humanRetainedIds = career.squad.filter((m) => m.status === "active").map((m) => m.playerId);
    const aiRetainedIds = career.aiFranchises.flatMap((a) => a.squadPlayerIds);
    const excludedPlayerIds = Array.from(
      /* @__PURE__ */ new Set([...retiredIds, ...humanRetainedIds, ...aiRetainedIds])
    );
    const ratingCfg = playerStore.getRatingConfig();
    const published = playerStore.queryPublicPlayers({ page: 1, pageSize: 500 }).items;
    const customPlayerProfiles = published.filter((p) => !excludedPlayerIds.includes(p.id)).map((p) => {
      const st = career.playerStates[p.id];
      return st ? applyDeltasToPlayerProfile(p, st, ratingCfg) : p;
    });
    const humanPreOverseasCount = career.squad.filter(
      (m) => m.status === "active" && m.overseasClassification === "Overseas"
    ).length;
    const humanPreRoleCounts = {};
    for (const m of career.squad) {
      if (m.status === "active") {
        humanPreRoleCounts[m.primaryRole] = (humanPreRoleCounts[m.primaryRole] ?? 0) + 1;
      }
    }
    const aiSeats = career.aiFranchises.map((ai) => {
      let overseas = 0;
      const roleCounts = {};
      for (const pid of ai.squadPlayerIds) {
        const p = this.getCareerEffectivePlayerProfile(career, pid);
        if (!p) continue;
        if (p.market.overseasClassification === "Overseas") overseas += 1;
        roleCounts[p.primaryRole] = (roleCounts[p.primaryRole] ?? 0) + 1;
      }
      return {
        franchiseName: ai.franchiseName,
        city: ai.city,
        accentHex: ai.accentHex,
        aiPersonaId: ai.aiPersonaId,
        remainingPurse: ai.currentPurse,
        preAcquiredIds: [...ai.squadPlayerIds],
        preOverseasCount: overseas,
        preRoleCounts: roleCounts
      };
    });
    const leaguePreset = this.getLeaguePreset(career.leagueCode);
    const maxSquad = Math.max(11, career.currentSeasonNumber === 1 ? 12 : 12);
    const room = auctionEngine.createSoloAuction(user, {
      leagueCode: career.leagueCode,
      seasonLabel: `Season ${career.currentSeasonNumber}`,
      franchiseName: career.franchiseIdentity.name,
      franchiseCity: career.franchiseIdentity.city,
      franchiseAccentHex: career.franchiseIdentity.accentHex,
      auctionFormat: opts?.auctionFormat ?? (career.currentSeasonNumber === 1 ? "mega" : "mini"),
      playerPoolRule: "all",
      aiDifficulty: opts?.aiDifficulty ?? "Normal",
      pacingPreset: opts?.pacingPreset ?? "Quick",
      customStartingPurse: career.financialState.currentPurse,
      customMinSquad: Math.min(8, Math.max(3, humanRetainedIds.length + 3)),
      customMaxSquad: maxSquad,
      customMaxOverseas: Math.max(4, leaguePreset.defaultOverseasCap),
      customFranchiseCount: 1 + career.aiFranchises.length,
      autoStart: true,
      careerContext: {
        careerId: career.id,
        seasonNumber: career.currentSeasonNumber,
        excludedPlayerIds,
        customPlayerProfiles,
        humanRemainingPurse: career.financialState.currentPurse,
        humanPreAcquiredIds: humanRetainedIds,
        humanPreOverseasCount,
        humanPreRoleCounts,
        aiSeats
      }
    });
    career.activeAuctionRoomId = room.summary.id;
    career.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    this.pushStageEvent(
      career,
      `Season ${career.currentSeasonNumber} Auction Opened`,
      `${room.lots.length} eligible players entered the ${career.leagueName} auction table (${excludedPlayerIds.length} retained/retired excluded).`
    );
    return { career: this.toCareerSaveRecord(career, user), room };
  }
  resolveSeasonAuction(user, careerId) {
    const career = this.getOwnedCareerOrThrow(user.id, careerId);
    if (!career.activeAuctionRoomId) {
      const launched = this.launchSeasonAuction(user, careerId, { pacingPreset: "Quick" });
      const resolved2 = auctionEngine.fastResolveAuctionRoom(launched.room.summary.id, user.id);
      this.syncAuctionRoomIntoCareer(careerId, resolved2);
      return { career: this.toCareerSaveRecord(career, user), room: resolved2 };
    }
    const resolved = auctionEngine.fastResolveAuctionRoom(career.activeAuctionRoomId, user.id);
    this.syncAuctionRoomIntoCareer(careerId, resolved);
    return { career: this.toCareerSaveRecord(career, user), room: resolved };
  }
  syncAuctionRoomIntoCareer(careerId, room) {
    const career = this.careers.get(careerId);
    if (!career || room.summary.status !== "completed") return;
    if (career.syncedAuctionIds.has(room.summary.id)) return;
    career.syncedAuctionIds.add(room.summary.id);
    const rule = this.getRetentionRule(career.leagueCode);
    const humanSeat = room.franchises.find((f) => f.ownerUserId === career.userId) ?? room.franchises[0];
    if (humanSeat) {
      let seasonAuctionSpend = 0;
      const existingIds = new Set(career.squad.map((m) => m.playerId));
      const ratingCfg = playerStore.getRatingConfig();
      for (const lot of room.lots) {
        if (lot.status !== "sold" || lot.soldToFranchiseId !== humanSeat.id) continue;
        const price = lot.soldPrice ?? lot.basePrice;
        seasonAuctionSpend += price;
        const st = this.ensurePlayerState(career, lot.player);
        if (!st.franchisesRepresented.includes(career.franchiseIdentity.name)) {
          st.franchisesRepresented.push(career.franchiseIdentity.name);
        }
        st.auctionPurchaseHistory.push({
          seasonNumber: career.currentSeasonNumber,
          franchiseName: career.franchiseIdentity.name,
          price,
          currency: room.rules.currency
        });
        const eff = applyDeltasToPlayerProfile(lot.player, st, ratingCfg);
        const rec = career.legacy.records;
        if (!rec.mostExpensiveAcquisition || price > rec.mostExpensiveAcquisition.price) {
          rec.mostExpensiveAcquisition = {
            playerName: lot.player.fullName,
            price,
            currency: room.rules.currency,
            seasonNumber: career.currentSeasonNumber
          };
        }
        const bargainRatio = eff.ratings.overallRating / Math.max(1, price / 1e5);
        const prevBargainRatio = rec.bestBargainAcquisition ? rec.bestBargainAcquisition.ovr / Math.max(1, rec.bestBargainAcquisition.price / 1e5) : 0;
        if (!rec.bestBargainAcquisition || bargainRatio > prevBargainRatio) {
          rec.bestBargainAcquisition = {
            playerName: lot.player.fullName,
            price,
            ovr: eff.ratings.overallRating,
            currency: room.rules.currency,
            seasonNumber: career.currentSeasonNumber
          };
        }
        if (!existingIds.has(lot.playerId)) {
          existingIds.add(lot.playerId);
          career.squad.push({
            playerId: lot.playerId,
            playerName: lot.player.fullName,
            displayName: lot.player.displayName,
            primaryRole: lot.player.primaryRole,
            nationality: lot.player.nationality,
            overseasClassification: lot.player.market.overseasClassification,
            overallRating: eff.ratings.overallRating,
            battingRating: eff.ratings.battingRating,
            bowlingRating: eff.ratings.bowlingRating,
            fieldingRating: eff.ratings.fieldingRating,
            effectiveAge: st.effectiveAge,
            purchasePrice: price,
            currency: room.rules.currency,
            acquiredSeason: career.currentSeasonNumber,
            contractSeasonsRemaining: rule.baseContractSeasons,
            retainedSeasonsCount: 0,
            status: "active",
            isCaptain: false,
            isViceCaptain: false
          });
        }
      }
      if (seasonAuctionSpend > 0) {
        career.financialState.seasonAuctionSpend += seasonAuctionSpend;
        this.pushFinancialEntry(career, {
          type: "auction_purchase",
          direction: "debit",
          amount: seasonAuctionSpend,
          description: `Season ${career.currentSeasonNumber} Auction total signings (${humanSeat.recentPurchases.length} player(s)).`
        });
      }
    }
    const aiSeats = room.franchises.filter((f) => f.controllerType === "ai");
    for (let i = 0; i < aiSeats.length && i < career.aiFranchises.length; i += 1) {
      const seat = aiSeats[i];
      const ai = career.aiFranchises[i];
      ai.currentPurse = seat.remainingPurse;
      const mergedIds = Array.from(/* @__PURE__ */ new Set([...ai.squadPlayerIds, ...seat.acquiredPlayerIds]));
      ai.squadPlayerIds = mergedIds;
      for (const lot of room.lots) {
        if (lot.status === "sold" && lot.soldToFranchiseId === seat.id) {
          const st = this.ensurePlayerState(career, lot.player);
          if (!st.franchisesRepresented.includes(ai.franchiseName)) {
            st.franchisesRepresented.push(ai.franchiseName);
          }
          st.auctionPurchaseHistory.push({
            seasonNumber: career.currentSeasonNumber,
            franchiseName: ai.franchiseName,
            price: lot.soldPrice ?? lot.basePrice,
            currency: room.rules.currency
          });
        }
      }
      ai.decisionLog.unshift({
        seasonNumber: career.currentSeasonNumber,
        action: "AUCTION_SUMMARY",
        summary: `Closed Season ${career.currentSeasonNumber} auction with ${ai.squadPlayerIds.length} squad players and ${seat.remainingPurse.toLocaleString()} remaining purse.`,
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    career.lastAuctionUnsoldIds = room.lots.filter((l) => l.status === "unsold").map((l) => l.playerId);
    this.autoPickCareerXIInternal(career);
    this.evaluateObjectivesAndRewards(career);
    this.pushStageEvent(
      career,
      `Season ${career.currentSeasonNumber} Auction Completed`,
      `Active squad now stands at ${career.squad.filter((m) => m.status === "active").length} contracted player(s).`
    );
    career.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
  }
  autoPickCareerXIInternal(career) {
    const active = career.squad.filter((m) => m.status === "active");
    if (active.length === 0) return;
    const sorted = [...active].sort((a, b) => b.overallRating - a.overallRating);
    const picked = [];
    const seen = /* @__PURE__ */ new Set();
    const pickOne = (pred) => {
      const found = sorted.find((m) => !seen.has(m.playerId) && pred(m));
      if (found) {
        picked.push(found);
        seen.add(found.playerId);
      }
    };
    pickOne((m) => m.primaryRole === "Wicketkeeper Batter");
    for (let i = 0; i < 4; i += 1) {
      pickOne((m) => m.primaryRole === "Fast Bowler" || m.primaryRole === "Spin Bowler" || m.primaryRole === "Bowling All-rounder");
    }
    for (const m of sorted) {
      if (picked.length >= 11) break;
      if (!seen.has(m.playerId)) {
        picked.push(m);
        seen.add(m.playerId);
      }
    }
    career.playingXIPlayerIds = picked.map((p) => p.playerId);
    const capId = career.captainPlayerId && seen.has(career.captainPlayerId) ? career.captainPlayerId : picked[0]?.playerId ?? null;
    const vcId = career.viceCaptainPlayerId && seen.has(career.viceCaptainPlayerId) && career.viceCaptainPlayerId !== capId ? career.viceCaptainPlayerId : picked[1]?.playerId ?? null;
    career.captainPlayerId = capId;
    career.viceCaptainPlayerId = vcId;
    career.squad = career.squad.map((m) => ({
      ...m,
      isCaptain: m.playerId === capId,
      isViceCaptain: m.playerId === vcId
    }));
  }
  saveCareerPlayingXI(user, careerId, input) {
    const career = this.getOwnedCareerOrThrow(user.id, careerId);
    if (career.status === "archived") throw new Error("CAREER_ARCHIVED");
    if (input.autoPick) {
      this.autoPickCareerXIInternal(career);
    } else if (Array.isArray(input.playerIds)) {
      const activeIds = new Set(career.squad.filter((m) => m.status === "active").map((m) => m.playerId));
      const validIds = input.playerIds.filter((id) => activeIds.has(id)).slice(0, 11);
      if (validIds.length === 0 && activeIds.size > 0) {
        throw new Error("EMPTY_LINEUP");
      }
      career.playingXIPlayerIds = validIds;
      const cap = input.captainPlayerId && validIds.includes(input.captainPlayerId) ? input.captainPlayerId : validIds[0] ?? null;
      const vc = input.viceCaptainPlayerId && validIds.includes(input.viceCaptainPlayerId) && input.viceCaptainPlayerId !== cap ? input.viceCaptainPlayerId : validIds[1] ?? null;
      career.captainPlayerId = cap;
      career.viceCaptainPlayerId = vc;
      career.squad = career.squad.map((m) => ({
        ...m,
        isCaptain: m.playerId === cap,
        isViceCaptain: m.playerId === vc
      }));
    }
    career.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    return this.toCareerSaveRecord(career, user);
  }
  launchSeasonTournament(user, careerId, opts) {
    const career = this.getOwnedCareerOrThrow(user.id, careerId);
    if (career.status === "archived") throw new Error("CAREER_ARCHIVED");
    if (career.currentStage === "squad_finalization") {
      if (career.playingXIPlayerIds.length === 0) {
        this.autoPickCareerXIInternal(career);
      }
      career.currentStage = "tournament_fixtures";
    }
    if (career.currentStage !== "tournament_fixtures") {
      throw new Error("INVALID_STAGE_FOR_TOURNAMENT");
    }
    if (career.activeTournamentId) {
      const existing = tournamentStore.getTournament(career.activeTournamentId, user.id);
      if (existing) {
        return { career: this.toCareerSaveRecord(career, user), tournament: existing };
      }
    }
    const humanSquadProfiles = career.squad.filter((m) => m.status === "active").map((m) => this.getCareerEffectivePlayerProfile(career, m.playerId)).filter((p) => Boolean(p));
    const aiTeams = career.aiFranchises.map((ai) => {
      const aiProfiles = ai.squadPlayerIds.map((pid) => this.getCareerEffectivePlayerProfile(career, pid)).filter((p) => Boolean(p));
      return {
        franchiseKey: ai.franchiseKey,
        franchiseName: ai.franchiseName,
        city: ai.city,
        accentHex: ai.accentHex,
        aiPersonaId: ai.aiPersonaId,
        squadPlayers: aiProfiles
      };
    });
    const tournament = tournamentStore.createCareerTournament(user, {
      careerId: career.id,
      seasonNumber: career.currentSeasonNumber,
      name: `${career.leagueName} \xB7 Season ${career.currentSeasonNumber}`,
      leagueCode: career.leagueCode,
      leagueName: career.leagueName,
      cricketFormat: opts?.cricketFormat ?? (career.leagueCode === "ENG" ? "T10" : "T20"),
      tournamentFormat: opts?.tournamentFormat ?? "league_playoffs",
      humanTeam: {
        franchiseName: career.franchiseIdentity.name,
        city: career.franchiseIdentity.city,
        accentHex: career.franchiseIdentity.accentHex,
        battingApproach: career.franchiseIdentity.battingApproach,
        bowlingApproach: career.franchiseIdentity.bowlingApproach,
        squadPlayers: humanSquadProfiles,
        playingXIIds: career.playingXIPlayerIds,
        captainId: career.captainPlayerId
      },
      aiTeams
    });
    career.activeTournamentId = tournament.id;
    career.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    this.pushStageEvent(
      career,
      `Season ${career.currentSeasonNumber} Fixtures Generated`,
      `${tournament.matches.length} league matches scheduled across ${tournament.teams.length} franchises.`
    );
    return { career: this.toCareerSaveRecord(career, user), tournament };
  }
  simulateSeasonTournament(user, careerId, scope) {
    const career = this.getOwnedCareerOrThrow(user.id, careerId);
    if (career.status === "archived") throw new Error("CAREER_ARCHIVED");
    if (!career.activeTournamentId) {
      const launched = this.launchSeasonTournament(user, careerId);
      career.activeTournamentId = launched.tournament.id;
    }
    const tournament = tournamentStore.simulateCareerTournamentStage(
      career.activeTournamentId,
      user,
      scope
    );
    this.syncTournamentProgressIntoCareer(career, tournament);
    career.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    return { career: this.toCareerSaveRecord(career, user), tournament };
  }
  syncTournamentProgressIntoCareer(career, tournament) {
    const humanKey = tournament.humanTeamKey;
    if (humanKey) {
      for (const m of tournament.matches) {
        if (m.status !== "completed") continue;
        const matchKey = `mat_rec:${m.id}`;
        if (career.appliedStageKeys.has(matchKey)) continue;
        career.appliedStageKeys.add(matchKey);
        const isParticipant = m.homeTeamKey === humanKey || m.awayTeamKey === humanKey;
        if (isParticipant) {
          const won = m.winnerTeamKey === humanKey;
          if (won) {
            career.consecutiveWinsCurrent += 1;
            career.seasonMatchRevenue += 6e4;
            if (career.consecutiveWinsCurrent > career.legacy.records.mostConsecutiveWins) {
              career.legacy.records.mostConsecutiveWins = career.consecutiveWinsCurrent;
            }
          } else {
            career.consecutiveWinsCurrent = 0;
            career.seasonMatchRevenue += 2e4;
          }
          const detail = tournamentStore.getMatchCenterState(m.id, null);
          if (detail) {
            for (const inn of detail.innings) {
              if (inn.battingTeamKey !== humanKey) continue;
              const rec = career.legacy.records;
              const totalRuns = inn.totalRuns;
              const prevTeamHigh = rec.highestTeamTotal ? Number(rec.highestTeamTotal.scoreDisplay.split("/")[0]) || 0 : 0;
              if (totalRuns > prevTeamHigh) {
                const opp = inn.bowlingTeamName;
                rec.highestTeamTotal = {
                  scoreDisplay: `${inn.totalRuns}/${inn.wicketsLost}`,
                  opponent: opp,
                  seasonNumber: career.currentSeasonNumber
                };
              }
              for (const b of inn.battingCard) {
                if (!rec.highestIndividualScore || b.runs > rec.highestIndividualScore.score) {
                  rec.highestIndividualScore = {
                    playerName: b.playerName,
                    score: b.runs,
                    opponent: inn.bowlingTeamName,
                    seasonNumber: career.currentSeasonNumber
                  };
                }
              }
            }
            for (const inn of detail.innings) {
              if (inn.bowlingTeamKey !== humanKey) continue;
              const rec = career.legacy.records;
              for (const bw of inn.bowlingCard) {
                const better = !rec.bestBowlingFigures || bw.wickets > rec.bestBowlingFigures.wickets || bw.wickets === rec.bestBowlingFigures.wickets && bw.runsConceded < rec.bestBowlingFigures.runs;
                if (better && bw.wickets > 0) {
                  rec.bestBowlingFigures = {
                    playerName: bw.playerName,
                    wickets: bw.wickets,
                    runs: bw.runsConceded,
                    opponent: inn.battingTeamName,
                    seasonNumber: career.currentSeasonNumber
                  };
                }
              }
            }
          }
        }
      }
    }
    this.evaluateObjectivesAndRewards(career);
    career.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
  }
  // ---- Stage-by-Stage Progression Engine ----
  advanceStage(user, careerId) {
    const career = this.getOwnedCareerOrThrow(user.id, careerId);
    const guard = this.evaluateStageAdvanceCondition(career);
    if (!guard.canAdvance) {
      throw new Error(`STAGE_BLOCKED:${guard.blockingReasons[0]}`);
    }
    const idx = CAREER_STAGE_ORDER.indexOf(career.currentStage);
    if (idx < 0 || idx >= CAREER_STAGE_ORDER.length - 1) {
      return this.startNextSeason(user, careerId);
    }
    const nextStage = CAREER_STAGE_ORDER[idx + 1];
    if (nextStage === "retention_release") {
      this.prepareRetentionsForSeason(career);
    }
    if (nextStage === "auction_preparation" && career.currentSeasonNumber > 1 && !career.appliedStageKeys.has(`s${career.currentSeasonNumber}:retentions_applied`)) {
      const defaults = career.pendingRetentionDecisions.filter((r) => r.retained).map((r) => r.playerId);
      this.saveRetentionDecisions(user, careerId, defaults);
    }
    career.currentStage = nextStage;
    if (nextStage === "season_awards") {
      this.executeSeasonAwardsStage(career);
    } else if (nextStage === "financial_settlement") {
      this.executeFinancialSettlementStage(career, user);
    } else if (nextStage === "season_review") {
      this.executeSeasonReviewStage(career, user);
    } else if (nextStage === "off_season") {
      this.executeOffSeasonProgressionStage(career);
    }
    this.evaluateObjectivesAndRewards(career);
    career.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    return this.toCareerSaveRecord(career, user);
  }
  executeSeasonAwardsStage(career) {
    const key = `s${career.currentSeasonNumber}:awards`;
    if (career.appliedStageKeys.has(key)) return;
    career.appliedStageKeys.add(key);
    const tour = career.activeTournamentId ? tournamentStore.getTournament(career.activeTournamentId, career.userId) : null;
    if (!tour) return;
    const sNum = career.currentSeasonNumber;
    const stats = tour.playerStats;
    const bestBat = [...stats].sort((a, b) => b.runs - a.runs || b.strikeRate - a.strikeRate)[0] ?? null;
    const bestBowl = [...stats].sort((a, b) => b.wickets - a.wickets || a.economy - b.economy)[0] ?? null;
    const bestAr = [...stats].filter((p) => p.runs > 0 && p.wickets > 0).sort((a, b) => b.mvpPoints - a.mvpPoints)[0] ?? [...stats].sort((a, b) => b.mvpPoints - a.mvpPoints)[0] ?? null;
    const breakthroughCandidate = [...stats].filter((st) => {
      const eff = this.getCareerEffectivePlayerProfile(career, st.playerId);
      return eff ? eff.age <= 24 : false;
    }).sort((a, b) => b.mvpPoints - a.mvpPoints)[0] ?? bestAr;
    const myKey = tour.humanTeamKey;
    const myStanding = myKey ? tour.standings.find((s) => s.teamKey === myKey) : null;
    const isHumanChamp = Boolean(myKey && tour.championTeamKey === myKey);
    for (const row of stats) {
      const base = playerStore.getPublicPlayerById(row.playerId);
      if (!base) continue;
      const st = this.ensurePlayerState(career, base);
      st.seasonsPlayed += 1;
      st.careerMatches += row.matches;
      st.careerRuns += row.runs;
      st.careerBallsFaced += row.ballsFaced;
      st.careerWickets += row.wickets;
      st.careerRunsConceded += row.runsConceded;
      const oversParts = String(row.oversDisplay || "0.0").split(".");
      const wholeOvers = Number(oversParts[0] || 0);
      const remBalls = Number(oversParts[1] || 0);
      const legalBalls = wholeOvers * 6 + remBalls;
      const oversDecimal = Number((wholeOvers + remBalls / 6).toFixed(2));
      st.careerLegalBallsBowled += legalBalls;
      if (row.highestScore > st.highestScore) st.highestScore = row.highestScore;
      if (!st.franchisesRepresented.includes(row.teamName)) {
        st.franchisesRepresented.push(row.teamName);
      }
      const rowAwards = [];
      if (bestBat?.playerId === row.playerId) rowAwards.push(`S${sNum} Best Batter`);
      if (bestBowl?.playerId === row.playerId) rowAwards.push(`S${sNum} Best Bowler`);
      if (bestAr?.playerId === row.playerId) rowAwards.push(`S${sNum} MVP`);
      st.awards.push(...rowAwards);
      if (row.teamName === tour.championTeamName) {
        st.championshipsWon += 1;
      }
      const seasonEntry = {
        seasonNumber: sNum,
        franchiseName: row.teamName,
        leagueCode: career.leagueCode,
        matches: row.matches,
        runs: row.runs,
        ballsFaced: row.ballsFaced,
        wickets: row.wickets,
        runsConceded: row.runsConceded,
        oversBowled: oversDecimal,
        highestScore: row.highestScore,
        bestBowling: row.bestBowling,
        mvpPoints: row.mvpPoints,
        awards: rowAwards
      };
      st.seasonHistory.unshift(seasonEntry);
      if (row.teamName === career.franchiseIdentity.name) {
        const rec = career.legacy.records;
        if (!rec.mostRunsInSeason || row.runs > rec.mostRunsInSeason.runs) {
          rec.mostRunsInSeason = {
            playerName: row.playerName,
            runs: row.runs,
            seasonNumber: sNum
          };
        }
        if (!rec.mostWicketsInSeason || row.wickets > rec.mostWicketsInSeason.wickets) {
          rec.mostWicketsInSeason = {
            playerName: row.playerName,
            wickets: row.wickets,
            seasonNumber: sNum
          };
        }
      }
    }
    career.legacy.totalSeasonsPlayed += 1;
    career.legacy.tournamentAppearances += 1;
    career.legacy.allTimeWins += myStanding?.wins ?? 0;
    career.legacy.allTimeLosses += myStanding?.losses ?? 0;
    career.legacy.allTimeTiesOrNr += myStanding?.tiesOrNr ?? 0;
    const finalMatch = tour.matches.find((m) => m.stageCode === "FINAL");
    const reachedFinal = Boolean(
      myKey && finalMatch && (finalMatch.homeTeamKey === myKey || finalMatch.awayTeamKey === myKey)
    );
    if (reachedFinal) career.legacy.finalsAppearances += 1;
    if (isHumanChamp && !career.syncedTournamentIds.has(tour.id)) {
      career.syncedTournamentIds.add(tour.id);
      career.legacy.totalChampionships += 1;
      career.droughtCounterCurrent = 0;
      const capName = career.squad.find((m) => m.playerId === career.captainPlayerId)?.playerName ?? career.franchiseIdentity.name;
      const oppName = finalMatch && myKey ? finalMatch.homeTeamKey === myKey ? finalMatch.awayTeamName : finalMatch.homeTeamName : tour.teams.find((t) => t.teamKey !== myKey)?.franchiseName ?? "Finalist";
      const trophy = {
        id: crypto13.randomUUID(),
        tournamentId: tour.id,
        tournamentName: tour.name,
        seasonNumber: sNum,
        leagueCode: career.leagueCode,
        leagueName: career.leagueName,
        cricketFormat: tour.cricketFormat,
        captainName: capName,
        finalOpponent: oppName,
        resultSummary: finalMatch?.resultSummary ?? `${career.franchiseIdentity.name} lifted the title`,
        awardedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      career.legacy.trophies.unshift(trophy);
      this.grantCareerRewardIdempotent(career, {
        rewardKey: `trophy:${tour.id}`,
        category: "Trophy Decoration",
        title: `${career.leagueName} S${sNum} Champion`,
        description: `Championship silverware won in ${tour.name}.`
      });
    } else if (!isHumanChamp) {
      career.droughtCounterCurrent += 1;
      if (career.droughtCounterCurrent > career.legacy.records.longestChampionshipDrought) {
        career.legacy.records.longestChampionshipDrought = career.droughtCounterCurrent;
      }
    }
    for (const ai of career.aiFranchises) {
      const aiTeam = tour.teams.find((tm) => tm.franchiseName === ai.franchiseName);
      if (!aiTeam) continue;
      const aiSt = tour.standings.find((s) => s.teamKey === aiTeam.teamKey);
      if (aiSt) {
        ai.allTimeWins += aiSt.wins;
        ai.allTimeLosses += aiSt.losses;
      }
      if (tour.championTeamKey === aiTeam.teamKey) {
        ai.championships += 1;
      }
    }
    const resultStr = isHumanChamp ? "Champions" : reachedFinal ? "Runners-Up" : myStanding && myStanding.position <= tour.qualificationSlots ? "Playoffs" : `League Pos #${myStanding?.position ?? tour.teams.length}`;
    career.legacy.historicalPositions.push({
      seasonNumber: sNum,
      leagueCode: career.leagueCode,
      leagueName: career.leagueName,
      position: myStanding?.position ?? tour.teams.length,
      totalTeams: tour.teams.length,
      result: resultStr
    });
    if (!career.legacy.records.mostSuccessfulSeason || (myStanding?.wins ?? 0) > career.legacy.records.mostSuccessfulSeason.wins || isHumanChamp && career.legacy.records.mostSuccessfulSeason.result !== "Champions") {
      career.legacy.records.mostSuccessfulSeason = {
        seasonNumber: sNum,
        wins: myStanding?.wins ?? 0,
        result: resultStr
      };
    }
    const capPlayer = career.squad.find((m) => m.playerId === career.captainPlayerId);
    if (capPlayer) {
      const existingCap = career.legacy.legendaryCaptains.find(
        (c) => c.playerName === capPlayer.playerName
      );
      if (existingCap) {
        existingCap.seasonsAsCaptain += 1;
        if (isHumanChamp) existingCap.titlesWon += 1;
      } else {
        career.legacy.legendaryCaptains.push({
          playerName: capPlayer.playerName,
          seasonsAsCaptain: 1,
          titlesWon: isHumanChamp ? 1 : 0
        });
      }
    }
    const clubPlayers = Object.values(career.playerStates).filter(
      (ps) => ps.franchisesRepresented.includes(career.franchiseIdentity.name)
    );
    career.legacy.longestServingPlayers = [...clubPlayers].sort((a, b) => b.seasonsPlayed - a.seasonsPlayed || b.careerMatches - a.careerMatches).slice(0, 5).map((ps) => ({
      playerId: ps.playerId,
      playerName: ps.playerName,
      seasonsWithClub: ps.seasonsPlayed,
      matches: ps.careerMatches
    }));
    career.legacy.mostSuccessfulPlayers = [...clubPlayers].sort((a, b) => b.careerRuns + b.careerWickets * 24 - (a.careerRuns + a.careerWickets * 24)).slice(0, 5).map((ps) => ({
      playerId: ps.playerId,
      playerName: ps.playerName,
      runs: ps.careerRuns,
      wickets: ps.careerWickets,
      awardsCount: ps.awards.length
    }));
    const awards = {
      championFranchise: tour.championTeamName,
      runnerUpFranchise: finalMatch?.winnerTeamKey === finalMatch?.homeTeamKey ? finalMatch?.awayTeamName ?? null : finalMatch?.homeTeamName ?? null,
      bestBatter: bestBat ? {
        playerId: bestBat.playerId,
        playerName: bestBat.playerName,
        runs: bestBat.runs,
        strikeRate: bestBat.strikeRate,
        teamName: bestBat.teamName
      } : null,
      bestBowler: bestBowl ? {
        playerId: bestBowl.playerId,
        playerName: bestBowl.playerName,
        wickets: bestBowl.wickets,
        economy: bestBowl.economy,
        teamName: bestBowl.teamName
      } : null,
      bestAllRounder: bestAr ? {
        playerId: bestAr.playerId,
        playerName: bestAr.playerName,
        runs: bestAr.runs,
        wickets: bestAr.wickets,
        mvpPoints: bestAr.mvpPoints,
        teamName: bestAr.teamName
      } : null,
      breakthroughPlayer: breakthroughCandidate ? {
        playerId: breakthroughCandidate.playerId,
        playerName: breakthroughCandidate.playerName,
        age: this.getCareerEffectivePlayerProfile(career, breakthroughCandidate.playerId)?.age ?? 21,
        mvpPoints: breakthroughCandidate.mvpPoints,
        summary: `${breakthroughCandidate.runs} runs \xB7 ${breakthroughCandidate.wickets} wkts (${breakthroughCandidate.mvpPoints} MVP pts)`
      } : null
    };
    const existingIdx = career.seasonSummaries.findIndex((s) => s.seasonNumber === sNum);
    const draftSummary = {
      seasonNumber: sNum,
      leagueCode: career.leagueCode,
      leagueName: career.leagueName,
      tournamentId: tour.id,
      tournamentName: tour.name,
      leaguePosition: myStanding?.position ?? null,
      totalTeams: tour.teams.length,
      matchesPlayed: myStanding?.matchesPlayed ?? 0,
      wins: myStanding?.wins ?? 0,
      losses: myStanding?.losses ?? 0,
      tiesOrNr: myStanding?.tiesOrNr ?? 0,
      netRunRate: myStanding?.netRunRate ?? 0,
      tournamentResult: resultStr,
      isChampion: isHumanChamp,
      qualifiedPlayoffs: Boolean(myStanding && myStanding.position <= tour.qualificationSlots),
      awards,
      developmentHighlights: [],
      retirementsThisSeason: [],
      financialSummary: {
        auctionSpend: career.financialState.seasonAuctionSpend,
        retentionSpend: career.financialState.seasonRetentionSpend,
        prizeRevenue: 0,
        matchRevenue: career.seasonMatchRevenue,
        endingPurse: career.financialState.currentPurse,
        currency: career.financialState.currency
      },
      reputationDelta: 0,
      reputationAfter: career.reputationScore,
      tierAfter: career.franchiseTier,
      seasonAchievementsUnlocked: [],
      newlyUnlockedLeagues: [],
      completedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    if (existingIdx >= 0) career.seasonSummaries[existingIdx] = draftSummary;
    else career.seasonSummaries.push(draftSummary);
    this.pushStageEvent(
      career,
      `Season ${sNum} Awards Presented`,
      `${tour.championTeamName ?? "League Leader"} crowned champions; ${bestBat?.playerName ?? "top performers"} honored.`
    );
  }
  executeFinancialSettlementStage(career, user) {
    const key = `s${career.currentSeasonNumber}:settlement`;
    if (career.appliedStageKeys.has(key)) return;
    career.appliedStageKeys.add(key);
    const sNum = career.currentSeasonNumber;
    const summary = career.seasonSummaries.find((s) => s.seasonNumber === sNum);
    if (!summary) return;
    const leaguePreset = this.getLeaguePreset(career.leagueCode);
    const prizeMoney = summary.isChampion ? Math.round(leaguePreset.defaultPurse * 0.22) : summary.qualifiedPlayoffs ? Math.round(leaguePreset.defaultPurse * 0.11) : Math.round(leaguePreset.defaultPurse * 0.05);
    career.seasonPrizeRevenue = prizeMoney;
    if (career.seasonMatchRevenue > 0) {
      this.pushFinancialEntry(career, {
        type: "match_revenue",
        direction: "credit",
        amount: career.seasonMatchRevenue,
        description: `Season ${sNum} gate & broadcast match-day distributions.`
      });
    }
    this.pushFinancialEntry(career, {
      type: "prize_money",
      direction: "credit",
      amount: prizeMoney,
      description: `Season ${sNum} ${summary.tournamentResult} prize purse settlement.`
    });
    const winsXp = summary.wins * this.adminConfig.seasonMatchXpWin;
    const lossXp = summary.losses * this.adminConfig.seasonMatchXpLoss;
    const totalXp = winsXp + lossXp + (summary.isChampion ? 250 : 0);
    let repDelta = summary.wins * 24;
    if (summary.isChampion) {
      repDelta += this.adminConfig.championshipReputationBonus;
    } else if (summary.qualifiedPlayoffs) {
      repDelta += this.adminConfig.playoffReputationBonus;
    } else if (summary.leaguePosition === summary.totalTeams) {
      repDelta += this.adminConfig.woodenSpoonReputationPenalty;
    }
    career.careerXp += totalXp;
    career.reputationScore = Math.max(0, career.reputationScore + repDelta);
    career.franchiseTier = evaluateFranchiseTier(
      career.reputationScore,
      career.legacy.totalSeasonsPlayed,
      career.legacy.totalChampionships,
      this.adminConfig.franchiseTiers
    );
    arenaStore.grantPlayerChallengeReward(user.id, totalXp, Math.max(0, repDelta));
    career.legacy.reputationHistory.unshift({
      id: crypto13.randomUUID(),
      seasonNumber: sNum,
      delta: repDelta,
      reputationAfter: career.reputationScore,
      tierAfter: career.franchiseTier,
      reason: `Season ${sNum} Finish: ${summary.tournamentResult} (${summary.wins}W-${summary.losses}L)`,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    });
    const newlyUnlocked = this.evaluateLeagueUnlocks(career, user);
    summary.financialSummary = {
      auctionSpend: career.financialState.seasonAuctionSpend,
      retentionSpend: career.financialState.seasonRetentionSpend,
      prizeRevenue: prizeMoney,
      matchRevenue: career.seasonMatchRevenue,
      endingPurse: career.financialState.currentPurse,
      currency: career.financialState.currency
    };
    summary.reputationDelta = repDelta;
    summary.reputationAfter = career.reputationScore;
    summary.tierAfter = career.franchiseTier;
    summary.newlyUnlockedLeagues = newlyUnlocked;
    this.pushStageEvent(
      career,
      `Season ${sNum} Financial Settlement`,
      `Credited ${prizeMoney.toLocaleString()} prize & ${career.seasonMatchRevenue.toLocaleString()} match revenue. Reputation ${repDelta >= 0 ? "+" : ""}${repDelta} (${career.franchiseTier}).`
    );
  }
  executeSeasonReviewStage(career, user) {
    const key = `s${career.currentSeasonNumber}:review`;
    if (career.appliedStageKeys.has(key)) return;
    career.appliedStageKeys.add(key);
    const sNum = career.currentSeasonNumber;
    const summary = career.seasonSummaries.find((s) => s.seasonNumber === sNum);
    if (!summary) return;
    this.evaluateObjectivesAndRewards(career);
    summary.seasonAchievementsUnlocked = career.objectives.filter((o) => o.seasonNumber === sNum && o.completed).map((o) => o.title);
    summary.completedAt = (/* @__PURE__ */ new Date()).toISOString();
    gameHubStore.pushNotification({
      userId: user.id,
      category: summary.isChampion ? "challenge_completed" : "system",
      title: `Season ${sNum} Review Ready`,
      message: `${career.franchiseIdentity.name} finished ${summary.tournamentResult}. View your Season Review & Off-Season progression.`,
      actionRoute: "/career",
      actionLabel: "Open Career Hub"
    });
  }
  executeOffSeasonProgressionStage(career) {
    const key = `s${career.currentSeasonNumber}:off_season`;
    if (career.appliedStageKeys.has(key)) return;
    career.appliedStageKeys.add(key);
    const sNum = career.currentSeasonNumber;
    const summary = career.seasonSummaries.find((s) => s.seasonNumber === sNum);
    const ratingCfg = playerStore.getRatingConfig();
    const allPublished = playerStore.queryPublicPlayers({ page: 1, pageSize: 500 }).items;
    const devHighlights = [];
    const seasonRetirements = [];
    const retiredSet = /* @__PURE__ */ new Set();
    for (const p of allPublished) {
      const st = this.ensurePlayerState(career, p);
      if (st.isRetired) {
        retiredSet.add(p.id);
        continue;
      }
      const seasonEntry = st.seasonHistory.find((sh) => sh.seasonNumber === sNum) ?? null;
      const { nextState, devLog } = evaluatePlayerSeasonProgression({
        player: p,
        state: st,
        seasonEntry,
        philosophy: career.franchiseIdentity.philosophy,
        config: this.adminConfig,
        ratingConfig: ratingCfg,
        seasonNumber: sNum,
        careerId: career.id
      });
      const retResult = evaluatePlayerRetirement({
        player: p,
        state: nextState,
        config: this.adminConfig,
        seasonNumber: sNum,
        careerId: career.id
      });
      career.playerStates[p.id] = retResult.nextState;
      if (retResult.retired && retResult.retirementRecord) {
        retiredSet.add(p.id);
        seasonRetirements.push(retResult.retirementRecord);
        career.retiredPlayers.unshift(retResult.retirementRecord);
      }
      const onHumanOrAi = career.squad.some((m) => m.playerId === p.id) || career.aiFranchises.some((ai) => ai.squadPlayerIds.includes(p.id));
      if (onHumanOrAi && (devLog.overallAfter !== devLog.overallBefore || devLog.deltas.length > 0)) {
        devHighlights.push(devLog);
      }
    }
    career.squad = career.squad.map(
      (m) => retiredSet.has(m.playerId) ? { ...m, status: "retired", isCaptain: false, isViceCaptain: false } : m
    );
    career.playingXIPlayerIds = career.playingXIPlayerIds.filter((id) => !retiredSet.has(id));
    if (career.captainPlayerId && retiredSet.has(career.captainPlayerId)) {
      career.captainPlayerId = null;
    }
    if (career.viceCaptainPlayerId && retiredSet.has(career.viceCaptainPlayerId)) {
      career.viceCaptainPlayerId = null;
    }
    for (const ai of career.aiFranchises) {
      ai.squadPlayerIds = ai.squadPlayerIds.filter((pid) => !retiredSet.has(pid));
    }
    this.refreshCareerSquadRatings(career);
    if (summary) {
      summary.developmentHighlights = devHighlights.sort((a, b) => Math.abs(b.overallAfter - b.overallBefore) - Math.abs(a.overallAfter - a.overallBefore)).slice(0, 10);
      summary.retirementsThisSeason = seasonRetirements;
    }
    this.pushStageEvent(
      career,
      `Season ${sNum} Off-Season Completed`,
      `Evaluated player development curves (${devHighlights.length} notable shifts) and processed ${seasonRetirements.length} career retirement(s).`
    );
  }
  startNextSeason(user, careerId, nextLeagueCode) {
    const career = this.getOwnedCareerOrThrow(user.id, careerId);
    if (career.status === "archived") throw new Error("CAREER_ARCHIVED");
    if (career.currentStage !== "next_season_prep") {
      throw new Error("NOT_READY_FOR_NEXT_SEASON");
    }
    let chosenLeagueCode = career.leagueCode;
    if (nextLeagueCode && nextLeagueCode !== career.leagueCode) {
      this.evaluateLeagueUnlocks(career, user);
      const isUnlocked = career.unlockedLeagueCodes.includes(nextLeagueCode) || Boolean(
        this.adminConfig.leagueUnlockRules.find(
          (r) => r.leagueCode === nextLeagueCode && r.conditionType === "career_level" && user.careerLevel >= r.targetValue
        )
      );
      if (!isUnlocked) {
        throw new Error("TARGET_LEAGUE_LOCKED");
      }
      chosenLeagueCode = nextLeagueCode;
    }
    const leaguePreset = this.getLeaguePreset(chosenLeagueCode);
    const retentionRule = this.getRetentionRule(chosenLeagueCode);
    const nextSeasonNum = career.currentSeasonNumber + 1;
    const rolloverCap = Math.round(leaguePreset.defaultPurse * retentionRule.purseRolloverPct / 100);
    const rolloverAmt = Math.min(rolloverCap, career.financialState.currentPurse);
    const nextSeasonPurse = leaguePreset.defaultPurse + rolloverAmt;
    career.leagueCode = leaguePreset.leagueCode;
    career.leagueName = leaguePreset.leagueName;
    career.currentSeasonNumber = nextSeasonNum;
    career.currentStage = "season_announcement";
    career.activeAuctionRoomId = null;
    career.activeTournamentId = null;
    career.seasonMatchRevenue = 0;
    career.seasonPrizeRevenue = 0;
    career.financialState.seasonAuctionSpend = 0;
    career.financialState.seasonRetentionSpend = 0;
    career.financialState.startingPurse = nextSeasonPurse;
    career.financialState.currentPurse = nextSeasonPurse;
    career.financialState.currency = leaguePreset.currency;
    career.financialState.ledger.unshift({
      id: crypto13.randomUUID(),
      seasonNumber: nextSeasonNum,
      type: "budget_allocation",
      direction: "credit",
      amount: nextSeasonPurse,
      balanceAfter: nextSeasonPurse,
      currency: leaguePreset.currency,
      description: `Season ${nextSeasonNum} purse reset (${leaguePreset.defaultPurse.toLocaleString()} base + ${rolloverAmt.toLocaleString()} rollover).`,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    });
    career.squad = career.squad.filter((m) => m.status === "active").map((m) => ({
      ...m,
      contractSeasonsRemaining: Math.max(0, m.contractSeasonsRemaining - 1)
    }));
    for (const ai of career.aiFranchises) {
      ai.currentPurse = nextSeasonPurse;
    }
    this.prepareRetentionsForSeason(career);
    this.seedSeasonObjectives(career);
    this.pushStageEvent(
      career,
      `Season ${nextSeasonNum} Announced`,
      `${career.franchiseIdentity.name} kicks off Season ${nextSeasonNum} in ${leaguePreset.leagueName} with ${nextSeasonPurse.toLocaleString()} purse.`
    );
    career.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    return this.toCareerSaveRecord(career, user);
  }
};
var careerStore = new CareerStoreManager();
registerCareerSummaryProvider((user) => {
  const slots = careerStore.listCareersForUser(user.id);
  const active = slots.find((s) => s.status === "active") ?? slots[0] ?? null;
  const trophiesCount = slots.reduce((sum, s) => sum + (s.totalChampionships || 0), 0);
  return {
    activeCareerSave: active,
    careerSavesCount: slots.length,
    trophiesCount
  };
});

// server/phase09Store.ts
import crypto14 from "node:crypto";
function clamp2(v, min, max) {
  return Math.max(min, Math.min(max, v));
}
var FACILITY_META = {
  training: {
    name: "High-Performance Training Center",
    department: "Skill & Conditioning",
    description: "Increases training attribute gain probability and reduces drill fatigue accumulation."
  },
  scouting: {
    name: "Global Scouting Network",
    department: "Talent Intelligence",
    description: "Unlocks higher scouting accuracy tiers, deeper hidden attributes, and larger shortlists."
  },
  medical: {
    name: "Sports Medicine & Rehab Clinic",
    department: "Player Welfare",
    description: "Reduces match and training injury risk while accelerating recovery and rehab speed."
  },
  youth_academy: {
    name: "Franchise Youth Academy",
    department: "Emerging Prospects",
    description: "Raises academy prospect quality and provides bonus emerging-talent scouting coverage."
  },
  analytics: {
    name: "Performance Analytics Lab",
    department: "Valuation & Strategy",
    description: "Sharpens auction valuation ranges and unlocks multi-season statistical insights."
  }
};
var ALL_ATTR_KEYS = [
  "battingSkill",
  "powerHitting",
  "battingConsistency",
  "timing",
  "againstPace",
  "againstSpin",
  "finishingAbility",
  "runningBetweenWickets",
  "bowlingSkill",
  "paceOrSpinQuality",
  "bowlingAccuracy",
  "swing",
  "seam",
  "variations",
  "yorkerAbility",
  "deathBowling",
  "powerplayBowling",
  "economyControl",
  "wicketTakingAbility",
  "fieldingSkill",
  "catching",
  "groundFielding",
  "throwingAccuracy",
  "wicketkeepingSkill",
  "fitness",
  "stamina",
  "leadership",
  "experience",
  "pressureHandling"
];
var BASIC_PUBLIC_ATTRS = [
  "battingSkill",
  "bowlingSkill",
  "fieldingSkill",
  "experience",
  "fitness"
];
var DETAILED_EXTRA_ATTRS = [
  "powerHitting",
  "battingConsistency",
  "timing",
  "againstPace",
  "againstSpin",
  "bowlingAccuracy",
  "economyControl",
  "wicketTakingAbility",
  "catching",
  "leadership"
];
var TRAINING_PROGRAMS = {
  batting_technique: {
    label: "Batting Technique & Timing",
    attrs: [
      { key: "battingSkill", label: "Batting Skill" },
      { key: "timing", label: "Shot Timing" },
      { key: "againstPace", label: "Against Pace" },
      { key: "againstSpin", label: "Against Spin" }
    ]
  },
  power_hitting: {
    label: "Power Hitting & Death Finishing",
    attrs: [
      { key: "powerHitting", label: "Power Hitting" },
      { key: "finishingAbility", label: "Finishing Ability" }
    ]
  },
  batting_consistency: {
    label: "Temperament & Consistency",
    attrs: [
      { key: "battingConsistency", label: "Consistency" },
      { key: "pressureHandling", label: "Pressure Handling" },
      { key: "runningBetweenWickets", label: "Running Between Wickets" }
    ]
  },
  pace_bowling: {
    label: "Pace, Seam & Swing Mechanics",
    attrs: [
      { key: "paceOrSpinQuality", label: "Pace / Spin Quality" },
      { key: "swing", label: "Swing" },
      { key: "seam", label: "Seam Movement" },
      { key: "yorkerAbility", label: "Yorker Execution" }
    ]
  },
  spin_bowling: {
    label: "Spin Craft & Variations",
    attrs: [
      { key: "paceOrSpinQuality", label: "Spin Quality" },
      { key: "variations", label: "Variations" },
      { key: "wicketTakingAbility", label: "Wicket Taking" }
    ]
  },
  bowling_accuracy: {
    label: "Death Control & Bowling Accuracy",
    attrs: [
      { key: "bowlingAccuracy", label: "Bowling Accuracy" },
      { key: "economyControl", label: "Economy Control" },
      { key: "deathBowling", label: "Death Bowling" },
      { key: "powerplayBowling", label: "Powerplay Bowling" }
    ]
  },
  fielding_agility: {
    label: "Fielding, Catching & Keeper Reflexes",
    attrs: [
      { key: "fieldingSkill", label: "Fielding Skill" },
      { key: "catching", label: "Catching" },
      { key: "throwingAccuracy", label: "Throwing Accuracy" },
      { key: "groundFielding", label: "Ground Fielding" }
    ]
  },
  fitness_conditioning: {
    label: "Recovery & Match Conditioning",
    attrs: [
      { key: "fitness", label: "Match Fitness" },
      { key: "stamina", label: "Stamina" }
    ]
  },
  all_round_skills: {
    label: "All-Round Tactical Integration",
    attrs: [
      { key: "battingSkill", label: "Batting Skill" },
      { key: "bowlingSkill", label: "Bowling Skill" },
      { key: "pressureHandling", label: "Match Temperament" }
    ]
  }
};
var INJURY_CATALOG = [
  { name: "Hamstring Tightness", severity: "Minor", matches: 1 },
  { name: "Side Strain", severity: "Moderate", matches: 2 },
  { name: "Shoulder Impingement", severity: "Moderate", matches: 2 },
  { name: "Ankle Sprain", severity: "Minor", matches: 1 },
  { name: "Stress Back Reaction", severity: "Severe", matches: 3 }
];
var Phase09Store = class {
  constructor() {
    this.facilitiesByUser = /* @__PURE__ */ new Map();
    this.scoutingByUser = /* @__PURE__ */ new Map();
    this.scoutingPointsByUser = /* @__PURE__ */ new Map();
    this.trainingLogsByUser = /* @__PURE__ */ new Map();
    this.trainingSessionsCountByUser = /* @__PURE__ */ new Map();
    this.medicalByUser = /* @__PURE__ */ new Map();
    this.contractsByUser = /* @__PURE__ */ new Map();
    this.settingsByUser = /* @__PURE__ */ new Map();
    this.pauseStatesByUser = /* @__PURE__ */ new Map();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const defaultContractRules = GLOBAL_LEAGUES_PREVIEW.map((lg) => ({
      leagueCode: lg.code,
      leagueName: lg.name,
      defaultContractSeasons: lg.code === "IND" ? 3 : 2,
      maxContractSeasons: 4,
      salaryPctOfPurchase: 22,
      renewalMarkupPct: 12,
      earlyReleasePenaltyPct: 15,
      allowMidSeasonRenewal: true
    }));
    const defaultTemplates = [
      {
        key: "medical_injury",
        label: "Player Injury Alert",
        category: "system",
        titleTemplate: "Medical Alert: {playerName} ({injuryName})",
        messageTemplate: "{playerName} sustained a {severity} {injuryName} and is projected out for {matches} match(es).",
        enabled: true
      },
      {
        key: "medical_cleared",
        label: "Medical Clearance",
        category: "system",
        titleTemplate: "Fit for Selection: {playerName}",
        messageTemplate: "{playerName} has completed rehabilitation and is cleared for Playing XI selection.",
        enabled: true
      },
      {
        key: "contract_expiring",
        label: "Contract Expiry Notice",
        category: "system",
        titleTemplate: "Contract Expiring: {playerName}",
        messageTemplate: "{playerName} enters the final season of their franchise agreement. Review renewal options.",
        enabled: true
      },
      {
        key: "facility_upgraded",
        label: "Facility Upgrade Complete",
        category: "system",
        titleTemplate: "{facilityName} Upgraded to Lv.{level}",
        messageTemplate: "Your franchise {facilityName} has reached Level {level} ({effect}).",
        enabled: true
      }
    ];
    this.adminConfig = {
      scouting: {
        enabled: true,
        basePointsPerCycle: 14,
        baseReportCost: 35e3,
        deepReportPointsCost: 3,
        accuracyByFacilityLevel: [55, 68, 80, 92, 100]
      },
      training: {
        enabled: true,
        baseDrillCost: 45e3,
        intenseCostMultiplier: 1.75,
        baseSuccessChancePct: 62,
        maxSessionsPerCycle: 8,
        fatigueGainPerStandardDrill: 11
      },
      injuries: {
        enabled: true,
        baseMatchInjuryRiskPct: 5,
        intenseTrainingInjuryRiskPct: 14,
        fatigueThresholdForRisk: 68,
        rehabCostPerMatch: 65e3,
        restFatigueRecovery: 20
      },
      facilities: {
        enabled: true,
        maxLevel: 5,
        baseUpgradeCost: 32e4,
        costMultiplierPerLevel: 1.55
      },
      contracts: {
        enabled: true,
        rulesByLeague: defaultContractRules
      },
      defaultSettings: {
        musicVolume: 35,
        sfxVolume: 75,
        soundMuted: false,
        commentaryEnabled: true,
        animationLevel: "full",
        reducedMotion: false,
        interfaceScale: "standard",
        highContrastHud: false,
        language: "en",
        notifyAuctionAlerts: true,
        notifyMatchResults: true,
        notifyMedicalReports: true,
        notifyContractExpiry: true
      },
      notificationTemplates: defaultTemplates,
      updatedByEmail: null,
      updatedAt: now
    };
    registerXiPlayerEligibilityProvider((userId, playerId) => {
      const med = this.getOrCreateMedicalMap(userId).get(playerId);
      if (!med) return { eligible: true };
      if (!med.eligibleForXI) {
        return {
          eligible: false,
          reason: `${med.injuryName || med.injuryStatus} (${med.recoveryMatchesRemaining} match recovery left)`
        };
      }
      return { eligible: true };
    });
    tournamentStore.onMatchCompleted(({ match }) => {
      for (const team of [match.homeTeamKey, match.awayTeamKey]) {
        const t = tournamentStore.getTournament(match.tournamentId);
        const teamEntry = t?.teams.find((tm) => tm.teamKey === team);
        if (!teamEntry || teamEntry.controllerType !== "human" || !teamEntry.ownerUserId) continue;
        this.processMatchMedicalTick(teamEntry.ownerUserId, teamEntry.playingXI.map((p) => p.playerId));
      }
    });
  }
  // --------------------------------------------------------------------------
  // FACILITIES
  // --------------------------------------------------------------------------
  buildFacilityState(key, level, totalInvested, lastUpgradedAt, currency) {
    const meta = FACILITY_META[key];
    const maxLevel = this.adminConfig.facilities.maxLevel;
    const upgradeCost = level >= maxLevel ? 0 : Math.round(
      this.adminConfig.facilities.baseUpgradeCost * Math.pow(this.adminConfig.facilities.costMultiplierPerLevel, level - 1)
    );
    const effectSummaryFor = (lv) => {
      if (key === "training") {
        return `+${(lv - 1) * 7}% skill gain chance \xB7 -${(lv - 1) * 10}% drill fatigue`;
      }
      if (key === "scouting") {
        const acc = this.adminConfig.scouting.accuracyByFacilityLevel[clamp2(lv - 1, 0, 4)] ?? 100;
        return `Up to ${acc}% scouting accuracy \xB7 ${10 + lv * 5} shortlist slots`;
      }
      if (key === "medical") {
        return `-${(lv - 1) * 12}% injury probability \xB7 +${(lv - 1) * 15}% recovery speed`;
      }
      if (key === "youth_academy") {
        return `${68 + lv * 4}+ prospect potential floor \xB7 ${lv} academy tips/cycle`;
      }
      return `Tier ${lv} valuation & match consistency telemetry`;
    };
    const bonusMetrics = {};
    if (key === "training") {
      bonusMetrics.trainingGainBonusPct = (level - 1) * 7;
      bonusMetrics.fatigueReductionPct = (level - 1) * 10;
    } else if (key === "scouting") {
      bonusMetrics.scoutingAccuracyPct = this.adminConfig.scouting.accuracyByFacilityLevel[clamp2(level - 1, 0, 4)] ?? 100;
      bonusMetrics.maxActiveShortlist = 10 + level * 5;
    } else if (key === "medical") {
      bonusMetrics.injuryRiskReductionPct = (level - 1) * 12;
      bonusMetrics.rehabSpeedMultiplier = Number((1 + (level - 1) * 0.25).toFixed(2));
    } else if (key === "youth_academy") {
      bonusMetrics.academyMinPotential = 68 + level * 4;
    } else if (key === "analytics") {
      bonusMetrics.analyticsDepthTier = level;
    }
    return {
      key,
      name: meta.name,
      department: meta.department,
      level,
      maxLevel,
      upgradeCost,
      currency,
      totalInvested,
      effectSummary: effectSummaryFor(level),
      nextLevelEffectSummary: level < maxLevel ? effectSummaryFor(level + 1) : null,
      bonusMetrics,
      lastUpgradedAt
    };
  }
  listFacilities(userId) {
    const purse = franchiseHqStore.getPurseSnapshot(userId);
    let map = this.facilitiesByUser.get(userId);
    if (!map) {
      map = /* @__PURE__ */ new Map();
      const keys = ["training", "scouting", "medical", "youth_academy", "analytics"];
      for (const k of keys) {
        map.set(k, this.buildFacilityState(k, 1, 0, null, purse.currency));
      }
      this.facilitiesByUser.set(userId, map);
    }
    return Array.from(map.values()).map(
      (f) => this.buildFacilityState(f.key, f.level, f.totalInvested, f.lastUpgradedAt, purse.currency)
    );
  }
  getFacilityLevel(userId, key) {
    const list = this.listFacilities(userId);
    return list.find((f) => f.key === key)?.level ?? 1;
  }
  upgradeFacility(user, key) {
    if (!this.adminConfig.facilities.enabled) {
      throw new Error("FACILITIES_DISABLED");
    }
    this.listFacilities(user.id);
    const map = this.facilitiesByUser.get(user.id);
    const current = map.get(key);
    if (!current) throw new Error("FACILITY_NOT_FOUND");
    if (current.level >= this.adminConfig.facilities.maxLevel) {
      throw new Error("FACILITY_MAX_LEVEL");
    }
    const purse = franchiseHqStore.getPurseSnapshot(user.id);
    const rebuilt = this.buildFacilityState(
      key,
      current.level,
      current.totalInvested,
      current.lastUpgradedAt,
      purse.currency
    );
    const cost = rebuilt.upgradeCost;
    const ledger = franchiseHqStore.debitPurseForOperation(
      user.id,
      cost,
      `Upgraded ${rebuilt.name} to Level ${current.level + 1}`
    );
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const nextState = this.buildFacilityState(
      key,
      current.level + 1,
      current.totalInvested + cost,
      now,
      ledger.currency
    );
    map.set(key, nextState);
    const settings = this.getGameSettings(user.id);
    if (settings.notifyMatchResults) {
      gameHubStore.pushNotification({
        userId: user.id,
        category: "system",
        title: `${nextState.name} Upgraded to Lv.${nextState.level}`,
        message: `Facility expanded: ${nextState.effectSummary}.`,
        actionRoute: "/franchise/facilities",
        actionLabel: "Inspect Facilities"
      });
    }
    return {
      facility: nextState,
      facilities: this.listFacilities(user.id),
      remainingPurse: ledger.remainingPurse
    };
  }
  // --------------------------------------------------------------------------
  // ADVANCED PLAYER SCOUTING (ACCURACY-GATED ATTRIBUTE EXPOSURE)
  // --------------------------------------------------------------------------
  getOrCreateScoutingPoints(userId) {
    const lv = this.getFacilityLevel(userId, "scouting");
    const maxPts = this.adminConfig.scouting.basePointsPerCycle + (lv - 1) * 4;
    if (!this.scoutingPointsByUser.has(userId)) {
      this.scoutingPointsByUser.set(userId, maxPts);
    }
    return this.scoutingPointsByUser.get(userId);
  }
  getOrCreateScoutingMap(userId) {
    let map = this.scoutingByUser.get(userId);
    if (!map) {
      map = /* @__PURE__ */ new Map();
      this.scoutingByUser.set(userId, map);
    }
    return map;
  }
  buildScoutedView(userId, p, row, analyticsLv) {
    const tier = row?.scoutingTier ?? 0;
    const accuracyPct = row?.accuracyPct ?? 0;
    const accuracyLabel = tier === 0 ? "Unscouted" : accuracyPct >= 90 ? "Full Dossier" : accuracyPct >= 70 ? "Detailed" : "Basic";
    const revealedAttributes = {};
    let keysToReveal = [];
    if (tier >= 1 && tier <= 2) {
      keysToReveal = BASIC_PUBLIC_ATTRS;
    } else if (tier >= 3 && tier <= 4) {
      keysToReveal = [...BASIC_PUBLIC_ATTRS, ...DETAILED_EXTRA_ATTRS];
    } else if (tier >= 5) {
      keysToReveal = ALL_ATTR_KEYS;
    }
    for (const k of keysToReveal) {
      revealedAttributes[k] = p.attributes[k];
    }
    const revealedPotential = tier >= 3 ? p.form.potential : null;
    const baseOvr = p.ratings.overallRating;
    const margin = tier >= 5 ? 0 : tier >= 3 ? 2 : tier >= 1 ? 4 : 7;
    const revealedTrueOvrRange = margin === 0 ? `${baseOvr} (Exact)` : `${Math.max(40, baseOvr - margin)}\u2013${Math.min(99, baseOvr + margin)}`;
    const demandScore = p.ratings.overallRating * 0.65 + (p.market.playerTier === "Elite" ? 22 : p.market.playerTier === "Rare" ? 12 : 4) + (p.age <= 24 ? 6 : 0);
    const expectedDemandLabel = demandScore >= 76 ? "Marquee Bidding War" : demandScore >= 64 ? "High" : demandScore >= 52 ? "Moderate" : "Low";
    const mult = expectedDemandLabel === "Marquee Bidding War" ? 3.1 : expectedDemandLabel === "High" ? 2.2 : expectedDemandLabel === "Moderate" ? 1.5 : 1.15;
    const bandWidth = clamp2(0.28 - (tier * 0.035 + (analyticsLv - 1) * 0.025), 0.06, 0.28);
    const estCenter = Math.round(p.market.basePriceAmount * mult);
    return {
      player: p,
      scoutingTier: tier,
      accuracyPct,
      accuracyLabel,
      shortlisted: row?.shortlisted ?? false,
      watchlisted: row?.watchlisted ?? false,
      targetMaxBid: row?.targetMaxBid ?? null,
      scoutNotes: row?.scoutNotes ?? "",
      expectedDemandLabel,
      estimatedPriceMin: Math.max(p.market.basePriceAmount, Math.round(estCenter * (1 - bandWidth))),
      estimatedPriceMax: Math.round(estCenter * (1 + bandWidth)),
      revealedPotential,
      revealedTrueOvrRange,
      revealedAttributes,
      hiddenAttributesCount: ALL_ATTR_KEYS.length - Object.keys(revealedAttributes).length,
      scoutedAt: row?.scoutedAt ?? null
    };
  }
  getScoutingOverview(userId) {
    const scoutingLv = this.getFacilityLevel(userId, "scouting");
    const analyticsLv = this.getFacilityLevel(userId, "analytics");
    const accuracyCapPct = this.adminConfig.scouting.accuracyByFacilityLevel[clamp2(scoutingLv - 1, 0, 4)] ?? 100;
    const maxPts = this.adminConfig.scouting.basePointsPerCycle + (scoutingLv - 1) * 4;
    const pointsRemaining = this.getOrCreateScoutingPoints(userId);
    const maxShortlist = 10 + scoutingLv * 5;
    const map = this.getOrCreateScoutingMap(userId);
    const published = playerStore.queryPublicPlayers({ page: 1, pageSize: 120 }).items;
    const reports = published.map((p) => this.buildScoutedView(userId, p, map.get(p.id), analyticsLv));
    let shortlistCount = 0;
    let watchlistCount = 0;
    for (const r of map.values()) {
      if (r.shortlisted) shortlistCount += 1;
      if (r.watchlisted) watchlistCount += 1;
    }
    return {
      scoutingLevel: scoutingLv,
      accuracyCapPct,
      scoutingPointsRemaining: pointsRemaining,
      scoutingPointsMax: maxPts,
      shortlistCount,
      watchlistCount,
      maxShortlist,
      reports
    };
  }
  scoutPlayer(user, playerId, mode) {
    if (!this.adminConfig.scouting.enabled) {
      throw new Error("SCOUTING_DISABLED");
    }
    const target = playerStore.getPublicPlayerById(playerId);
    if (!target) throw new Error("PLAYER_NOT_FOUND");
    const scoutingLv = this.getFacilityLevel(user.id, "scouting");
    const analyticsLv = this.getFacilityLevel(user.id, "analytics");
    const accuracyCap = this.adminConfig.scouting.accuracyByFacilityLevel[clamp2(scoutingLv - 1, 0, 4)] ?? 100;
    const ptCost = mode === "deep" ? this.adminConfig.scouting.deepReportPointsCost : 1;
    const pts = this.getOrCreateScoutingPoints(user.id);
    if (pts < ptCost) {
      throw new Error("INSUFFICIENT_SCOUTING_POINTS");
    }
    const cashCost = mode === "deep" ? this.adminConfig.scouting.baseReportCost * 2 : this.adminConfig.scouting.baseReportCost;
    franchiseHqStore.debitPurseForOperation(
      user.id,
      cashCost,
      `${mode === "deep" ? "Deep" : "Standard"} Scouting Report: ${target.fullName}`,
      { playerId: target.id, playerName: target.fullName, role: target.primaryRole }
    );
    this.scoutingPointsByUser.set(user.id, pts - ptCost);
    const map = this.getOrCreateScoutingMap(user.id);
    const prev = map.get(playerId);
    const tierBump = mode === "deep" ? Math.max(3, scoutingLv) : Math.max(1, (prev?.scoutingTier ?? 0) + 1);
    const nextTier = clamp2(Math.max(prev?.scoutingTier ?? 0, tierBump), 1, scoutingLv >= 4 ? 5 : scoutingLv + 1);
    const rawAcc = nextTier >= 5 ? 100 : Math.min(accuracyCap, 48 + nextTier * 12);
    const updated = {
      playerId,
      scoutingTier: nextTier,
      accuracyPct: rawAcc,
      shortlisted: prev?.shortlisted ?? false,
      watchlisted: prev?.watchlisted ?? false,
      targetMaxBid: prev?.targetMaxBid ?? null,
      scoutNotes: prev?.scoutNotes ?? "",
      scoutedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    map.set(playerId, updated);
    return {
      report: this.buildScoutedView(user.id, target, updated, analyticsLv),
      overview: this.getScoutingOverview(user.id)
    };
  }
  refreshScoutingCycle(user) {
    const scoutingLv = this.getFacilityLevel(user.id, "scouting");
    const maxPts = this.adminConfig.scouting.basePointsPerCycle + (scoutingLv - 1) * 4;
    this.scoutingPointsByUser.set(user.id, maxPts);
    this.trainingSessionsCountByUser.set(user.id, 0);
    return this.getScoutingOverview(user.id);
  }
  updateScoutingFlags(userId, playerId, patch) {
    const target = playerStore.getPublicPlayerById(playerId);
    if (!target) throw new Error("PLAYER_NOT_FOUND");
    const map = this.getOrCreateScoutingMap(userId);
    const scoutingLv = this.getFacilityLevel(userId, "scouting");
    const maxShortlist = 10 + scoutingLv * 5;
    const existing = map.get(playerId) ?? {
      playerId,
      scoutingTier: 0,
      accuracyPct: 0,
      shortlisted: false,
      watchlisted: false,
      targetMaxBid: null,
      scoutNotes: "",
      scoutedAt: null
    };
    if (patch.shortlisted === true && !existing.shortlisted) {
      const currentShortlist = Array.from(map.values()).filter((r) => r.shortlisted).length;
      if (currentShortlist >= maxShortlist) {
        throw new Error("SHORTLIST_FULL");
      }
    }
    map.set(playerId, {
      ...existing,
      shortlisted: typeof patch.shortlisted === "boolean" ? patch.shortlisted : existing.shortlisted,
      watchlisted: typeof patch.watchlisted === "boolean" ? patch.watchlisted : existing.watchlisted,
      targetMaxBid: patch.targetMaxBid === null ? null : typeof patch.targetMaxBid === "number" && Number.isFinite(patch.targetMaxBid) ? Math.max(0, Math.round(patch.targetMaxBid)) : existing.targetMaxBid,
      scoutNotes: typeof patch.scoutNotes === "string" ? patch.scoutNotes.slice(0, 240) : existing.scoutNotes
    });
    return this.getScoutingOverview(userId);
  }
  comparePlayers(userId, playerIds) {
    const analyticsLv = this.getFacilityLevel(userId, "analytics");
    const map = this.getOrCreateScoutingMap(userId);
    return playerIds.slice(0, 3).map((id) => playerStore.getPublicPlayerById(id)).filter((p) => Boolean(p)).map((p) => this.buildScoutedView(userId, p, map.get(p.id), analyticsLv));
  }
  // --------------------------------------------------------------------------
  // MEDICAL, INJURIES & FITNESS
  // --------------------------------------------------------------------------
  getOrCreateMedicalMap(userId) {
    let map = this.medicalByUser.get(userId);
    if (!map) {
      map = /* @__PURE__ */ new Map();
      this.medicalByUser.set(userId, map);
    }
    const assignments = franchiseHqStore.listActiveAssignments(userId);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    for (const a of assignments) {
      if (!map.has(a.player.id)) {
        const baselineFitness = a.player.form.fitnessCondition === "Recovering" ? 66 : a.player.form.fitnessCondition === "Managed Workload" ? 78 : 91;
        map.set(a.player.id, {
          playerId: a.player.id,
          playerName: a.player.fullName,
          primaryRole: a.player.primaryRole,
          fitnessScore: baselineFitness,
          fatigueScore: baselineFitness < 80 ? 28 : 12,
          injuryStatus: "Fit",
          injuryName: null,
          severity: null,
          recoveryMatchesRemaining: 0,
          recoveryTotalMatches: 0,
          eligibleForXI: true,
          eligibleForTraining: true,
          matchPerformanceModifier: 1,
          lastEventNote: "Cleared for full squad duties.",
          updatedAt: now
        });
      }
    }
    return map;
  }
  listMedicalStates(userId) {
    const map = this.getOrCreateMedicalMap(userId);
    const activeIds = new Set(franchiseHqStore.listActiveAssignments(userId).map((a) => a.player.id));
    return Array.from(map.values()).filter((m) => activeIds.has(m.playerId));
  }
  recomputeMedicalModifiers(state) {
    const eligibleForXI = state.injuryStatus !== "Injured" && state.injuryStatus !== "Rehab";
    const eligibleForTraining = state.injuryStatus === "Fit" || state.injuryStatus === "Minor Knock";
    let mod = 1;
    if (state.injuryStatus === "Minor Knock") mod = 0.94;
    else if (state.injuryStatus === "Strained") mod = 0.88;
    else if (!eligibleForXI) mod = 0.78;
    else if (state.fitnessScore >= 90 && state.fatigueScore <= 25) mod = 1.03;
    else if (state.fatigueScore >= 70) mod = 0.91;
    return {
      ...state,
      eligibleForXI,
      eligibleForTraining,
      matchPerformanceModifier: Number(mod.toFixed(2))
    };
  }
  restPlayer(user, playerId) {
    const map = this.getOrCreateMedicalMap(user.id);
    const current = map.get(playerId);
    if (!current) throw new Error("PLAYER_NOT_FOUND");
    const medLv = this.getFacilityLevel(user.id, "medical");
    const recoveryGain = this.adminConfig.injuries.restFatigueRecovery + (medLv - 1) * 4;
    const nextFatigue = clamp2(current.fatigueScore - recoveryGain, 0, 100);
    const nextFitness = clamp2(current.fitnessScore + 10 + (medLv - 1) * 2, 0, 100);
    let nextStatus = current.injuryStatus;
    let nextInjuryName = current.injuryName;
    let nextSeverity = current.severity;
    let rem = current.recoveryMatchesRemaining;
    if (current.injuryStatus === "Minor Knock" || current.injuryStatus === "Strained") {
      if (nextFatigue < 35 && nextFitness >= 80) {
        nextStatus = "Fit";
        nextInjuryName = null;
        nextSeverity = null;
        rem = 0;
      }
    }
    const updated = this.recomputeMedicalModifiers({
      ...current,
      fatigueScore: nextFatigue,
      fitnessScore: nextFitness,
      injuryStatus: nextStatus,
      injuryName: nextInjuryName,
      severity: nextSeverity,
      recoveryMatchesRemaining: rem,
      lastEventNote: `Rest & recovery session completed (-${recoveryGain} fatigue).`,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    });
    map.set(playerId, updated);
    franchiseHqStore.applyTrainingAttributeUpdates(
      user.id,
      playerId,
      {},
      updated.fitnessScore >= 85 ? "Match Fit" : updated.fitnessScore >= 70 ? "Managed Workload" : "Recovering"
    );
    return updated;
  }
  rehabPlayer(user, playerId) {
    const map = this.getOrCreateMedicalMap(user.id);
    const current = map.get(playerId);
    if (!current) throw new Error("PLAYER_NOT_FOUND");
    const medLv = this.getFacilityLevel(user.id, "medical");
    const cost = Math.max(2e4, Math.round(this.adminConfig.injuries.rehabCostPerMatch * (1 - (medLv - 1) * 0.08)));
    const ledger = franchiseHqStore.debitPurseForOperation(
      user.id,
      cost,
      `Sports Medicine Rehabilitation: ${current.playerName}`,
      { playerId: current.playerId, playerName: current.playerName, role: current.primaryRole }
    );
    const step = medLv >= 4 ? 2 : 1;
    const rem = Math.max(0, current.recoveryMatchesRemaining - step);
    const cleared = rem === 0;
    const updated = this.recomputeMedicalModifiers({
      ...current,
      fitnessScore: clamp2(current.fitnessScore + (cleared ? 18 : 12), 0, 100),
      fatigueScore: clamp2(current.fatigueScore - 22, 0, 100),
      injuryStatus: cleared ? "Fit" : "Rehab",
      injuryName: cleared ? null : current.injuryName,
      severity: cleared ? null : current.severity,
      recoveryMatchesRemaining: rem,
      lastEventNote: cleared ? "Medical clearance achieved through intensive club physiotherapy." : `Rehab block completed (${rem} match${rem === 1 ? "" : "es"} remaining).`,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    });
    map.set(playerId, updated);
    if (cleared) {
      franchiseHqStore.applyTrainingAttributeUpdates(user.id, playerId, {}, "Match Fit");
      if (this.getGameSettings(user.id).notifyMedicalReports) {
        gameHubStore.pushNotification({
          userId: user.id,
          category: "system",
          title: `Medical Clearance: ${current.playerName}`,
          message: `${current.playerName} completed rehab and is eligible for Playing XI selection.`,
          actionRoute: "/franchise/training",
          actionLabel: "Open Medical Bay"
        });
      }
    }
    return { medical: updated, remainingPurse: ledger.remainingPurse };
  }
  processMatchMedicalTick(userId, playedPlayerIds) {
    if (!this.adminConfig.injuries.enabled) return;
    const map = this.getOrCreateMedicalMap(userId);
    const medLv = this.getFacilityLevel(userId, "medical");
    const playedSet = new Set(playedPlayerIds);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const notifyEnabled = this.getGameSettings(userId).notifyMedicalReports;
    for (const [pid, state] of map.entries()) {
      if (!state.eligibleForXI && state.recoveryMatchesRemaining > 0) {
        const nextRem = Math.max(0, state.recoveryMatchesRemaining - 1);
        const cleared = nextRem === 0;
        const next = this.recomputeMedicalModifiers({
          ...state,
          recoveryMatchesRemaining: nextRem,
          injuryStatus: cleared ? "Fit" : state.injuryStatus,
          injuryName: cleared ? null : state.injuryName,
          severity: cleared ? null : state.severity,
          fitnessScore: cleared ? clamp2(state.fitnessScore + 15, 75, 95) : state.fitnessScore,
          lastEventNote: cleared ? "Recovered during fixture cycle and cleared for selection." : `${nextRem} match(es) left on recovery timeline.`,
          updatedAt: now
        });
        map.set(pid, next);
        if (cleared && notifyEnabled) {
          gameHubStore.pushNotification({
            userId,
            category: "system",
            title: `Recovered: ${state.playerName}`,
            message: `${state.playerName} has recovered and is available for selection.`,
            actionRoute: "/franchise/training",
            actionLabel: "Medical Bay"
          });
        }
        continue;
      }
      if (!playedSet.has(pid)) {
        const rested = this.recomputeMedicalModifiers({
          ...state,
          fatigueScore: clamp2(state.fatigueScore - 10, 0, 100),
          fitnessScore: clamp2(state.fitnessScore + 4, 0, 100),
          updatedAt: now
        });
        map.set(pid, rested);
        continue;
      }
      const fatigueGain = clamp2(14 - (medLv - 1) * 1.5, 6, 18);
      const nextFatigue = clamp2(state.fatigueScore + Math.round(fatigueGain), 0, 100);
      const nextFitness = clamp2(state.fitnessScore - 4, 45, 100);
      const riskBase = this.adminConfig.injuries.baseMatchInjuryRiskPct / 100;
      const fatigueMult = nextFatigue >= this.adminConfig.injuries.fatigueThresholdForRisk ? 2.1 : 1;
      const medFactor = Math.max(0.4, 1 - (medLv - 1) * 0.12);
      const risk = clamp2(riskBase * fatigueMult * medFactor, 0.01, 0.35);
      if (Math.random() < risk) {
        const picked = INJURY_CATALOG[Math.floor(Math.random() * INJURY_CATALOG.length)];
        const status = picked.severity === "Minor" ? "Minor Knock" : "Injured";
        const injuredState = this.recomputeMedicalModifiers({
          ...state,
          fatigueScore: nextFatigue,
          fitnessScore: clamp2(nextFitness - 12, 35, 90),
          injuryStatus: status,
          injuryName: picked.name,
          severity: picked.severity,
          recoveryMatchesRemaining: picked.matches,
          recoveryTotalMatches: picked.matches,
          lastEventNote: `Sustained ${picked.name} (${picked.severity}) during match.`,
          updatedAt: now
        });
        map.set(pid, injuredState);
        franchiseHqStore.applyTrainingAttributeUpdates(
          userId,
          pid,
          {},
          status === "Injured" ? "Recovering" : "Managed Workload"
        );
        if (notifyEnabled) {
          gameHubStore.pushNotification({
            userId,
            category: "system",
            title: `Injury Report: ${state.playerName}`,
            message: `${state.playerName} picked up ${picked.name} (${picked.severity}) \xB7 est. ${picked.matches} match(es) recovery.`,
            actionRoute: "/franchise/training",
            actionLabel: "Open Medical Center"
          });
        }
      } else {
        const postMatch = this.recomputeMedicalModifiers({
          ...state,
          fatigueScore: nextFatigue,
          fitnessScore: nextFitness,
          lastEventNote: "Completed match fixture without injury.",
          updatedAt: now
        });
        map.set(pid, postMatch);
      }
    }
  }
  // --------------------------------------------------------------------------
  // TRAINING & PLAYER DEVELOPMENT CENTER
  // --------------------------------------------------------------------------
  listTrainingPrograms() {
    return Object.entries(TRAINING_PROGRAMS).map(([key, v]) => ({
      key,
      label: v.label,
      targetAttributes: v.attrs.map((a) => a.label)
    }));
  }
  listTrainingLogs(userId) {
    return this.trainingLogsByUser.get(userId) ?? [];
  }
  runTrainingSession(user, input) {
    if (!this.adminConfig.training.enabled) {
      throw new Error("TRAINING_DISABLED");
    }
    const program = TRAINING_PROGRAMS[input.focusKey];
    if (!program) throw new Error("INVALID_TRAINING_FOCUS");
    const assignments = franchiseHqStore.listActiveAssignments(user.id);
    const assignment = assignments.find((a) => a.player.id === input.playerId);
    if (!assignment) throw new Error("PLAYER_NOT_IN_SQUAD");
    const usedSessions = this.trainingSessionsCountByUser.get(user.id) ?? 0;
    const trainLv = this.getFacilityLevel(user.id, "training");
    const medLv = this.getFacilityLevel(user.id, "medical");
    const sessionCap = this.adminConfig.training.maxSessionsPerCycle + (trainLv - 1) * 2;
    if (usedSessions >= sessionCap) {
      throw new Error("TRAINING_CYCLE_LIMIT");
    }
    const medMap = this.getOrCreateMedicalMap(user.id);
    const med = medMap.get(input.playerId);
    if (!med.eligibleForTraining) {
      throw new Error("PLAYER_INJURED_NO_TRAINING");
    }
    const costMult = input.intensity === "Intense" ? this.adminConfig.training.intenseCostMultiplier : input.intensity === "Light" ? 0.65 : 1;
    const cost = Math.round(this.adminConfig.training.baseDrillCost * costMult);
    const ledger = franchiseHqStore.debitPurseForOperation(
      user.id,
      cost,
      `Training Drill (${program.label} \xB7 ${input.intensity}): ${assignment.player.fullName}`,
      {
        playerId: assignment.player.id,
        playerName: assignment.player.fullName,
        role: assignment.player.primaryRole
      }
    );
    this.trainingSessionsCountByUser.set(user.id, usedSessions + 1);
    const p = assignment.player;
    const headroom = Math.max(0, p.form.potential - p.ratings.overallRating);
    const ageFactor = p.age <= 24 ? 1.18 : p.age <= 29 ? 1 : 0.72;
    const intensityBonus = input.intensity === "Intense" ? 14 : input.intensity === "Standard" ? 4 : -8;
    const fatiguePenalty = med.fatigueScore > 65 ? -16 : med.fatigueScore > 45 ? -6 : 4;
    const facilityBonus = (trainLv - 1) * 7;
    const successChance = clamp2(
      (this.adminConfig.training.baseSuccessChancePct + intensityBonus + facilityBonus + fatiguePenalty + Math.min(12, headroom)) * ageFactor,
      18,
      93
    );
    const isConditioning = input.focusKey === "fitness_conditioning";
    const succeeded = isConditioning ? true : Math.random() * 100 <= successChance;
    const deltas = [];
    const attrPatch = {};
    if (succeeded) {
      const picks = input.intensity === "Intense" ? 2 : 1;
      for (let i = 0; i < Math.min(picks, program.attrs.length); i += 1) {
        const targetAttr = program.attrs[(Math.floor(Math.random() * program.attrs.length) + i) % program.attrs.length];
        const before = p.attributes[targetAttr.key] ?? 60;
        const maxAllowed = Math.min(99, Math.max(before, p.form.potential + 3));
        if (before < maxAllowed && !attrPatch[targetAttr.key]) {
          const gain = input.intensity === "Intense" && headroom >= 5 && Math.random() < 0.35 ? 2 : 1;
          const after = Math.min(maxAllowed, before + gain);
          if (after > before) {
            attrPatch[targetAttr.key] = after - before;
            deltas.push({ attribute: targetAttr.key, label: targetAttr.label, before, after });
          }
        }
      }
    }
    const baseFatigueGain = isConditioning ? -14 : input.intensity === "Intense" ? Math.round(this.adminConfig.training.fatigueGainPerStandardDrill * 1.55) : input.intensity === "Standard" ? this.adminConfig.training.fatigueGainPerStandardDrill : 5;
    const fatigueDelta = baseFatigueGain > 0 ? Math.max(2, Math.round(baseFatigueGain * (1 - (trainLv - 1) * 0.1))) : baseFatigueGain;
    const fitnessDelta = isConditioning ? 9 : input.intensity === "Light" ? 2 : -2;
    const nextFatigue = clamp2(med.fatigueScore + fatigueDelta, 0, 100);
    const nextFitness = clamp2(med.fitnessScore + fitnessDelta, 35, 100);
    let nextMed = this.recomputeMedicalModifiers({
      ...med,
      fatigueScore: nextFatigue,
      fitnessScore: nextFitness,
      lastEventNote: isConditioning ? "Completed conditioning & recovery block." : `Completed ${program.label} (${input.intensity}).`,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    });
    if (!isConditioning && input.intensity === "Intense" && nextFatigue >= this.adminConfig.injuries.fatigueThresholdForRisk && this.adminConfig.injuries.enabled) {
      const medReduction = Math.max(0.4, 1 - (medLv - 1) * 0.12);
      const injProb = this.adminConfig.injuries.intenseTrainingInjuryRiskPct / 100 * medReduction;
      if (Math.random() < injProb) {
        const picked = INJURY_CATALOG[0];
        nextMed = this.recomputeMedicalModifiers({
          ...nextMed,
          injuryStatus: "Minor Knock",
          injuryName: picked.name,
          severity: "Minor",
          recoveryMatchesRemaining: 1,
          recoveryTotalMatches: 1,
          lastEventNote: `Training overload caused ${picked.name} (1 match recovery).`,
          updatedAt: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
    }
    medMap.set(input.playerId, nextMed);
    if (Object.keys(attrPatch).length > 0) {
      franchiseHqStore.applyTrainingAttributeUpdates(
        user.id,
        input.playerId,
        attrPatch,
        nextMed.fitnessScore >= 85 ? "Match Fit" : "Managed Workload"
      );
    }
    const summary = deltas.length > 0 ? `${assignment.player.displayName} improved ${deltas.map((d) => `${d.label} (${d.before}\u2192${d.after})`).join(", ")}.` : isConditioning ? `${assignment.player.displayName} restored conditioning (+${fitnessDelta} fitness, ${fatigueDelta} fatigue).` : `${assignment.player.displayName} completed ${program.label} drill; consolidated base technique without an immediate rating jump.`;
    const entry = {
      id: crypto14.randomUUID(),
      playerId: assignment.player.id,
      playerName: assignment.player.fullName,
      focusKey: input.focusKey,
      focusLabel: program.label,
      intensity: input.intensity,
      facilityLevel: trainLv,
      costAmount: cost,
      currency: ledger.currency,
      succeeded: deltas.length > 0 || isConditioning,
      fatigueDelta,
      fitnessDelta,
      deltas,
      summary,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    const logs = this.trainingLogsByUser.get(user.id) ?? [];
    logs.unshift(entry);
    if (logs.length > 100) logs.length = 100;
    this.trainingLogsByUser.set(user.id, logs);
    return {
      log: entry,
      medical: nextMed,
      remainingPurse: ledger.remainingPurse
    };
  }
  // --------------------------------------------------------------------------
  // CONTRACTS & PLAYER AGREEMENTS
  // --------------------------------------------------------------------------
  getContractRule(leagueCode) {
    return this.adminConfig.contracts.rulesByLeague.find((r) => r.leagueCode === leagueCode) ?? this.adminConfig.contracts.rulesByLeague[0];
  }
  listContracts(userId) {
    const allAssignments = franchiseHqStore.listAllAssignments(userId);
    let map = this.contractsByUser.get(userId);
    if (!map) {
      map = /* @__PURE__ */ new Map();
      this.contractsByUser.set(userId, map);
    }
    const primaryLeague = allAssignments[0]?.leagueCode ?? "AUS";
    const rule = this.getContractRule(primaryLeague);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    for (const a of allAssignments) {
      const existing = map.get(a.id);
      if (!existing) {
        const annualSalary = Math.max(
          25e3,
          Math.round(a.purchasePrice * rule.salaryPctOfPurchase / 100)
        );
        const renewalCost = Math.max(
          3e4,
          Math.round(annualSalary * (1 + rule.renewalMarkupPct / 100))
        );
        map.set(a.id, {
          id: crypto14.randomUUID(),
          assignmentId: a.id,
          playerId: a.player.id,
          playerName: a.player.fullName,
          primaryRole: a.player.primaryRole,
          overallRating: a.player.ratings.overallRating,
          leagueCode: a.leagueCode,
          auctionPurchasePrice: a.purchasePrice,
          annualSalary,
          currency: a.currency,
          totalSeasons: rule.defaultContractSeasons,
          seasonsRemaining: rule.defaultContractSeasons,
          retentionEligible: true,
          renewalCost,
          status: a.status === "released" ? "Released" : rule.defaultContractSeasons <= 1 ? "Expiring" : "Active",
          signedAt: a.acquiredAt,
          updatedAt: now
        });
      } else {
        existing.overallRating = a.player.ratings.overallRating;
        if (a.status === "released" && existing.status !== "Released") {
          existing.status = "Released";
          existing.updatedAt = now;
        }
      }
    }
    return {
      contracts: Array.from(map.values()),
      rule
    };
  }
  renewContract(user, contractId, addSeasons = 1) {
    const { contracts, rule } = this.listContracts(user.id);
    const contract = contracts.find((c) => c.id === contractId);
    if (!contract) throw new Error("CONTRACT_NOT_FOUND");
    if (contract.status === "Released" || contract.status === "Expired") {
      throw new Error("CONTRACT_INACTIVE");
    }
    if (!rule.allowMidSeasonRenewal) {
      throw new Error("RENEWAL_DISABLED");
    }
    const cleanAdd = clamp2(Math.round(addSeasons), 1, 2);
    if (contract.seasonsRemaining + cleanAdd > rule.maxContractSeasons) {
      throw new Error("CONTRACT_MAX_DURATION");
    }
    const fee = Math.round(contract.renewalCost * cleanAdd);
    const ledger = franchiseHqStore.debitPurseForOperation(
      user.id,
      fee,
      `Contract Renewal (${cleanAdd} season): ${contract.playerName}`,
      { playerId: contract.playerId, playerName: contract.playerName, role: contract.primaryRole }
    );
    contract.seasonsRemaining += cleanAdd;
    contract.totalSeasons += cleanAdd;
    contract.annualSalary = Math.round(contract.annualSalary * (1 + rule.renewalMarkupPct / 200));
    contract.status = "Renewed";
    contract.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    return { contract, remainingPurse: ledger.remainingPurse };
  }
  // --------------------------------------------------------------------------
  // ADVANCED STATISTICS & ANALYTICS
  // --------------------------------------------------------------------------
  getAdvancedAnalyticsReport(user) {
    const hq = franchiseHqStore.getOverviewData(user);
    const medicals = this.listMedicalStates(user.id);
    const { contracts } = this.listContracts(user.id);
    const facilities = this.listFacilities(user.id);
    const trainingLogs = this.listTrainingLogs(user.id);
    const analyticsLv = this.getFacilityLevel(user.id, "analytics");
    const totalPlayers = hq.activeAssignments.length;
    const avgOverall = totalPlayers > 0 ? Math.round(
      hq.activeAssignments.reduce((a, b) => a + b.player.ratings.overallRating, 0) / totalPlayers
    ) : 0;
    const avgAge = totalPlayers > 0 ? Math.round(
      hq.activeAssignments.reduce((a, b) => a + b.player.age, 0) / totalPlayers * 10
    ) / 10 : 0;
    const avgFitness = medicals.length > 0 ? Math.round(medicals.reduce((a, b) => a + b.fitnessScore, 0) / medicals.length) : 100;
    const injuredCount = medicals.filter((m) => !m.eligibleForXI).length;
    const expiringContracts = contracts.filter(
      (c) => c.status === "Expiring" || c.status === "Active" && c.seasonsRemaining <= 1
    ).length;
    const totalSpend = Math.max(1, hq.activeAssignments.reduce((a, b) => a + b.purchasePrice, 0));
    const roleMap = /* @__PURE__ */ new Map();
    for (const a of hq.activeAssignments) {
      const cur = roleMap.get(a.player.primaryRole) ?? { count: 0, ovrSum: 0, spend: 0 };
      cur.count += 1;
      cur.ovrSum += a.player.ratings.overallRating;
      cur.spend += a.purchasePrice;
      roleMap.set(a.player.primaryRole, cur);
    }
    const roleBalanceChart = Array.from(roleMap.entries()).map(([role, d]) => ({
      role,
      count: d.count,
      avgRating: Math.round(d.ovrSum / d.count),
      spendSharePct: Math.round(d.spend / totalSpend * 100)
    }));
    const topPurchases = [...hq.activeAssignments].sort((a, b) => b.purchasePrice - a.purchasePrice).slice(0, 6).map((a) => ({
      playerId: a.player.id,
      playerName: a.player.fullName,
      role: a.player.primaryRole,
      price: a.purchasePrice,
      ovr: a.player.ratings.overallRating,
      valueIndex: Number(
        (a.player.ratings.overallRating / Math.max(1, a.purchasePrice / 1e5) * 10).toFixed(2)
      )
    }));
    const teamMatchTrends = tournamentStore.listCompletedMatchesForAnalytics(user.id);
    const medById = new Map(medicals.map((m) => [m.playerId, m]));
    const playerConsistencyMetrics = hq.activeAssignments.map((a) => {
      const p = a.player;
      const med = medById.get(p.id);
      const consistencyIndex = Math.round(
        p.attributes.battingConsistency * 0.45 + p.form.currentForm * 0.35 + p.attributes.pressureHandling * 0.2
      );
      const efficiencyIndex = Math.round(
        p.attributes.economyControl * 0.4 + p.attributes.bowlingAccuracy * 0.35 + p.form.currentForm * 0.25
      );
      return {
        playerId: p.id,
        playerName: p.fullName,
        role: p.primaryRole,
        matches: p.form.careerMatches,
        runs: p.form.careerRuns,
        strikeRate: p.form.careerStrikeRate,
        wickets: p.form.careerWickets,
        economy: p.form.careerEconomy,
        consistencyIndex,
        efficiencyIndex,
        fitnessScore: med?.fitnessScore ?? 90
      };
    });
    const careers = careerStore.listCareersForUser(user.id);
    const activeCareer = careers[0] ? careerStore.getCareer(user.id, careers[0].id) : null;
    const seasonComparisons = activeCareer?.seasonSummaries.map((s) => ({
      seasonNumber: s.seasonNumber,
      leagueCode: s.leagueCode,
      wins: s.wins,
      losses: s.losses,
      netRunRate: s.netRunRate,
      position: s.leaguePosition,
      result: s.tournamentResult,
      spend: s.financialSummary.auctionSpend
    })) ?? [];
    return {
      analyticsLevel: analyticsLv,
      squadSummary: {
        totalPlayers,
        avgOverall,
        avgAge,
        avgFitness,
        injuredCount,
        expiringContracts
      },
      roleBalanceChart,
      expenditureBreakdown: {
        totalAuctionSpend: hq.financialSummary.spentAmount,
        totalTrainingSpend: trainingLogs.reduce((a, l) => a + l.costAmount, 0),
        totalFacilityInvested: facilities.reduce((a, f) => a + f.totalInvested, 0),
        totalAnnualSalaries: contracts.filter((c) => c.status !== "Released" && c.status !== "Expired").reduce((a, c) => a + c.annualSalary, 0),
        currency: hq.financialSummary.currency,
        topPurchases
      },
      teamMatchTrends,
      playerConsistencyMetrics,
      seasonComparisons
    };
  }
  // --------------------------------------------------------------------------
  // UNIFIED GAME SETTINGS
  // --------------------------------------------------------------------------
  getGameSettings(userId) {
    const existing = this.settingsByUser.get(userId);
    if (existing) return existing;
    const created = {
      userId,
      ...this.adminConfig.defaultSettings,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.settingsByUser.set(userId, created);
    return created;
  }
  updateGameSettings(userId, patch) {
    const prev = this.getGameSettings(userId);
    const next = {
      userId,
      musicVolume: clamp2(Math.round(patch.musicVolume ?? prev.musicVolume), 0, 100),
      sfxVolume: clamp2(Math.round(patch.sfxVolume ?? prev.sfxVolume), 0, 100),
      soundMuted: typeof patch.soundMuted === "boolean" ? patch.soundMuted : prev.soundMuted,
      commentaryEnabled: typeof patch.commentaryEnabled === "boolean" ? patch.commentaryEnabled : prev.commentaryEnabled,
      animationLevel: patch.animationLevel === "full" || patch.animationLevel === "reduced" || patch.animationLevel === "minimal" ? patch.animationLevel : prev.animationLevel,
      reducedMotion: typeof patch.reducedMotion === "boolean" ? patch.reducedMotion : prev.reducedMotion,
      interfaceScale: patch.interfaceScale === "compact" || patch.interfaceScale === "standard" || patch.interfaceScale === "comfortable" ? patch.interfaceScale : prev.interfaceScale,
      highContrastHud: typeof patch.highContrastHud === "boolean" ? patch.highContrastHud : prev.highContrastHud,
      language: patch.language === "en" || patch.language === "en-GB" || patch.language === "en-AU" || patch.language === "hi-LATN" ? patch.language : prev.language,
      notifyAuctionAlerts: typeof patch.notifyAuctionAlerts === "boolean" ? patch.notifyAuctionAlerts : prev.notifyAuctionAlerts,
      notifyMatchResults: typeof patch.notifyMatchResults === "boolean" ? patch.notifyMatchResults : prev.notifyMatchResults,
      notifyMedicalReports: typeof patch.notifyMedicalReports === "boolean" ? patch.notifyMedicalReports : prev.notifyMedicalReports,
      notifyContractExpiry: typeof patch.notifyContractExpiry === "boolean" ? patch.notifyContractExpiry : prev.notifyContractExpiry,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.settingsByUser.set(userId, next);
    return next;
  }
  // --------------------------------------------------------------------------
  // SINGLE-PLAYER PAUSE / SAVE / RESUME STATE
  // --------------------------------------------------------------------------
  listPauseStates(userId) {
    const map = this.pauseStatesByUser.get(userId);
    if (!map) return [];
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.pausedAt).getTime() - new Date(a.pausedAt).getTime()
    );
  }
  savePauseState(userId, payload) {
    let map = this.pauseStatesByUser.get(userId);
    if (!map) {
      map = /* @__PURE__ */ new Map();
      this.pauseStatesByUser.set(userId, map);
    }
    const key = `${payload.mode}:${payload.entityId}`;
    const existing = map.get(key);
    const record = {
      id: existing?.id ?? crypto14.randomUUID(),
      userId,
      mode: payload.mode,
      entityId: payload.entityId,
      title: payload.title.slice(0, 120),
      route: payload.route.slice(0, 200),
      snapshot: payload.snapshot ?? {},
      pausedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    map.set(key, record);
    return record;
  }
  deletePauseState(userId, mode, entityId) {
    const map = this.pauseStatesByUser.get(userId);
    if (!map) return false;
    return map.delete(`${mode}:${entityId}`);
  }
  // --------------------------------------------------------------------------
  // ADMIN GOVERNANCE
  // --------------------------------------------------------------------------
  getAdminConfig() {
    return this.adminConfig;
  }
  updateAdminConfig(patch, actorEmail) {
    const next = {
      ...this.adminConfig,
      scouting: {
        ...this.adminConfig.scouting,
        ...patch.scouting ?? {},
        basePointsPerCycle: clamp2(
          Math.round(patch.scouting?.basePointsPerCycle ?? this.adminConfig.scouting.basePointsPerCycle),
          4,
          40
        ),
        baseReportCost: clamp2(
          Math.round(patch.scouting?.baseReportCost ?? this.adminConfig.scouting.baseReportCost),
          5e3,
          5e5
        )
      },
      training: {
        ...this.adminConfig.training,
        ...patch.training ?? {},
        baseDrillCost: clamp2(
          Math.round(patch.training?.baseDrillCost ?? this.adminConfig.training.baseDrillCost),
          5e3,
          5e5
        ),
        baseSuccessChancePct: clamp2(
          Math.round(patch.training?.baseSuccessChancePct ?? this.adminConfig.training.baseSuccessChancePct),
          20,
          95
        ),
        maxSessionsPerCycle: clamp2(
          Math.round(patch.training?.maxSessionsPerCycle ?? this.adminConfig.training.maxSessionsPerCycle),
          2,
          20
        )
      },
      injuries: {
        ...this.adminConfig.injuries,
        ...patch.injuries ?? {},
        baseMatchInjuryRiskPct: clamp2(
          Number(patch.injuries?.baseMatchInjuryRiskPct ?? this.adminConfig.injuries.baseMatchInjuryRiskPct),
          0,
          25
        ),
        intenseTrainingInjuryRiskPct: clamp2(
          Number(
            patch.injuries?.intenseTrainingInjuryRiskPct ?? this.adminConfig.injuries.intenseTrainingInjuryRiskPct
          ),
          0,
          40
        ),
        rehabCostPerMatch: clamp2(
          Math.round(patch.injuries?.rehabCostPerMatch ?? this.adminConfig.injuries.rehabCostPerMatch),
          1e4,
          5e5
        )
      },
      facilities: {
        ...this.adminConfig.facilities,
        ...patch.facilities ?? {},
        maxLevel: clamp2(Math.round(patch.facilities?.maxLevel ?? this.adminConfig.facilities.maxLevel), 3, 5),
        baseUpgradeCost: clamp2(
          Math.round(patch.facilities?.baseUpgradeCost ?? this.adminConfig.facilities.baseUpgradeCost),
          5e4,
          2e6
        )
      },
      contracts: {
        enabled: patch.contracts?.enabled ?? this.adminConfig.contracts.enabled,
        rulesByLeague: Array.isArray(patch.contracts?.rulesByLeague) ? patch.contracts.rulesByLeague : this.adminConfig.contracts.rulesByLeague
      },
      defaultSettings: {
        ...this.adminConfig.defaultSettings,
        ...patch.defaultSettings ?? {}
      },
      notificationTemplates: Array.isArray(patch.notificationTemplates) ? patch.notificationTemplates : this.adminConfig.notificationTemplates,
      updatedByEmail: actorEmail,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.adminConfig = next;
    return this.adminConfig;
  }
};
var phase09Store = new Phase09Store();

// server/onlineLeagueStore.ts
var OnlineLeagueStore = class {
  constructor() {
    this.leagues = /* @__PURE__ */ new Map();
    this.seedOfficialLeagues();
    registerOnlineLeaguesProvider(() => this.listLeagues());
  }
  seedOfficialLeagues() {
    const now = /* @__PURE__ */ new Date();
    const plusDays = (days) => new Date(now.getTime() + days * 24 * 60 * 60 * 1e3).toISOString();
    const defaultStatusByCode = {
      IPL: { status: "registration_open", reason: null },
      WPL: { status: "registration_open", reason: null },
      PSL: { status: "registration_open", reason: null },
      BBL: { status: "registration_open", reason: null },
      SA20: { status: "registration_open", reason: null },
      CPL: { status: "registration_open", reason: null },
      ILT20: { status: "active", reason: null },
      THE_HUNDRED: { status: "registration_open", reason: null },
      BPL: { status: "scheduled", reason: "Season I registration opens next online competition window." },
      LPL: { status: "unavailable", reason: "Off-season maintenance & rule calibration by league commissioners." },
      MLC: { status: "registration_open", reason: null }
    };
    for (const bp of OFFICIAL_LEAGUES_CATALOG) {
      const cfg = defaultStatusByCode[bp.code] ?? { status: "registration_open", reason: null };
      const id = `online-league-${bp.code.toLowerCase()}-s1`;
      const season = {
        id,
        code: bp.code,
        name: bp.name,
        shortName: bp.shortName,
        countryOrRegion: bp.countryOrRegion,
        cricketFormat: bp.cricketFormat,
        tierLabel: bp.tierLabel,
        accentHex: bp.accentHex,
        seasonCode: `${bp.code}-S01`,
        seasonLabel: "Online Season 01",
        status: cfg.status,
        isRanked: true,
        requiresOnline: true,
        minHumanOwners: 2,
        maxFranchises: bp.defaultFranchises,
        registeredUserIds: [],
        registeredOwners: [],
        registrationOpensAt: cfg.status === "scheduled" ? plusDays(3) : now.toISOString(),
        registrationClosesAt: cfg.status === "registration_open" ? plusDays(14) : null,
        seasonStartsAt: cfg.status === "scheduled" ? plusDays(5) : now.toISOString(),
        purseAmount: bp.purseAmount,
        currency: bp.currency,
        minSquadSize: bp.minSquadSize,
        maxSquadSize: bp.maxSquadSize,
        maxOverseas: bp.maxOverseas,
        activeAuctionRoomId: null,
        activeTournamentId: null,
        unavailableReason: cfg.reason,
        description: bp.description,
        updatedAt: now.toISOString()
      };
      this.leagues.set(bp.code, season);
    }
  }
  listLeagues() {
    return Array.from(this.leagues.values()).map((l) => ({
      ...l,
      registeredUserIds: [...l.registeredUserIds],
      registeredOwners: [...l.registeredOwners]
    }));
  }
  getLeague(codeOrId) {
    const upper = codeOrId.trim().toUpperCase();
    if (this.leagues.has(upper)) {
      return this.leagues.get(upper);
    }
    for (const lg of this.leagues.values()) {
      if (lg.id === codeOrId || lg.code.toUpperCase() === upper) {
        return lg;
      }
    }
    return null;
  }
  /**
   * Online-first registration rule:
   * - If league is 'scheduled' or 'unavailable', NEVER fall back to an offline AI tournament.
   * - Register the real owner into the online league roster and bind/create a real multiplayer auction room.
   */
  registerOwner(codeOrId, user) {
    const league = this.getLeague(codeOrId);
    if (!league) {
      throw new Error("LEAGUE_NOT_FOUND");
    }
    if (league.status === "scheduled") {
      throw new Error("LEAGUE_SCHEDULED");
    }
    if (league.status === "unavailable") {
      throw new Error("LEAGUE_UNAVAILABLE");
    }
    if (league.status === "playoffs") {
      throw new Error("LEAGUE_IN_PLAYOFFS");
    }
    const alreadyRegistered = league.registeredUserIds.includes(user.id);
    if (!alreadyRegistered && league.registeredUserIds.length >= league.maxFranchises) {
      throw new Error("LEAGUE_CAPACITY_FULL");
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    if (!alreadyRegistered) {
      league.registeredUserIds.push(user.id);
      league.registeredOwners.push({
        userId: user.id,
        displayName: user.displayName,
        franchiseName: user.franchiseName || `${user.displayName} XI`,
        franchiseCity: user.franchiseCity || user.preferredRegion || "Home Ground",
        franchiseEmblem: user.franchiseEmblem || "CREST",
        registeredAt: now
      });
    }
    let roomCode = null;
    if (!league.activeAuctionRoomId) {
      const room = auctionEngine.createMultiplayerRoom(user, {
        title: `${league.name} \xB7 ${league.seasonLabel}`,
        leagueCode: league.code,
        seasonLabel: league.seasonLabel,
        auctionFormat: "mega",
        visibility: "public",
        maxHumanPlayers: league.maxFranchises,
        allowAiBackfill: !league.isRanked,
        aiDifficulty: "Hard",
        pacingPreset: "Standard",
        playerPoolRule: "all",
        customStartingPurse: league.purseAmount,
        customCurrency: league.currency,
        customMaxSquad: league.maxSquadSize,
        customMaxOverseas: league.maxOverseas,
        customFranchiseCount: league.maxFranchises,
        competitionMode: league.isRanked ? "online_ranked" : "online_casual",
        onlineLeagueSeasonId: league.id
      });
      league.activeAuctionRoomId = room.summary.id;
      roomCode = room.summary.roomCode;
    } else {
      try {
        const room = auctionEngine.joinMultiplayerRoom(user, {
          roomId: league.activeAuctionRoomId
        });
        roomCode = room.summary.roomCode;
      } catch {
        const existing = auctionEngine.getRoomStateForUser(league.activeAuctionRoomId, user.id);
        roomCode = existing?.summary.roomCode ?? null;
      }
    }
    league.updatedAt = now;
    if (!alreadyRegistered) {
      gameHubStore.pushNotification({
        userId: user.id,
        category: "league_unlocked",
        title: `Entered ${league.shortName} Online Season`,
        message: `Your franchise (${user.franchiseName || user.displayName}) is registered for ${league.name}. Join the live multiplayer auction lobby once rival owners assemble.`,
        actionRoute: league.activeAuctionRoomId ? `/auctions/${league.activeAuctionRoomId}` : "/leagues",
        actionLabel: "Open League Lobby"
      });
    }
    return {
      league: {
        ...league,
        registeredUserIds: [...league.registeredUserIds],
        registeredOwners: [...league.registeredOwners]
      },
      joinedAuctionRoomId: league.activeAuctionRoomId,
      joinedAuctionRoomCode: roomCode,
      alreadyRegistered
    };
  }
  /**
   * Launch an online competitive tournament directly from a league's registered human owners
   * (requires at least minHumanOwners when ranked).
   */
  launchOnlineLeagueTournament(codeOrId, actor) {
    const league = this.getLeague(codeOrId);
    if (!league) throw new Error("LEAGUE_NOT_FOUND");
    const registeredProfiles = league.registeredUserIds.map((uid) => arenaStore.getPlayerById(uid)).filter((u) => Boolean(u));
    if (league.isRanked && registeredProfiles.length < league.minHumanOwners) {
      throw new Error("MIN_HUMAN_OWNERS_NOT_MET");
    }
    const host = registeredProfiles[0] ?? null;
    if (!host) {
      throw new Error("NO_REGISTERED_OWNERS");
    }
    const created = tournamentStore.createTournamentByUser(host, {
      name: `${league.name} \xB7 ${league.seasonLabel}`,
      leagueCode: league.code,
      cricketFormat: league.cricketFormat,
      tournamentFormat: "league_playoffs",
      teamCount: Math.max(registeredProfiles.length, league.maxFranchises),
      qualificationSlots: registeredProfiles.length >= 4 ? 4 : 2,
      competitionMode: league.isRanked ? "online_ranked" : "online_casual",
      onlineLeagueSeasonId: league.id
    });
    for (const extraOwner of registeredProfiles.slice(1)) {
      try {
        tournamentStore.enrollUserInTournament(created.id, extraOwner);
      } catch {
      }
    }
    league.activeTournamentId = created.id;
    league.status = "active";
    league.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    arenaStore.recordAudit({
      actorAdminId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.roleName,
      action: "ONLINE_LEAGUE_TOURNAMENT_LAUNCHED",
      targetType: "online_league",
      targetId: league.id,
      severity: "info",
      summary: `Launched ${league.name} online tournament with ${registeredProfiles.length} registered human franchise owners.`,
      metadata: { leagueCode: league.code, tournamentId: created.id }
    });
    return {
      ...league,
      registeredUserIds: [...league.registeredUserIds],
      registeredOwners: [...league.registeredOwners]
    };
  }
  adminUpdateLeague(codeOrId, patch, actor) {
    const league = this.getLeague(codeOrId);
    if (!league) throw new Error("LEAGUE_NOT_FOUND");
    if (typeof patch.name === "string" && patch.name.trim()) league.name = patch.name.trim();
    if (patch.status) league.status = patch.status;
    if (typeof patch.seasonLabel === "string" && patch.seasonLabel.trim()) {
      league.seasonLabel = patch.seasonLabel.trim();
    }
    if (typeof patch.seasonCode === "string" && patch.seasonCode.trim()) {
      league.seasonCode = patch.seasonCode.trim().toUpperCase();
    }
    if (typeof patch.isRanked === "boolean") league.isRanked = patch.isRanked;
    if (typeof patch.maxFranchises === "number" && Number.isFinite(patch.maxFranchises)) {
      const nextMax = Math.max(2, Math.min(20, Math.round(patch.maxFranchises)));
      if (nextMax < league.registeredUserIds.length) {
        throw new Error("MAX_FRANCHISES_BELOW_REGISTERED");
      }
      league.maxFranchises = nextMax;
      if (league.minHumanOwners > league.maxFranchises) {
        league.minHumanOwners = league.maxFranchises;
      }
    }
    if (typeof patch.minHumanOwners === "number" && Number.isFinite(patch.minHumanOwners)) {
      league.minHumanOwners = Math.max(1, Math.min(league.maxFranchises, Math.round(patch.minHumanOwners)));
    }
    if (typeof patch.purseAmount === "number" && Number.isFinite(patch.purseAmount)) {
      league.purseAmount = Math.max(5e5, Math.min(5e10, Math.round(patch.purseAmount)));
    }
    if (typeof patch.currency === "string" && patch.currency.trim()) {
      league.currency = normalizeAuctionCurrency(patch.currency, normalizeAuctionCurrency(league.currency));
    }
    if (typeof patch.minSquadSize === "number") {
      league.minSquadSize = Math.max(2, Math.min(20, Math.round(patch.minSquadSize)));
    }
    if (typeof patch.maxSquadSize === "number") {
      league.maxSquadSize = Math.max(league.minSquadSize, Math.min(25, Math.round(patch.maxSquadSize)));
    }
    if (typeof patch.maxOverseas === "number") {
      league.maxOverseas = Math.max(0, Math.min(league.maxSquadSize, Math.round(patch.maxOverseas)));
    }
    if (patch.registrationOpensAt !== void 0) league.registrationOpensAt = patch.registrationOpensAt;
    if (patch.registrationClosesAt !== void 0) league.registrationClosesAt = patch.registrationClosesAt;
    if (patch.seasonStartsAt !== void 0) league.seasonStartsAt = patch.seasonStartsAt;
    if (patch.unavailableReason !== void 0) league.unavailableReason = patch.unavailableReason;
    if (typeof patch.description === "string") league.description = patch.description.trim();
    league.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    arenaStore.recordAudit({
      actorAdminId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.roleName,
      action: "ONLINE_LEAGUE_UPDATED",
      targetType: "online_league",
      targetId: league.id,
      severity: "info",
      summary: `Updated online league ${league.code} (${league.maxFranchises} teams, ${league.currency}, ${league.status}, ${league.isRanked ? "Ranked" : "Casual"}).`,
      metadata: {
        leagueCode: league.code,
        status: league.status,
        isRanked: league.isRanked,
        maxFranchises: league.maxFranchises,
        purseAmount: league.purseAmount,
        currency: league.currency
      }
    });
    return {
      ...league,
      registeredUserIds: [...league.registeredUserIds],
      registeredOwners: [...league.registeredOwners]
    };
  }
  adminCreateCustomLeague(input, actor) {
    const code = input.code.trim().toUpperCase().replace(/[^A-Z0-9_]/g, "");
    if (!code || this.leagues.has(code)) {
      throw new Error("LEAGUE_CODE_INVALID_OR_EXISTS");
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const minSquad = Math.max(2, Math.min(20, Math.round(input.minSquadSize ?? 15)));
    const maxSquad = Math.max(minSquad, Math.min(25, Math.round(input.maxSquadSize ?? 20)));
    const created = {
      id: `online-league-${code.toLowerCase()}-${Date.now().toString().slice(-4)}`,
      code,
      name: input.name.trim(),
      shortName: input.shortName?.trim() || code.slice(0, 6),
      countryOrRegion: input.countryOrRegion.trim() || "International",
      cricketFormat: input.cricketFormat,
      tierLabel: "Custom Official Circuit",
      accentHex: "#1E40AF",
      seasonCode: `${code}-S01`,
      seasonLabel: input.seasonLabel?.trim() || "Online Season 01",
      status: "registration_open",
      isRanked: input.isRanked ?? true,
      requiresOnline: true,
      maxFranchises: Math.max(2, Math.min(20, Math.round(input.maxFranchises ?? 8))),
      minHumanOwners: Math.max(
        1,
        Math.min(
          Math.max(2, Math.min(20, Math.round(input.maxFranchises ?? 8))),
          Math.round(input.minHumanOwners ?? 2)
        )
      ),
      registeredUserIds: [],
      registeredOwners: [],
      registrationOpensAt: now,
      registrationClosesAt: null,
      seasonStartsAt: now,
      purseAmount: Math.max(
        5e5,
        Math.min(5e10, Math.round(input.purseAmount ?? (normalizeAuctionCurrency(input.currency) === "INR" ? 12e8 : 5e6)))
      ),
      currency: normalizeAuctionCurrency(input.currency, "USD"),
      minSquadSize: minSquad,
      maxSquadSize: maxSquad,
      maxOverseas: Math.max(0, Math.min(maxSquad, Math.round(input.maxOverseas ?? 5))),
      activeAuctionRoomId: null,
      activeTournamentId: null,
      unavailableReason: null,
      description: input.description?.trim() || "Admin-configured online competitive cricket league.",
      updatedAt: now
    };
    this.leagues.set(code, created);
    arenaStore.recordAudit({
      actorAdminId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.roleName,
      action: "ONLINE_LEAGUE_CREATED",
      targetType: "online_league",
      targetId: created.id,
      severity: "info",
      summary: `Created online league ${created.code} (${created.name}).`,
      metadata: { leagueCode: created.code }
    });
    return { ...created, registeredUserIds: [], registeredOwners: [] };
  }
};
var onlineLeagueStore = new OnlineLeagueStore();

// server/socialOnlineStore.ts
import crypto15 from "node:crypto";
var SocialOnlineStore = class {
  constructor() {
    this.presenceMap = /* @__PURE__ */ new Map();
    this.friendRelations = /* @__PURE__ */ new Map();
    this.invites = /* @__PURE__ */ new Map();
    this.matchmakingTickets = /* @__PURE__ */ new Map();
    // keyed by userId
    this.reports = /* @__PURE__ */ new Map();
    this.listeners = /* @__PURE__ */ new Set();
    registerSocialSummaryProvider((user) => this.getPresenceSummaryForUser(user.id));
    registerMatchmakingTicketProvider((userId) => this.getMyMatchmakingTicket(userId));
  }
  onSocialEvent(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  emit(event) {
    for (const l of this.listeners) {
      try {
        l(event);
      } catch {
      }
    }
  }
  // ---- Presence ----
  setUserPresence(userId, status, activityLabel, roomId) {
    const label = activityLabel ?? (status === "in_auction" ? "In Live Auction Room" : status === "in_match" ? "In Match Simulation" : status === "in_career" ? "Managing Online Career" : status === "offline" ? "Offline" : "In Online Lobby");
    this.presenceMap.set(userId, {
      status,
      activityLabel: label,
      roomId: roomId ?? null,
      lastSeenMs: Date.now()
    });
    this.emit({
      targetUserIds: "all",
      type: "presence:update",
      payload: { onlineOwnersCount: this.getOnlineUserIds().size }
    });
  }
  heartbeatUser(userId) {
    const cur = this.presenceMap.get(userId);
    if (!cur) {
      this.setUserPresence(userId, "in_lobby", "In Online Lobby", null);
      return;
    }
    cur.lastSeenMs = Date.now();
    if (cur.status === "offline") {
      cur.status = "in_lobby";
      cur.activityLabel = "In Online Lobby";
    }
  }
  markUserOffline(userId) {
    const cur = this.presenceMap.get(userId);
    if (cur) {
      cur.status = "offline";
      cur.activityLabel = "Offline";
      cur.roomId = null;
      cur.lastSeenMs = Date.now();
    }
    this.emit({
      targetUserIds: "all",
      type: "presence:update",
      payload: { onlineOwnersCount: this.getOnlineUserIds().size }
    });
  }
  getOnlineUserIds() {
    const cutoff = Date.now() - 3 * 60 * 1e3;
    const online = /* @__PURE__ */ new Set();
    for (const [uid, rec] of this.presenceMap.entries()) {
      if (rec.status !== "offline" && rec.lastSeenMs >= cutoff) {
        online.add(uid);
      }
    }
    return online;
  }
  getUserPresence(userId) {
    const rec = this.presenceMap.get(userId);
    const cutoff = Date.now() - 3 * 60 * 1e3;
    if (!rec || rec.status === "offline" || rec.lastSeenMs < cutoff) {
      return {
        status: "offline",
        activityLabel: "Offline",
        lastSeenAt: rec ? new Date(rec.lastSeenMs).toISOString() : (/* @__PURE__ */ new Date(0)).toISOString()
      };
    }
    return {
      status: rec.status,
      activityLabel: rec.activityLabel,
      lastSeenAt: new Date(rec.lastSeenMs).toISOString()
    };
  }
  listOnlineOwners(excludeUserId) {
    const onlineIds = this.getOnlineUserIds();
    const out = [];
    for (const uid of onlineIds) {
      if (excludeUserId && uid === excludeUserId) continue;
      const player = arenaStore.getPlayerById(uid);
      if (!player || player.accountStatus !== "active") continue;
      const rank = competitiveRankStore.getSnapshot(uid);
      const pres = this.getUserPresence(uid);
      out.push({
        userId: uid,
        displayName: player.displayName,
        franchiseName: player.franchiseName || `${player.displayName} XI`,
        franchiseCity: player.franchiseCity || player.preferredRegion || "Global",
        franchiseEmblem: player.franchiseEmblem || "crown",
        ownerLevel: player.careerLevel,
        rankedRating: rank.rankedRating,
        rankTier: rank.rankTier,
        status: pres.status,
        activityLabel: pres.activityLabel,
        roomId: this.presenceMap.get(uid)?.roomId ?? null,
        lastSeenAt: pres.lastSeenAt
      });
    }
    return out.sort((a, b) => b.rankedRating - a.rankedRating);
  }
  // ---- Friends ----
  findFriendRelation(userA, userB) {
    for (const rel of this.friendRelations.values()) {
      if (rel.requesterUserId === userA && rel.recipientUserId === userB || rel.requesterUserId === userB && rel.recipientUserId === userA) {
        return rel;
      }
    }
    return void 0;
  }
  projectFriendRelation(rel, viewerUserId) {
    const peerId = rel.requesterUserId === viewerUserId ? rel.recipientUserId : rel.requesterUserId;
    const peer = arenaStore.getPlayerById(peerId);
    if (!peer) return null;
    const rank = competitiveRankStore.getSnapshot(peerId);
    const pres = this.getUserPresence(peerId);
    const direction = rel.status === "accepted" ? "friend" : rel.requesterUserId === viewerUserId ? "outgoing" : "incoming";
    return {
      id: rel.id,
      requesterUserId: rel.requesterUserId,
      recipientUserId: rel.recipientUserId,
      status: rel.status,
      peerUserId: peer.id,
      peerDisplayName: peer.displayName,
      peerFranchiseName: peer.franchiseName || `${peer.displayName} XI`,
      peerFranchiseEmblem: peer.franchiseEmblem || "crown",
      peerOwnerLevel: peer.careerLevel,
      peerRankTier: rank.rankTier,
      peerRankedRating: rank.rankedRating,
      peerOnlineStatus: pres.status,
      peerActivityLabel: pres.activityLabel,
      direction,
      createdAt: rel.createdAt,
      updatedAt: rel.updatedAt
    };
  }
  areFriends(userA, userB) {
    const rel = this.findFriendRelation(userA, userB);
    return Boolean(rel && rel.status === "accepted");
  }
  sendFriendRequest(sender, recipientUserId) {
    if (!recipientUserId || recipientUserId === sender.id) {
      throw new Error("INVALID_FRIEND_TARGET");
    }
    const target = arenaStore.getPlayerById(recipientUserId);
    if (!target || target.accountStatus !== "active") {
      throw new Error("TARGET_USER_NOT_FOUND");
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const existing = this.findFriendRelation(sender.id, recipientUserId);
    if (existing) {
      if (existing.status === "accepted") {
        throw new Error("ALREADY_FRIENDS");
      }
      if (existing.status === "pending") {
        if (existing.requesterUserId === recipientUserId) {
          existing.status = "accepted";
          existing.updatedAt = now;
          this.emit({
            targetUserIds: [sender.id, recipientUserId],
            type: "friend:update",
            payload: { action: "accepted", peerUserId: sender.id }
          });
          return this.projectFriendRelation(existing, sender.id);
        }
        throw new Error("FRIEND_REQUEST_ALREADY_SENT");
      }
      existing.requesterUserId = sender.id;
      existing.recipientUserId = recipientUserId;
      existing.status = "pending";
      existing.updatedAt = now;
      this.emit({
        targetUserIds: [recipientUserId],
        type: "friend:update",
        payload: { action: "incoming", peerUserId: sender.id }
      });
      return this.projectFriendRelation(existing, sender.id);
    }
    const rel = {
      id: `fr-${crypto15.randomUUID().slice(0, 10)}`,
      requesterUserId: sender.id,
      recipientUserId,
      status: "pending",
      createdAt: now,
      updatedAt: now
    };
    this.friendRelations.set(rel.id, rel);
    gameHubStore.pushNotification({
      userId: recipientUserId,
      category: "auction_invite",
      title: "New Friend Request",
      message: `${sender.displayName} (${sender.franchiseName || "Owner"}) sent you a franchise owner friend request.`,
      actionRoute: "/home",
      actionLabel: "Open Friends"
    });
    this.emit({
      targetUserIds: [recipientUserId],
      type: "friend:update",
      payload: { action: "incoming", peerUserId: sender.id }
    });
    return this.projectFriendRelation(rel, sender.id);
  }
  respondFriendRequest(user, relationId, accept) {
    const rel = this.friendRelations.get(relationId);
    if (!rel) throw new Error("FRIEND_REQUEST_NOT_FOUND");
    if (rel.recipientUserId !== user.id) throw new Error("FRIEND_REQUEST_FORBIDDEN");
    if (rel.status !== "pending") throw new Error("FRIEND_REQUEST_ALREADY_HANDLED");
    rel.status = accept ? "accepted" : "declined";
    rel.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    if (accept) {
      gameHubStore.pushNotification({
        userId: rel.requesterUserId,
        category: "system",
        title: "Friend Request Accepted",
        message: `${user.displayName} accepted your friend request. You can now send direct room and league invitations.`,
        actionRoute: "/auctions/multiplayer",
        actionLabel: "Multiplayer Lobby"
      });
    }
    this.emit({
      targetUserIds: [rel.requesterUserId, rel.recipientUserId],
      type: "friend:update",
      payload: { action: accept ? "accepted" : "declined", peerUserId: user.id }
    });
    return this.projectFriendRelation(rel, user.id);
  }
  removeFriend(userId, peerUserId) {
    const rel = this.findFriendRelation(userId, peerUserId);
    if (!rel) return false;
    this.friendRelations.delete(rel.id);
    this.emit({
      targetUserIds: [userId, peerUserId],
      type: "friend:update",
      payload: { action: "removed", peerUserId: userId }
    });
    return true;
  }
  listFriendsAndRequests(userId) {
    const friends = [];
    const incomingRequests = [];
    const outgoingRequests = [];
    for (const rel of this.friendRelations.values()) {
      if (rel.requesterUserId !== userId && rel.recipientUserId !== userId) continue;
      if (rel.status === "declined") continue;
      const proj = this.projectFriendRelation(rel, userId);
      if (!proj) continue;
      if (proj.status === "accepted") friends.push(proj);
      else if (proj.direction === "incoming") incomingRequests.push(proj);
      else if (proj.direction === "outgoing") outgoingRequests.push(proj);
    }
    friends.sort((a, b) => (a.peerOnlineStatus === "offline" ? 1 : 0) - (b.peerOnlineStatus === "offline" ? 1 : 0));
    return { friends, incomingRequests, outgoingRequests };
  }
  // ---- Direct Invitations ----
  sendInvite(sender, input) {
    if (!input.recipientUserId || input.recipientUserId === sender.id) {
      throw new Error("INVALID_INVITE_TARGET");
    }
    const target = arenaStore.getPlayerById(input.recipientUserId);
    if (!target || target.accountStatus !== "active") {
      throw new Error("TARGET_USER_NOT_FOUND");
    }
    const invite = {
      id: `inv-${crypto15.randomUUID().slice(0, 10)}`,
      type: input.type,
      senderUserId: sender.id,
      senderDisplayName: sender.displayName,
      senderFranchiseName: sender.franchiseName || `${sender.displayName} XI`,
      recipientUserId: input.recipientUserId,
      targetId: input.targetId,
      targetCode: input.targetCode ?? null,
      targetTitle: input.targetTitle.trim() || "Online Competition",
      leagueCode: input.leagueCode || "IPL",
      competitionMode: input.competitionMode ?? "online_ranked",
      message: input.message?.trim() || `${sender.displayName} invited you to join ${input.targetTitle || "an online room"}.`,
      status: "pending",
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      respondedAt: null
    };
    this.invites.set(invite.id, invite);
    gameHubStore.pushNotification({
      userId: input.recipientUserId,
      category: "auction_invite",
      title: `Invitation: ${invite.targetTitle}`,
      message: invite.message,
      actionRoute: invite.type === "auction_room" ? `/auctions/room/${invite.targetId}` : invite.type === "online_league" ? "/leagues" : `/tournaments/${invite.targetId}`,
      actionLabel: "View Invite"
    });
    this.emit({
      targetUserIds: [input.recipientUserId],
      type: "invite:received",
      payload: { invite }
    });
    return invite;
  }
  respondInvite(user, inviteId, accept) {
    const invite = this.invites.get(inviteId);
    if (!invite) throw new Error("INVITE_NOT_FOUND");
    if (invite.recipientUserId !== user.id) throw new Error("INVITE_FORBIDDEN");
    if (invite.status !== "pending") throw new Error("INVITE_ALREADY_RESPONDED");
    invite.status = accept ? "accepted" : "declined";
    invite.respondedAt = (/* @__PURE__ */ new Date()).toISOString();
    if (!accept) {
      return { invite };
    }
    if (invite.type === "auction_room") {
      const joinedRoom = auctionEngine.joinMultiplayerRoom(user, {
        roomId: invite.targetId,
        roomCode: invite.targetCode ?? void 0,
        bypassVisibilityCheck: true
      });
      return { invite, joinedRoom };
    }
    if (invite.type === "online_league") {
      const res = onlineLeagueStore.registerOwner(invite.leagueCode, user);
      return { invite, joinedLeague: res.league };
    }
    if (invite.type === "tournament") {
      const joinedTournament = tournamentStore.enrollUserInTournament(invite.targetId, user);
      return { invite, joinedTournament };
    }
    return { invite };
  }
  listMyInvites(userId) {
    const incoming = [];
    const outgoing = [];
    for (const inv of this.invites.values()) {
      if (inv.recipientUserId === userId) incoming.push(inv);
      else if (inv.senderUserId === userId) outgoing.push(inv);
    }
    incoming.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    outgoing.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { incoming, outgoing };
  }
  // ---- Ranked Matchmaking Queue ----
  joinMatchmaking(user, input) {
    const rank = competitiveRankStore.getSnapshot(user.id);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const leagueCode = (input.leagueCode || "IPL").toUpperCase();
    const auctionFormat = input.auctionFormat || "mini";
    const existing = this.matchmakingTickets.get(user.id);
    if (existing && existing.status === "searching") {
      return existing;
    }
    const ticket = {
      id: `mm-${crypto15.randomUUID().slice(0, 10)}`,
      userId: user.id,
      displayName: user.displayName,
      queueType: input.queueType,
      leagueCode,
      auctionFormat,
      rankedRating: rank.rankedRating,
      status: "searching",
      matchedRoomId: null,
      matchedRoomCode: null,
      joinedAt: now,
      updatedAt: now
    };
    this.matchmakingTickets.set(user.id, ticket);
    this.tryPairMatchmaking(ticket.queueType);
    return this.matchmakingTickets.get(user.id) ?? ticket;
  }
  tryPairMatchmaking(queueType) {
    const searching = Array.from(this.matchmakingTickets.values()).filter((t) => t.status === "searching" && t.queueType === queueType).sort((a, b) => a.rankedRating - b.rankedRating);
    if (searching.length < 2) return;
    const t1 = searching[0];
    const t2 = searching[1];
    const u1 = arenaStore.getPlayerById(t1.userId);
    const u2 = arenaStore.getPlayerById(t2.userId);
    if (!u1 || !u2) return;
    const isRanked = queueType !== "casual_auction";
    const room = auctionEngine.createMultiplayerRoom(u1, {
      title: `${t1.leagueCode} ${isRanked ? "Ranked" : "Casual"} Matchmaking Room`,
      leagueCode: t1.leagueCode,
      seasonLabel: "Online Ranked Season",
      auctionFormat: t1.auctionFormat,
      visibility: "private",
      maxHumanPlayers: 4,
      allowAiBackfill: !isRanked,
      aiDifficulty: "Hard",
      pacingPreset: "Quick",
      playerPoolRule: "all",
      competitionMode: isRanked ? "online_ranked" : "online_casual"
    });
    auctionEngine.joinMultiplayerRoom(u2, {
      roomId: room.summary.id,
      roomCode: room.summary.roomCode,
      bypassVisibilityCheck: true
    });
    const now = (/* @__PURE__ */ new Date()).toISOString();
    for (const t of [t1, t2]) {
      t.status = "matched";
      t.matchedRoomId = room.summary.id;
      t.matchedRoomCode = room.summary.roomCode;
      t.updatedAt = now;
      this.emit({
        targetUserIds: [t.userId],
        type: "matchmaking:matched",
        payload: { ticket: t }
      });
    }
  }
  leaveMatchmaking(userId) {
    const t = this.matchmakingTickets.get(userId);
    if (!t) return null;
    if (t.status === "searching") {
      t.status = "cancelled";
      t.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    }
    return t;
  }
  getMyMatchmakingTicket(userId) {
    const t = this.matchmakingTickets.get(userId);
    if (!t || t.status === "cancelled") return null;
    return t;
  }
  // ---- Moderation & Reporting ----
  submitReport(reporter, input) {
    if (!input.reportedUserId || input.reportedUserId === reporter.id) {
      throw new Error("INVALID_REPORT_TARGET");
    }
    const target = arenaStore.getPlayerById(input.reportedUserId);
    if (!target) {
      throw new Error("TARGET_USER_NOT_FOUND");
    }
    const cleanReason = (input.reason ?? "").trim();
    if (cleanReason.length < 8) {
      throw new Error("REPORT_REASON_TOO_SHORT");
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const record = {
      id: `rep-${crypto15.randomUUID().slice(0, 10)}`,
      reporterUserId: reporter.id,
      reporterDisplayName: reporter.displayName,
      reportedUserId: target.id,
      reportedDisplayName: target.displayName,
      category: input.category,
      contextType: input.contextType,
      contextId: input.contextId ?? null,
      reason: cleanReason.slice(0, 500),
      status: "open",
      adminResolutionNote: null,
      reviewedByEmail: null,
      createdAt: now,
      updatedAt: now
    };
    this.reports.set(record.id, record);
    return record;
  }
  listReportsForAdmin(status) {
    return Array.from(this.reports.values()).filter((r) => !status || r.status === status).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  resolveReport(reportId, status, note, actor) {
    const r = this.reports.get(reportId);
    if (!r) return null;
    r.status = status;
    r.adminResolutionNote = note.trim() || null;
    r.reviewedByEmail = actor.email;
    r.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    arenaStore.recordAudit({
      actorAdminId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.roleName,
      action: "PLAYER_REPORT_RESOLVED",
      targetType: "player_report",
      targetId: r.id,
      severity: status === "resolved" ? "warning" : "info",
      summary: `Marked report against ${r.reportedDisplayName} (${r.category}) as ${status}.`,
      metadata: {
        reportedUserId: r.reportedUserId,
        category: r.category,
        status
      }
    });
    return r;
  }
  // ---- Summary for Lobby ----
  getPresenceSummaryForUser(userId) {
    const onlineIds = this.getOnlineUserIds();
    const { friends, incomingRequests } = this.listFriendsAndRequests(userId);
    const friendsOnlineCount = friends.filter((f) => onlineIds.has(f.peerUserId)).length;
    const { incoming: invitesIncoming } = this.listMyInvites(userId);
    const pendingInvitesCount = invitesIncoming.filter((i) => i.status === "pending").length;
    return {
      onlineOwnersCount: onlineIds.size,
      friendsOnlineCount,
      pendingFriendRequestsCount: incomingRequests.length,
      pendingInvitesCount,
      unreadSocialCount: incomingRequests.length + pendingInvitesCount
    };
  }
};
var socialOnlineStore = new SocialOnlineStore();

// server/lobbyWs.ts
import { WebSocket as WebSocket2, WebSocketServer as WebSocketServer2 } from "ws";
function parseCookieHeader2(cookieHeader) {
  if (!cookieHeader) return {};
  const out = {};
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    out[key] = val;
  }
  return out;
}
function sendJson2(ws, payload) {
  if (ws.readyState === WebSocket2.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}
function attachLobbyWebSocketServer(_httpServer) {
  const wss = new WebSocketServer2({ noServer: true });
  const clientsByUser = /* @__PURE__ */ new Map();
  const unsubscribeSocial = socialOnlineStore.onSocialEvent((ev) => {
    if (ev.targetUserIds === "all") {
      for (const subs of clientsByUser.values()) {
        for (const c of subs) {
          sendJson2(c.ws, { type: ev.type, payload: ev.payload });
        }
      }
      return;
    }
    for (const uid of ev.targetUserIds) {
      const subs = clientsByUser.get(uid);
      if (!subs) continue;
      for (const c of subs) {
        sendJson2(c.ws, { type: ev.type, payload: ev.payload });
      }
    }
  });
  const heartbeatInterval = setInterval(() => {
    for (const subs of clientsByUser.values()) {
      for (const client of subs) {
        if (!client.isAlive) {
          client.ws.terminate();
          continue;
        }
        client.isAlive = false;
        client.ws.ping();
      }
    }
  }, 25e3);
  wss.on("close", () => {
    clearInterval(heartbeatInterval);
    unsubscribeSocial();
  });
  wss.on("connection", (ws, req) => {
    const cookies = parseCookieHeader2(req.headers.cookie);
    const playerId = arenaStore.resolveSession(cookies["caa_player_session"], "player");
    if (!playerId) {
      sendJson2(ws, { type: "lobby:error", message: "Authentication required for online lobby." });
      ws.close(4001, "Unauthorized");
      return;
    }
    const user = arenaStore.getPlayerById(playerId);
    if (!user) {
      ws.close(4001, "Session expired");
      return;
    }
    const meta = {
      ws,
      userId: user.id,
      isAlive: true
    };
    let subs = clientsByUser.get(user.id);
    if (!subs) {
      subs = /* @__PURE__ */ new Set();
      clientsByUser.set(user.id, subs);
    }
    subs.add(meta);
    socialOnlineStore.setUserPresence(user.id, "in_lobby", "Online \xB7 Lobby", null);
    sendJson2(ws, {
      type: "lobby:ready",
      payload: {
        userId: user.id,
        summary: socialOnlineStore.getPresenceSummaryForUser(user.id)
      }
    });
    ws.on("pong", () => {
      meta.isAlive = true;
      socialOnlineStore.heartbeatUser(user.id);
    });
    ws.on("message", (raw) => {
      meta.isAlive = true;
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (msg.type === "ping") {
        socialOnlineStore.heartbeatUser(user.id);
        sendJson2(ws, { type: "pong", serverTimeAt: (/* @__PURE__ */ new Date()).toISOString() });
        return;
      }
      if (msg.type === "presence:set") {
        const allowed = ["online", "in_lobby", "in_auction", "in_match", "in_career"];
        if (allowed.includes(msg.status)) {
          socialOnlineStore.setUserPresence(user.id, msg.status, msg.activityLabel, msg.roomId);
        }
      }
    });
    ws.on("close", () => {
      const set = clientsByUser.get(user.id);
      if (set) {
        set.delete(meta);
        if (set.size === 0) {
          clientsByUser.delete(user.id);
          socialOnlineStore.markUserOffline(user.id);
        }
      }
    });
  });
  return wss;
}

// server.ts
dotenv.config();
var PORT = 3e3;
var PLAYER_COOKIE = "caa_player_session";
var ADMIN_COOKIE = "caa_admin_session";
function parseCookies(req) {
  const header = req.headers.cookie;
  if (!header) return {};
  const result = {};
  for (const part of header.split(";")) {
    const eqIdx = part.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const rawVal = part.slice(eqIdx + 1).trim();
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      result[key] = rawVal;
    }
  }
  return result;
}
function setSessionCookie(req, res, name, token) {
  const isHttps = req.secure || req.headers["x-forwarded-proto"] === "https";
  const parts = [
    `${name}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    `Max-Age=${60 * 60 * 24 * 7}`
  ];
  if (isHttps) {
    parts.push("Secure", "SameSite=None", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.append("Set-Cookie", parts.join("; "));
}
function clearSessionCookie(req, res, name) {
  const isHttps = req.secure || req.headers["x-forwarded-proto"] === "https";
  const parts = [`${name}=`, "Path=/", "HttpOnly", "Max-Age=0"];
  if (isHttps) {
    parts.push("Secure", "SameSite=None", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.append("Set-Cookie", parts.join("; "));
}
function verifyMutationCsrf(req, res, next) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    next();
    return;
  }
  const xrw = req.headers["x-requested-with"];
  const origin = req.headers.origin;
  const rawHost = req.headers["x-forwarded-host"] || req.headers.host || "";
  const host = rawHost.split(",")[0]?.trim() || "";
  if (xrw === "XMLHttpRequest") {
    next();
    return;
  }
  if (origin && host) {
    try {
      const parsed = new URL(origin);
      if (parsed.host === host) {
        next();
        return;
      }
    } catch {
    }
  }
  res.status(403).json({ error: "Forbidden: Missing request verification header." });
}
function requirePlayerAuth(req, res, next) {
  const cookies = parseCookies(req);
  const playerId = arenaStore.resolveSession(cookies[PLAYER_COOKIE], "player");
  if (!playerId) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  const player = arenaStore.getPlayerById(playerId);
  if (!player) {
    clearSessionCookie(req, res, PLAYER_COOKIE);
    res.status(401).json({ error: "Session expired." });
    return;
  }
  if (player.accountStatus === "suspended") {
    res.status(403).json({ error: "Your account has been suspended by an administrator." });
    return;
  }
  req.player = player;
  next();
}
function requireAdminAuth(req, res, next) {
  const cookies = parseCookies(req);
  const adminId = arenaStore.resolveSession(cookies[ADMIN_COOKIE], "admin");
  if (!adminId) {
    res.status(401).json({ error: "Administrator authentication required." });
    return;
  }
  const admin = arenaStore.getAdminById(adminId);
  if (!admin || !admin.isActive) {
    clearSessionCookie(req, res, ADMIN_COOKIE);
    res.status(403).json({ error: "Administrator access denied or revoked." });
    return;
  }
  req.admin = admin;
  next();
}
function requireAdminPermission(permissionCode) {
  return (req, res, next) => {
    if (!req.admin) {
      res.status(401).json({ error: "Administrator authentication required." });
      return;
    }
    if (req.admin.roleSlug === "super_admin" || req.admin.permissions.includes(permissionCode)) {
      next();
      return;
    }
    res.status(403).json({ error: `Insufficient permissions: requires ${permissionCode}.` });
  };
}
function isValidEmail(email) {
  return typeof email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && email.length <= 160;
}
var authRateBuckets = /* @__PURE__ */ new Map();
function createAuthRateLimiter(routeKey, maxRequests = 12, windowMs = 6e4) {
  return (req, res, next) => {
    const now = Date.now();
    if (authRateBuckets.size > 2e3) {
      for (const [k, entry] of authRateBuckets.entries()) {
        if (entry.resetAt <= now) authRateBuckets.delete(k);
      }
    }
    const clientIp = req.ip || req.socket.remoteAddress || "unknown";
    const key = `${routeKey}:${clientIp}`;
    const existing = authRateBuckets.get(key);
    if (!existing || existing.resetAt <= now) {
      authRateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (existing.count >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1e3));
      res.setHeader("Retry-After", String(retryAfterSec));
      res.status(429).json({
        error: `Too many authentication attempts. Please wait ${retryAfterSec}s before trying again.`
      });
      return;
    }
    existing.count += 1;
    next();
  };
}
function createApiApp() {
  const app2 = express();
  app2.set("trust proxy", 1);
  app2.use("/api/admin/players/photo", express.json({ limit: "3500kb" }));
  app2.use(express.json({ limit: "500kb" }));
  app2.use("/api", verifyMutationCsrf);
  app2.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      status: "healthy",
      persistenceMode: getPersistenceMode(),
      uptimeSec: Math.round(process.uptime()),
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  });
  app2.get("/api/platform/status", (_req, res) => {
    res.json({
      persistenceMode: getPersistenceMode(),
      publicSettings: arenaStore.getPublicSettings()
    });
  });
  app2.get("/api/auth/session", (req, res) => {
    const cookies = parseCookies(req);
    const playerId = arenaStore.resolveSession(cookies[PLAYER_COOKIE], "player");
    if (!playerId) {
      res.json({ authenticated: false, user: null, persistenceMode: getPersistenceMode() });
      return;
    }
    const player = arenaStore.getPlayerById(playerId);
    if (!player) {
      clearSessionCookie(req, res, PLAYER_COOKIE);
      res.json({ authenticated: false, user: null, persistenceMode: getPersistenceMode() });
      return;
    }
    res.json({ authenticated: true, user: player, persistenceMode: getPersistenceMode() });
  });
  app2.post("/api/auth/register", createAuthRateLimiter("register", 12, 6e4), (req, res) => {
    const { email, password, displayName, franchiseName, franchiseCity, preferredRegion } = req.body ?? {};
    if (!isValidEmail(email)) {
      res.status(400).json({ error: "Please provide a valid email address." });
      return;
    }
    if (typeof password !== "string" || password.length < 8 || password.length > 128) {
      res.status(400).json({ error: "Password must be between 8 and 128 characters." });
      return;
    }
    if (typeof displayName !== "string" || displayName.trim().length < 2 || displayName.trim().length > 80) {
      res.status(400).json({ error: "Owner display name must be between 2 and 80 characters." });
      return;
    }
    try {
      const user = arenaStore.createPlayer({
        email,
        password,
        displayName,
        franchiseName: typeof franchiseName === "string" ? franchiseName : null,
        franchiseCity: typeof franchiseCity === "string" ? franchiseCity : null,
        preferredRegion: typeof preferredRegion === "string" ? preferredRegion : "Global"
      });
      const token = arenaStore.createSession(user.id, "player");
      setSessionCookie(req, res, PLAYER_COOKIE, token);
      res.status(201).json({ user, persistenceMode: getPersistenceMode() });
    } catch (err) {
      if (err instanceof Error && err.message === "EMAIL_EXISTS") {
        res.status(409).json({ error: "An account with this email already exists." });
        return;
      }
      if (err instanceof Error && err.message === "REGISTRATION_CLOSED") {
        res.status(403).json({ error: "New player registration is currently paused by platform administration." });
        return;
      }
      res.status(500).json({ error: "Unable to create account right now." });
    }
  });
  app2.post("/api/auth/login", createAuthRateLimiter("player_login", 12, 6e4), (req, res) => {
    const { email, password } = req.body ?? {};
    if (!isValidEmail(email) || typeof password !== "string" || password.length === 0) {
      res.status(400).json({ error: "Email and password are required." });
      return;
    }
    try {
      const user = arenaStore.authenticatePlayer(email, password);
      if (!user) {
        res.status(401).json({ error: "Invalid email or password." });
        return;
      }
      const token = arenaStore.createSession(user.id, "player");
      setSessionCookie(req, res, PLAYER_COOKIE, token);
      res.json({ user, persistenceMode: getPersistenceMode() });
    } catch (err) {
      if (err instanceof Error && err.message === "ACCOUNT_SUSPENDED") {
        res.status(403).json({ error: "This account has been suspended. Contact support for assistance." });
        return;
      }
      res.status(500).json({ error: "Unable to sign in right now." });
    }
  });
  app2.post("/api/auth/logout", (req, res) => {
    const cookies = parseCookies(req);
    arenaStore.revokeSession(cookies[PLAYER_COOKIE]);
    clearSessionCookie(req, res, PLAYER_COOKIE);
    res.json({ ok: true });
  });
  app2.post("/api/auth/reset-password", createAuthRateLimiter("reset_password", 8, 6e4), (req, res) => {
    const { email } = req.body ?? {};
    if (!isValidEmail(email)) {
      res.status(400).json({ error: "Enter a valid email address." });
      return;
    }
    const ticket = arenaStore.createPasswordResetTicket(email);
    res.json({
      ok: true,
      message: "If an account matches that email, a password reset code has been issued.",
      developmentResetToken: getPersistenceMode() === "development" && ticket ? ticket.token : void 0
    });
  });
  app2.post("/api/auth/reset-password/confirm", (req, res) => {
    const { token, newPassword } = req.body ?? {};
    if (typeof token !== "string" || token.length < 16) {
      res.status(400).json({ error: "Invalid or expired reset token." });
      return;
    }
    if (typeof newPassword !== "string" || newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({ error: "New password must be between 8 and 128 characters." });
      return;
    }
    const ok = arenaStore.consumePasswordResetTicket(token, newPassword);
    if (!ok) {
      res.status(400).json({ error: "Reset token is invalid or has expired." });
      return;
    }
    res.json({ ok: true, message: "Password updated. You can now sign in with your new password." });
  });
  app2.patch("/api/profile", requirePlayerAuth, (req, res) => {
    const {
      displayName,
      franchiseName,
      franchiseCity,
      preferredRegion,
      bio,
      notificationsEnabled,
      franchiseEmblem,
      franchiseTagline,
      onboardingCompleted,
      onboardingStep
    } = req.body ?? {};
    if (displayName !== void 0 && (typeof displayName !== "string" || displayName.trim().length < 2 || displayName.trim().length > 80)) {
      res.status(400).json({ error: "Display name must be 2\u201380 characters." });
      return;
    }
    if (bio !== void 0 && (typeof bio !== "string" || bio.length > 400)) {
      res.status(400).json({ error: "Bio must be 400 characters or fewer." });
      return;
    }
    const updated = arenaStore.updatePlayerProfile(req.player.id, {
      displayName,
      franchiseName,
      franchiseCity,
      preferredRegion,
      bio,
      notificationsEnabled,
      franchiseEmblem,
      franchiseTagline,
      onboardingCompleted,
      onboardingStep
    });
    if (!updated) {
      res.status(404).json({ error: "Player profile not found." });
      return;
    }
    const refreshedToken = arenaStore.createSession(updated.id, "player");
    setSessionCookie(req, res, PLAYER_COOKIE, refreshedToken);
    res.json({ user: updated });
  });
  app2.get("/api/admin/auth/status", (_req, res) => {
    const initialized = arenaStore.hasAnyAdmin();
    const envPasscodeConfigured = isEnvAdminPasscodeConfigured();
    const lockedEmailConfigured = isSuperAdminEmailLocked();
    res.json({
      initialized,
      requiresFirstRunClaim: !initialized && !envPasscodeConfigured,
      envPasscodeConfigured,
      lockedEmailConfigured,
      persistenceMode: getPersistenceMode()
    });
  });
  app2.post("/api/admin/auth/claim-super-admin", (req, res) => {
    if (arenaStore.hasAnyAdmin() || isEnvAdminPasscodeConfigured()) {
      res.status(409).json({ error: "Initial Super Admin access has already been configured." });
      return;
    }
    const { email, fullName, password } = req.body ?? {};
    if (!isValidEmail(email)) {
      res.status(400).json({ error: "Valid administrator email is required." });
      return;
    }
    if (typeof fullName !== "string" || fullName.trim().length < 2 || fullName.trim().length > 80) {
      res.status(400).json({ error: "Full name must be between 2 and 80 characters." });
      return;
    }
    if (typeof password !== "string" || password.length < 8 || password.length > 128) {
      res.status(400).json({ error: "Administrator password must be at least 8 characters." });
      return;
    }
    try {
      const admin = arenaStore.claimInitialSuperAdmin({ email, fullName, password });
      const token = arenaStore.createSession(admin.id, "admin");
      setSessionCookie(req, res, ADMIN_COOKIE, token);
      res.status(201).json({ admin });
    } catch {
      res.status(409).json({ error: "Initial Super Admin access has already been claimed." });
    }
  });
  app2.post("/api/admin/auth/login", createAuthRateLimiter("admin_login", 10, 6e4), (req, res) => {
    const { email, password } = req.body ?? {};
    if (!isValidEmail(email) || typeof password !== "string" || password.length === 0) {
      res.status(400).json({ error: "Administrator email and password are required." });
      return;
    }
    try {
      const admin = arenaStore.authenticateAdmin(email, password);
      if (!admin) {
        arenaStore.recordAudit({
          actorAdminId: null,
          actorEmail: email.trim().toLowerCase(),
          actorRole: "Unverified",
          action: "ADMIN_LOGIN_FAILED",
          targetType: "admin_session",
          targetId: null,
          severity: "warning",
          summary: `Failed administrator sign-in attempt for ${email.trim().toLowerCase()}.`,
          metadata: {}
        });
        res.status(401).json({ error: "Invalid administrator credentials or unprovisioned account." });
        return;
      }
      const token = arenaStore.createSession(admin.id, "admin");
      setSessionCookie(req, res, ADMIN_COOKIE, token);
      arenaStore.recordAudit({
        actorAdminId: admin.id,
        actorEmail: admin.email,
        actorRole: admin.roleName,
        action: "ADMIN_LOGIN",
        targetType: "admin_session",
        targetId: admin.id,
        severity: "info",
        summary: `${admin.fullName} signed in to the Admin Control Center.`,
        metadata: { roleSlug: admin.roleSlug }
      });
      res.json({ admin });
    } catch (err) {
      if (err instanceof Error && err.message === "ADMIN_DISABLED") {
        res.status(403).json({ error: "Administrator account is inactive." });
        return;
      }
      res.status(500).json({ error: "Unable to verify administrator credentials." });
    }
  });
  app2.post("/api/admin/auth/logout", (req, res) => {
    const cookies = parseCookies(req);
    const adminId = arenaStore.resolveSession(cookies[ADMIN_COOKIE], "admin");
    if (adminId) {
      const admin = arenaStore.getAdminById(adminId);
      if (admin) {
        arenaStore.recordAudit({
          actorAdminId: admin.id,
          actorEmail: admin.email,
          actorRole: admin.roleName,
          action: "ADMIN_LOGOUT",
          targetType: "admin_session",
          targetId: admin.id,
          severity: "info",
          summary: `${admin.fullName} signed out of the Admin Control Center.`,
          metadata: {}
        });
      }
    }
    arenaStore.revokeSession(cookies[ADMIN_COOKIE]);
    clearSessionCookie(req, res, ADMIN_COOKIE);
    res.json({ ok: true });
  });
  app2.get("/api/admin/auth/session", (req, res) => {
    const cookies = parseCookies(req);
    const adminId = arenaStore.resolveSession(cookies[ADMIN_COOKIE], "admin");
    if (!adminId) {
      res.json({ authenticated: false, admin: null });
      return;
    }
    const admin = arenaStore.getAdminById(adminId);
    if (!admin || !admin.isActive) {
      clearSessionCookie(req, res, ADMIN_COOKIE);
      res.json({ authenticated: false, admin: null });
      return;
    }
    res.json({ authenticated: true, admin });
  });
  app2.get(
    "/api/admin/dashboard",
    requireAdminAuth,
    requireAdminPermission("dashboard.read"),
    (_req, res) => {
      res.json(arenaStore.getAdminDashboardSummary());
    }
  );
  app2.get(
    "/api/admin/users",
    requireAdminAuth,
    requireAdminPermission("users.read"),
    (req, res) => {
      const search = typeof req.query.search === "string" ? req.query.search.trim().toLowerCase() : "";
      const users = arenaStore.listPlayers().filter((u) => {
        if (!search) return true;
        return u.displayName.toLowerCase().includes(search) || u.email.toLowerCase().includes(search) || (u.franchiseName ?? "").toLowerCase().includes(search);
      });
      res.json({ users });
    }
  );
  app2.patch(
    "/api/admin/users/:id/status",
    requireAdminAuth,
    requireAdminPermission("users.manage"),
    (req, res) => {
      const { status } = req.body ?? {};
      if (status !== "active" && status !== "suspended") {
        res.status(400).json({ error: "Invalid status value." });
        return;
      }
      const updated = arenaStore.setPlayerStatus(String(req.params.id), status);
      if (!updated) {
        res.status(404).json({ error: "User not found." });
        return;
      }
      arenaStore.recordAudit({
        actorAdminId: req.admin.id,
        actorEmail: req.admin.email,
        actorRole: req.admin.roleName,
        action: "USER_STATUS_UPDATED",
        targetType: "user_profile",
        targetId: updated.id,
        severity: status === "suspended" ? "warning" : "info",
        summary: `Changed account status for ${updated.email} to ${status}.`,
        metadata: { status }
      });
      res.json({ user: updated });
    }
  );
  app2.get(
    "/api/admin/roles",
    requireAdminAuth,
    requireAdminPermission("dashboard.read"),
    (_req, res) => {
      res.json({
        roles: arenaStore.getRoles(),
        permissions: arenaStore.getPermissions(),
        admins: arenaStore.listAdmins()
      });
    }
  );
  app2.post(
    "/api/admin/admins",
    requireAdminAuth,
    requireAdminPermission("roles.manage"),
    (req, res) => {
      const { email, fullName, password, roleSlug } = req.body ?? {};
      if (!isValidEmail(email)) {
        res.status(400).json({ error: "Valid email address is required." });
        return;
      }
      if (typeof fullName !== "string" || fullName.trim().length < 2 || fullName.trim().length > 80) {
        res.status(400).json({ error: "Full name must be 2\u201380 characters." });
        return;
      }
      if (typeof password !== "string" || password.length < 8) {
        res.status(400).json({ error: "Password must be at least 8 characters." });
        return;
      }
      const validRoles = [
        "super_admin",
        "admin",
        "player_manager",
        "league_manager",
        "auction_manager",
        "tournament_manager",
        "analyst"
      ];
      if (!validRoles.includes(roleSlug)) {
        res.status(400).json({ error: "Invalid role selection." });
        return;
      }
      try {
        const created = arenaStore.provisionAdmin(req.admin, { email, fullName, password, roleSlug });
        res.status(201).json({ admin: created });
      } catch (err) {
        if (err instanceof Error && err.message === "ADMIN_EMAIL_LOCKED") {
          res.status(403).json({ error: "This email is reserved for the locked Super Admin profile." });
          return;
        }
        if (err instanceof Error && err.message === "ADMIN_EMAIL_EXISTS") {
          res.status(409).json({ error: "An administrator with this email already exists." });
          return;
        }
        res.status(500).json({ error: "Failed to provision administrator." });
      }
    }
  );
  app2.get(
    "/api/admin/settings",
    requireAdminAuth,
    requireAdminPermission("dashboard.read"),
    (_req, res) => {
      res.json({ settings: arenaStore.listSettings() });
    }
  );
  app2.patch(
    "/api/admin/settings",
    requireAdminAuth,
    requireAdminPermission("settings.manage"),
    (req, res) => {
      const { key, value } = req.body ?? {};
      if (typeof key !== "string" || value === void 0) {
        res.status(400).json({ error: "Setting key and value are required." });
        return;
      }
      try {
        const updated = arenaStore.updateSetting(key, value, req.admin);
        if (!updated) {
          res.status(404).json({ error: "Setting not found." });
          return;
        }
        res.json({ setting: updated });
      } catch {
        res.status(400).json({ error: "Invalid value type for this setting." });
      }
    }
  );
  app2.get(
    "/api/admin/audit-logs",
    requireAdminAuth,
    requireAdminPermission("audit.read"),
    (req, res) => {
      const action = typeof req.query.action === "string" ? req.query.action : void 0;
      const severity = typeof req.query.severity === "string" ? req.query.severity : void 0;
      const search = typeof req.query.search === "string" ? req.query.search : void 0;
      res.json({ logs: arenaStore.listAuditLogs({ action, severity, search }) });
    }
  );
  app2.get("/api/uploads/player-photos/:filename", (req, res) => {
    const filePath = playerStore.resolvePhotoFile(String(req.params.filename));
    if (!filePath) {
      res.status(404).json({ error: "Photo not found." });
      return;
    }
    res.sendFile(filePath);
  });
  app2.post(
    "/api/admin/players/photo",
    requireAdminAuth,
    requireAdminPermission("players.manage"),
    (req, res) => {
      const { imageDataUrl } = req.body ?? {};
      try {
        const result = playerStore.savePlayerPhoto(imageDataUrl);
        arenaStore.recordAudit({
          actorAdminId: req.admin.id,
          actorEmail: req.admin.email,
          actorRole: req.admin.roleName,
          action: "PLAYER_PHOTO_UPLOADED",
          targetType: "player_photo",
          targetId: result.photoUrl,
          severity: "info",
          summary: `Uploaded player photograph (${Math.round(result.byteSize / 1024)} KB ${result.mimeType}).`,
          metadata: { mimeType: result.mimeType, byteSize: result.byteSize }
        });
        res.status(201).json(result);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "UPLOAD_FAILED";
        const friendly = msg === "IMAGE_SIZE_LIMIT" ? "Photograph must be 2 MB or smaller." : msg === "UNSUPPORTED_IMAGE_FORMAT" || msg === "INVALID_IMAGE_SIGNATURE" ? "Upload a valid PNG, JPEG, or WebP photograph." : "Unable to store player photograph.";
        res.status(400).json({ error: friendly });
      }
    }
  );
  app2.get(
    "/api/admin/players/import/template",
    requireAdminAuth,
    requireAdminPermission("players.manage"),
    (_req, res) => {
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", 'attachment; filename="cricket_auction_arena_player_template.csv"');
      res.send(generateSamplePlayerCsv());
    }
  );
  app2.post(
    "/api/admin/players/import/preview",
    requireAdminAuth,
    requireAdminPermission("players.manage"),
    async (req, res) => {
      await playerStore.ensureHydrated();
      const { csvText, columnMapping } = req.body ?? {};
      if (typeof csvText !== "string" || csvText.trim().length === 0) {
        res.status(400).json({ error: "CSV content is required." });
        return;
      }
      const preview = playerStore.previewCsvImport(csvText, columnMapping);
      res.json(preview);
    }
  );
  app2.post(
    "/api/admin/players/import/commit",
    requireAdminAuth,
    requireAdminPermission("players.manage"),
    async (req, res) => {
      await playerStore.ensureHydrated();
      const { fileName, csvText, columnMapping, batchId } = req.body ?? {};
      if (typeof csvText !== "string" || csvText.trim().length === 0) {
        res.status(400).json({ error: "CSV content is required." });
        return;
      }
      const wasEmpty = !playerStore.hasSupabaseRows();
      const result = playerStore.commitCsvImport(
        typeof fileName === "string" && fileName.trim() ? fileName.trim() : "players_import.csv",
        csvText,
        columnMapping,
        typeof batchId === "string" && batchId ? batchId : null,
        req.admin
      );
      const playersToSync = wasEmpty ? playerStore.getAllPlayers() : playerStore.getPlayersByIds(result.createdIds);
      const persistence = await playerStore.syncPlayersToSupabase(playersToSync, result.job);
      arenaStore.recordAudit({
        actorAdminId: req.admin.id,
        actorEmail: req.admin.email,
        actorRole: req.admin.roleName,
        action: "PLAYERS_CSV_IMPORTED",
        targetType: "player_import_job",
        targetId: result.job.id,
        severity: persistence.saved ? "info" : "warning",
        summary: `Imported ${result.job.createdCount} draft players from ${result.job.fileName} (${result.job.duplicateCount} duplicates, ${result.job.errorCount} errors). Persistence: ${persistence.mode}${persistence.saved ? " (saved)" : " (failed)"}.`,
        metadata: {
          createdCount: result.job.createdCount,
          duplicateCount: result.job.duplicateCount,
          errorCount: result.job.errorCount,
          persistenceMode: persistence.mode,
          persistenceSaved: persistence.saved
        }
      });
      res.status(201).json({ ...result, persistence });
    }
  );
  app2.get(
    "/api/admin/players/export",
    requireAdminAuth,
    requireAdminPermission("players.manage"),
    async (req, res) => {
      await playerStore.ensureHydrated();
      const filters = {
        search: typeof req.query.search === "string" ? req.query.search : void 0,
        country: typeof req.query.country === "string" ? req.query.country : void 0,
        role: typeof req.query.role === "string" ? req.query.role : void 0,
        tier: typeof req.query.tier === "string" ? req.query.tier : void 0,
        status: typeof req.query.status === "string" ? req.query.status : void 0
      };
      const csv = playerStore.exportFilteredCsv(filters);
      arenaStore.recordAudit({
        actorAdminId: req.admin.id,
        actorEmail: req.admin.email,
        actorRole: req.admin.roleName,
        action: "PLAYERS_CSV_EXPORTED",
        targetType: "player_export",
        targetId: null,
        severity: "info",
        summary: `Exported filtered player catalog CSV.`,
        metadata: { statusFilter: filters.status ?? "all", roleFilter: filters.role ?? "all" }
      });
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", 'attachment; filename="cricket_auction_arena_players_export.csv"');
      res.send(csv);
    }
  );
  app2.get(
    "/api/admin/players",
    requireAdminAuth,
    requireAdminPermission("players.manage"),
    async (req, res) => {
      await playerStore.ensureHydrated();
      const result = playerStore.queryAdminPlayers({
        search: typeof req.query.search === "string" ? req.query.search : void 0,
        country: typeof req.query.country === "string" ? req.query.country : void 0,
        role: typeof req.query.role === "string" ? req.query.role : void 0,
        tier: typeof req.query.tier === "string" ? req.query.tier : void 0,
        status: typeof req.query.status === "string" ? req.query.status : void 0,
        minRating: req.query.minRating ? Number(req.query.minRating) : void 0,
        maxRating: req.query.maxRating ? Number(req.query.maxRating) : void 0,
        sortBy: typeof req.query.sortBy === "string" ? req.query.sortBy : "updatedAt",
        sortDir: req.query.sortDir === "asc" ? "asc" : "desc",
        page: req.query.page ? Number(req.query.page) : 1,
        pageSize: req.query.pageSize ? Number(req.query.pageSize) : 12
      });
      res.json(result);
    }
  );
  app2.get(
    "/api/admin/players/:id",
    requireAdminAuth,
    requireAdminPermission("players.manage"),
    async (req, res) => {
      await playerStore.ensureHydrated();
      const detail = playerStore.getPlayerDetail(String(req.params.id));
      if (!detail) {
        res.status(404).json({ error: "Player record not found." });
        return;
      }
      res.json(detail);
    }
  );
  app2.post(
    "/api/admin/players",
    requireAdminAuth,
    requireAdminPermission("players.manage"),
    async (req, res) => {
      await playerStore.ensureHydrated();
      const body = req.body ?? {};
      if (typeof body.fullName !== "string" || body.fullName.trim().length < 2) {
        res.status(400).json({ error: "Full name is required (at least 2 characters)." });
        return;
      }
      if (typeof body.displayName !== "string" || body.displayName.trim().length < 2) {
        res.status(400).json({ error: "Display name is required (at least 2 characters)." });
        return;
      }
      if (typeof body.dateOfBirth !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(body.dateOfBirth)) {
        res.status(400).json({ error: "Valid date of birth (YYYY-MM-DD) is required." });
        return;
      }
      if (!PLAYER_ROLES.includes(body.primaryRole)) {
        res.status(400).json({ error: "Valid primary playing role is required." });
        return;
      }
      if (typeof body.nationality !== "string" || !body.nationality.trim()) {
        res.status(400).json({ error: "Nationality is required." });
        return;
      }
      try {
        const wasEmpty = !playerStore.hasSupabaseRows();
        const created = playerStore.createPlayer(
          {
            ...body,
            countryOfOrigin: body.countryOfOrigin || body.nationality,
            battingHand: body.battingHand || "Right-handed",
            bowlingArm: body.bowlingArm || "Right-arm",
            bowlingStyle: body.bowlingStyle || "None"
          },
          req.admin
        );
        const persistence = await playerStore.syncPlayersToSupabase(
          wasEmpty ? playerStore.getAllPlayers() : [created]
        );
        arenaStore.recordAudit({
          actorAdminId: req.admin.id,
          actorEmail: req.admin.email,
          actorRole: req.admin.roleName,
          action: "PLAYER_CREATED",
          targetType: "player",
          targetId: created.id,
          severity: created.publicationStatus === "published" ? "warning" : "info",
          summary: `Created player ${created.fullName} (${created.playerCode}) with status ${created.publicationStatus}.`,
          metadata: { playerCode: created.playerCode, status: created.publicationStatus, ovr: created.ratings.overallRating, persistenceMode: persistence.mode, persistenceSaved: persistence.saved }
        });
        res.status(201).json({ player: created, persistence });
      } catch (err) {
        if (err instanceof Error && err.message === "DUPLICATE_PLAYER_IDENTITY") {
          res.status(409).json({ error: "A player with this full name, date of birth, and nationality already exists." });
          return;
        }
        res.status(500).json({ error: "Failed to create player record." });
      }
    }
  );
  app2.patch(
    "/api/admin/players/:id",
    requireAdminAuth,
    requireAdminPermission("players.manage"),
    async (req, res) => {
      await playerStore.ensureHydrated();
      try {
        const updated = playerStore.updatePlayer(String(req.params.id), req.body ?? {}, req.admin);
        if (!updated) {
          res.status(404).json({ error: "Player record not found." });
          return;
        }
        const persistence = await playerStore.syncPlayersToSupabase([updated]);
        arenaStore.recordAudit({
          actorAdminId: req.admin.id,
          actorEmail: req.admin.email,
          actorRole: req.admin.roleName,
          action: "PLAYER_UPDATED",
          targetType: "player",
          targetId: updated.id,
          severity: updated.publicationStatus === "published" ? "warning" : "info",
          summary: `Updated player ${updated.fullName} (${updated.playerCode}) \u2014 status: ${updated.publicationStatus}, OVR: ${updated.ratings.overallRating}.`,
          metadata: { status: updated.publicationStatus, ovr: updated.ratings.overallRating, persistenceMode: persistence.mode, persistenceSaved: persistence.saved }
        });
        res.json({ player: updated, persistence });
      } catch (err) {
        if (err instanceof Error && err.message === "DUPLICATE_PLAYER_IDENTITY") {
          res.status(409).json({ error: "Another player with this name, date of birth, and nationality already exists." });
          return;
        }
        res.status(500).json({ error: "Failed to update player record." });
      }
    }
  );
  app2.post(
    "/api/admin/players/:id/duplicate",
    requireAdminAuth,
    requireAdminPermission("players.manage"),
    async (req, res) => {
      await playerStore.ensureHydrated();
      const dup = playerStore.duplicatePlayer(String(req.params.id), req.admin);
      if (!dup) {
        res.status(404).json({ error: "Player record not found." });
        return;
      }
      const persistence = await playerStore.syncPlayersToSupabase([dup]);
      arenaStore.recordAudit({
        actorAdminId: req.admin.id,
        actorEmail: req.admin.email,
        actorRole: req.admin.roleName,
        action: "PLAYER_DUPLICATED",
        targetType: "player",
        targetId: dup.id,
        severity: "info",
        summary: `Duplicated player into new draft ${dup.fullName} (${dup.playerCode}).`,
        metadata: { playerCode: dup.playerCode, persistenceMode: persistence.mode, persistenceSaved: persistence.saved }
      });
      res.status(201).json({ player: dup, persistence });
    }
  );
  app2.post(
    "/api/admin/players/bulk-status",
    requireAdminAuth,
    requireAdminPermission("players.manage"),
    async (req, res) => {
      await playerStore.ensureHydrated();
      const { playerIds, status } = req.body ?? {};
      const allowedStatuses = ["draft", "pending_review", "published", "archived"];
      if (!Array.isArray(playerIds) || playerIds.length === 0 || !allowedStatuses.includes(status)) {
        res.status(400).json({ error: "Provide selected player IDs and a valid target status." });
        return;
      }
      const updatedCount = playerStore.bulkUpdateStatus(playerIds, status, req.admin);
      const persistence = await playerStore.syncPlayersToSupabase(playerStore.getPlayersByIds(playerIds));
      arenaStore.recordAudit({
        actorAdminId: req.admin.id,
        actorEmail: req.admin.email,
        actorRole: req.admin.roleName,
        action: "PLAYERS_BULK_STATUS_CHANGED",
        targetType: "player",
        targetId: null,
        severity: status === "published" || status === "archived" ? "warning" : "info",
        summary: `Bulk transitioned ${updatedCount} player(s) to ${status}.`,
        metadata: { updatedCount, status, persistenceMode: persistence.mode, persistenceSaved: persistence.saved }
      });
      res.json({ updatedCount, persistence });
    }
  );
  app2.delete(
    "/api/admin/players/:id",
    requireAdminAuth,
    requireAdminPermission("roles.manage"),
    async (req, res) => {
      await playerStore.ensureHydrated();
      const deleted = playerStore.deletePlayer(String(req.params.id));
      if (!deleted) {
        res.status(404).json({ error: "Player record not found." });
        return;
      }
      const persistence = await playerStore.deletePlayerFromSupabase(deleted.id);
      arenaStore.recordAudit({
        actorAdminId: req.admin.id,
        actorEmail: req.admin.email,
        actorRole: req.admin.roleName,
        action: "PLAYER_DELETED",
        targetType: "player",
        targetId: deleted.id,
        severity: "critical",
        summary: `Permanently deleted player ${deleted.fullName} (${deleted.playerCode}).`,
        metadata: { playerCode: deleted.playerCode, persistenceMode: persistence.mode, persistenceSaved: persistence.saved }
      });
      res.json({ ok: true, persistence });
    }
  );
  app2.get(
    "/api/admin/rating-config",
    requireAdminAuth,
    requireAdminPermission("players.manage"),
    (_req, res) => {
      res.json({ config: playerStore.getRatingConfig() });
    }
  );
  app2.patch(
    "/api/admin/rating-config",
    requireAdminAuth,
    requireAdminPermission("settings.manage"),
    (req, res) => {
      const { roleWeights } = req.body ?? {};
      if (!roleWeights || typeof roleWeights !== "object") {
        res.status(400).json({ error: "roleWeights object is required." });
        return;
      }
      for (const role of PLAYER_ROLES) {
        const w = roleWeights[role];
        if (!w || typeof w.batting !== "number" || typeof w.bowling !== "number") {
          res.status(400).json({ error: `Incomplete weights for role ${role}.` });
          return;
        }
      }
      const updated = playerStore.updateRatingConfig(
        roleWeights,
        req.admin
      );
      arenaStore.recordAudit({
        actorAdminId: req.admin.id,
        actorEmail: req.admin.email,
        actorRole: req.admin.roleName,
        action: "RATING_WEIGHTS_UPDATED",
        targetType: "rating_weight_config",
        targetId: updated.versionTag,
        severity: "warning",
        summary: `Updated role-weighted rating configuration to ${updated.versionTag} and recalculated player pool ratings.`,
        metadata: { versionTag: updated.versionTag }
      });
      res.json({ config: updated });
    }
  );
  app2.get(
    "/api/admin/draft-batches",
    requireAdminAuth,
    requireAdminPermission("drafts.manage"),
    (_req, res) => {
      res.json({ batches: playerStore.listDraftBatches() });
    }
  );
  app2.get(
    "/api/admin/draft-batches/:id",
    requireAdminAuth,
    requireAdminPermission("drafts.manage"),
    (req, res) => {
      const detail = playerStore.getDraftBatchDetail(String(req.params.id));
      if (!detail) {
        res.status(404).json({ error: "Draft batch not found." });
        return;
      }
      res.json(detail);
    }
  );
  app2.post(
    "/api/admin/draft-batches",
    requireAdminAuth,
    requireAdminPermission("drafts.manage"),
    (req, res) => {
      const { batchName, description, associatedLeague, associatedSeason } = req.body ?? {};
      if (typeof batchName !== "string" || batchName.trim().length < 2) {
        res.status(400).json({ error: "Batch name must be at least 2 characters." });
        return;
      }
      const batch = playerStore.createDraftBatch(
        { batchName, description, associatedLeague, associatedSeason },
        req.admin
      );
      arenaStore.recordAudit({
        actorAdminId: req.admin.id,
        actorEmail: req.admin.email,
        actorRole: req.admin.roleName,
        action: "DRAFT_BATCH_CREATED",
        targetType: "player_draft_batch",
        targetId: batch.id,
        severity: "info",
        summary: `Created draft batch "${batch.batchName}" (${batch.batchCode}).`,
        metadata: { batchCode: batch.batchCode }
      });
      res.status(201).json({ batch });
    }
  );
  app2.patch(
    "/api/admin/draft-batches/:id",
    requireAdminAuth,
    requireAdminPermission("drafts.manage"),
    (req, res) => {
      const updated = playerStore.updateDraftBatch(String(req.params.id), req.body ?? {});
      if (!updated) {
        res.status(404).json({ error: "Draft batch not found." });
        return;
      }
      arenaStore.recordAudit({
        actorAdminId: req.admin.id,
        actorEmail: req.admin.email,
        actorRole: req.admin.roleName,
        action: "DRAFT_BATCH_UPDATED",
        targetType: "player_draft_batch",
        targetId: updated.id,
        severity: "info",
        summary: `Updated draft batch "${updated.batchName}" (${updated.status}).`,
        metadata: { status: updated.status }
      });
      res.json({ batch: updated });
    }
  );
  app2.post(
    "/api/admin/draft-batches/:id/players",
    requireAdminAuth,
    requireAdminPermission("drafts.manage"),
    (req, res) => {
      const { playerIds } = req.body ?? {};
      if (!Array.isArray(playerIds) || playerIds.length === 0) {
        res.status(400).json({ error: "Select at least one player to add to this batch." });
        return;
      }
      try {
        const addedCount = playerStore.addPlayersToBatch(String(req.params.id), playerIds, req.admin);
        arenaStore.recordAudit({
          actorAdminId: req.admin.id,
          actorEmail: req.admin.email,
          actorRole: req.admin.roleName,
          action: "DRAFT_BATCH_PLAYERS_ADDED",
          targetType: "player_draft_batch",
          targetId: String(req.params.id),
          severity: "info",
          summary: `Added ${addedCount} player(s) to draft batch.`,
          metadata: { addedCount }
        });
        res.json({ addedCount });
      } catch {
        res.status(404).json({ error: "Draft batch not found." });
      }
    }
  );
  app2.post(
    "/api/admin/draft-batches/:id/entries/:entryId/review",
    requireAdminAuth,
    requireAdminPermission("drafts.manage"),
    (req, res) => {
      const { decision, rejectionReason, adminNotes } = req.body ?? {};
      if (!["submit_review", "approve", "reject", "resubmit"].includes(decision)) {
        res.status(400).json({ error: "Invalid draft review decision." });
        return;
      }
      try {
        const entry = playerStore.reviewDraftEntry(
          String(req.params.id),
          String(req.params.entryId),
          decision,
          { rejectionReason, adminNotes },
          req.admin
        );
        arenaStore.recordAudit({
          actorAdminId: req.admin.id,
          actorEmail: req.admin.email,
          actorRole: req.admin.roleName,
          action: `DRAFT_ENTRY_${String(decision).toUpperCase()}`,
          targetType: "player_draft_entry",
          targetId: entry.id,
          severity: decision === "reject" ? "warning" : "info",
          summary: `Reviewed ${entry.player?.fullName ?? entry.playerId}: ${decision}.`,
          metadata: { draftStatus: entry.draftStatus }
        });
        res.json({ entry });
      } catch (err) {
        const code = err instanceof Error ? err.message : "REVIEW_ERROR";
        if (code === "REJECTION_REASON_REQUIRED") {
          res.status(400).json({ error: "Please provide a clear rejection reason (at least 4 characters)." });
          return;
        }
        res.status(404).json({ error: "Draft batch or entry not found." });
      }
    }
  );
  app2.post(
    "/api/admin/draft-batches/:id/publish-approved",
    requireAdminAuth,
    requireAdminPermission("drafts.manage"),
    (req, res) => {
      try {
        const result = playerStore.publishApprovedInBatch(String(req.params.id), req.admin);
        if (result.publishedCount === 0) {
          res.status(400).json({ error: "No approved players ready to publish in this batch." });
          return;
        }
        arenaStore.recordAudit({
          actorAdminId: req.admin.id,
          actorEmail: req.admin.email,
          actorRole: req.admin.roleName,
          action: "DRAFT_BATCH_PUBLISHED",
          targetType: "player_draft_batch",
          targetId: result.batch.id,
          severity: "warning",
          summary: `Published ${result.publishedCount} approved player(s) from batch "${result.batch.batchName}".`,
          metadata: { publishedCount: result.publishedCount }
        });
        res.json(result);
      } catch {
        res.status(404).json({ error: "Draft batch not found." });
      }
    }
  );
  app2.get("/api/players", requirePlayerAuth, async (req, res) => {
    await playerStore.ensureHydrated();
    const category = req.query.category === "featured" || req.query.category === "top_rated" || req.query.category === "rising_prospects" ? req.query.category : "all";
    const result = playerStore.queryPublicPlayers({
      search: typeof req.query.search === "string" ? req.query.search : void 0,
      role: typeof req.query.role === "string" ? req.query.role : void 0,
      country: typeof req.query.country === "string" ? req.query.country : void 0,
      tier: typeof req.query.tier === "string" ? req.query.tier : void 0,
      category,
      page: req.query.page ? Number(req.query.page) : 1,
      pageSize: req.query.pageSize ? Number(req.query.pageSize) : 12
    });
    res.json(result);
  });
  app2.get("/api/players/:id", requirePlayerAuth, async (req, res) => {
    await playerStore.ensureHydrated();
    const profile = playerStore.getPublicPlayerById(String(req.params.id));
    if (!profile) {
      res.status(404).json({ error: "Player profile not found or not published." });
      return;
    }
    res.json({ player: profile });
  });
  app2.get("/api/auctions/my", requirePlayerAuth, (req, res) => {
    res.json({
      auctions: auctionEngine.listUserAuctions(req.player.id),
      savedSoloDraft: auctionEngine.getSavedSoloConfig(req.player.id)
    });
  });
  app2.post("/api/auctions/solo/draft", requirePlayerAuth, (req, res) => {
    const body = req.body ?? {};
    const draft = auctionEngine.saveSoloConfig(req.player.id, {
      leagueCode: typeof body.leagueCode === "string" && body.leagueCode ? body.leagueCode : "IND",
      seasonLabel: typeof body.seasonLabel === "string" && body.seasonLabel ? body.seasonLabel : "Season I",
      franchiseName: typeof body.franchiseName === "string" && body.franchiseName ? body.franchiseName : req.player.franchiseName || `${req.player.displayName} XI`,
      franchiseCity: typeof body.franchiseCity === "string" && body.franchiseCity ? body.franchiseCity : req.player.franchiseCity || "Home City",
      franchiseAccentHex: typeof body.franchiseAccentHex === "string" && body.franchiseAccentHex ? body.franchiseAccentHex : "#1E40AF",
      auctionFormat: body.auctionFormat === "mega" || body.auctionFormat === "custom" ? body.auctionFormat : "mini",
      playerPoolRule: body.playerPoolRule === "elite_rare" || body.playerPoolRule === "balanced" ? body.playerPoolRule : "all",
      aiDifficulty: body.aiDifficulty === "Easy" || body.aiDifficulty === "Hard" || body.aiDifficulty === "Expert" ? body.aiDifficulty : "Normal",
      speedPreset: body.speedPreset === "Fast" || body.speedPreset === "Tactical" ? body.speedPreset : "Normal",
      customCurrency: isSupportedAuctionCurrency(body.customCurrency) ? body.customCurrency.trim().toUpperCase() : void 0,
      customStartingPurse: typeof body.customStartingPurse === "number" && Number.isFinite(body.customStartingPurse) ? body.customStartingPurse : void 0,
      customMaxSquad: typeof body.customMaxSquad === "number" ? body.customMaxSquad : void 0,
      customMaxOverseas: typeof body.customMaxOverseas === "number" ? body.customMaxOverseas : void 0
    });
    res.json({ savedSoloDraft: draft });
  });
  app2.get("/api/auction-pacing/presets", requirePlayerAuth, (_req, res) => {
    res.json({ presets: pacingStore.listConfigs() });
  });
  app2.post("/api/auctions/solo", requirePlayerAuth, (req, res) => {
    const body = req.body ?? {};
    const validPacing = body.pacingPreset === "Quick" || body.pacingPreset === "Standard" || body.pacingPreset === "Extended" || body.pacingPreset === "Custom" ? body.pacingPreset : void 0;
    const validSpeed = body.speedPreset === "Fast" || body.speedPreset === "Normal" || body.speedPreset === "Tactical" ? body.speedPreset : void 0;
    try {
      const room = auctionEngine.createSoloAuction(req.player, {
        leagueCode: typeof body.leagueCode === "string" && body.leagueCode ? body.leagueCode : "IND",
        seasonLabel: typeof body.seasonLabel === "string" ? body.seasonLabel : "Season I",
        franchiseName: typeof body.franchiseName === "string" ? body.franchiseName : void 0,
        franchiseCity: typeof body.franchiseCity === "string" ? body.franchiseCity : void 0,
        franchiseAccentHex: typeof body.franchiseAccentHex === "string" ? body.franchiseAccentHex : void 0,
        auctionFormat: body.auctionFormat === "mega" || body.auctionFormat === "custom" ? body.auctionFormat : "mini",
        playerPoolRule: body.playerPoolRule === "elite_rare" || body.playerPoolRule === "balanced" ? body.playerPoolRule : "all",
        aiDifficulty: body.aiDifficulty === "Easy" || body.aiDifficulty === "Hard" || body.aiDifficulty === "Expert" ? body.aiDifficulty : "Normal",
        speedPreset: validSpeed,
        pacingPreset: validPacing ?? (!validSpeed ? "Extended" : void 0),
        customPacing: typeof body.customPacing === "object" && body.customPacing ? body.customPacing : void 0,
        customCurrency: isSupportedAuctionCurrency(body.customCurrency) ? body.customCurrency.trim().toUpperCase() : onlineLeagueStore.getLeague(
          typeof body.leagueCode === "string" && body.leagueCode ? body.leagueCode : "IND"
        )?.currency,
        customStartingPurse: typeof body.customStartingPurse === "number" && Number.isFinite(body.customStartingPurse) ? body.customStartingPurse : void 0,
        customMaxSquad: typeof body.customMaxSquad === "number" ? body.customMaxSquad : void 0,
        customMaxOverseas: typeof body.customMaxOverseas === "number" ? body.customMaxOverseas : void 0,
        customFranchiseCount: typeof body.customFranchiseCount === "number" && Number.isFinite(body.customFranchiseCount) ? body.customFranchiseCount : onlineLeagueStore.getLeague(
          typeof body.leagueCode === "string" && body.leagueCode ? body.leagueCode : "IND"
        )?.maxFranchises,
        customPlayerIds: Array.isArray(body.customPlayerIds) ? body.customPlayerIds : void 0,
        autoStart: body.autoStart !== false
      });
      arenaStore.updatePlayerProfile(req.player.id, {
        savedCareerAuctionId: room.summary.id
      });
      res.status(201).json({ room });
    } catch (err) {
      res.status(400).json({ error: translateAuctionError(err) });
    }
  });
  app2.get("/api/auctions/multiplayer/rooms", requirePlayerAuth, (_req, res) => {
    res.json({ rooms: auctionEngine.listPublicMultiplayerRooms() });
  });
  app2.post("/api/auctions/multiplayer/rooms", requirePlayerAuth, (req, res) => {
    const body = req.body ?? {};
    const validPacing = body.pacingPreset === "Quick" || body.pacingPreset === "Standard" || body.pacingPreset === "Extended" || body.pacingPreset === "Custom" ? body.pacingPreset : void 0;
    const validSpeed = body.speedPreset === "Fast" || body.speedPreset === "Normal" || body.speedPreset === "Tactical" ? body.speedPreset : void 0;
    try {
      const visibility = body.visibility === "public" ? "public" : body.visibility === "friends" ? "friends" : "private";
      const competitionMode = body.competitionMode === "online_ranked" || body.competitionMode === "online_casual" ? body.competitionMode : void 0;
      const room = auctionEngine.createMultiplayerRoom(req.player, {
        title: typeof body.title === "string" ? body.title : void 0,
        leagueCode: typeof body.leagueCode === "string" && body.leagueCode ? body.leagueCode : "IPL",
        seasonLabel: typeof body.seasonLabel === "string" ? body.seasonLabel : "Online Season 01",
        auctionFormat: body.auctionFormat === "mega" || body.auctionFormat === "custom" ? body.auctionFormat : "mini",
        visibility,
        maxHumanPlayers: typeof body.maxHumanPlayers === "number" ? body.maxHumanPlayers : 4,
        allowAiBackfill: body.allowAiBackfill === true,
        aiDifficulty: body.aiDifficulty === "Easy" || body.aiDifficulty === "Hard" || body.aiDifficulty === "Expert" ? body.aiDifficulty : "Normal",
        speedPreset: validSpeed,
        pacingPreset: validPacing ?? (!validSpeed ? "Extended" : void 0),
        customPacing: typeof body.customPacing === "object" && body.customPacing ? body.customPacing : void 0,
        playerPoolRule: typeof body.playerPoolRule === "string" ? body.playerPoolRule : "all",
        customCurrency: isSupportedAuctionCurrency(body.customCurrency) ? body.customCurrency.trim().toUpperCase() : onlineLeagueStore.getLeague(
          typeof body.leagueCode === "string" && body.leagueCode ? body.leagueCode : "IPL"
        )?.currency,
        customStartingPurse: typeof body.customStartingPurse === "number" && Number.isFinite(body.customStartingPurse) ? body.customStartingPurse : void 0,
        customMaxSquad: typeof body.customMaxSquad === "number" ? body.customMaxSquad : void 0,
        customMaxOverseas: typeof body.customMaxOverseas === "number" ? body.customMaxOverseas : void 0,
        customFranchiseCount: typeof body.customFranchiseCount === "number" && Number.isFinite(body.customFranchiseCount) ? body.customFranchiseCount : onlineLeagueStore.getLeague(
          typeof body.leagueCode === "string" && body.leagueCode ? body.leagueCode : "IPL"
        )?.maxFranchises,
        competitionMode,
        onlineLeagueSeasonId: typeof body.onlineLeagueSeasonId === "string" ? body.onlineLeagueSeasonId : null
      });
      res.status(201).json({ room });
    } catch (err) {
      res.status(400).json({ error: translateAuctionError(err) });
    }
  });
  app2.post("/api/auctions/multiplayer/join", requirePlayerAuth, (req, res) => {
    const { roomId, roomCode } = req.body ?? {};
    if (!roomId && !roomCode) {
      res.status(400).json({ error: "Provide a room ID or room invite code." });
      return;
    }
    try {
      const room = auctionEngine.joinMultiplayerRoom(req.player, {
        roomId: typeof roomId === "string" ? roomId : void 0,
        roomCode: typeof roomCode === "string" ? roomCode : void 0
      });
      res.json({ room });
    } catch (err) {
      const code = err instanceof Error ? err.message : "";
      const status = code === "ROOM_NOT_FOUND" ? 404 : code === "ROOM_FULL" || code === "AUCTION_ALREADY_STARTED" ? 409 : 400;
      res.status(status).json({ error: translateAuctionError(err) });
    }
  });
  app2.get("/api/auctions/:id", requirePlayerAuth, (req, res) => {
    const room = auctionEngine.getRoomStateForUser(String(req.params.id), req.player.id);
    if (!room) {
      res.status(404).json({ error: "Auction room not found or access denied." });
      return;
    }
    res.json({ room });
  });
  app2.post("/api/auctions/:id/franchise", requirePlayerAuth, (req, res) => {
    const { franchiseId } = req.body ?? {};
    if (typeof franchiseId !== "string" || !franchiseId) {
      res.status(400).json({ error: "franchiseId is required." });
      return;
    }
    try {
      const room = auctionEngine.selectFranchiseSeat(String(req.params.id), req.player.id, franchiseId);
      res.json({ room });
    } catch (err) {
      const code = err instanceof Error ? err.message : "";
      res.status(code === "FRANCHISE_ALREADY_CLAIMED" ? 409 : 400).json({ error: translateAuctionError(err) });
    }
  });
  app2.post("/api/auctions/:id/franchises", requirePlayerAuth, (req, res) => {
    const b = req.body ?? {};
    if (typeof b.franchiseName !== "string" || b.franchiseName.trim().length < 2) {
      res.status(400).json({ error: "Team name must be between 2 and 40 characters." });
      return;
    }
    try {
      const room = auctionEngine.addLobbyFranchise(String(req.params.id), req.player.id, {
        franchiseName: b.franchiseName,
        city: typeof b.city === "string" ? b.city : void 0,
        accentHex: typeof b.accentHex === "string" ? b.accentHex : void 0
      });
      res.status(201).json({ room });
    } catch (err) {
      const code = err instanceof Error ? err.message : "";
      const status = code === "FRANCHISE_NAME_TAKEN" || code === "MAX_FRANCHISES_REACHED" ? 409 : 400;
      res.status(status).json({ error: translateAuctionError(err) });
    }
  });
  app2.patch("/api/auctions/:id/franchises/:franchiseId", requirePlayerAuth, (req, res) => {
    const b = req.body ?? {};
    try {
      const room = auctionEngine.renameLobbyFranchise(
        String(req.params.id),
        req.player.id,
        String(req.params.franchiseId),
        {
          franchiseName: typeof b.franchiseName === "string" ? b.franchiseName : void 0,
          city: typeof b.city === "string" ? b.city : void 0,
          accentHex: typeof b.accentHex === "string" ? b.accentHex : void 0
        }
      );
      res.json({ room });
    } catch (err) {
      const code = err instanceof Error ? err.message : "";
      const status = code === "FRANCHISE_RENAME_FORBIDDEN" ? 403 : code === "FRANCHISE_NAME_TAKEN" ? 409 : code === "FRANCHISE_NOT_FOUND" ? 404 : 400;
      res.status(status).json({ error: translateAuctionError(err) });
    }
  });
  app2.post("/api/auctions/:id/ready", requirePlayerAuth, (req, res) => {
    const { ready } = req.body ?? {};
    try {
      const room = auctionEngine.setParticipantReady(String(req.params.id), req.player.id, Boolean(ready));
      res.json({ room });
    } catch (err) {
      res.status(400).json({ error: translateAuctionError(err) });
    }
  });
  app2.patch("/api/auctions/:id/settings", requirePlayerAuth, (req, res) => {
    try {
      const room = auctionEngine.updateLobbySettings(String(req.params.id), req.player.id, req.body ?? {});
      res.json({ room });
    } catch (err) {
      const code = err instanceof Error ? err.message : "";
      res.status(code === "HOST_ONLY" ? 403 : 400).json({ error: translateAuctionError(err) });
    }
  });
  app2.post("/api/auctions/:id/leave", requirePlayerAuth, (req, res) => {
    auctionEngine.leaveMultiplayerRoom(String(req.params.id), req.player.id);
    res.json({ ok: true });
  });
  app2.post("/api/auctions/:id/start", requirePlayerAuth, (req, res) => {
    try {
      const room = auctionEngine.startAuction(String(req.params.id), req.player.id);
      res.json({ room });
    } catch (err) {
      const code = err instanceof Error ? err.message : "";
      res.status(code === "HOST_ONLY" ? 403 : 400).json({ error: translateAuctionError(err) });
    }
  });
  app2.post("/api/auctions/:id/bid", requirePlayerAuth, (req, res) => {
    const { amount } = req.body ?? {};
    try {
      const room = auctionEngine.placeHumanBid(
        String(req.params.id),
        req.player.id,
        typeof amount === "number" ? amount : void 0
      );
      res.json({ room });
    } catch (err) {
      const code = err instanceof Error ? err.message : "";
      res.status(code === "BID_RATE_LIMITED" ? 429 : 400).json({ error: translateAuctionError(err) });
    }
  });
  app2.post("/api/auctions/:id/pass", requirePlayerAuth, (req, res) => {
    try {
      const room = auctionEngine.passCurrentLot(String(req.params.id), req.player.id);
      res.json({ room });
    } catch (err) {
      res.status(400).json({ error: translateAuctionError(err) });
    }
  });
  app2.post("/api/auctions/:id/auto-bid", requirePlayerAuth, (req, res) => {
    const { lotId, maxAmount } = req.body ?? {};
    if (typeof lotId !== "string" || !lotId) {
      res.status(400).json({ error: "lotId is required." });
      return;
    }
    try {
      const room = auctionEngine.configureAutoBid(
        String(req.params.id),
        req.player.id,
        lotId,
        maxAmount === null || maxAmount === void 0 ? null : Number(maxAmount)
      );
      res.json({ room });
    } catch (err) {
      res.status(400).json({ error: translateAuctionError(err) });
    }
  });
  app2.post("/api/auctions/:id/shortlist", requirePlayerAuth, (req, res) => {
    const { playerId } = req.body ?? {};
    if (typeof playerId !== "string" || !playerId) {
      res.status(400).json({ error: "playerId is required." });
      return;
    }
    try {
      const room = auctionEngine.toggleShortlist(String(req.params.id), req.player.id, playerId);
      res.json({ room });
    } catch (err) {
      res.status(400).json({ error: translateAuctionError(err) });
    }
  });
  app2.post("/api/auctions/:id/pause", requirePlayerAuth, (req, res) => {
    try {
      const room = auctionEngine.pauseAuction(String(req.params.id), req.player.id);
      res.json({ room });
    } catch (err) {
      const code = err instanceof Error ? err.message : "";
      res.status(code === "HOST_ONLY" ? 403 : 400).json({ error: translateAuctionError(err) });
    }
  });
  app2.post("/api/auctions/:id/resume", requirePlayerAuth, (req, res) => {
    try {
      const room = auctionEngine.resumeAuction(String(req.params.id), req.player.id);
      res.json({ room });
    } catch (err) {
      const code = err instanceof Error ? err.message : "";
      res.status(code === "HOST_ONLY" ? 403 : 400).json({ error: translateAuctionError(err) });
    }
  });
  app2.post("/api/auctions/:id/save", requirePlayerAuth, (req, res) => {
    try {
      const room = auctionEngine.saveSoloState(String(req.params.id), req.player.id);
      res.json({ room });
    } catch (err) {
      res.status(400).json({ error: translateAuctionError(err) });
    }
  });
  app2.get("/api/challenges", requirePlayerAuth, (req, res) => {
    res.json({
      challenges: auctionEngine.listChallenges(false),
      attempts: auctionEngine.listChallengeAttemptsForUser(req.player.id)
    });
  });
  app2.post("/api/challenges/:id/start", requirePlayerAuth, (req, res) => {
    try {
      const result = auctionEngine.startChallengeAuction(String(req.params.id), req.player);
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: translateAuctionError(err) });
    }
  });
  app2.post("/api/challenges/attempts/:attemptId/claim", requirePlayerAuth, (req, res) => {
    try {
      const previousLevel = req.player.careerLevel;
      const claimed = auctionEngine.claimChallengeReward(String(req.params.attemptId), req.player.id);
      const updatedUser = arenaStore.grantPlayerChallengeReward(
        req.player.id,
        claimed.xp,
        claimed.reputation
      );
      gameHubStore.pushNotification({
        userId: req.player.id,
        category: "reward_claimed",
        title: "Challenge Reward Credited",
        message: `+${claimed.xp} XP and +${claimed.reputation} Reputation added to your Owner Career.`,
        actionRoute: "/career",
        actionLabel: "View Career"
      });
      if (updatedUser && updatedUser.careerLevel > previousLevel) {
        gameHubStore.pushNotification({
          userId: req.player.id,
          category: "league_unlocked",
          title: `Promoted to Career Level ${updatedUser.careerLevel}!`,
          message: "Check the Global Leagues directory for newly unlocked franchise tiers.",
          actionRoute: "/leagues",
          actionLabel: "Explore Leagues"
        });
      }
      res.json({
        attempt: claimed.attempt,
        xpGranted: claimed.xp,
        reputationGranted: claimed.reputation,
        user: updatedUser
      });
    } catch (err) {
      const code = err instanceof Error ? err.message : "";
      const friendly = code === "AUCTION_NOT_COMPLETED" ? "Complete the challenge auction before claiming rewards." : code === "OBJECTIVES_NOT_MET" ? "Challenge objectives were not satisfied in this attempt." : code === "REWARD_ALREADY_CLAIMED" ? "Reward for this attempt has already been claimed." : translateAuctionError(err);
      res.status(400).json({ error: friendly });
    }
  });
  app2.get("/api/game/hub", requirePlayerAuth, (req, res) => {
    res.json(gameHubStore.getGameHubDashboardData(req.player));
  });
  app2.get("/api/game/franchise", requirePlayerAuth, (req, res) => {
    res.json(gameHubStore.getFranchiseHeadquartersData(req.player));
  });
  app2.post("/api/game/onboarding", requirePlayerAuth, (req, res) => {
    const b = req.body ?? {};
    const updated = arenaStore.updatePlayerProfile(req.player.id, {
      displayName: typeof b.displayName === "string" && b.displayName.trim().length >= 2 ? b.displayName : void 0,
      franchiseName: typeof b.franchiseName === "string" ? b.franchiseName : void 0,
      franchiseCity: typeof b.franchiseCity === "string" ? b.franchiseCity : void 0,
      preferredRegion: typeof b.preferredRegion === "string" ? b.preferredRegion : void 0,
      franchiseEmblem: typeof b.franchiseEmblem === "string" ? b.franchiseEmblem : void 0,
      franchiseTagline: typeof b.franchiseTagline === "string" ? b.franchiseTagline : void 0,
      onboardingStep: typeof b.onboardingStep === "number" ? b.onboardingStep : void 0,
      onboardingCompleted: typeof b.onboardingCompleted === "boolean" ? b.onboardingCompleted : void 0
    });
    if (!updated) {
      res.status(404).json({ error: "Player profile not found." });
      return;
    }
    res.json({ user: updated });
  });
  app2.post("/api/game/notifications/read-all", requirePlayerAuth, (req, res) => {
    gameHubStore.markAllNotificationsRead(req.player.id);
    res.json({ ok: true });
  });
  app2.post("/api/game/notifications/:id/read", requirePlayerAuth, (req, res) => {
    const ok = gameHubStore.markNotificationRead(req.player.id, String(req.params.id));
    if (!ok) {
      res.status(404).json({ error: "Notification not found." });
      return;
    }
    res.json({ ok: true });
  });
  app2.get(
    "/api/admin/auctions",
    requireAdminAuth,
    requireAdminPermission("auctions.manage"),
    (_req, res) => {
      res.json({ auctions: auctionEngine.listAllAuctionsForAdmin() });
    }
  );
  app2.get(
    "/api/admin/auctions/:id",
    requireAdminAuth,
    requireAdminPermission("auctions.manage"),
    (req, res) => {
      const room = auctionEngine.getRoomStateForAdmin(String(req.params.id));
      if (!room) {
        res.status(404).json({ error: "Auction room not found." });
        return;
      }
      res.json({ room });
    }
  );
  app2.post(
    "/api/admin/auctions/:id/pause",
    requireAdminAuth,
    requireAdminPermission("auctions.manage"),
    (req, res) => {
      try {
        const room = auctionEngine.pauseAuction(String(req.params.id), void 0, true);
        arenaStore.recordAudit({
          actorAdminId: req.admin.id,
          actorEmail: req.admin.email,
          actorRole: req.admin.roleName,
          action: "ADMIN_AUCTION_PAUSED",
          targetType: "auction_room",
          targetId: room.summary.id,
          severity: "warning",
          summary: `Administrator paused live auction ${room.summary.roomCode} (${room.summary.title}).`,
          metadata: { roomCode: room.summary.roomCode }
        });
        res.json({ room });
      } catch (err) {
        res.status(400).json({ error: translateAuctionError(err) });
      }
    }
  );
  app2.post(
    "/api/admin/auctions/:id/resume",
    requireAdminAuth,
    requireAdminPermission("auctions.manage"),
    (req, res) => {
      try {
        const room = auctionEngine.resumeAuction(String(req.params.id), void 0, true);
        arenaStore.recordAudit({
          actorAdminId: req.admin.id,
          actorEmail: req.admin.email,
          actorRole: req.admin.roleName,
          action: "ADMIN_AUCTION_RESUMED",
          targetType: "auction_room",
          targetId: room.summary.id,
          severity: "info",
          summary: `Administrator resumed auction ${room.summary.roomCode}.`,
          metadata: { roomCode: room.summary.roomCode }
        });
        res.json({ room });
      } catch (err) {
        res.status(400).json({ error: translateAuctionError(err) });
      }
    }
  );
  app2.post(
    "/api/admin/auctions/:id/complete",
    requireAdminAuth,
    requireAdminPermission("auctions.manage"),
    (req, res) => {
      try {
        const room = auctionEngine.forceCompleteAuctionByAdmin(String(req.params.id));
        arenaStore.recordAudit({
          actorAdminId: req.admin.id,
          actorEmail: req.admin.email,
          actorRole: req.admin.roleName,
          action: "ADMIN_AUCTION_COMPLETED",
          targetType: "auction_room",
          targetId: room.summary.id,
          severity: "critical",
          summary: `Administrator finalized auction ${room.summary.roomCode} early.`,
          metadata: { roomCode: room.summary.roomCode }
        });
        res.json({ room });
      } catch (err) {
        res.status(400).json({ error: translateAuctionError(err) });
      }
    }
  );
  app2.patch(
    "/api/admin/auctions/:id/economy",
    requireAdminAuth,
    requireAdminPermission("auctions.manage"),
    (req, res) => {
      try {
        const b = req.body ?? {};
        if (b.currency !== void 0 && !isSupportedAuctionCurrency(b.currency)) {
          res.status(400).json({ error: "Unsupported auction currency code." });
          return;
        }
        const wantsPurseChange = b.startingPurse !== void 0 || b.franchisePurseOverrides !== void 0;
        if (wantsPurseChange && req.admin.roleSlug !== "super_admin") {
          res.status(403).json({
            error: "Only a Super Admin can modify auction room or franchise purses."
          });
          return;
        }
        if (b.startingPurse !== void 0 && (typeof b.startingPurse !== "number" || !Number.isFinite(b.startingPurse) || b.startingPurse < 5e5 || b.startingPurse > 5e10)) {
          res.status(400).json({
            error: "Starting purse must be between 500,000 and 50,000,000,000."
          });
          return;
        }
        let validatedOverrides;
        if (b.franchisePurseOverrides !== void 0) {
          if (!b.franchisePurseOverrides || typeof b.franchisePurseOverrides !== "object" || Array.isArray(b.franchisePurseOverrides)) {
            res.status(400).json({ error: "Invalid franchisePurseOverrides payload." });
            return;
          }
          validatedOverrides = {};
          for (const [franchiseId, amount] of Object.entries(b.franchisePurseOverrides)) {
            if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0 || amount > 5e10) {
              res.status(400).json({
                error: "Each franchise purse override must be between 0 and 50,000,000,000."
              });
              return;
            }
            validatedOverrides[franchiseId] = amount;
          }
        }
        const room = auctionEngine.adminUpdateRoomEconomy(String(req.params.id), {
          currency: typeof b.currency === "string" ? b.currency.trim().toUpperCase() : void 0,
          startingPurse: typeof b.startingPurse === "number" ? b.startingPurse : void 0,
          franchisePurseOverrides: validatedOverrides
        });
        arenaStore.recordAudit({
          actorAdminId: req.admin.id,
          actorEmail: req.admin.email,
          actorRole: req.admin.roleName,
          action: "ADMIN_ROOM_ECONOMY_UPDATED",
          targetType: "auction_room",
          targetId: room.summary.id,
          severity: "warning",
          summary: `Administrator updated economy for room ${room.summary.roomCode} (${room.rules.currency}).`,
          metadata: {
            roomCode: room.summary.roomCode,
            currency: room.rules.currency,
            startingPurse: room.rules.startingPurse,
            overrideCount: validatedOverrides ? Object.keys(validatedOverrides).length : 0
          }
        });
        res.json({ room });
      } catch (err) {
        res.status(400).json({ error: translateAuctionError(err) });
      }
    }
  );
  app2.post(
    "/api/admin/auctions/:id/franchises",
    requireAdminAuth,
    requireAdminPermission("auctions.manage"),
    (req, res) => {
      if (req.admin.roleSlug !== "super_admin") {
        res.status(403).json({ error: "Only a Super Admin can add teams to an auction room." });
        return;
      }
      const b = req.body ?? {};
      if (typeof b.franchiseName !== "string" || b.franchiseName.trim().length < 2) {
        res.status(400).json({ error: "Team name must be between 2 and 40 characters." });
        return;
      }
      if (b.startingPurse !== void 0 && (typeof b.startingPurse !== "number" || !Number.isFinite(b.startingPurse) || b.startingPurse < 5e5 || b.startingPurse > 5e10)) {
        res.status(400).json({ error: "Starting purse must be between 500,000 and 50,000,000,000." });
        return;
      }
      try {
        const room = auctionEngine.adminAddFranchise(String(req.params.id), {
          franchiseName: b.franchiseName,
          city: typeof b.city === "string" ? b.city : void 0,
          accentHex: typeof b.accentHex === "string" ? b.accentHex : void 0,
          startingPurse: typeof b.startingPurse === "number" ? b.startingPurse : void 0
        });
        arenaStore.recordAudit({
          actorAdminId: req.admin.id,
          actorEmail: req.admin.email,
          actorRole: req.admin.roleName,
          action: "ADMIN_FRANCHISE_ADDED",
          targetType: "auction_room",
          targetId: room.summary.id,
          severity: "info",
          summary: `Super Admin added team "${b.franchiseName.trim()}" to room ${room.summary.roomCode}.`,
          metadata: { roomCode: room.summary.roomCode, teamCount: room.franchises.length }
        });
        res.status(201).json({ room });
      } catch (err) {
        const code = err instanceof Error ? err.message : "";
        const status = code === "FRANCHISE_NAME_TAKEN" || code === "MAX_FRANCHISES_REACHED" ? 409 : 400;
        res.status(status).json({ error: translateAuctionError(err) });
      }
    }
  );
  app2.patch(
    "/api/admin/auctions/:id/franchises/:franchiseId",
    requireAdminAuth,
    requireAdminPermission("auctions.manage"),
    (req, res) => {
      if (req.admin.roleSlug !== "super_admin") {
        res.status(403).json({ error: "Only a Super Admin can rename teams in an auction room." });
        return;
      }
      const b = req.body ?? {};
      try {
        const room = auctionEngine.adminRenameFranchise(
          String(req.params.id),
          String(req.params.franchiseId),
          {
            franchiseName: typeof b.franchiseName === "string" ? b.franchiseName : void 0,
            city: typeof b.city === "string" ? b.city : void 0,
            accentHex: typeof b.accentHex === "string" ? b.accentHex : void 0
          }
        );
        arenaStore.recordAudit({
          actorAdminId: req.admin.id,
          actorEmail: req.admin.email,
          actorRole: req.admin.roleName,
          action: "ADMIN_FRANCHISE_RENAMED",
          targetType: "auction_room",
          targetId: room.summary.id,
          severity: "info",
          summary: `Super Admin updated team ${String(req.params.franchiseId)} in room ${room.summary.roomCode}.`,
          metadata: {
            roomCode: room.summary.roomCode,
            franchiseId: String(req.params.franchiseId),
            franchiseName: typeof b.franchiseName === "string" ? b.franchiseName.trim() : void 0
          }
        });
        res.json({ room });
      } catch (err) {
        const code = err instanceof Error ? err.message : "";
        const status = code === "FRANCHISE_NAME_TAKEN" ? 409 : code === "FRANCHISE_NOT_FOUND" ? 404 : 400;
        res.status(status).json({ error: translateAuctionError(err) });
      }
    }
  );
  app2.get(
    "/api/admin/challenges",
    requireAdminAuth,
    requireAdminPermission("auctions.manage"),
    (_req, res) => {
      res.json({ challenges: auctionEngine.listChallenges(true) });
    }
  );
  app2.post(
    "/api/admin/challenges",
    requireAdminAuth,
    requireAdminPermission("auctions.manage"),
    (req, res) => {
      const b = req.body ?? {};
      if (typeof b.name !== "string" || b.name.trim().length < 3) {
        res.status(400).json({ error: "Challenge name must be at least 3 characters." });
        return;
      }
      const created = auctionEngine.createChallengeByAdmin({
        name: b.name.trim(),
        description: typeof b.description === "string" ? b.description.trim() : "Custom admin-designed challenge.",
        coverTheme: b.coverTheme || "navy-gold",
        difficulty: b.difficulty || "Normal",
        auctionFormat: b.auctionFormat || "custom",
        leagueCode: b.leagueCode || "IND",
        leagueName: b.leagueName || "Premier Heritage League",
        startingPurse: Number(b.startingPurse) || 4e6,
        currency: b.currency || "USD",
        minSquadSize: Number(b.minSquadSize) || 2,
        maxSquadSize: Number(b.maxSquadSize) || 5,
        maxOverseas: Number(b.maxOverseas) || 3,
        franchiseCount: Number(b.franchiseCount) || 4,
        bidTimerSeconds: Number(b.bidTimerSeconds) || 14,
        aiDifficulty: b.aiDifficulty || b.difficulty || "Normal",
        playerPoolRule: b.playerPoolRule || "all",
        tierRestrictions: Array.isArray(b.tierRestrictions) ? b.tierRestrictions : [],
        minRoleRequirements: b.minRoleRequirements || {},
        objectives: Array.isArray(b.objectives) && b.objectives.length > 0 ? b.objectives : [{ id: `obj-${Date.now()}`, label: "Sign at least 2 players", type: "min_squad_size", targetValue: 2 }],
        rewardXp: Number(b.rewardXp) || 350,
        rewardReputation: Number(b.rewardReputation) || 150,
        rewardTitle: typeof b.rewardTitle === "string" && b.rewardTitle.trim() ? b.rewardTitle.trim() : "Arena Challenger",
        isActive: b.isActive !== false,
        isReplayable: b.isReplayable !== false,
        availableFrom: b.availableFrom || null,
        availableUntil: b.availableUntil || null
      });
      arenaStore.recordAudit({
        actorAdminId: req.admin.id,
        actorEmail: req.admin.email,
        actorRole: req.admin.roleName,
        action: "ADMIN_CHALLENGE_CREATED",
        targetType: "challenge_definition",
        targetId: created.id,
        severity: "info",
        summary: `Created challenge ${created.code}: "${created.name}".`,
        metadata: { code: created.code, difficulty: created.difficulty }
      });
      res.status(201).json({ challenge: created });
    }
  );
  app2.patch(
    "/api/admin/challenges/:id",
    requireAdminAuth,
    requireAdminPermission("auctions.manage"),
    (req, res) => {
      const updated = auctionEngine.updateChallengeByAdmin(String(req.params.id), req.body ?? {});
      if (!updated) {
        res.status(404).json({ error: "Challenge not found." });
        return;
      }
      arenaStore.recordAudit({
        actorAdminId: req.admin.id,
        actorEmail: req.admin.email,
        actorRole: req.admin.roleName,
        action: "ADMIN_CHALLENGE_UPDATED",
        targetType: "challenge_definition",
        targetId: updated.id,
        severity: "info",
        summary: `Updated challenge ${updated.code} (${updated.isActive ? "active" : "disabled"}).`,
        metadata: { code: updated.code, isActive: updated.isActive }
      });
      res.json({ challenge: updated });
    }
  );
  app2.get(
    "/api/admin/ai-management",
    requireAdminAuth,
    requireAdminPermission("auctions.manage"),
    (req, res) => {
      const personaId = typeof req.query.personaId === "string" ? req.query.personaId : void 0;
      const action = typeof req.query.action === "string" ? req.query.action : void 0;
      res.json({
        personas: aiPersonalityService.listPersonas(true),
        difficultyConfigs: aiPersonalityService.listDifficultyConfigs(),
        valuationWeights: aiPersonalityService.getValuationWeights(),
        strategyConfig: aiPersonalityService.getStrategyConfig(),
        aiMetrics: aiPerformanceService.getPersonaPerformanceMetrics(),
        decisionLogs: aiPerformanceService.listDecisionLogs({ personaId, action, limit: 80 }),
        auctionHistories: aiPerformanceService.listAuctionHistories(40)
      });
    }
  );
  app2.post(
    "/api/admin/ai-management/personas",
    requireAdminAuth,
    requireAdminPermission("auctions.manage"),
    (req, res) => {
      const b = req.body ?? {};
      if (typeof b.name !== "string" || b.name.trim().length < 2) {
        res.status(400).json({ error: "Persona name must be at least 2 characters." });
        return;
      }
      const created = aiPersonalityService.createPersona({
        code: typeof b.code === "string" && b.code.trim() ? b.code.trim().toUpperCase() : `CUSTOM_${Date.now()}`,
        name: b.name.trim(),
        archetype: typeof b.archetype === "string" && b.archetype.trim() ? b.archetype.trim() : "Custom Tactician",
        description: typeof b.description === "string" ? b.description.trim() : "Custom AI bidding personality.",
        riskTolerance: Number(b.riskTolerance ?? 0.55),
        biddingAggression: Number(b.biddingAggression ?? 0.55),
        budgetDiscipline: Number(b.budgetDiscipline ?? 0.65),
        biddingWarPropensity: Number(b.biddingWarPropensity ?? 0.45),
        overpayLimitPct: Number(b.overpayLimitPct ?? 12),
        shortTermVsLongTerm: Number(b.shortTermVsLongTerm ?? 0.5),
        preferredAgeMin: Number(b.preferredAgeMin ?? 21),
        preferredAgeMax: Number(b.preferredAgeMax ?? 33),
        preferredTiers: Array.isArray(b.preferredTiers) && b.preferredTiers.length > 0 ? b.preferredTiers : ["Elite", "Rare"],
        roleWeights: b.roleWeights ?? {
          Batter: 1.05,
          "Wicketkeeper Batter": 1.05,
          "Batting All-rounder": 1.1,
          "Bowling All-rounder": 1.1,
          "Fast Bowler": 1.1,
          "Spin Bowler": 1.05
        },
        overseasWeight: Number(b.overseasWeight ?? 1.05),
        potentialWeight: Number(b.potentialWeight ?? 1),
        formWeight: Number(b.formWeight ?? 1.05),
        experienceWeight: Number(b.experienceWeight ?? 1),
        isActive: b.isActive !== false
      });
      arenaStore.recordAudit({
        actorAdminId: req.admin.id,
        actorEmail: req.admin.email,
        actorRole: req.admin.roleName,
        action: "AI_PERSONA_CREATED",
        targetType: "ai_persona",
        targetId: created.id,
        severity: "info",
        summary: `Created AI persona "${created.name}" (${created.archetype}).`,
        metadata: { code: created.code }
      });
      res.status(201).json({ persona: created });
    }
  );
  app2.patch(
    "/api/admin/ai-management/personas/:id",
    requireAdminAuth,
    requireAdminPermission("auctions.manage"),
    (req, res) => {
      const updated = aiPersonalityService.updatePersona(String(req.params.id), req.body ?? {});
      if (!updated) {
        res.status(404).json({ error: "AI persona not found." });
        return;
      }
      arenaStore.recordAudit({
        actorAdminId: req.admin.id,
        actorEmail: req.admin.email,
        actorRole: req.admin.roleName,
        action: "AI_PERSONA_UPDATED",
        targetType: "ai_persona",
        targetId: updated.id,
        severity: "info",
        summary: `Updated AI persona "${updated.name}" (active: ${updated.isActive}).`,
        metadata: { aggression: updated.biddingAggression, discipline: updated.budgetDiscipline }
      });
      res.json({ persona: updated });
    }
  );
  app2.patch(
    "/api/admin/ai-management/difficulty/:level",
    requireAdminAuth,
    requireAdminPermission("auctions.manage"),
    (req, res) => {
      const level = String(req.params.level);
      if (!["Easy", "Normal", "Hard", "Expert"].includes(level)) {
        res.status(400).json({ error: "Invalid difficulty tier." });
        return;
      }
      const updated = aiPersonalityService.updateDifficultyConfig(level, req.body ?? {}, req.admin.email);
      arenaStore.recordAudit({
        actorAdminId: req.admin.id,
        actorEmail: req.admin.email,
        actorRole: req.admin.roleName,
        action: "AI_DIFFICULTY_UPDATED",
        targetType: "ai_difficulty",
        targetId: level,
        severity: "info",
        summary: `Updated ${level} AI difficulty tuning (accuracy ${updated.valuationAccuracy}).`,
        metadata: { accuracy: updated.valuationAccuracy, noise: updated.valuationNoisePct }
      });
      res.json({ difficultyConfig: updated });
    }
  );
  app2.patch(
    "/api/admin/ai-management/valuation",
    requireAdminAuth,
    requireAdminPermission("auctions.manage"),
    (req, res) => {
      const updated = aiPersonalityService.updateValuationWeights(req.body ?? {}, req.admin.email);
      arenaStore.recordAudit({
        actorAdminId: req.admin.id,
        actorEmail: req.admin.email,
        actorRole: req.admin.roleName,
        action: "AI_VALUATION_WEIGHTS_UPDATED",
        targetType: "ai_valuation_weights",
        targetId: "global",
        severity: "info",
        summary: "Updated global AI player valuation weights and scarcity multipliers.",
        metadata: { scarcityMultiplier: updated.scarcityMultiplier, squadNeedBoost: updated.squadNeedBoost }
      });
      res.json({ valuationWeights: updated });
    }
  );
  app2.patch(
    "/api/admin/ai-management/strategies",
    requireAdminAuth,
    requireAdminPermission("auctions.manage"),
    (req, res) => {
      const updated = aiPersonalityService.updateStrategyConfig(req.body ?? {}, req.admin.email);
      arenaStore.recordAudit({
        actorAdminId: req.admin.id,
        actorEmail: req.admin.email,
        actorRole: req.admin.roleName,
        action: "AI_STRATEGY_RULES_UPDATED",
        targetType: "ai_strategy",
        targetId: "global",
        severity: "info",
        summary: "Updated AI squad depth targets and phase adaptation thresholds.",
        metadata: { earlyPhasePurseCapPct: updated.earlyPhasePurseCapPct }
      });
      res.json({ strategyConfig: updated });
    }
  );
  app2.get(
    "/api/admin/game-hub",
    requireAdminAuth,
    requireAdminPermission("announcements.manage"),
    (_req, res) => {
      const { items: publishedPlayers } = playerStore.queryPublicPlayers({
        category: "all",
        page: 1,
        pageSize: 60
      });
      res.json({
        homeConfig: gameHubStore.getHomeConfig(),
        events: gameHubStore.listEvents(true),
        challenges: auctionEngine.listChallenges(true),
        availablePlayers: publishedPlayers.map((p) => ({
          id: p.id,
          fullName: p.fullName,
          nationality: p.nationality,
          primaryRole: p.primaryRole,
          overallRating: p.ratings.overallRating,
          tier: p.market.playerTier
        }))
      });
    }
  );
  app2.patch(
    "/api/admin/game-hub",
    requireAdminAuth,
    requireAdminPermission("announcements.manage"),
    (req, res) => {
      const body = req.body ?? {};
      const validLobbyModes = /* @__PURE__ */ new Set([
        "career",
        "auction",
        "tournament",
        "multiplayer",
        "challenge",
        "custom",
        "franchise",
        "records"
      ]);
      const sanitizedPatch = { ...body };
      if (Array.isArray(body.featuredPlayerIds)) {
        sanitizedPatch.featuredPlayerIds = body.featuredPlayerIds.filter((id) => typeof id === "string" && id.trim().length > 0).slice(0, 6);
      }
      if (Array.isArray(body.visibleLobbyModes)) {
        const filtered = body.visibleLobbyModes.filter(
          (m) => typeof m === "string" && validLobbyModes.has(m)
        );
        if (filtered.length > 0) {
          sanitizedPatch.visibleLobbyModes = filtered;
        }
      }
      if (typeof body.heroBackdropUrl === "string") {
        const trimmed = body.heroBackdropUrl.trim();
        sanitizedPatch.heroBackdropUrl = trimmed.startsWith("/src/assets/images/") ? trimmed : "/src/assets/images/hero_stadium_twilight_1797259581759.jpg";
      }
      const updated = gameHubStore.updateHomeConfig(sanitizedPatch, req.admin.email);
      arenaStore.recordAudit({
        actorAdminId: req.admin.id,
        actorEmail: req.admin.email,
        actorRole: req.admin.roleName,
        action: "ADMIN_GAME_HUB_CONFIG_UPDATED",
        targetType: "game_home_config",
        targetId: "default",
        severity: "info",
        summary: "Updated Main Game Hub home hero, featured players, mode visibility, and promo layout.",
        metadata: {
          featuredChallengeId: updated.featuredChallengeId,
          featuredPlayersCount: updated.featuredPlayerIds?.length ?? 0
        }
      });
      res.json({ homeConfig: updated });
    }
  );
  app2.post(
    "/api/admin/game-hub/events",
    requireAdminAuth,
    requireAdminPermission("announcements.manage"),
    (req, res) => {
      const b = req.body ?? {};
      if (typeof b.title !== "string" || b.title.trim().length < 3) {
        res.status(400).json({ error: "Event title must be at least 3 characters." });
        return;
      }
      const created = gameHubStore.createEvent({
        code: typeof b.code === "string" && b.code.trim() ? b.code.trim().toUpperCase() : `EVT-${Date.now().toString().slice(-4)}`,
        eventType: b.eventType || "limited_event",
        title: b.title.trim(),
        subtitle: typeof b.subtitle === "string" ? b.subtitle.trim() : "Arena Event",
        description: typeof b.description === "string" ? b.description.trim() : "",
        rewardSummary: typeof b.rewardSummary === "string" ? b.rewardSummary.trim() : "Bonus Career XP",
        targetRoute: typeof b.targetRoute === "string" && b.targetRoute.startsWith("/") ? b.targetRoute : "/challenges",
        challengeId: typeof b.challengeId === "string" && b.challengeId ? b.challengeId : null,
        startsAt: b.startsAt || (/* @__PURE__ */ new Date()).toISOString(),
        endsAt: b.endsAt || null,
        isActive: b.isActive !== false,
        priority: Number(b.priority ?? 5)
      });
      res.status(201).json({ event: created });
    }
  );
  app2.patch(
    "/api/admin/game-hub/events/:id",
    requireAdminAuth,
    requireAdminPermission("announcements.manage"),
    (req, res) => {
      const updated = gameHubStore.updateEvent(String(req.params.id), req.body ?? {});
      if (!updated) {
        res.status(404).json({ error: "Event not found." });
        return;
      }
      res.json({ event: updated });
    }
  );
  app2.post(
    "/api/admin/game-hub/notifications/broadcast",
    requireAdminAuth,
    requireAdminPermission("announcements.manage"),
    (req, res) => {
      const { title, message, category, actionRoute, actionLabel } = req.body ?? {};
      if (typeof title !== "string" || !title.trim() || typeof message !== "string" || !message.trim()) {
        res.status(400).json({ error: "Notification title and message are required." });
        return;
      }
      const created = gameHubStore.pushNotification({
        userId: null,
        category: category || "event",
        title: title.trim(),
        message: message.trim(),
        actionRoute: typeof actionRoute === "string" && actionRoute.startsWith("/") ? actionRoute : "/home",
        actionLabel: typeof actionLabel === "string" && actionLabel.trim() ? actionLabel.trim() : "Open Hub"
      });
      arenaStore.recordAudit({
        actorAdminId: req.admin.id,
        actorEmail: req.admin.email,
        actorRole: req.admin.roleName,
        action: "ADMIN_BROADCAST_NOTIFICATION",
        targetType: "game_notification",
        targetId: created.id,
        severity: "info",
        summary: `Broadcast clubhouse notification "${created.title}".`,
        metadata: { category: created.category }
      });
      res.status(201).json({ notification: created });
    }
  );
  app2.get(
    "/api/admin/analytics",
    requireAdminAuth,
    requireAdminPermission("analytics.read"),
    (_req, res) => {
      res.json(gameHubStore.getAdminAnalytics());
    }
  );
  app2.get("/api/franchise/overview", requirePlayerAuth, (req, res) => {
    res.json(franchiseHqStore.getOverviewData(req.player));
  });
  app2.get("/api/franchise/squad", requirePlayerAuth, (req, res) => {
    const overview = franchiseHqStore.getOverviewData(req.player);
    const roleFilter = typeof req.query.role === "string" ? req.query.role : "all";
    const nationalityFilter = typeof req.query.overseas === "string" ? req.query.overseas : "all";
    const tierFilter = typeof req.query.tier === "string" ? req.query.tier : "all";
    const search = typeof req.query.search === "string" ? req.query.search.trim().toLowerCase() : "";
    const sortBy = typeof req.query.sortBy === "string" ? req.query.sortBy : "rating";
    let items = [...overview.activeAssignments];
    if (roleFilter !== "all") {
      items = items.filter((a) => a.player.primaryRole === roleFilter);
    }
    if (nationalityFilter !== "all") {
      items = items.filter((a) => a.player.market.overseasClassification === nationalityFilter);
    }
    if (tierFilter !== "all") {
      items = items.filter((a) => a.player.market.playerTier === tierFilter);
    }
    if (search) {
      items = items.filter(
        (a) => `${a.player.fullName} ${a.player.nationality} ${a.player.primaryRole}`.toLowerCase().includes(search)
      );
    }
    items.sort((a, b) => {
      if (sortBy === "price") return b.purchasePrice - a.purchasePrice;
      if (sortBy === "age") return a.player.age - b.player.age;
      if (sortBy === "form") return b.player.form.currentForm - a.player.form.currentForm;
      if (sortBy === "role") return a.player.primaryRole.localeCompare(b.player.primaryRole);
      return b.player.ratings.overallRating - a.player.ratings.overallRating;
    });
    res.json({
      assignments: items,
      totalActiveCount: overview.activeAssignments.length,
      leagueRules: overview.leagueRules,
      balanceReport: overview.balanceReport,
      financialSummary: overview.financialSummary
    });
  });
  app2.get("/api/franchise/squad/:playerId", requirePlayerAuth, (req, res) => {
    const target = franchiseHqStore.getAssignmentByPlayerOrId(req.player.id, String(req.params.playerId));
    if (!target) {
      res.status(404).json({ error: "Assigned franchise player not found." });
      return;
    }
    const overview = franchiseHqStore.getOverviewData(req.player);
    res.json({
      assignment: target,
      leagueRules: overview.leagueRules,
      inDefaultLineup: Boolean(
        overview.activeLineup?.slots.some((s) => s.assignmentId === target.id)
      )
    });
  });
  app2.get("/api/franchise/playing-xi", requirePlayerAuth, (req, res) => {
    const overview = franchiseHqStore.getOverviewData(req.player);
    res.json({
      lineups: overview.lineups,
      activeLineup: overview.activeLineup,
      activeAssignments: overview.activeAssignments,
      leagueRules: overview.leagueRules,
      balanceReport: overview.balanceReport
    });
  });
  app2.post("/api/franchise/playing-xi", requirePlayerAuth, (req, res) => {
    const b = req.body ?? {};
    if (typeof b.name !== "string" || !Array.isArray(b.slots)) {
      res.status(400).json({ error: "Lineup name and slots array are required." });
      return;
    }
    try {
      const lineup = franchiseHqStore.savePlayingXI(req.player.id, {
        id: typeof b.id === "string" ? b.id : void 0,
        name: b.name,
        leagueCode: typeof b.leagueCode === "string" && b.leagueCode ? b.leagueCode : "AUS",
        isDefault: Boolean(b.isDefault),
        slots: b.slots,
        substituteAssignmentIds: Array.isArray(b.substituteAssignmentIds) ? b.substituteAssignmentIds : [],
        impactAssignmentId: typeof b.impactAssignmentId === "string" && b.impactAssignmentId ? b.impactAssignmentId : null
      });
      res.status(201).json({
        lineup,
        overview: franchiseHqStore.getOverviewData(req.player)
      });
    } catch (err) {
      const errObj = err;
      res.status(400).json({
        error: errObj.message || "Playing XI validation failed.",
        validationErrors: errObj.validationErrors ?? [errObj.message]
      });
    }
  });
  app2.get("/api/franchise/strategy", requirePlayerAuth, (req, res) => {
    const overview = franchiseHqStore.getOverviewData(req.player);
    res.json({
      strategy: overview.strategy,
      chemistryReport: overview.chemistryReport,
      balanceReport: overview.balanceReport,
      leagueRules: overview.leagueRules
    });
  });
  app2.put("/api/franchise/strategy", requirePlayerAuth, (req, res) => {
    const b = req.body ?? {};
    const validBatting = ["Aggressive", "Balanced", "Conservative"];
    const validBowling = ["Pace-focused", "Spin-focused", "Balanced"];
    const validPhilosophy = ["Youth development", "Experienced", "Balanced", "Star-driven"];
    if (b.battingApproach && !validBatting.includes(b.battingApproach)) {
      res.status(400).json({ error: "Invalid batting approach." });
      return;
    }
    if (b.bowlingApproach && !validBowling.includes(b.bowlingApproach)) {
      res.status(400).json({ error: "Invalid bowling approach." });
      return;
    }
    if (b.teamPhilosophy && !validPhilosophy.includes(b.teamPhilosophy)) {
      res.status(400).json({ error: "Invalid team philosophy." });
      return;
    }
    const updated = franchiseHqStore.updateStrategy(req.player.id, {
      leagueCode: typeof b.leagueCode === "string" ? b.leagueCode : void 0,
      battingApproach: b.battingApproach,
      bowlingApproach: b.bowlingApproach,
      teamPhilosophy: b.teamPhilosophy,
      powerplayNote: typeof b.powerplayNote === "string" ? b.powerplayNote : void 0,
      deathOversNote: typeof b.deathOversNote === "string" ? b.deathOversNote : void 0
    });
    const overview = franchiseHqStore.getOverviewData(req.player);
    res.json({
      strategy: updated,
      chemistryReport: overview.chemistryReport
    });
  });
  app2.get("/api/franchise/finances", requirePlayerAuth, (req, res) => {
    const overview = franchiseHqStore.getOverviewData(req.player);
    res.json({
      financialSummary: overview.financialSummary,
      transactions: overview.transactions,
      leagueRules: overview.leagueRules,
      activeAssignments: overview.activeAssignments
    });
  });
  app2.get("/api/franchise/transactions", requirePlayerAuth, (req, res) => {
    const overview = franchiseHqStore.getOverviewData(req.player);
    res.json({
      transactions: overview.transactions,
      releasedHistory: overview.releasedHistory,
      activeAssignments: overview.activeAssignments,
      financialSummary: overview.financialSummary,
      leagueRules: overview.leagueRules
    });
  });
  app2.post("/api/franchise/release", requirePlayerAuth, (req, res) => {
    const { assignmentId, reason } = req.body ?? {};
    if (typeof assignmentId !== "string" || !assignmentId) {
      res.status(400).json({ error: "assignmentId is required." });
      return;
    }
    try {
      const result = franchiseHqStore.releasePlayer(
        req.player.id,
        assignmentId,
        typeof reason === "string" ? reason : "Squad optimization release"
      );
      gameHubStore.pushNotification({
        userId: req.player.id,
        category: "system",
        title: `Player Released: ${result.release.playerName}`,
        message: `${result.release.playerName} released from active roster with ${result.release.refundAmount.toLocaleString()} purse refund credited.`,
        actionRoute: "/franchise/transactions",
        actionLabel: "View Ledger"
      });
      res.json({
        release: result.release,
        overview: franchiseHqStore.getOverviewData(req.player)
      });
    } catch (err) {
      const code = err instanceof Error ? err.message : "";
      const msg = code === "PLAYER_RELEASE_DISABLED" ? "Player releases are currently disabled by league squad rules." : code === "ASSIGNMENT_NOT_FOUND" ? "Active squad player not found." : "Unable to process player release.";
      res.status(400).json({ error: msg });
    }
  });
  app2.get("/api/franchise/history", requirePlayerAuth, (req, res) => {
    const overview = franchiseHqStore.getOverviewData(req.player);
    res.json({
      recentAuctions: overview.recentAuctions,
      allAssignments: franchiseHqStore.listAllAssignments(req.player.id),
      releasedHistory: overview.releasedHistory,
      transactions: overview.transactions,
      seasonObjectives: overview.seasonObjectives
    });
  });
  app2.get(
    "/api/admin/franchises",
    requireAdminAuth,
    requireAdminPermission("franchises.manage"),
    (_req, res) => {
      res.json({
        franchises: franchiseHqStore.listAdminFranchises(),
        squadRules: franchiseHqStore.listLeagueSquadRules()
      });
    }
  );
  app2.get(
    "/api/admin/franchises/:franchiseId",
    requireAdminAuth,
    requireAdminPermission("franchises.manage"),
    (req, res) => {
      const detail = franchiseHqStore.getAdminFranchiseDetail(String(req.params.franchiseId));
      if (!detail) {
        res.status(404).json({ error: "Franchise not found." });
        return;
      }
      res.json({ franchise: detail });
    }
  );
  app2.post(
    "/api/admin/franchises/:franchiseId/adjust-purse",
    requireAdminAuth,
    requireAdminPermission("franchises.manage"),
    (req, res) => {
      const { deltaAmount, notes } = req.body ?? {};
      if (typeof deltaAmount !== "number" || Number.isNaN(deltaAmount)) {
        res.status(400).json({ error: "Numeric deltaAmount is required." });
        return;
      }
      const userId = String(req.params.franchiseId);
      if (!arenaStore.getPlayerById(userId)) {
        res.status(404).json({ error: "Franchise not found." });
        return;
      }
      try {
        const purse = franchiseHqStore.adminAdjustFranchisePurse(
          userId,
          deltaAmount,
          typeof notes === "string" ? notes : "Admin purse adjustment"
        );
        arenaStore.recordAudit({
          actorAdminId: req.admin.id,
          actorEmail: req.admin.email,
          actorRole: req.admin.roleName,
          action: "ADMIN_FRANCHISE_PURSE_ADJUSTED",
          targetType: "franchise",
          targetId: userId,
          severity: "warning",
          summary: `Adjusted franchise purse by ${deltaAmount} (${notes || "Admin governance"}).`,
          metadata: { deltaAmount, balanceAfter: purse.remainingPurse }
        });
        res.json({ franchise: franchiseHqStore.getAdminFranchiseDetail(userId) });
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error && err.message === "NEGATIVE_PURSE_REJECTED" ? "Adjustment rejected: remaining purse cannot become negative." : "Unable to adjust franchise purse."
        });
      }
    }
  );
  app2.get(
    "/api/admin/squad-management",
    requireAdminAuth,
    requireAdminPermission("franchises.manage"),
    (_req, res) => {
      const franchises = franchiseHqStore.listAdminFranchises();
      const detailedIssues = franchises.filter((f) => f.alertsCount > 0 || !f.lineupReady).map((f) => {
        const detail = franchiseHqStore.getAdminFranchiseDetail(f.userId);
        return {
          ...f,
          alerts: detail?.balanceReport.alerts ?? [],
          lineupErrors: detail?.activeLineup?.validationErrors ?? ["No Playing XI submitted yet."]
        };
      });
      res.json({ franchises, detailedIssues, squadRules: franchiseHqStore.listLeagueSquadRules() });
    }
  );
  app2.get(
    "/api/admin/squad-rules",
    requireAdminAuth,
    requireAdminPermission("franchises.manage"),
    (_req, res) => {
      res.json({ rules: franchiseHqStore.listLeagueSquadRules() });
    }
  );
  app2.patch(
    "/api/admin/squad-rules/:leagueCode",
    requireAdminAuth,
    requireAdminPermission("franchises.manage"),
    (req, res) => {
      const updated = franchiseHqStore.updateLeagueSquadRule(
        String(req.params.leagueCode).toUpperCase(),
        req.body ?? {},
        req.admin.email
      );
      if (!updated) {
        res.status(404).json({ error: "League squad rule config not found." });
        return;
      }
      arenaStore.recordAudit({
        actorAdminId: req.admin.id,
        actorEmail: req.admin.email,
        actorRole: req.admin.roleName,
        action: "ADMIN_SQUAD_RULES_UPDATED",
        targetType: "squad_rule_config",
        targetId: updated.leagueCode,
        severity: "info",
        summary: `Updated squad & Playing XI rules for ${updated.leagueName} (min ${updated.minSquadSize}, max overseas ${updated.maxOverseas}).`,
        metadata: { leagueCode: updated.leagueCode, maxOverseas: updated.maxOverseas }
      });
      res.json({ rule: updated });
    }
  );
  app2.get(
    "/api/admin/auction-pacing",
    requireAdminAuth,
    requireAdminPermission("auctions.manage"),
    (_req, res) => {
      res.json({
        configs: pacingStore.listConfigs(),
        analytics: pacingStore.getAnalytics()
      });
    }
  );
  app2.patch(
    "/api/admin/auction-pacing/:preset",
    requireAdminAuth,
    requireAdminPermission("auctions.manage"),
    (req, res) => {
      const preset = String(req.params.preset);
      if (!["Quick", "Standard", "Extended", "Custom"].includes(preset)) {
        res.status(400).json({ error: "Invalid pacing preset." });
        return;
      }
      const updated = pacingStore.updateConfig(preset, req.body ?? {}, req.admin.email);
      arenaStore.recordAudit({
        actorAdminId: req.admin.id,
        actorEmail: req.admin.email,
        actorRole: req.admin.roleName,
        action: "ADMIN_AUCTION_PACING_UPDATED",
        targetType: "auction_pacing_config",
        targetId: preset,
        severity: "info",
        summary: `Updated ${preset} auction pacing (target ${updated.targetLotSeconds}s, bid response ${updated.bidResponseSeconds}s).`,
        metadata: {
          targetLotSeconds: updated.targetLotSeconds,
          bidResponseSeconds: updated.bidResponseSeconds
        }
      });
      res.json({ config: updated });
    }
  );
  app2.get(
    "/api/admin/pacing-analytics",
    requireAdminAuth,
    requireAdminPermission("analytics.read"),
    (_req, res) => {
      res.json({ analytics: pacingStore.getAnalytics() });
    }
  );
  app2.get("/api/venues", requirePlayerAuth, (_req, res) => {
    res.json({ venues: matchSimulationEngine.listVenues(false) });
  });
  app2.get("/api/tournaments", requirePlayerAuth, (req, res) => {
    res.json({
      tournaments: tournamentStore.listTournamentsForUser(req.player),
      venues: matchSimulationEngine.listVenues(false)
    });
  });
  app2.post("/api/tournaments", requirePlayerAuth, (req, res) => {
    const b = req.body ?? {};
    const validCricketFormats = ["T20", "T10", "ODI", "Test"];
    const validTournamentFormats = [
      "round_robin",
      "double_round_robin",
      "group_stage",
      "playoffs",
      "semi_final_final",
      "league_playoffs",
      "custom"
    ];
    const cricketFormat = validCricketFormats.includes(b.cricketFormat) ? b.cricketFormat : "T20";
    const tournamentFormat = validTournamentFormats.includes(b.tournamentFormat) ? b.tournamentFormat : "league_playoffs";
    const name = typeof b.name === "string" && b.name.trim().length >= 3 ? b.name.trim() : `${req.player.franchiseName || req.player.displayName} ${cricketFormat} Cup`;
    const tournament = tournamentStore.createTournamentByUser(req.player, {
      name,
      leagueCode: typeof b.leagueCode === "string" ? b.leagueCode : "AUS",
      cricketFormat,
      tournamentFormat,
      teamCount: typeof b.teamCount === "number" ? b.teamCount : 4,
      qualificationSlots: typeof b.qualificationSlots === "number" ? b.qualificationSlots : void 0,
      winPoints: typeof b.winPoints === "number" ? b.winPoints : void 0,
      tiePoints: typeof b.tiePoints === "number" ? b.tiePoints : void 0,
      tieBreakerOrder: Array.isArray(b.tieBreakerOrder) ? b.tieBreakerOrder : void 0
    });
    res.status(201).json({ tournament });
  });
  app2.get("/api/tournaments/:id", requirePlayerAuth, (req, res) => {
    try {
      const tournament = tournamentStore.getTournament(String(req.params.id), req.player.id);
      if (!tournament) {
        res.status(404).json({ error: "Tournament not found." });
        return;
      }
      res.json({ tournament });
    } catch (err) {
      if (err instanceof Error && err.message === "TOURNAMENT_FORBIDDEN") {
        res.status(403).json({ error: "You do not have access to this private tournament." });
        return;
      }
      res.status(400).json({ error: "Unable to load tournament." });
    }
  });
  app2.post("/api/tournaments/:id/enroll", requirePlayerAuth, (req, res) => {
    try {
      const tournament = tournamentStore.enrollUserInTournament(String(req.params.id), req.player);
      res.json({ tournament });
    } catch (err) {
      const code = err instanceof Error ? err.message : "";
      if (code === "TOURNAMENT_NOT_FOUND") {
        res.status(404).json({ error: "Tournament not found." });
        return;
      }
      if (code === "TOURNAMENT_FORBIDDEN") {
        res.status(403).json({ error: "You do not have permission to enroll in this tournament." });
        return;
      }
      res.status(409).json({
        error: "Cannot enroll after fixtures have started. Launch a new season tournament instead."
      });
    }
  });
  app2.post("/api/tournaments/:id/simulate-next", requirePlayerAuth, (req, res) => {
    try {
      const result = tournamentStore.simulateNextPendingMatch(String(req.params.id), req.player);
      res.json(result);
    } catch (err) {
      const code = err instanceof Error ? err.message : "";
      if (code === "TOURNAMENT_NOT_FOUND") {
        res.status(404).json({ error: "Tournament not found." });
        return;
      }
      if (code === "TOURNAMENT_FORBIDDEN" || code === "MATCH_FORBIDDEN") {
        res.status(403).json({ error: "You do not have permission to control this tournament." });
        return;
      }
      res.status(400).json({ error: "No pending fixtures remain in this tournament." });
    }
  });
  app2.get("/api/matches/:matchId", requirePlayerAuth, (req, res) => {
    try {
      const match = tournamentStore.getMatchCenterState(String(req.params.matchId), req.player);
      if (!match) {
        res.status(404).json({ error: "Match not found." });
        return;
      }
      const tournament = tournamentStore.getTournament(match.tournamentId, req.player.id);
      res.json({ match, tournament });
    } catch (err) {
      if (err instanceof Error && (err.message === "MATCH_FORBIDDEN" || err.message === "TOURNAMENT_FORBIDDEN")) {
        res.status(403).json({ error: "You do not have access to this private match." });
        return;
      }
      res.status(400).json({ error: "Unable to load match center." });
    }
  });
  app2.post("/api/matches/:matchId/simulate", requirePlayerAuth, (req, res) => {
    const b = req.body ?? {};
    const allowedActions = [
      "instant",
      "step_ball",
      "step_over",
      "step_innings",
      "set_mode",
      "set_tactics",
      "skip_to_end"
    ];
    if (!allowedActions.includes(b.action)) {
      res.status(400).json({ error: "Invalid simulation action." });
      return;
    }
    try {
      const result = tournamentStore.runMatchAction(String(req.params.matchId), req.player, {
        action: b.action,
        mode: b.mode,
        tactics: b.tactics
      });
      res.json(result);
    } catch (err) {
      const code = err instanceof Error ? err.message : "";
      if (code === "MATCH_NOT_FOUND") {
        res.status(404).json({ error: "Match not found." });
        return;
      }
      if (code === "MATCH_FORBIDDEN" || code === "TOURNAMENT_FORBIDDEN") {
        res.status(403).json({ error: "You do not have permission to control this match." });
        return;
      }
      if (code === "MATCH_ALREADY_LOCKED") {
        res.status(409).json({ error: "Completed match results are locked and immutable." });
        return;
      }
      if (code === "TACTICS_ONLY_BETWEEN_OVERS") {
        res.status(400).json({
          error: "Tactical overrides can only be applied before play starts or at the end of an over."
        });
        return;
      }
      res.status(400).json({ error: "Unable to advance match simulation." });
    }
  });
  app2.get(
    "/api/admin/tournaments",
    requireAdminAuth,
    requireAdminPermission("tournaments.manage"),
    (_req, res) => {
      res.json({ tournaments: tournamentStore.listTournamentsForAdmin() });
    }
  );
  app2.post(
    "/api/admin/tournaments",
    requireAdminAuth,
    requireAdminPermission("tournaments.manage"),
    (req, res) => {
      const b = req.body ?? {};
      if (typeof b.name !== "string" || b.name.trim().length < 3) {
        res.status(400).json({ error: "Tournament name must be at least 3 characters." });
        return;
      }
      const created = tournamentStore.createTournamentByAdmin({
        name: b.name.trim(),
        seasonLabel: typeof b.seasonLabel === "string" ? b.seasonLabel : "Season I",
        leagueCode: typeof b.leagueCode === "string" ? b.leagueCode : "AUS",
        cricketFormat: ["T20", "T10", "ODI", "Test"].includes(b.cricketFormat) ? b.cricketFormat : "T20",
        tournamentFormat: b.tournamentFormat || "league_playoffs",
        teamCount: typeof b.teamCount === "number" ? b.teamCount : 4,
        qualificationSlots: typeof b.qualificationSlots === "number" ? b.qualificationSlots : void 0,
        winPoints: typeof b.winPoints === "number" ? b.winPoints : 2,
        tiePoints: typeof b.tiePoints === "number" ? b.tiePoints : 1,
        tieBreakerOrder: Array.isArray(b.tieBreakerOrder) ? b.tieBreakerOrder : void 0
      });
      arenaStore.recordAudit({
        actorAdminId: req.admin.id,
        actorEmail: req.admin.email,
        actorRole: req.admin.roleName,
        action: "ADMIN_TOURNAMENT_CREATED",
        targetType: "tournament",
        targetId: created.id,
        severity: "info",
        summary: `Created ${created.cricketFormat} tournament "${created.name}" (${created.code}).`,
        metadata: { format: created.cricketFormat, tournamentFormat: created.tournamentFormat }
      });
      res.status(201).json({ tournament: created });
    }
  );
  app2.patch(
    "/api/admin/tournaments/:id",
    requireAdminAuth,
    requireAdminPermission("tournaments.manage"),
    (req, res) => {
      const updated = tournamentStore.updateTournamentByAdmin(String(req.params.id), req.body ?? {});
      if (!updated) {
        res.status(404).json({ error: "Tournament not found." });
        return;
      }
      arenaStore.recordAudit({
        actorAdminId: req.admin.id,
        actorEmail: req.admin.email,
        actorRole: req.admin.roleName,
        action: "ADMIN_TOURNAMENT_UPDATED",
        targetType: "tournament",
        targetId: updated.id,
        severity: "info",
        summary: `Updated tournament "${updated.name}" rules & standings config.`,
        metadata: { qualificationSlots: updated.qualificationSlots }
      });
      res.json({ tournament: updated });
    }
  );
  app2.post(
    "/api/admin/tournaments/:id/generate-fixtures",
    requireAdminAuth,
    requireAdminPermission("tournaments.manage"),
    (req, res) => {
      try {
        const updated = tournamentStore.regenerateFixturesByAdmin(String(req.params.id));
        arenaStore.recordAudit({
          actorAdminId: req.admin.id,
          actorEmail: req.admin.email,
          actorRole: req.admin.roleName,
          action: "ADMIN_TOURNAMENT_FIXTURES_REGENERATED",
          targetType: "tournament",
          targetId: updated.id,
          severity: "warning",
          summary: `Regenerated ${updated.matches.length} fixtures for "${updated.name}".`,
          metadata: { matchesCount: updated.matches.length }
        });
        res.json({ tournament: updated });
      } catch (err) {
        const code = err instanceof Error ? err.message : "";
        if (code === "TOURNAMENT_NOT_FOUND") {
          res.status(404).json({ error: "Tournament not found." });
          return;
        }
        res.status(409).json({
          error: "Cannot regenerate fixtures once matches have started or completed."
        });
      }
    }
  );
  app2.post(
    "/api/admin/tournaments/:id/archive",
    requireAdminAuth,
    requireAdminPermission("tournaments.manage"),
    (req, res) => {
      const archived = tournamentStore.archiveTournamentByAdmin(String(req.params.id));
      if (!archived) {
        res.status(404).json({ error: "Tournament not found." });
        return;
      }
      arenaStore.recordAudit({
        actorAdminId: req.admin.id,
        actorEmail: req.admin.email,
        actorRole: req.admin.roleName,
        action: "ADMIN_TOURNAMENT_ARCHIVED",
        targetType: "tournament",
        targetId: archived.id,
        severity: "warning",
        summary: `Archived tournament "${archived.name}".`,
        metadata: { code: archived.code }
      });
      res.json({ tournament: archived });
    }
  );
  app2.get(
    "/api/admin/matches/:matchId",
    requireAdminAuth,
    requireAdminPermission("tournaments.manage"),
    (req, res) => {
      const match = tournamentStore.getAdminMatchAuditDetail(String(req.params.matchId));
      if (!match) {
        res.status(404).json({ error: "Match not found." });
        return;
      }
      res.json({ match });
    }
  );
  app2.patch(
    "/api/admin/matches/:matchId",
    requireAdminAuth,
    requireAdminPermission("tournaments.manage"),
    (req, res) => {
      try {
        tournamentStore.assertMatchNotLockedForAdminEdit(String(req.params.matchId));
        res.json({ ok: true });
      } catch (err) {
        const code = err instanceof Error ? err.message : "";
        if (code === "MATCH_NOT_FOUND") {
          res.status(404).json({ error: "Match not found." });
          return;
        }
        res.status(409).json({
          error: "Completed match results are permanently locked and cannot be altered."
        });
      }
    }
  );
  app2.get(
    "/api/admin/venues",
    requireAdminAuth,
    requireAdminPermission("settings.manage"),
    (_req, res) => {
      res.json({ venues: matchSimulationEngine.listVenues(true) });
    }
  );
  app2.post(
    "/api/admin/venues",
    requireAdminAuth,
    requireAdminPermission("settings.manage"),
    (req, res) => {
      const b = req.body ?? {};
      if (typeof b.name !== "string" || b.name.trim().length < 3) {
        res.status(400).json({ error: "Venue name must be at least 3 characters." });
        return;
      }
      const created = matchSimulationEngine.createVenue({
        code: typeof b.code === "string" && b.code.trim() ? b.code.trim().toUpperCase().slice(0, 6) : "STAD",
        name: b.name.trim(),
        city: typeof b.city === "string" && b.city.trim() ? b.city.trim() : "Cricket City",
        country: typeof b.country === "string" && b.country.trim() ? b.country.trim() : "Global",
        pitchType: b.pitchType || "Balanced Deck",
        defaultWeather: b.defaultWeather || "Clear Skies",
        paceAssist: Number(b.paceAssist ?? 1),
        spinAssist: Number(b.spinAssist ?? 1),
        battingEase: Number(b.battingEase ?? 1),
        boundaryFactor: Number(b.boundaryFactor ?? 1),
        dewLikelihood: Number(b.dewLikelihood ?? 0.3),
        isActive: b.isActive !== false
      });
      arenaStore.recordAudit({
        actorAdminId: req.admin.id,
        actorEmail: req.admin.email,
        actorRole: req.admin.roleName,
        action: "ADMIN_VENUE_CREATED",
        targetType: "venue",
        targetId: created.id,
        severity: "info",
        summary: `Added stadium venue "${created.name}" (${created.pitchType}).`,
        metadata: { code: created.code, pitchType: created.pitchType }
      });
      res.status(201).json({ venue: created });
    }
  );
  app2.patch(
    "/api/admin/venues/:id",
    requireAdminAuth,
    requireAdminPermission("settings.manage"),
    (req, res) => {
      const updated = matchSimulationEngine.updateVenue(String(req.params.id), req.body ?? {});
      if (!updated) {
        res.status(404).json({ error: "Venue not found." });
        return;
      }
      res.json({ venue: updated });
    }
  );
  app2.get(
    "/api/admin/simulation-config",
    requireAdminAuth,
    requireAdminPermission("settings.manage"),
    (_req, res) => {
      res.json({
        config: matchSimulationEngine.getConfig(),
        venues: matchSimulationEngine.listVenues(true)
      });
    }
  );
  app2.patch(
    "/api/admin/simulation-config",
    requireAdminAuth,
    requireAdminPermission("settings.manage"),
    (req, res) => {
      const updated = matchSimulationEngine.updateGlobalConfig(req.body ?? {}, req.admin.email);
      arenaStore.recordAudit({
        actorAdminId: req.admin.id,
        actorEmail: req.admin.email,
        actorRole: req.admin.roleName,
        action: "ADMIN_SIMULATION_CONFIG_UPDATED",
        targetType: "simulation_config",
        targetId: "global",
        severity: "info",
        summary: `Updated match simulation balance (RR ${updated.runRateScale}, Wicket ${updated.wicketFrequencyScale}).`,
        metadata: { runRateScale: updated.runRateScale, wicketFrequencyScale: updated.wicketFrequencyScale }
      });
      res.json({ config: updated });
    }
  );
  app2.patch(
    "/api/admin/simulation-config/formats/:format",
    requireAdminAuth,
    requireAdminPermission("settings.manage"),
    (req, res) => {
      const fmt = String(req.params.format);
      if (!["T20", "T10", "ODI", "Test"].includes(fmt)) {
        res.status(400).json({ error: "Invalid cricket format." });
        return;
      }
      const updated = matchSimulationEngine.updateFormatRule(fmt, req.body ?? {}, req.admin.email);
      arenaStore.recordAudit({
        actorAdminId: req.admin.id,
        actorEmail: req.admin.email,
        actorRole: req.admin.roleName,
        action: "ADMIN_FORMAT_RULE_UPDATED",
        targetType: "format_simulation_rule",
        targetId: fmt,
        severity: "info",
        summary: `Updated ${fmt} simulation rulebook (powerplay ${updated.powerplayOvers} ov).`,
        metadata: { format: fmt }
      });
      res.json({ rule: updated, config: matchSimulationEngine.getConfig() });
    }
  );
  app2.patch(
    "/api/admin/simulation-config/commentary",
    requireAdminAuth,
    requireAdminPermission("settings.manage"),
    (req, res) => {
      const updated = matchSimulationEngine.updateCommentaryTemplates(req.body ?? {}, req.admin.email);
      res.json({ commentaryTemplates: updated, config: matchSimulationEngine.getConfig() });
    }
  );
  const sendCareerError = (res, err) => {
    const code = err instanceof Error ? err.message : "CAREER_ERROR";
    if (code === "CAREER_NOT_FOUND") {
      res.status(404).json({ error: "Career save slot not found." });
      return;
    }
    if (code === "CAREER_FORBIDDEN") {
      res.status(403).json({ error: "You do not have access to this career save slot." });
      return;
    }
    if (code === "STARTING_LEAGUE_LOCKED" || code === "TARGET_LEAGUE_LOCKED") {
      res.status(403).json({ error: "That league circuit is locked until its career unlock requirement is met." });
      return;
    }
    if (code === "CAREER_ARCHIVED") {
      res.status(409).json({ error: "Restore this archived career save before making progression changes." });
      return;
    }
    if (code.startsWith("STAGE_BLOCKED:")) {
      res.status(400).json({ error: code.slice("STAGE_BLOCKED:".length) });
      return;
    }
    if (code === "RETENTION_CAP_EXCEEDED") {
      res.status(400).json({ error: "Selected retentions exceed this league\u2019s maximum retention limit." });
      return;
    }
    if (code === "INSUFFICIENT_PURSE_FOR_RETENTION") {
      res.status(400).json({ error: "Retention fees exceed your available franchise purse." });
      return;
    }
    if (code === "NOT_READY_FOR_NEXT_SEASON") {
      res.status(400).json({ error: "Complete the current season off-season before starting the next season." });
      return;
    }
    if (code === "NO_PUBLISHED_PLAYERS") {
      res.status(400).json({ error: "No eligible published players remain in the auction pool." });
      return;
    }
    res.status(400).json({ error: translateAuctionError(err) || "Unable to process career operation." });
  };
  app2.get("/api/careers", requirePlayerAuth, (req, res) => {
    res.json({
      careers: careerStore.listCareersForUser(req.player.id),
      configSummary: {
        retentionRules: careerStore.getAdminConfig().retentionRules,
        leagueUnlockRules: careerStore.getAdminConfig().leagueUnlockRules,
        franchiseTiers: careerStore.getAdminConfig().franchiseTiers
      }
    });
  });
  app2.post("/api/careers", requirePlayerAuth, (req, res) => {
    const b = req.body ?? {};
    const franchiseName = typeof b.franchiseName === "string" ? b.franchiseName.trim() : "";
    const franchiseCity = typeof b.franchiseCity === "string" ? b.franchiseCity.trim() : "";
    const careerName = typeof b.careerName === "string" ? b.careerName.trim() : "";
    if (franchiseName.length < 2 || franchiseName.length > 60) {
      res.status(400).json({ error: "Franchise name must be between 2 and 60 characters." });
      return;
    }
    if (franchiseCity.length < 2 || franchiseCity.length > 50) {
      res.status(400).json({ error: "Franchise home city must be between 2 and 50 characters." });
      return;
    }
    try {
      const career = careerStore.createCareer(req.player, {
        careerName: careerName || `${franchiseName} Career`,
        franchiseName,
        franchiseCity,
        shortCode: typeof b.shortCode === "string" ? b.shortCode : void 0,
        emblem: typeof b.emblem === "string" ? b.emblem : void 0,
        accentHex: typeof b.accentHex === "string" ? b.accentHex : void 0,
        leagueCode: typeof b.leagueCode === "string" ? b.leagueCode : "AUS",
        philosophy: b.philosophy,
        battingApproach: b.battingApproach,
        bowlingApproach: b.bowlingApproach
      });
      res.status(201).json({ career });
    } catch (err) {
      sendCareerError(res, err);
    }
  });
  app2.get("/api/careers/:careerId", requirePlayerAuth, (req, res) => {
    try {
      const career = careerStore.getCareer(req.player.id, String(req.params.careerId));
      res.json({ career });
    } catch (err) {
      sendCareerError(res, err);
    }
  });
  app2.patch("/api/careers/:careerId", requirePlayerAuth, (req, res) => {
    try {
      const b = req.body ?? {};
      const career = careerStore.updateCareerMetadata(req.player, String(req.params.careerId), {
        careerName: typeof b.careerName === "string" ? b.careerName : void 0,
        status: b.status === "active" || b.status === "archived" ? b.status : void 0,
        franchiseIdentity: b.franchiseIdentity && typeof b.franchiseIdentity === "object" ? b.franchiseIdentity : void 0
      });
      res.json({ career });
    } catch (err) {
      sendCareerError(res, err);
    }
  });
  app2.delete("/api/careers/:careerId", requirePlayerAuth, (req, res) => {
    try {
      careerStore.deleteCareer(req.player.id, String(req.params.careerId));
      res.json({ ok: true });
    } catch (err) {
      sendCareerError(res, err);
    }
  });
  app2.post("/api/careers/:careerId/advance", requirePlayerAuth, (req, res) => {
    try {
      const career = careerStore.advanceStage(req.player, String(req.params.careerId));
      res.json({ career });
    } catch (err) {
      sendCareerError(res, err);
    }
  });
  app2.post("/api/careers/:careerId/retentions", requirePlayerAuth, (req, res) => {
    const b = req.body ?? {};
    if (!Array.isArray(b.retainedPlayerIds)) {
      res.status(400).json({ error: "retainedPlayerIds array is required." });
      return;
    }
    try {
      const career = careerStore.saveRetentionDecisions(
        req.player,
        String(req.params.careerId),
        b.retainedPlayerIds.filter((x) => typeof x === "string")
      );
      res.json({ career });
    } catch (err) {
      sendCareerError(res, err);
    }
  });
  app2.post("/api/careers/:careerId/auction/launch", requirePlayerAuth, (req, res) => {
    const b = req.body ?? {};
    try {
      const result = careerStore.launchSeasonAuction(req.player, String(req.params.careerId), {
        auctionFormat: b.auctionFormat === "mega" || b.auctionFormat === "mini" || b.auctionFormat === "custom" ? b.auctionFormat : void 0,
        aiDifficulty: b.aiDifficulty === "Easy" || b.aiDifficulty === "Normal" || b.aiDifficulty === "Hard" || b.aiDifficulty === "Expert" ? b.aiDifficulty : void 0,
        pacingPreset: b.pacingPreset === "Quick" || b.pacingPreset === "Standard" || b.pacingPreset === "Extended" ? b.pacingPreset : void 0
      });
      res.status(201).json(result);
    } catch (err) {
      sendCareerError(res, err);
    }
  });
  app2.post("/api/careers/:careerId/auction/resolve", requirePlayerAuth, (req, res) => {
    try {
      const result = careerStore.resolveSeasonAuction(req.player, String(req.params.careerId));
      res.json(result);
    } catch (err) {
      sendCareerError(res, err);
    }
  });
  app2.post("/api/careers/:careerId/squad/playing-xi", requirePlayerAuth, (req, res) => {
    const b = req.body ?? {};
    try {
      const career = careerStore.saveCareerPlayingXI(req.player, String(req.params.careerId), {
        playerIds: Array.isArray(b.playerIds) ? b.playerIds : void 0,
        captainPlayerId: typeof b.captainPlayerId === "string" ? b.captainPlayerId : null,
        viceCaptainPlayerId: typeof b.viceCaptainPlayerId === "string" ? b.viceCaptainPlayerId : null,
        autoPick: Boolean(b.autoPick)
      });
      res.json({ career });
    } catch (err) {
      sendCareerError(res, err);
    }
  });
  app2.post("/api/careers/:careerId/tournament/launch", requirePlayerAuth, (req, res) => {
    const b = req.body ?? {};
    try {
      const result = careerStore.launchSeasonTournament(req.player, String(req.params.careerId), {
        cricketFormat: b.cricketFormat === "T20" || b.cricketFormat === "T10" || b.cricketFormat === "ODI" || b.cricketFormat === "Test" ? b.cricketFormat : void 0,
        tournamentFormat: b.tournamentFormat === "league_playoffs" || b.tournamentFormat === "round_robin" || b.tournamentFormat === "knockout" || b.tournamentFormat === "group_stage" ? b.tournamentFormat : void 0
      });
      res.status(201).json(result);
    } catch (err) {
      sendCareerError(res, err);
    }
  });
  app2.post("/api/careers/:careerId/tournament/simulate", requirePlayerAuth, (req, res) => {
    const b = req.body ?? {};
    const scope = b.scope === "next_match" || b.scope === "league_stage" || b.scope === "playoffs" ? b.scope : "next_match";
    try {
      const result = careerStore.simulateSeasonTournament(req.player, String(req.params.careerId), scope);
      res.json(result);
    } catch (err) {
      sendCareerError(res, err);
    }
  });
  app2.post("/api/careers/:careerId/next-season", requirePlayerAuth, (req, res) => {
    const b = req.body ?? {};
    try {
      const career = careerStore.startNextSeason(
        req.player,
        String(req.params.careerId),
        typeof b.nextLeagueCode === "string" ? b.nextLeagueCode : void 0
      );
      res.json({ career });
    } catch (err) {
      sendCareerError(res, err);
    }
  });
  app2.get(
    "/api/admin/career-config",
    requireAdminAuth,
    requireAdminPermission("settings.manage"),
    (_req, res) => {
      res.json({ config: careerStore.getAdminConfig() });
    }
  );
  app2.put(
    "/api/admin/career-config",
    requireAdminAuth,
    requireAdminPermission("settings.manage"),
    (req, res) => {
      const updated = careerStore.updateAdminConfig(req.body ?? {}, req.admin);
      arenaStore.recordAudit({
        actorAdminId: req.admin.id,
        actorEmail: req.admin.email,
        actorRole: req.admin.roleName,
        action: "ADMIN_CAREER_CONFIG_UPDATED",
        targetType: "career_config",
        targetId: "global",
        severity: "info",
        summary: "Updated Career Mode progression, lifecycle aging, retention, and league unlock rules.",
        metadata: {
          maxAnnualGain: updated.lifecycle.maxAnnualGain,
          maxAnnualDecline: updated.lifecycle.maxAnnualDecline
        }
      });
      res.json({ config: updated });
    }
  );
  app2.post(
    "/api/admin/career-config/youth-intake",
    requireAdminAuth,
    requireAdminPermission("players.manage"),
    (req, res) => {
      const count = typeof req.body?.count === "number" ? req.body.count : void 0;
      const result = careerStore.triggerYouthIntakeByAdmin(req.admin, count);
      arenaStore.recordAudit({
        actorAdminId: req.admin.id,
        actorEmail: req.admin.email,
        actorRole: req.admin.roleName,
        action: "ADMIN_YOUTH_INTAKE_GENERATED",
        targetType: "player_database",
        targetId: "youth_intake",
        severity: "info",
        summary: `Generated ${result.createdCount} youth intake prospects (${result.requireAdminApproval ? "staged pending review" : "published directly"}).`,
        metadata: { createdCount: result.createdCount, requireAdminApproval: result.requireAdminApproval }
      });
      res.status(201).json(result);
    }
  );
  app2.get(
    "/api/admin/careers/inspector",
    requireAdminAuth,
    requireAdminPermission("settings.manage"),
    (_req, res) => {
      res.json({ careers: careerStore.listCareersForAdminInspector() });
    }
  );
  const sendPhase09Error = (res, err) => {
    const code = err instanceof Error ? err.message : "PHASE09_ERROR";
    const map = {
      INSUFFICIENT_PURSE: { status: 400, msg: "Remaining franchise purse is insufficient for this operation." },
      INSUFFICIENT_SCOUTING_POINTS: { status: 400, msg: "No scouting points remaining this cycle. Refresh cycle or upgrade Scouting Network." },
      SHORTLIST_FULL: { status: 400, msg: "Scouting shortlist limit reached. Upgrade Scouting Network or remove an existing player." },
      PLAYER_NOT_FOUND: { status: 404, msg: "Player not found." },
      PLAYER_NOT_IN_SQUAD: { status: 404, msg: "Player is not active in your franchise squad." },
      PLAYER_INJURED_NO_TRAINING: { status: 400, msg: "Injured players cannot participate in active training until medically cleared." },
      TRAINING_CYCLE_LIMIT: { status: 400, msg: "Training drill limit reached for this cycle. Refresh cycle or upgrade Training Facility." },
      INVALID_TRAINING_FOCUS: { status: 400, msg: "Invalid training focus program." },
      FACILITY_NOT_FOUND: { status: 404, msg: "Facility department not found." },
      FACILITY_MAX_LEVEL: { status: 400, msg: "Facility is already at maximum level." },
      FACILITIES_DISABLED: { status: 403, msg: "Facility upgrades are currently disabled by administration." },
      SCOUTING_DISABLED: { status: 403, msg: "Scouting operations are currently disabled by administration." },
      TRAINING_DISABLED: { status: 403, msg: "Training center is currently disabled by administration." },
      CONTRACT_NOT_FOUND: { status: 404, msg: "Player contract not found." },
      CONTRACT_INACTIVE: { status: 400, msg: "Released or expired contracts cannot be renewed." },
      CONTRACT_MAX_DURATION: { status: 400, msg: "Contract duration cannot exceed the league maximum season cap." },
      RENEWAL_DISABLED: { status: 403, msg: "Mid-season contract renewals are disabled under current league rules." }
    };
    const hit = map[code];
    if (hit) {
      res.status(hit.status).json({ error: hit.msg });
      return;
    }
    res.status(400).json({ error: "Unable to complete franchise operation." });
  };
  app2.get("/api/game/scouting", requirePlayerAuth, (req, res) => {
    res.json({
      scouting: phase09Store.getScoutingOverview(req.player.id),
      purse: franchiseHqStore.getPurseSnapshot(req.player.id)
    });
  });
  app2.post("/api/game/scouting/scout", requirePlayerAuth, (req, res) => {
    const b = req.body ?? {};
    if (typeof b.playerId !== "string" || !b.playerId) {
      res.status(400).json({ error: "playerId is required." });
      return;
    }
    const mode = b.mode === "deep" ? "deep" : "standard";
    try {
      const result = phase09Store.scoutPlayer(req.player, b.playerId, mode);
      res.json({
        ...result,
        purse: franchiseHqStore.getPurseSnapshot(req.player.id)
      });
    } catch (err) {
      sendPhase09Error(res, err);
    }
  });
  app2.post("/api/game/scouting/refresh", requirePlayerAuth, (req, res) => {
    res.json({ scouting: phase09Store.refreshScoutingCycle(req.player) });
  });
  app2.patch("/api/game/scouting/flags", requirePlayerAuth, (req, res) => {
    const b = req.body ?? {};
    if (typeof b.playerId !== "string" || !b.playerId) {
      res.status(400).json({ error: "playerId is required." });
      return;
    }
    try {
      const scouting = phase09Store.updateScoutingFlags(req.player.id, b.playerId, {
        shortlisted: typeof b.shortlisted === "boolean" ? b.shortlisted : void 0,
        watchlisted: typeof b.watchlisted === "boolean" ? b.watchlisted : void 0,
        targetMaxBid: b.targetMaxBid === null || typeof b.targetMaxBid === "number" ? b.targetMaxBid : void 0,
        scoutNotes: typeof b.scoutNotes === "string" ? b.scoutNotes : void 0
      });
      res.json({ scouting });
    } catch (err) {
      sendPhase09Error(res, err);
    }
  });
  app2.post("/api/game/scouting/compare", requirePlayerAuth, (req, res) => {
    const ids = Array.isArray(req.body?.playerIds) ? req.body.playerIds.filter((x) => typeof x === "string") : [];
    res.json({ players: phase09Store.comparePlayers(req.player.id, ids) });
  });
  app2.get("/api/franchise/facilities", requirePlayerAuth, (req, res) => {
    res.json({
      facilities: phase09Store.listFacilities(req.player.id),
      purse: franchiseHqStore.getPurseSnapshot(req.player.id)
    });
  });
  app2.post("/api/franchise/facilities/:key/upgrade", requirePlayerAuth, (req, res) => {
    const key = String(req.params.key);
    if (!["training", "scouting", "medical", "youth_academy", "analytics"].includes(key)) {
      res.status(400).json({ error: "Invalid facility key." });
      return;
    }
    try {
      const result = phase09Store.upgradeFacility(req.player, key);
      res.json({
        ...result,
        purse: franchiseHqStore.getPurseSnapshot(req.player.id)
      });
    } catch (err) {
      sendPhase09Error(res, err);
    }
  });
  app2.get("/api/franchise/training", requirePlayerAuth, (req, res) => {
    const overview = franchiseHqStore.getOverviewData(req.player);
    res.json({
      programs: phase09Store.listTrainingPrograms(),
      logs: phase09Store.listTrainingLogs(req.player.id),
      medical: phase09Store.listMedicalStates(req.player.id),
      facilities: phase09Store.listFacilities(req.player.id),
      activeAssignments: overview.activeAssignments,
      purse: franchiseHqStore.getPurseSnapshot(req.player.id),
      config: phase09Store.getAdminConfig().training,
      injuryConfig: phase09Store.getAdminConfig().injuries
    });
  });
  app2.post("/api/franchise/training/run", requirePlayerAuth, (req, res) => {
    const b = req.body ?? {};
    if (typeof b.playerId !== "string" || typeof b.focusKey !== "string") {
      res.status(400).json({ error: "playerId and focusKey are required." });
      return;
    }
    const intensity = b.intensity === "Light" || b.intensity === "Intense" ? b.intensity : "Standard";
    try {
      const result = phase09Store.runTrainingSession(req.player, {
        playerId: b.playerId,
        focusKey: b.focusKey,
        intensity
      });
      res.json({
        ...result,
        logs: phase09Store.listTrainingLogs(req.player.id),
        allMedical: phase09Store.listMedicalStates(req.player.id),
        activeAssignments: franchiseHqStore.listActiveAssignments(req.player.id)
      });
    } catch (err) {
      sendPhase09Error(res, err);
    }
  });
  app2.post("/api/franchise/medical/rest", requirePlayerAuth, (req, res) => {
    const playerId = typeof req.body?.playerId === "string" ? req.body.playerId : "";
    if (!playerId) {
      res.status(400).json({ error: "playerId is required." });
      return;
    }
    try {
      const medical = phase09Store.restPlayer(req.player, playerId);
      res.json({
        medical,
        allMedical: phase09Store.listMedicalStates(req.player.id)
      });
    } catch (err) {
      sendPhase09Error(res, err);
    }
  });
  app2.post("/api/franchise/medical/rehab", requirePlayerAuth, (req, res) => {
    const playerId = typeof req.body?.playerId === "string" ? req.body.playerId : "";
    if (!playerId) {
      res.status(400).json({ error: "playerId is required." });
      return;
    }
    try {
      const result = phase09Store.rehabPlayer(req.player, playerId);
      res.json({
        ...result,
        allMedical: phase09Store.listMedicalStates(req.player.id)
      });
    } catch (err) {
      sendPhase09Error(res, err);
    }
  });
  app2.get("/api/franchise/contracts", requirePlayerAuth, (req, res) => {
    const data = phase09Store.listContracts(req.player.id);
    res.json({
      ...data,
      purse: franchiseHqStore.getPurseSnapshot(req.player.id)
    });
  });
  app2.post("/api/franchise/contracts/:contractId/renew", requirePlayerAuth, (req, res) => {
    const addSeasons = typeof req.body?.addSeasons === "number" ? req.body.addSeasons : 1;
    try {
      const result = phase09Store.renewContract(req.player, String(req.params.contractId), addSeasons);
      const data = phase09Store.listContracts(req.player.id);
      res.json({
        ...result,
        ...data
      });
    } catch (err) {
      sendPhase09Error(res, err);
    }
  });
  app2.get("/api/analytics/overview", requirePlayerAuth, (req, res) => {
    res.json({ report: phase09Store.getAdvancedAnalyticsReport(req.player) });
  });
  app2.get("/api/settings/game", requirePlayerAuth, (req, res) => {
    res.json({ settings: phase09Store.getGameSettings(req.player.id) });
  });
  app2.put("/api/settings/game", requirePlayerAuth, (req, res) => {
    const settings = phase09Store.updateGameSettings(req.player.id, req.body ?? {});
    res.json({ settings });
  });
  app2.get("/api/game/pause", requirePlayerAuth, (req, res) => {
    res.json({ pauseStates: phase09Store.listPauseStates(req.player.id) });
  });
  app2.post("/api/game/pause", requirePlayerAuth, (req, res) => {
    const b = req.body ?? {};
    const validModes = ["auction", "match", "tournament", "career"];
    if (!validModes.includes(b.mode) || typeof b.entityId !== "string" || typeof b.route !== "string") {
      res.status(400).json({ error: "Valid mode, entityId, and route are required." });
      return;
    }
    const saved = phase09Store.savePauseState(req.player.id, {
      mode: b.mode,
      entityId: b.entityId,
      title: typeof b.title === "string" && b.title.trim() ? b.title.trim() : "Paused Session",
      route: b.route,
      snapshot: b.snapshot && typeof b.snapshot === "object" ? b.snapshot : {}
    });
    res.json({ pauseState: saved, pauseStates: phase09Store.listPauseStates(req.player.id) });
  });
  app2.delete("/api/game/pause/:mode/:entityId", requirePlayerAuth, (req, res) => {
    phase09Store.deletePauseState(req.player.id, String(req.params.mode), String(req.params.entityId));
    res.json({ pauseStates: phase09Store.listPauseStates(req.player.id) });
  });
  app2.get(
    "/api/admin/gameplay-systems",
    requireAdminAuth,
    requireAdminPermission("settings.manage"),
    (_req, res) => {
      res.json({ config: phase09Store.getAdminConfig() });
    }
  );
  app2.put(
    "/api/admin/gameplay-systems",
    requireAdminAuth,
    requireAdminPermission("settings.manage"),
    (req, res) => {
      const updated = phase09Store.updateAdminConfig(req.body ?? {}, req.admin.email);
      arenaStore.recordAudit({
        actorAdminId: req.admin.id,
        actorEmail: req.admin.email,
        actorRole: req.admin.roleName,
        action: "ADMIN_GAMEPLAY_SYSTEMS_UPDATED",
        targetType: "gameplay_systems_config",
        targetId: "global",
        severity: "info",
        summary: "Updated Phase 09 Scouting, Training, Injuries, Contracts, Facilities & Notification settings.",
        metadata: {
          scoutingBaseCost: updated.scouting.baseReportCost,
          trainingBaseCost: updated.training.baseDrillCost,
          injuryRiskPct: updated.injuries.baseMatchInjuryRiskPct
        }
      });
      res.json({ config: updated });
    }
  );
  const socialActionLimiter = createAuthRateLimiter("social_action", 30, 6e4);
  app2.get("/api/competitive/rank", requirePlayerAuth, (req, res) => {
    res.json({
      profile: competitiveRankStore.getSnapshot(req.player.id),
      season: competitiveRankStore.getCurrentSeasonInfo()
    });
  });
  app2.get("/api/competitive/leaderboard", requirePlayerAuth, (req, res) => {
    const limit = Math.max(1, Math.min(200, Number(req.query.limit ?? 50)));
    const onlineIds = socialOnlineStore.getOnlineUserIds();
    const leaderboard = competitiveRankStore.getLeaderboard({
      users: arenaStore.listPlayers(),
      onlineUserIds: onlineIds,
      limit
    });
    res.json({
      season: competitiveRankStore.getCurrentSeasonInfo(),
      entries: leaderboard,
      myRank: leaderboard.find((e) => e.userId === req.player.id) ?? null
    });
  });
  app2.post(
    "/api/admin/competitive/season-reset",
    requireAdminAuth,
    requireAdminPermission("leagues.manage"),
    (req, res) => {
      const nextSeasonLabel = typeof req.body?.nextSeasonLabel === "string" ? req.body.nextSeasonLabel : void 0;
      const result = competitiveRankStore.startNewRankedSeason(nextSeasonLabel);
      arenaStore.recordAudit({
        actorAdminId: req.admin.id,
        actorEmail: req.admin.email,
        actorRole: req.admin.roleName,
        action: "RANKED_SEASON_RESET",
        targetType: "competitive_season",
        targetId: result.newSeasonCode,
        severity: "warning",
        summary: `Rotated ranked season from ${result.previousSeasonCode} to ${result.newSeasonCode} (${result.archivedProfilesCount} owner profiles archived; Career Legacy & Owner Levels preserved).`,
        metadata: {
          previousSeasonCode: result.previousSeasonCode,
          newSeasonCode: result.newSeasonCode
        }
      });
      res.json(result);
    }
  );
  app2.get("/api/leagues/online", requirePlayerAuth, (_req, res) => {
    res.json({ leagues: onlineLeagueStore.listLeagues() });
  });
  app2.post("/api/leagues/online/:code/register", requirePlayerAuth, socialActionLimiter, (req, res) => {
    try {
      const result = onlineLeagueStore.registerOwner(String(req.params.code), req.player);
      res.json(result);
    } catch (err) {
      const code = err instanceof Error ? err.message : String(err);
      const map = {
        LEAGUE_NOT_FOUND: { status: 404, error: "Official online league not found." },
        LEAGUE_SCHEDULED: {
          status: 409,
          error: "This online league is scheduled for an upcoming registration window and is not yet open."
        },
        LEAGUE_UNAVAILABLE: {
          status: 409,
          error: "This online league is currently unavailable. Online leagues never substitute offline AI tournaments."
        },
        LEAGUE_IN_PLAYOFFS: { status: 409, error: "Registration is closed because this league is in playoffs." },
        LEAGUE_CAPACITY_FULL: { status: 409, error: "All franchise slots in this online league are filled." }
      };
      const mapped = map[code] ?? { status: 400, error: code };
      res.status(mapped.status).json({ error: mapped.error, code });
    }
  });
  app2.get(
    "/api/admin/leagues/online",
    requireAdminAuth,
    requireAdminPermission("leagues.manage"),
    (_req, res) => {
      res.json({ leagues: onlineLeagueStore.listLeagues() });
    }
  );
  app2.post(
    "/api/admin/leagues/online",
    requireAdminAuth,
    requireAdminPermission("leagues.manage"),
    (req, res) => {
      try {
        const b = req.body ?? {};
        if (!b.code || !b.name) {
          res.status(400).json({ error: "League code and name are required." });
          return;
        }
        if (b.currency !== void 0 && !isSupportedAuctionCurrency(b.currency)) {
          res.status(400).json({ error: "Unsupported auction currency code." });
          return;
        }
        if (b.purseAmount !== void 0 && (typeof b.purseAmount !== "number" || !Number.isFinite(b.purseAmount) || b.purseAmount < 5e5 || b.purseAmount > 5e10)) {
          res.status(400).json({
            error: "Purse amount must be between 500,000 and 50,000,000,000."
          });
          return;
        }
        const created = onlineLeagueStore.adminCreateCustomLeague(
          {
            code: String(b.code),
            name: String(b.name),
            shortName: typeof b.shortName === "string" ? b.shortName : void 0,
            countryOrRegion: typeof b.countryOrRegion === "string" ? b.countryOrRegion : "International",
            cricketFormat: b.cricketFormat === "T10" ? "T10" : "T20",
            seasonLabel: typeof b.seasonLabel === "string" ? b.seasonLabel : void 0,
            isRanked: b.isRanked !== false,
            currency: typeof b.currency === "string" ? b.currency.trim().toUpperCase() : void 0,
            purseAmount: typeof b.purseAmount === "number" ? b.purseAmount : void 0,
            minSquadSize: typeof b.minSquadSize === "number" ? b.minSquadSize : void 0,
            maxSquadSize: typeof b.maxSquadSize === "number" ? b.maxSquadSize : void 0,
            maxOverseas: typeof b.maxOverseas === "number" ? b.maxOverseas : void 0,
            maxFranchises: typeof b.maxFranchises === "number" ? b.maxFranchises : void 0,
            minHumanOwners: typeof b.minHumanOwners === "number" ? b.minHumanOwners : void 0,
            description: typeof b.description === "string" ? b.description : void 0
          },
          req.admin
        );
        res.status(201).json({ league: created });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        res.status(400).json({
          error: msg === "LEAGUE_CODE_INVALID_OR_EXISTS" ? "League code is invalid or already exists." : msg
        });
      }
    }
  );
  app2.patch(
    "/api/admin/leagues/online/:code",
    requireAdminAuth,
    requireAdminPermission("leagues.manage"),
    (req, res) => {
      try {
        const b = req.body ?? {};
        if (b.maxFranchises !== void 0 && req.admin.roleSlug !== "super_admin") {
          res.status(403).json({
            error: "Only a Super Admin can change the number of competing teams in a league."
          });
          return;
        }
        if (b.maxFranchises !== void 0 && (typeof b.maxFranchises !== "number" || !Number.isFinite(b.maxFranchises) || b.maxFranchises < 2 || b.maxFranchises > 20)) {
          res.status(400).json({ error: "Competing teams count must be a number between 2 and 20." });
          return;
        }
        if (b.purseAmount !== void 0 && req.admin.roleSlug !== "super_admin") {
          res.status(403).json({
            error: "Only a Super Admin can change the league starting purse."
          });
          return;
        }
        if (b.purseAmount !== void 0 && (typeof b.purseAmount !== "number" || !Number.isFinite(b.purseAmount) || b.purseAmount < 5e5 || b.purseAmount > 5e10)) {
          res.status(400).json({
            error: "Purse amount must be between 500,000 and 50,000,000,000."
          });
          return;
        }
        if (b.currency !== void 0 && !isSupportedAuctionCurrency(b.currency)) {
          res.status(400).json({ error: "Unsupported auction currency code." });
          return;
        }
        const validStatuses = [
          "registration_open",
          "active",
          "playoffs",
          "scheduled",
          "unavailable"
        ];
        const statusPatch = validStatuses.includes(b.status) ? b.status : void 0;
        const league = onlineLeagueStore.adminUpdateLeague(
          String(req.params.code),
          {
            name: typeof b.name === "string" ? b.name : void 0,
            status: statusPatch,
            seasonLabel: typeof b.seasonLabel === "string" ? b.seasonLabel : void 0,
            seasonCode: typeof b.seasonCode === "string" ? b.seasonCode : void 0,
            isRanked: typeof b.isRanked === "boolean" ? b.isRanked : void 0,
            minHumanOwners: typeof b.minHumanOwners === "number" ? b.minHumanOwners : void 0,
            maxFranchises: typeof b.maxFranchises === "number" ? b.maxFranchises : void 0,
            currency: typeof b.currency === "string" ? b.currency.trim().toUpperCase() : void 0,
            purseAmount: typeof b.purseAmount === "number" ? b.purseAmount : void 0,
            minSquadSize: typeof b.minSquadSize === "number" ? b.minSquadSize : void 0,
            maxSquadSize: typeof b.maxSquadSize === "number" ? b.maxSquadSize : void 0,
            maxOverseas: typeof b.maxOverseas === "number" ? b.maxOverseas : void 0,
            unavailableReason: b.unavailableReason === null || typeof b.unavailableReason === "string" ? b.unavailableReason : void 0,
            description: typeof b.description === "string" ? b.description : void 0
          },
          req.admin
        );
        res.json({ league });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "League not found.";
        if (msg === "MAX_FRANCHISES_BELOW_REGISTERED") {
          res.status(400).json({
            error: "Cannot set competing teams lower than the number of already registered owners."
          });
          return;
        }
        res.status(404).json({ error: msg });
      }
    }
  );
  app2.post(
    "/api/admin/leagues/online/:code/launch-tournament",
    requireAdminAuth,
    requireAdminPermission("leagues.manage"),
    (req, res) => {
      try {
        const league = onlineLeagueStore.launchOnlineLeagueTournament(String(req.params.code), req.admin);
        res.json({ league });
      } catch (err) {
        const code = err instanceof Error ? err.message : String(err);
        const msg = code === "MIN_HUMAN_OWNERS_NOT_MET" ? "Not enough human franchise owners registered yet to launch this ranked league." : code === "NO_REGISTERED_OWNERS" ? "No franchise owners have registered for this league yet." : code;
        res.status(400).json({ error: msg });
      }
    }
  );
  app2.get("/api/social/overview", requirePlayerAuth, (req, res) => {
    socialOnlineStore.heartbeatUser(req.player.id);
    const { friends, incomingRequests, outgoingRequests } = socialOnlineStore.listFriendsAndRequests(req.player.id);
    const { incoming: incomingInvites, outgoing: outgoingInvites } = socialOnlineStore.listMyInvites(req.player.id);
    const onlineOwners = socialOnlineStore.listOnlineOwners(req.player.id);
    const matchmakingTicket = socialOnlineStore.getMyMatchmakingTicket(req.player.id);
    res.json({
      summary: socialOnlineStore.getPresenceSummaryForUser(req.player.id),
      onlineOwners,
      friends,
      incomingRequests,
      outgoingRequests,
      incomingInvites,
      outgoingInvites,
      matchmakingTicket
    });
  });
  app2.get("/api/social/owners/search", requirePlayerAuth, (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q : "";
    const owners = arenaStore.searchPublicOwners(q, req.player.id).map((o) => ({
      ...o,
      rankTier: competitiveRankStore.getSnapshot(o.userId).rankTier,
      rankedRating: competitiveRankStore.getSnapshot(o.userId).rankedRating,
      onlineStatus: socialOnlineStore.getUserPresence(o.userId).status
    }));
    res.json({ owners });
  });
  app2.post("/api/social/friends/request", requirePlayerAuth, socialActionLimiter, (req, res) => {
    try {
      const targetUserId = String(req.body?.recipientUserId ?? "");
      const relation = socialOnlineStore.sendFriendRequest(req.player, targetUserId);
      res.status(201).json({ relation });
    } catch (err) {
      const code = err instanceof Error ? err.message : String(err);
      const map = {
        INVALID_FRIEND_TARGET: "Choose another owner to add as a friend.",
        TARGET_USER_NOT_FOUND: "Target franchise owner account was not found.",
        ALREADY_FRIENDS: "You are already connected as friends.",
        FRIEND_REQUEST_ALREADY_SENT: "A friend request is already pending with this owner."
      };
      res.status(400).json({ error: map[code] ?? code });
    }
  });
  app2.post("/api/social/friends/:id/respond", requirePlayerAuth, (req, res) => {
    try {
      const accept = Boolean(req.body?.accept);
      const relation = socialOnlineStore.respondFriendRequest(req.player, String(req.params.id), accept);
      res.json({ relation });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Unable to respond to friend request." });
    }
  });
  app2.delete("/api/social/friends/:peerUserId", requirePlayerAuth, (req, res) => {
    const removed = socialOnlineStore.removeFriend(req.player.id, String(req.params.peerUserId));
    res.json({ removed });
  });
  app2.post("/api/social/invites", requirePlayerAuth, socialActionLimiter, (req, res) => {
    try {
      const b = req.body ?? {};
      const inviteType = b.type === "online_league" || b.type === "tournament" ? b.type : "auction_room";
      const invite = socialOnlineStore.sendInvite(req.player, {
        recipientUserId: String(b.recipientUserId ?? ""),
        type: inviteType,
        targetId: String(b.targetId ?? ""),
        targetCode: typeof b.targetCode === "string" ? b.targetCode : null,
        targetTitle: String(b.targetTitle ?? "Multiplayer Session"),
        leagueCode: typeof b.leagueCode === "string" ? b.leagueCode : "IPL",
        competitionMode: b.competitionMode === "online_casual" ? "online_casual" : "online_ranked",
        message: typeof b.message === "string" ? b.message : void 0
      });
      res.status(201).json({ invite });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Unable to send invitation." });
    }
  });
  app2.post("/api/social/invites/:id/respond", requirePlayerAuth, (req, res) => {
    try {
      const accept = Boolean(req.body?.accept);
      const result = socialOnlineStore.respondInvite(req.player, String(req.params.id), accept);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : translateAuctionError(err) });
    }
  });
  app2.post("/api/social/matchmaking/join", requirePlayerAuth, socialActionLimiter, (req, res) => {
    const b = req.body ?? {};
    const queueType = b.queueType === "casual_auction" || b.queueType === "ranked_league" ? b.queueType : "ranked_auction";
    const ticket = socialOnlineStore.joinMatchmaking(req.player, {
      queueType,
      leagueCode: typeof b.leagueCode === "string" ? b.leagueCode : "IPL",
      auctionFormat: b.auctionFormat === "mega" || b.auctionFormat === "custom" ? b.auctionFormat : "mini"
    });
    res.json({ ticket });
  });
  app2.post("/api/social/matchmaking/leave", requirePlayerAuth, (req, res) => {
    const ticket = socialOnlineStore.leaveMatchmaking(req.player.id);
    res.json({ ticket });
  });
  app2.post("/api/social/reports", requirePlayerAuth, socialActionLimiter, (req, res) => {
    try {
      const b = req.body ?? {};
      const validCategories = [
        "collusion",
        "harassment",
        "match_manipulation",
        "impersonation",
        "bug_abuse"
      ];
      const category = validCategories.includes(b.category) ? b.category : "collusion";
      const contextType = b.contextType === "auction" || b.contextType === "tournament" || b.contextType === "profile" ? b.contextType : "lobby";
      const report = socialOnlineStore.submitReport(req.player, {
        reportedUserId: String(b.reportedUserId ?? ""),
        category,
        contextType,
        contextId: typeof b.contextId === "string" ? b.contextId : null,
        reason: String(b.reason ?? "")
      });
      res.status(201).json({ report });
    } catch (err) {
      const code = err instanceof Error ? err.message : String(err);
      const msg = code === "REPORT_REASON_TOO_SHORT" ? "Please provide at least 8 characters describing the issue." : code === "INVALID_REPORT_TARGET" ? "Select a valid franchise owner to report." : code;
      res.status(400).json({ error: msg });
    }
  });
  app2.get(
    "/api/admin/moderation/reports",
    requireAdminAuth,
    requireAdminPermission("users.manage"),
    (req, res) => {
      const status = typeof req.query.status === "string" ? req.query.status : void 0;
      res.json({ reports: socialOnlineStore.listReportsForAdmin(status) });
    }
  );
  app2.patch(
    "/api/admin/moderation/reports/:id",
    requireAdminAuth,
    requireAdminPermission("users.manage"),
    (req, res) => {
      const b = req.body ?? {};
      const validStatuses = ["open", "under_review", "resolved", "dismissed"];
      const status = validStatuses.includes(b.status) ? b.status : "resolved";
      const updated = socialOnlineStore.resolveReport(
        String(req.params.id),
        status,
        typeof b.note === "string" ? b.note : "",
        req.admin
      );
      if (!updated) {
        res.status(404).json({ error: "Report not found." });
        return;
      }
      res.json({ report: updated });
    }
  );
  return app2;
}
function attachErrorHandler(app2) {
  app2.use((err, _req, res, _next) => {
    if (err instanceof SyntaxError) {
      res.status(400).json({ error: "Malformed JSON request payload." });
      return;
    }
    console.error("Unhandled API/Server error:", err);
    if (!res.headersSent) {
      res.status(500).json({ error: "An unexpected server error occurred." });
    }
  });
}
async function startServer() {
  const app2 = createApiApp();
  const isProd = process.env.NODE_ENV !== "development" && fs2.existsSync(path2.resolve("dist/index.html"));
  if (isProd) {
    app2.use(express.static(path2.resolve("dist")));
    app2.get("/{*splat}", (_req, res) => {
      res.sendFile(path2.resolve("dist/index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app2.use(vite.middlewares);
  }
  attachErrorHandler(app2);
  const httpServer = http.createServer(app2);
  const auctionWss = attachAuctionWebSocketServer(httpServer);
  const lobbyWss = attachLobbyWebSocketServer(httpServer);
  httpServer.on("upgrade", (req, socket, head) => {
    const pathname = (req.url || "/").split("?")[0];
    if (pathname === "/ws/auction") {
      auctionWss.handleUpgrade(req, socket, head, (ws) => {
        auctionWss.emit("connection", ws, req);
      });
    } else if (pathname === "/ws/lobby") {
      lobbyWss.handleUpgrade(req, socket, head, (ws) => {
        lobbyWss.emit("connection", ws, req);
      });
    }
  });
  const shutdown = (signal) => {
    console.log(`Received ${signal}, shutting down Cricket Auction Arena server...`);
    httpServer.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 3e3).unref();
  };
  process.once("SIGINT", () => shutdown("SIGINT"));
  process.once("SIGTERM", () => shutdown("SIGTERM"));
  process.on("unhandledRejection", (reason) => {
    console.error("Unhandled promise rejection in Cricket Auction Arena server:", reason);
  });
  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Cricket Auction Arena HTTP & WS server listening on http://0.0.0.0:${PORT}`);
  });
}
var isDirectServerEntry = typeof process.argv[1] === "string" && /(?:^|[\\/])server\.(?:ts|js|mjs|cjs)$/.test(process.argv[1]);
if (isDirectServerEntry && !process.env.VERCEL && !process.env.SKIP_SERVER_LISTEN) {
  startServer();
}

// server/vercelEntry.ts
var app = createApiApp();
attachErrorHandler(app);
function handler(req, res) {
  const rawUrl = req.url || "/";
  if (rawUrl.includes("__path=")) {
    try {
      const parsed = new URL(rawUrl, "http://localhost");
      const rawPath = parsed.searchParams.get("__path");
      if (rawPath) {
        const cleanPath = rawPath.startsWith("/api/") ? rawPath : `/api/${rawPath.replace(/^\/+/, "")}`;
        parsed.searchParams.delete("__path");
        const query = parsed.searchParams.toString();
        req.url = query ? `${cleanPath}?${query}` : cleanPath;
      }
    } catch {
    }
  } else if (rawUrl === "/api/index" || rawUrl.startsWith("/api/index?")) {
    const matched = req.headers["x-forwarded-uri"] || req.headers["x-original-url"] || "";
    if (matched.startsWith("/api/")) {
      req.url = matched;
    }
  }
  return app(req, res);
}
export {
  handler as default
};
