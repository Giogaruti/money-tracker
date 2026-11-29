import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { getStorage } from "firebase/storage";

const firebaseConfig = {
  apiKey: "AIzaSyDQSsDTNjIqUcklLqAjSHN617_voZzlqXI",
  authDomain: "mywealthtracker-68a60.firebaseapp.com",
  projectId: "mywealthtracker-68a60",
  storageBucket: "mywealthtracker-68a60.firebasestorage.app",
  messagingSenderId: "1075257523090",
  appId: "1:1075257523090:web:1bfc3805243432eeb85f4b",
  measurementId: "G-FH68CDQ8NH"
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);
export const storage = getStorage(app);