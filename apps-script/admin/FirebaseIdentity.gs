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
  const response = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(key), {
    method: 'post', contentType: 'application/json', payload: JSON.stringify({ idToken: token }), muteHttpExceptions: true
  });
  if (response.getResponseCode() !== 200) throw new Error('Google sign-in failed. Please sign in again.');
  const accounts = JSON.parse(response.getContentText()).users;
  const user = accounts && accounts[0];
  if (!user || user.localId !== claims.sub || user.emailVerified !== true || claims.email_verified !== true
    || user.email !== claims.email || claims.firebase?.sign_in_provider !== 'google.com' || user.disabled) throw new Error('Verified Google sign-in is required.');
  return actorFromEmail_(String(user.email).trim().toLowerCase());
}
