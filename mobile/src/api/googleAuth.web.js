const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;

export const GOOGLE_SIGN_IN_ENABLED = Boolean(webClientId);

let scriptPromise = null;

// Load Google Identity Services
function loadGoogleScript() {
  if (typeof window === 'undefined') {
    return Promise.reject(
      new Error('Google Sign-In requires a browser.')
    );
  }

  if (window.google?.accounts?.id) {
    return Promise.resolve();
  }

  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');

      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;

      script.onload = () => resolve();

      script.onerror = () => {
        script.remove();
        scriptPromise = null;
        reject(new Error('Failed to load Google Identity Services.'));
      };

      document.head.appendChild(script);
    });
  }

  return scriptPromise;
}

// Configure browser-based Google Sign-In
export async function configureGoogleSignIn() {
  if (!webClientId) {
    throw new Error('Google Web Client ID is not configured.');
  }

  await loadGoogleScript();
}

// Render the official Google Sign-In button
export async function renderGoogleButton(
  container,
  onSuccess,
  onError
) {
  await configureGoogleSignIn();

  if (!container || !container.isConnected) {
    return;
  }

  container.replaceChildren();

  window.google.accounts.id.initialize({
    client_id: webClientId,

    callback: (response) => {
      if (!response.credential) {
        onError(new Error('Google did not return an ID token.'));
        return;
      }

      onSuccess(response.credential);
    },

    auto_select: false,
    ux_mode: 'popup',
  });

  window.google.accounts.id.renderButton(container, {
    theme: 'outline',
    size: 'large',
    text: 'continue_with',
    shape: 'rectangular',
    width: 280,
  });
}

// Preserve compatibility with existing imports
export async function signInWithGoogle() {
  throw new Error(
    'Please use the Google Sign-In button in your browser.'
  );
}