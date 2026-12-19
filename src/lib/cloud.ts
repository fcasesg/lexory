// Loaded only when someone signs in, so the app stays light for everyone else.
import { deleteUser, getAuth, GoogleAuthProvider, onAuthStateChanged, reauthenticateWithPopup, signInWithPopup, signOut } from 'firebase/auth'
import { deleteDoc, doc, getFirestore, runTransaction, serverTimestamp } from 'firebase/firestore/lite'
import { app } from './firebase'
import { mergeProgress, sameProgress } from './merge'
import { emptyProgress, type Progress } from './schedule'

const auth = getAuth(app)
const db = getFirestore(app)

export interface Account { uid: string; email: string }

export const watchAccount = (cb: (a: Account | null) => void) =>
  onAuthStateChanged(auth, (u) => cb(u && { uid: u.uid, email: u.email ?? '' }))

export const signIn = () => signInWithPopup(auth, new GoogleAuthProvider())
export const leave = () => signOut(auth)

/** Merges this device with the saved copy, stores the result and returns it. */
export function syncProgress(uid: string, local: Progress): Promise<Progress> {
  const ref = doc(db, 'progress', uid)
  return runTransaction(db, async (t) => {
    const snap = await t.get(ref)
    const remote: Progress = { ...emptyProgress(), ...(snap.exists() ? JSON.parse(snap.data().data) : {}) }
    const merged = mergeProgress(local, remote)
    if (!snap.exists() || !sameProgress(merged, remote)) {
      t.set(ref, { data: JSON.stringify(merged), updated: serverTimestamp() })
    }
    return merged
  })
}

/** Deletes the saved progress and the account. Google asks to confirm who you are first. */
export async function deleteAccount() {
  const user = auth.currentUser
  if (!user) return
  await reauthenticateWithPopup(user, new GoogleAuthProvider())
  await deleteDoc(doc(db, 'progress', user.uid))
  await deleteUser(user)
}
