import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Alert,
  StyleSheet,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';

import { getAccessToken } from '../api/tokenStorage';
import * as GoogleAuth from '../api/googleAuth';
import { linkGoogleAccount } from '../api/auth';

export default function LinkGoogleScreen() {
  const router = useRouter();

  const googleButtonRef = useRef(null);
  const passwordRef = useRef('');
  const linkingRef = useRef(false);

  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const showError = (title, message) => {
    setErrorMessage(`${title}: ${message}`);

    if (Platform.OS !== 'web') {
      Alert.alert(title, message);
    }
  };

  const handlePasswordChange = (value) => {
    passwordRef.current = value;
    setPassword(value);
    setErrorMessage('');
  };

  // Link Google credentials to the existing account
  const handleGoogleCredential = async (idToken) => {
    if (linkingRef.current) return;

    setErrorMessage('');
    setSuccessMessage('');

    const currentPassword = passwordRef.current;

    if (!currentPassword) {
      showError(
        'Missing Information',
        'Please provide your StudyScotty password.'
      );
      return;
    }

    linkingRef.current = true;
    setLoading(true);

    try {
      // Retrieve the current StudyScotty access token
      const accessToken = await getAccessToken();

      if (!accessToken) {
        throw new Error(
          'Please log in to StudyScotty before linking Google.'
        );
      }

      // Send Google credentials and password to Django
      const response = await linkGoogleAccount(
        idToken,
        currentPassword,
        accessToken
      );

      passwordRef.current = '';
      setPassword('');

      setSuccessMessage(
        response.message ||
        'Google account linked successfully.'
      );

    } catch (error) {
      console.error('Google linking error:', error);

      showError(
        'Linking Failed',
        error.message || 'Unable to link Google account.'
      );
    } finally {
      linkingRef.current = false;
      setLoading(false);
    }
  };

  // Initialize the official Google button on web
  useEffect(() => {
    if (
      Platform.OS !== 'web' ||
      !GoogleAuth.GOOGLE_SIGN_IN_ENABLED
    ) {
      return;
    }

    let active = true;
    const container = googleButtonRef.current;

    GoogleAuth.renderGoogleButton(
      container,
      (idToken) => {
        if (active) {
          handleGoogleCredential(idToken);
        }
      },
      (error) => {
        if (active) {
          showError('Linking Failed', error.message);
        }
      }
    ).catch((error) => {
      if (active) {
        showError('Linking Failed', error.message);
      }
    });

    return () => {
      active = false;
      container?.replaceChildren();
    };
  }, []);

  // Preserve native implementation for future use
  const handleLinkGoogle = async () => {
    if (!passwordRef.current) {
      showError(
        'Missing Information',
        'Please provide your StudyScotty password.'
      );
      return;
    }

    setErrorMessage('');
    setLoading(true);

    try {
      await GoogleAuth.configureGoogleSignIn();

      const idToken = await GoogleAuth.signInWithGoogle();

      if (idToken) {
        await handleGoogleCredential(idToken);
      }
    } catch (error) {
      showError(
        'Linking Failed',
        error.message || 'Unable to link Google account.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>
        Link Google Account
      </Text>

      <Text style={styles.description}>
        Connect your Google account to your existing
        StudyScotty account.
      </Text>

      {errorMessage ? (
        <Text
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={styles.error}
        >
          {errorMessage}
        </Text>
      ) : null}

      {successMessage ? (
        <View>
          <Text style={styles.success}>
            {successMessage}
          </Text>

          <TouchableOpacity
            style={styles.button}
            onPress={() => router.replace('/profile')}
          >
            <Text style={styles.buttonText}>
              Return to Profile
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <View
        style={successMessage ? styles.hidden : null}
      >
        <TextInput
          style={styles.input}
          placeholder="StudyScotty Password"
          secureTextEntry
          value={password}
          onChangeText={handlePasswordChange}
          editable={!loading}
        />

        <Text style={styles.instructions}>
          Enter your existing StudyScotty password,
          then select your UCR Google account.
        </Text>

        {Platform.OS === 'web' &&
          GoogleAuth.GOOGLE_SIGN_IN_ENABLED && (
            <View
              style={[
                styles.googleContainer,
                (!password || loading) && styles.disabled,
              ]}
              pointerEvents={
                !password || loading ? 'none' : 'auto'
              }
            >
              <div ref={googleButtonRef} />
            </View>
          )}

        {Platform.OS !== 'web' && (
          <TouchableOpacity
            style={styles.button}
            onPress={handleLinkGoogle}
            disabled={
              loading ||
              !GoogleAuth.GOOGLE_SIGN_IN_ENABLED
            }
          >
            <Text style={styles.buttonText}>
              {loading ? 'Linking...' : 'Link Google Account'}
            </Text>
          </TouchableOpacity>
        )}

        {!GoogleAuth.GOOGLE_SIGN_IN_ENABLED && (
          <Text style={styles.error}>
            Google account linking is currently unavailable.
          </Text>
        )}

        {loading && (
          <Text style={styles.instructions}>
            Linking your Google account...
          </Text>
        )}

        <TouchableOpacity
          onPress={() => router.back()}
          disabled={loading}
        >
          <Text style={styles.back}>Cancel</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    padding: 25,
    backgroundColor: '#FFFFFF',
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#2463a0',
    textAlign: 'center',
    marginBottom: 15,
  },
  description: {
    fontSize: 16,
    textAlign: 'center',
    marginBottom: 25,
  },
  input: {
    borderWidth: 1,
    borderColor: '#CCCCCC',
    borderRadius: 10,
    padding: 15,
    marginBottom: 15,
    fontSize: 16,
  },
  instructions: {
    fontSize: 14,
    color: '#666666',
    textAlign: 'center',
    marginBottom: 15,
  },
  googleContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
    marginBottom: 15,
    minHeight: 44,
  },
  disabled: {
    opacity: 0.5,
  },
  hidden: {
    display: 'none',
  },
  button: {
    backgroundColor: '#2463a0',
    padding: 16,
    borderRadius: 10,
    alignItems: 'center',
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: 'bold',
  },
  error: {
    color: '#b42318',
    fontSize: 15,
    textAlign: 'center',
    marginBottom: 15,
  },
  success: {
    color: '#15803d',
    fontSize: 17,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 20,
  },
  back: {
    color: '#2463a0',
    textAlign: 'center',
    marginTop: 20,
  },
});