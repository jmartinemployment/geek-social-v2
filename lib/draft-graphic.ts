/**
 * The address a graphic draft's picture is read from, through this app (`/api/drafts/{id}/graphic.jpg`; the browser never calls
 * GeekAPI). It names the draft's file on the media server as well as the draft: a draft drawn again gets a new file, so its picture gets
 * a new address, and a page already showing the draft loads the new picture when it reads the draft again. With the draft's id alone, a
 * page left open went on showing the picture it had loaded first, since a browser keeps an image it has already shown at the same
 * address (Jeff, 9 Dec 2026: the redrawn ads still showed the old pictures). The route reads the draft's file as it is now, whatever
 * the address names.
 */
export function graphicOf(draft: { id: string; mediaId?: string | null }): string {
  const address = `/api/drafts/${encodeURIComponent(draft.id)}/graphic.jpg`;
  return draft.mediaId ? `${address}?file=${encodeURIComponent(draft.mediaId)}` : address;
}
