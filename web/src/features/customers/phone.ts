// Phones are stored as digits only. Ten digits (area code + number) show as "261 555-0000";
// any other length is shown as stored, because guessing a format could misstate the number.
export function formatPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length !== 10) return phone;
  return `${digits.slice(0, 3)} ${digits.slice(3, 6)}-${digits.slice(6)}`;
}
