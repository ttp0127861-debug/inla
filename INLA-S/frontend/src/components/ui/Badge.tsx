import { tones } from "./badgeTone";

export function Badge({
  children,
  tone = "neutral",
}: {
  children: string;
  tone?: keyof typeof tones;
}) {
  return (
    <span
      className={`inline-flex min-h-[26px] items-center rounded-[4px] px-2 py-1 text-xs leading-4 font-semibold ${tones[tone]} ${/quá hạn/i.test(children) ? "font-bold" : ""}`}
    >
      {children}
    </span>
  );
}

