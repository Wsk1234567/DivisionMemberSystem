import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getFirestore } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
export const app = initializeApp({
  apiKey: 'AIzaSyAsMzLjida53olQ7np67h0p3GF-sTMobU0',
  authDomain: 'tccd-942b9.firebaseapp.com',
  projectId: 'tccd-942b9',
  appId: '1:72646813761:web:08618d79ecb385cd5ebec0'
}, 'promotion-trial');
export const db = getFirestore(app);
export const ownerEmail = 'sttjjj1234@gmail.com';
export function errorText(error) {
  if (error.code === 'permission-denied') return '没有权限。请检查 Firestore 的 Promotion 规则是否已经发布。';
  if (error.code === 'auth/unauthorized-domain') return '当前域名还没获准登录。请在 Firebase Authentication 的 Authorized domains 加入此网站域名。';
  if (error.code === 'auth/popup-blocked') return '登录窗口被挡住了，请允许弹出窗口后重试。';
  return '操作没有完成，请检查网络或 Firebase 设置。错误：' + (error.code || 'unknown');
}
