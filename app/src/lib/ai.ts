import type { FirebaseServices } from './firebase/client'
import { callFunction } from './club'

/** Requests accepted by the `aiAssist` Cloud Function. The server loads club data itself. */
export type AiRequest =
  | { kind: 'giftIdeas'; memberUid: string; budget?: string }
  | { kind: 'discussionQuestions'; bookId: string; spoilerFree?: boolean }
  | { kind: 'nextBooks' }
  | { kind: 'profileDraft'; text: string }
  | { kind: 'eventRecap'; eventId: string; notes: string }

export type AiProfileDraft = {
  about: string
  favoriteAuthors: string[]
  favoriteBooks: string[]
  genres: string[]
  hobbies: string[]
  favoriteTreats: string[]
  favoriteDrinks: string[]
  favoriteStores: string[]
  wishlist: string[]
  giftAvoid: string[]
}

export type AiResultMap = {
  giftIdeas: { ideas: Array<{ title: string; why: string; priceRange: string }> }
  discussionQuestions: { questions: string[] }
  nextBooks: { picks: Array<{ title: string; author: string; why: string }> }
  profileDraft: { profile: AiProfileDraft }
  eventRecap: { recap: string }
}

export type AiResponse<Kind extends AiRequest['kind']> = {
  kind: Kind
  result: AiResultMap[Kind]
  usage: { used: number; limit: number }
}

export async function runAi<Request extends AiRequest>(
  services: FirebaseServices,
  clubId: string,
  request: Request,
): Promise<AiResponse<Request['kind']>> {
  return callFunction<Request & { clubId: string }, AiResponse<Request['kind']>>(services, 'aiAssist', { ...request, clubId })
}
