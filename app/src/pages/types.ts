import type { ClubContext } from '../lib/club'
import type { FirebaseServices } from '../lib/firebase/client'

/** Props every signed-in club page receives. */
export type PageProps = {
  services: FirebaseServices
  club: ClubContext
  currentUid: string
}
