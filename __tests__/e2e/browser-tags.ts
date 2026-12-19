export const PHONE_MAX_WIDTH = 430

export function widthTags(width: number, ...always: string[]): string[] {
  return width <= PHONE_MAX_WIDTH ? [...always, '@phone'] : always
}
