/**
 * Чистые помощники для уникальности видов бактерий (без зависимостей Node/DOM).
 */

/**
 * Возвращает уникальность вида — последнюю цифру имени файла.
 * `11111` → 1; `11312` → 2; `12243` → 3. Нецифра/пустая строка → NaN.
 */
export function getUniqueness(species: string): number {
  if (typeof species !== "string" || species.length === 0) return NaN;
  const lastChar = species[species.length - 1];
  if (!/[0-9]/.test(lastChar)) return NaN;
  return parseInt(lastChar, 10);
}
