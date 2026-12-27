// minor-unit <-> display helpers
import type { HistoryEntry, HistoryValue, JourneyHistoryEntry } from "../../shared/wire.ts"
export function decimals(code: string): number {
  const z = "BIF,CLP,DJF,GNF,ISK,JPY,KMF,KRW,PYG,RWF,UGX,VND,VUV,XAF,XOF,XPF"
  const t = "BHD,IQD,JOD,KWD,LYD,OMR,TND"
  if (z.includes(code)) {
    return 0
  }
  if (t.includes(code)) {
    return 3
  }
  return 2
}
// accepts thousands separators: "1,234.56" -> 123456
export const toMinor = (v: string, code: string) =>
  Math.round(Number.parseFloat(v.replaceAll(",", "") || "0") * 10 ** decimals(code))
// Grouped like toMinor reads it back (comma = thousands), whatever the visitor's locale.
const MONEY = [0, 1, 2, 3].map(
  (d) => new Intl.NumberFormat("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })
)
export const fmtUnits = (units: number, code: string) => `${MONEY[decimals(code)]!.format(units)} ${code}`
export const fmt = (minor: number, code: string) => fmtUnits(minor / 10 ** decimals(code), code)

// Calendar day → "YYYY-MM-DD" on the client's own calendar. Never toISOString():
// for a UTC+ visitor a local midnight serialises as the previous day.
export const dayISO = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

// "YYYY-MM-DD" → short local date for display.
export const fmtDay = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })

// Two "YYYY-MM-DD" days → one range, without repeating the month or year they share.
export const fmtDayRange = (start: string, end: string) =>
  new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).formatRange(
    parseDay(start),
    parseDay(end)
  )

// currency → flag emoji (ISO 3166 country of the currency's primary issuer)
const CC: Record<string, string> = {
  AED: "AE",
  AFN: "AF",
  ALL: "AL",
  AMD: "AM",
  ANG: "CW",
  AOA: "AO",
  ARS: "AR",
  AUD: "AU",
  AWG: "AW",
  AZN: "AZ",
  BAM: "BA",
  BBD: "BB",
  BDT: "BD",
  BGN: "BG",
  BHD: "BH",
  BIF: "BI",
  BMD: "BM",
  BND: "BN",
  BOB: "BO",
  BRL: "BR",
  BSD: "BS",
  BTN: "BT",
  BWP: "BW",
  BYN: "BY",
  BZD: "BZ",
  CAD: "CA",
  CDF: "CD",
  CHF: "CH",
  CLP: "CL",
  CNY: "CN",
  COP: "CO",
  CRC: "CR",
  CUP: "CU",
  CVE: "CV",
  CZK: "CZ",
  DJF: "DJ",
  DKK: "DK",
  DOP: "DO",
  DZD: "DZ",
  EGP: "EG",
  ERN: "ER",
  ETB: "ET",
  EUR: "EU",
  FJD: "FJ",
  FKP: "FK",
  GBP: "GB",
  GEL: "GE",
  GHS: "GH",
  GIP: "GI",
  GMD: "GM",
  GNF: "GN",
  GTQ: "GT",
  GYD: "GY",
  HKD: "HK",
  HNL: "HN",
  HTG: "HT",
  HUF: "HU",
  IDR: "ID",
  ILS: "IL",
  INR: "IN",
  IQD: "IQ",
  IRR: "IR",
  ISK: "IS",
  JMD: "JM",
  JOD: "JO",
  JPY: "JP",
  KES: "KE",
  KGS: "KG",
  KHR: "KH",
  KMF: "KM",
  KPW: "KP",
  KRW: "KR",
  KWD: "KW",
  KYD: "KY",
  KZT: "KZ",
  LAK: "LA",
  LBP: "LB",
  LKR: "LK",
  LRD: "LR",
  LSL: "LS",
  LYD: "LY",
  MAD: "MA",
  MDL: "MD",
  MGA: "MG",
  MKD: "MK",
  MMK: "MM",
  MNT: "MN",
  MOP: "MO",
  MRU: "MR",
  MUR: "MU",
  MVR: "MV",
  MWK: "MW",
  MXN: "MX",
  MYR: "MY",
  MZN: "MZ",
  NAD: "NA",
  NGN: "NG",
  NIO: "NI",
  NOK: "NO",
  NPR: "NP",
  NZD: "NZ",
  OMR: "OM",
  PAB: "PA",
  PEN: "PE",
  PGK: "PG",
  PHP: "PH",
  PKR: "PK",
  PLN: "PL",
  PYG: "PY",
  QAR: "QA",
  RON: "RO",
  RSD: "RS",
  RUB: "RU",
  RWF: "RW",
  SAR: "SA",
  SBD: "SB",
  SCR: "SC",
  SDG: "SD",
  SEK: "SE",
  SGD: "SG",
  SHP: "SH",
  SLE: "SL",
  SLL: "SL",
  SOS: "SO",
  SRD: "SR",
  SSP: "SS",
  STN: "ST",
  SVC: "SV",
  SYP: "SY",
  SZL: "SZ",
  THB: "TH",
  TJS: "TJ",
  TMT: "TM",
  TND: "TN",
  TOP: "TO",
  TRY: "TR",
  TTD: "TT",
  TWD: "TW",
  TZS: "TZ",
  UAH: "UA",
  UGX: "UG",
  USD: "US",
  UYU: "UY",
  UZS: "UZ",
  VES: "VE",
  VND: "VN",
  VUV: "VU",
  WST: "WS",
  XAF: "CF",
  XCD: "AG",
  XOF: "SN",
  XPF: "PF",
  YER: "YE",
  ZAR: "ZA",
  ZMW: "ZM",
  ZWL: "ZW",
}
export function flag(code: string): string {
  const cc = CC[code]
  if (!cc) {
    return "🏳️"
  }
  return String.fromCodePoint(...Array.from(cc, (c) => 0x1_f1_e6 + c.charCodeAt(0) - 65))
}

export const CATEGORIES: Record<string, string> = {
  Food: "🍽️",
  Drinks: "🍻",
  Coffee: "☕",
  Groceries: "🛒",
  Transport: "🚕",
  Lodging: "🏨",
  Activities: "🎟️",
  Tickets: "🎫",
  Shopping: "🛍️",
  Souvenirs: "🧸",
  Fees: "💳",
  Nightlife: "🌙",
  Wellness: "💆",
  Other: "📦",
}
/** An ISO date (YYYY-MM-DD) as a local-midnight Date. */
export const parseDay = (iso: string) => new Date(`${iso}T00:00:00`)

export const catLabel = (c: string | null | undefined) => (c ? `${CATEGORIES[c] ?? "📦"} ${c}` : "")

// Render a HistoryValue as a human-readable label.
const historyValueLabel = (v: HistoryValue | null): string => {
  switch (v?.kind) {
    case "text":
      return v.text
    case "amount":
      return fmt(v.amount_minor, v.currency)
    case "share":
      return v.amount_minor === null ? "" : fmt(v.amount_minor, v.currency)
    case "member":
      return v.member_name
    case "member_flag":
      return `${v.member_name} ${v.flag ? v.on_label : v.off_label}`
    case "boolean":
      return v.value ? "yes" : "no"
    case "split":
      return v.type === "equal_rest" ? "equal split of remainder" : "proportional"
    case "list":
      return v.items.join(", ")
    default:
      return ""
  }
}

/** Render a Change using the names and values captured when it happened. */
export const historyEntrySentence = (e: HistoryEntry | JourneyHistoryEntry): string => {
  const by = e.by || "Someone"
  if (!("entity_type" in e)) {
    return journeyHistorySentence(e, by)
  }
  const name = e.entity_name
  const value = e.new_value
  if (e.entity_type === "settlement") {
    const amount = e.kind === "deleted" ? e.old_value : value
    return amount?.kind === "amount" ? `${name} · ${historyValueLabel(amount)}` : name
  }
  if (e.kind === "created") {
    return `${by} added ${name}`
  }
  if (e.kind === "deleted") {
    return `${by} removed ${name}`
  }
  const field = e.field
  if (!field) {
    return `${by} changed ${name}`
  }

  switch (field) {
    case "name":
      return `${by} renamed ${name} to ${historyValueLabel(value)}`
    case "total_minor":
      return `${by} set ${name}'s total to ${historyValueLabel(value)}`
    case "payer_member_id":
      if (value?.kind === "member") {
        return `${by} set ${name}'s payer to ${value.member_name}`
      }
      if (value?.kind === "none") {
        return `${by} cleared the payer on ${name}`
      }
      break
    case "share":
      if (value?.kind === "share") {
        const share = `${value.member_name}'s share on ${name}`
        if (value.amount_minor === null) {
          return `${by} cleared ${share}`
        }
        const verb = e.old_value?.kind === "share" && e.old_value.amount_minor === null ? "set" : "changed"
        return `${by} ${verb} ${share} to ${historyValueLabel(value)}`
      }
      break
    case "paid":
      if (value?.kind === "member_flag") {
        return `${by} marked ${historyValueLabel(value)} on ${name}`
      }
      break
    case "participants":
      if (value?.kind === "member_flag") {
        return value.flag
          ? `${by} added ${value.member_name} to ${name}`
          : `${by} removed ${value.member_name} from ${name}`
      }
      break
    case "paid_out":
      if (value?.kind === "boolean") {
        return `${by} ${value.value ? "marked" : "unmarked"} ${name} as paid out`
      }
      break
    case "split":
      if (value?.kind === "split") {
        return `${by} split ${name} (${historyValueLabel(value)})`
      }
      break
    case "items":
      if (!value) {
        return `${by} removed ${historyValueLabel(e.old_value)} from ${name}`
      }
      if (e.old_value?.kind === "none") {
        return `${by} added ${historyValueLabel(value)} to ${name}`
      }
      // Older additions and removals both stored only the new value.
      return `${by} ${e.old_value ? "edited" : "changed"} ${historyValueLabel(value)} on ${name}`
    case "photos":
      // Older photo removals put the action in new_value instead of clearing it.
      if (!value || (value.kind === "text" && value.text === "photo removed")) {
        return `${by} removed a photo from ${name}`
      }
      return `${by} added a photo to ${name}`
  }

  const subject = `${field.replaceAll("_", " ")} on ${name}`
  const old = historyValueLabel(e.old_value)
  const next = historyValueLabel(value)
  if (!next && old) {
    return `${by} cleared ${subject}`
  }
  if (next && !old) {
    return `${by} set ${subject} to ${next}`
  }
  if (next && next !== old) {
    return `${by} changed ${subject} from ${old} to ${next}`
  }
  return `${by} changed ${subject}`
}

const journeyHistorySentence = (e: JourneyHistoryEntry, by: string): string => {
  const name = e.entity_name
  const value = e.new_value
  switch (e.kind) {
    case "created": {
      const trips = historyValueLabel(value)
      return `${by} created ${name}${trips ? ` with ${trips}` : ""}`
    }
    case "merge": {
      const names = value?.kind === "list" ? [...new Set(value.items)].join(", ") : name
      return `${by} merged ${names} into one person`
    }
    case "unmerge":
      return `${by} unmerged ${historyValueLabel(value) || name}`
    case "trip_added":
      return `${by} added ${name} to the journey`
    case "trip_removed": {
      const unmerged = historyValueLabel(value)
      return `${by} removed ${name} from the journey${unmerged ? ` (unmerged ${unmerged})` : ""}`
    }
    case "renamed":
      return `${by} renamed ${historyValueLabel(e.old_value)} to ${historyValueLabel(value)}`
    case "wrapped":
      return value?.kind === "boolean"
        ? `${by} ${value.value ? "enabled" : "disabled"} Journey Wrapped`
        : `${by} changed Journey Wrapped`
    case "nudge":
      return value?.kind === "text"
        ? value.text === "0"
          ? `${by} turned journey kind reminders off`
          : `${by} set journey kind reminders to ${value.text} days after it ends`
        : `${by} changed the journey's kind reminders`
    case "dissolved": {
      const trips = historyValueLabel(e.old_value)
      return `${by} dissolved ${name}${trips ? ` (trips: ${trips})` : ""}`
    }
  }
}

// country name for each currency code (for search)
export const CURRENCY_COUNTRIES: Record<string, string> = {
  AED: "United Arab Emirates",
  AFN: "Afghanistan",
  ALL: "Albania",
  AMD: "Armenia",
  ANG: "Curaçao",
  AOA: "Angola",
  ARS: "Argentina",
  AUD: "Australia",
  AWG: "Aruba",
  AZN: "Azerbaijan",
  BAM: "Bosnia and Herzegovina",
  BBD: "Barbados",
  BDT: "Bangladesh",
  BGN: "Bulgaria",
  BHD: "Bahrain",
  BIF: "Burundi",
  BMD: "Bermuda",
  BND: "Brunei",
  BOB: "Bolivia",
  BRL: "Brazil",
  BSD: "Bahamas",
  BTN: "Bhutan",
  BWP: "Botswana",
  BYN: "Belarus",
  BZD: "Belize",
  CAD: "Canada",
  CDF: "Congo - Kinshasa",
  CHF: "Switzerland",
  CLP: "Chile",
  CNY: "China ",
  COP: "Colombia",
  CRC: "Costa Rica",
  CUP: "Cuba",
  CVE: "Cape Verde",
  CZK: "Czechia",
  DJF: "Djibouti",
  DKK: "Denmark",
  DOP: "Dominican Republic",
  DZD: "Algeria",
  EGP: "Egypt",
  ERN: "Eritrea",
  ETB: "Ethiopia",
  EUR: "European Union",
  FJD: "Fiji",
  FKP: "Falkland Islands",
  GBP: "United Kingdom",
  GEL: "Georgia",
  GHS: "Ghana",
  GIP: "Gibraltar",
  GMD: "Gambia",
  GNF: "Guinea",
  GTQ: "Guatemala",
  GYD: "Guyana",
  HKD: "Hong Kong",
  HNL: "Honduras",
  HTG: "Haiti",
  HUF: "Hungary",
  IDR: "Indonesia",
  ILS: "Israel",
  INR: "India",
  IQD: "Iraq",
  IRR: "Iran",
  ISK: "Iceland",
  JMD: "Jamaica",
  JOD: "Jordan",
  JPY: "Japan",
  KES: "Kenya",
  KGS: "Kyrgyzstan",
  KHR: "Cambodia",
  KMF: "Comoros",
  KPW: "North Korea",
  KRW: "South Korea",
  KWD: "Kuwait",
  KYD: "Cayman Islands",
  KZT: "Kazakhstan",
  LAK: "Laos",
  LBP: "Lebanon",
  LKR: "Sri Lanka",
  LRD: "Liberia",
  LSL: "Lesotho",
  LYD: "Libya",
  MAD: "Morocco",
  MDL: "Moldova",
  MGA: "Madagascar",
  MKD: "North Macedonia",
  MMK: "Myanmar (Burma)",
  MNT: "Mongolia",
  MOP: "Macao",
  MRU: "Mauritania",
  MUR: "Mauritius",
  MVR: "Maldives",
  MWK: "Malawi",
  MXN: "Mexico",
  MYR: "Malaysia",
  MZN: "Mozambique",
  NAD: "Namibia",
  NGN: "Nigeria",
  NIO: "Nicaragua",
  NOK: "Norway",
  NPR: "Nepal",
  NZD: "New Zealand",
  OMR: "Oman",
  PAB: "Panama",
  PEN: "Peru",
  PGK: "Papua New Guinea",
  PHP: "Philippines",
  PKR: "Pakistan",
  PLN: "Poland",
  PYG: "Paraguay",
  QAR: "Qatar",
  RON: "Romania",
  RSD: "Serbia",
  RUB: "Russia",
  RWF: "Rwanda",
  SAR: "Saudi Arabia",
  SBD: "Solomon Islands",
  SCR: "Seychelles",
  SDG: "Sudan",
  SEK: "Sweden",
  SGD: "Singapore",
  SHP: "St. Helena",
  SLE: "Sierra Leone",
  SLL: "Sierra Leone",
  SOS: "Somalia",
  SRD: "Suriname",
  SSP: "South Sudan",
  STN: "São Tomé and Príncipe",
  SVC: "El Salvador",
  SYP: "Syria",
  SZL: "Eswatini",
  THB: "Thailand",
  TJS: "Tajikistan",
  TMT: "Turkmenistan",
  TND: "Tunisia",
  TOP: "Tonga",
  TRY: "Türkiye",
  TTD: "Trinidad and Tobago",
  TWD: "Taiwan",
  TZS: "Tanzania",
  UAH: "Ukraine",
  UGX: "Uganda",
  USD: "United States",
  UYU: "Uruguay",
  UZS: "Uzbekistan",
  VES: "Venezuela",
  VND: "Vietnam",
  VUV: "Vanuatu",
  WST: "Samoa",
  XAF: "Central African Republic",
  XCD: "Antigua and Barbuda",
  XOF: "Senegal",
  XPF: "French Polynesia",
  YER: "Yemen",
  ZAR: "South Africa",
  ZMW: "Zambia",
  ZWL: "Zimbabwe",
}
