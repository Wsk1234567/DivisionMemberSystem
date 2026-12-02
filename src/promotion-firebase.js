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
  if (error.code === 'permission-denied') return 'Permission denied. Check that the Promotion rules are published. / 没有权限，请检查 Promotion Rules 是否已发布。';
  if (error.code === 'auth/unauthorized-domain') return 'This domain is not authorised for Firebase login. / 当前域名尚未获准 Firebase 登录。';
  if (error.code === 'auth/popup-blocked') return 'Allow the sign-in popup and try again. / 请允许登录弹出窗口后重试。';
  return 'The operation did not finish. Check the network or Firebase setup. / 操作没有完成，请检查网络或 Firebase 设置。错误：' + (error.code || 'unknown');
}
