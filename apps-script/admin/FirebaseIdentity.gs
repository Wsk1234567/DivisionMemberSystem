function verifyFirebaseIdToken_(token) {
  const props = properties_();
  const project = String(props.getProperty('FIRESTORE_PROJECT_ID') || '');
  const key = String(props.getProperty('FIREBASE_WEB_API_KEY') || '');
  if (!project || !key) throw new Error('Firebase sign-in is not configured.');
  let claims;
  try {
    claims = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(token.split('.')[1])).getDataAsString());
  } catch (error) { throw new Error('Invalid Firebase sign-in token.'); }
  if (claims.aud !== project || claims.iss !== 'https://securetoken.google.com/' + project || Number(claims.exp) * 1000 <= Date.now()) throw new Error('Firebase sign-in audience, issuer or expiry is invalid.');
  // Every button press used to check the token with Google again (one extra network
  // round trip). A token Google already accepted is remembered, by its SHA-256 only,
  // for at most 10 minutes and never past its own expiry.
  const cached = verifiedTokenCache_(token);
  const remembered = cached && cached.get();
  if (remembered) return actorFromEmail_(remembered);
  const response = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(key), {
    method: 'post', contentType: 'application/json', payload: JSON.stringify({ idToken: token }), muteHttpExceptions: true
  });
  if (response.getResponseCode() !== 200) throw new Error('Google sign-in failed. Please sign in again.');
  const accounts = JSON.parse(response.getContentText()).users;
  const user = accounts && accounts[0];
  if (!user || user.localId !== claims.sub || user.emailVerified !== true || claims.email_verified !== true
    || user.email !== claims.email || claims.firebase?.sign_in_provider !== 'google.com' || user.disabled) throw new Error('Verified Google sign-in is required.');
  const email = String(user.email).trim().toLowerCase();
  if (cached) cached.put(email, Math.min(600, Math.floor(Number(claims.exp) - Date.now() / 1000) - 30));
  return actorFromEmail_(email);
}
function verifiedTokenCache_(token) {
  if (typeof CacheService === 'undefined' || !Utilities.computeDigest) return null;
  try {
    const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(token), Utilities.Charset.UTF_8);
    const name = 'fbid:' + digest.map(byte => ((byte + 256) % 256).toString(16).padStart(2, '0')).join('');
    const cache = CacheService.getScriptCache();
    return {
      get: () => { try { return cache.get(name); } catch (error) { return null; } },
      put: (email, seconds) => { if (seconds >= 30) { try { cache.put(name, email, seconds); } catch (error) { /* best-effort */ } } }
    };
  } catch (error) { return null; }
}
