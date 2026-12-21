// Configuración pública de la app web. El SDK administra la sesión de Google.
const FIREBASE_WEB = /*FIREBASE_WEB*/ null;
let googleAccount = null, googleAuth = null, googleSDK = null, googleBusy = false;

function renderGoogleAccount() {
  const signIn = $('pfGoogle'), signOut = $('pfGoogleOut');
  signIn.hidden = !!googleAccount;
  $('pfGoogleSession').hidden = !googleAccount;
  signIn.disabled = signOut.disabled = googleBusy;
  setText('pfGoogleUser', googleAccount ? googleAccount.displayName || googleAccount.email || 'Google' : '');
}

async function initGoogleAccount() {
  if (!FIREBASE_WEB || location.protocol !== 'https:') return;
  $('pfAccount').hidden = false;
  if (googleAuth || googleBusy) return;
  googleBusy = true;
  renderGoogleAccount();
  try {
    const [app, sdk] = await Promise.all([
      import('https://www.gstatic.com/firebasejs/12.9.0/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/12.9.0/firebase-auth.js')
    ]);
    const auth = sdk.getAuth(app.initializeApp(FIREBASE_WEB, 'jaquechess'));
    auth.languageCode = document.documentElement.lang;
    await auth.authStateReady();
    googleAuth = auth;
    googleSDK = sdk;
    googleAccount = auth.currentUser;
    sdk.onAuthStateChanged(auth, user => {
      googleAccount = user;
      renderGoogleAccount();
    });
  } catch {
    setText('pfGoogleStatus', 'No se pudo cargar el acceso con Google. Vuelve a intentarlo.');
  } finally {
    googleBusy = false;
    renderGoogleAccount();
  }
}

async function changeGoogleSession() {
  if (googleBusy) return;
  setText('pfGoogleStatus', '');
  if (!googleAuth) { await initGoogleAccount(); return; }
  let signedOut = false;
  googleBusy = true;
  renderGoogleAccount();
  try {
    if (googleAccount) {
      await googleSDK.signOut(googleAuth);
      googleAccount = null;
      signedOut = true;
      setText('pfGoogleStatus', 'Sesión de Google cerrada.');
    } else {
      const provider = new googleSDK.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const { user } = await googleSDK.signInWithPopup(googleAuth, provider);
      const alias = user.displayName?.replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 20).trim();
      if (!$('mProf').hidden && !$('pfAlias').value.trim() && alias?.length >= 3) {
        $('pfAlias').value = alias;
        profileAliasChanged();
      }
    }
  } catch (error) {
    if (error.code === 'auth/popup-blocked') setText('pfGoogleStatus', 'El navegador bloqueó la ventana de Google. Permite ventanas emergentes y vuelve a intentarlo.');
    else if (error.code !== 'auth/popup-closed-by-user') setText('pfGoogleStatus', 'No se pudo cambiar la sesión de Google. Vuelve a intentarlo.');
  } finally {
    googleBusy = false;
    renderGoogleAccount();
    if (signedOut && !$('mProf').hidden && !$('pfForm').hidden) $('pfGoogle').focus({ preventScroll: true });
  }
}

on('pfGoogle', 'click', changeGoogleSession);
on('pfGoogleOut', 'click', changeGoogleSession);
