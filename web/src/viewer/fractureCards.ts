// Which fracture cards on the model are open (#113). A closed card shows only
// its shape and title, so many findings don't bury the model, and at most a
// few cards are open at once, fewer in a smaller view.

// The room an open card takes, with space around it, in pixels: about the
// height of a card with a two-line bone name, and the width of a typical one.
const OPEN_CARD_HEIGHT = 120
const OPEN_CARD_WIDTH = 220
// The strips along the top and bottom of the view that labels keep clear of:
// the notice saying this is a standard skeleton, and the view controls.
const KEPT_CLEAR = 64 + 60

/**
 * How many cards can be open at once in a view this size, in pixels: as many
 * as fit down the view, and no more than fit across it. About four on a
 * 13-inch laptop, and always at least one.
 */
export function openCardLimit(width: number, height: number) {
  const down = Math.floor((height - KEPT_CLEAR) / OPEN_CARD_HEIGHT)
  const across = Math.floor(width / OPEN_CARD_WIDTH)
  return Math.max(1, Math.min(down, across))
}

// The patient's last choice for one card: opened or closed.
export type CardChoice = { findingId: string; open: boolean }

/** The choices with this one added as the latest, replacing any earlier one. */
export function withChoice(
  choices: CardChoice[],
  findingId: string,
  open: boolean,
): CardChoice[] {
  return [
    ...choices.filter((choice) => choice.findingId !== findingId),
    { findingId, open },
  ]
}

/**
 * The cards to show open, from the findings shown on the model, in order. The
 * cards the patient opened come first, latest first, then the first few cards
 * they haven't touched, which start open. A card the patient closed stays
 * closed. Past the limit, the card opened longest ago closes, so opening one
 * more never goes over it.
 */
export function openCards(
  findingIds: string[],
  choices: CardChoice[],
  limit: number,
) {
  const shown = new Set(findingIds)
  const chosen = new Set(choices.map((choice) => choice.findingId))
  const opened = choices
    .filter((choice) => choice.open && shown.has(choice.findingId))
    .map((choice) => choice.findingId)
    .reverse()
  const untouched = findingIds
    .slice(0, limit)
    .filter((findingId) => !chosen.has(findingId))
  return new Set([...opened, ...untouched].slice(0, limit))
}
