import { initializeApp } from 'firebase/app'

// These values identify the project and are public by design.
// Access is controlled by firestore.rules and Google sign-in.
export const app = initializeApp({
  apiKey: 'AIzaSyA1ZM81AIYz5Ko0q9QP7ouBTB5jzePRrCQ',
  authDomain: 'lexory.web.app', // the address people see in Google's sign-in window
  projectId: 'vocab-app-58147',
  storageBucket: 'vocab-app-58147.firebasestorage.app',
  messagingSenderId: '1026213201199',
  appId: '1:1026213201199:web:14fc0d9a8205db0a23cdda',
  measurementId: 'G-J3WH5E9R0G',
})
