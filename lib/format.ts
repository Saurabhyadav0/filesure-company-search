const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

/** "1997-10-23" -> "23 Oct 1997". Avoids Date so time zones cannot shift the day. */
export function formatDate(iso: string): string {
  const [year, month, day] = iso.split("-");
  return `${Number(day)} ${MONTHS[Number(month) - 1]} ${year}`;
}

const rupees = new Intl.NumberFormat("en-IN");

/** 42900000 -> "₹4,29,00,000" (Indian digit grouping). */
export const formatRupees = (amount: number) => `₹${rupees.format(amount)}`;

export const plural = (count: number) =>
  `${count} ${count === 1 ? "company" : "companies"}`;
