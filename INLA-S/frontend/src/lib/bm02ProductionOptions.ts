export const PRINT_COLOR_OPTIONS = ["0", "1", "2", "3", "4", "5", "6", "7"] as const;

export const MOISTURE_RESISTANCE_NONE = "Không chống thấm";

export const MOISTURE_RESISTANCE_OPTIONS = [
  MOISTURE_RESISTANCE_NONE,
  "Chống thấm mặt ngoài",
  "Chống thấm mặt trong",
  "Chống thấm 2 mặt",
] as const;

export const LAMINATION_NONE = "Không cán màng";

export const LAMINATION_OPTIONS = [
  LAMINATION_NONE,
  "Cán màng mặt ngoài",
  "Cán màng mặt trong",
  "Cán màng 2 mặt",
] as const;
