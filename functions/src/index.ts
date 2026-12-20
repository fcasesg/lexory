import Anthropic from '@anthropic-ai/sdk'
import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { logger } from 'firebase-functions'
import { defineSecret } from 'firebase-functions/params'
import { onCall } from 'firebase-functions/v2/https'
import { checkSentence as check } from './check.js'
import type { Store } from './limits.js'
import meanings from './meanings.json' with { type: 'json' }
import { claude } from './model.js'

const key = defineSecret('ANTHROPIC_API_KEY')
const db = getFirestore(initializeApp())

const store: Store = {
  transact: (fn) =>
    db.runTransaction((t) =>
      fn({
        get: async (path) => (await t.get(db.doc(path))).data(),
        set: (path, data) => void t.set(db.doc(path), data),
      }),
    ),
}

export const checkSentence = onCall(
  {
    region: 'europe-west2',
    secrets: [key],
    cors: ['https://fcasesg.github.io', /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/],
    maxInstances: 1,
    concurrency: 20,
    cpu: 1,
    memory: '256MiB',
    timeoutSeconds: 40,
  },
  (request) =>
    check(
      request.auth && { uid: request.auth.uid, provider: request.auth.token.firebase?.sign_in_provider },
      request.data,
      {
        store,
        model: claude(new Anthropic({ apiKey: key.value() })),
        meanings,
        now: () => new Date(),
        log: (message) => logger.warn(message),
      },
    ),
)
