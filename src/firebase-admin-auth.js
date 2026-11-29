(function () {
  if (!window.KPT_CONFIG?.firebaseAuthEnabled) return;
  const ready = (async () => {
    const [{ app }, authModule] = await Promise.all([
      import('./promotion-firebase.js'),
      import('https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js')
    ]);
    const auth = authModule.getAuth(app);
    await auth.authStateReady();
    return { auth, authModule };
  })();
  window.KPTFirebaseAuth = {
    async token() {
      const { auth } = await ready;
      if (!auth.currentUser) throw new Error('Sign-in required.');
      let previousUid;
      try { previousUid = sessionStorage.getItem('tccd-firebase-uid'); } catch (error) { previousUid = null; }
      if (previousUid !== auth.currentUser.uid) {
        window.KPTTransport?.clearTokens();
        try { sessionStorage.setItem('tccd-firebase-uid', auth.currentUser.uid); } catch (error) { /* session-only fallback */ }
      }
      return auth.currentUser.getIdToken();
    },
    async signIn() {
      const { auth, authModule } = await ready;
      await authModule.setPersistence(auth, authModule.browserSessionPersistence);
      const provider = new authModule.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const result = await authModule.signInWithPopup(auth, provider);
      return result.user.getIdToken();
    },
    async signOut() {
      const { auth, authModule } = await ready;
      await authModule.signOut(auth);
    }
  };
})();
