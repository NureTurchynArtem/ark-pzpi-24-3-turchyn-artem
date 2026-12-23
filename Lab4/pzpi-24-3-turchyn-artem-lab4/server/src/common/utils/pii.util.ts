/**
 * Шаблони персональних даних і замінники, якими вони маскуються перед
 * збереженням тексту запиту та передаванням його до зовнішньої мовної моделі
 * (мінімізація даних відповідно до GDPR). Порядок важливий: спочатку довші
 * шаблони.
 */
const PERSONAL_DATA_PATTERNS: ReadonlyArray<[RegExp, string]> = [
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[EMAIL]'],
  [/\bUA\d{27}\b/gi, '[IBAN]'],
  [/\b\d{4}(?:[ -]?\d{4}){3}\b/g, '[CARD]'],
  [/\+\d[\d ()-]{8,}\d/g, '[PHONE]'],
  [/\b0\d{2}[ )-]*\d{3}[ -]*\d{2}[ -]*\d{2}\b/g, '[PHONE]'],
];

/**
 * Замінює email-адреси, номери телефонів, банківських карток і IBAN у тексті
 * на позначки [EMAIL], [PHONE], [CARD], [IBAN]
 */
export function maskPersonalData(text: string): string {
  return PERSONAL_DATA_PATTERNS.reduce(
    (masked, [pattern, replacement]) => masked.replace(pattern, replacement),
    text,
  );
}
