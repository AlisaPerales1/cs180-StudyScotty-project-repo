import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';

import { login, loginWithGoogle } from '../api/auth';
import * as GoogleAuth from '../api/googleAuth';
import { saveTokens } from '../api/tokenStorage';

export default function LoginScreen() {
  const router = useRouter();
  const googleButtonRef = useRef(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const showError = (title, message) => {
    setErrorMessage(`${title}: ${message}`);

    if (Platform.OS !== 'web') {
      Alert.alert(title, message);
    }
  };

  // Regular email/password login
  const handleLogin = async () => {
    setErrorMessage('');

    if (!email.trim() || !password) {
      showError('Error', 'Please fill in all fields.');
      return;
    }

    if (!email.trim().toLowerCase().endsWith('@ucr.edu')) {
      showError('Invalid Email', 'Please use your UCR email.');
      return;
    }

    setLoading(true);

    try {
      const response = await login(email, password);

      if (!response.access || !response.refresh) {
        throw new Error(
          'The server did not return authentication tokens.'
        );
      }

      await saveTokens(response.access, response.refresh);

      console.log(
        'Login successful for:',
        response.user?.username
      );

      router.replace('/discovery');
    } catch (error) {
      console.error('Login error:', error);

      showError(
        'Login Failed',
        error.message || 'Unable to connect to the server.'
      );
    } finally {
      setLoading(false);
    }
  };

  // Process the Google ID token
  const handleGoogleCredential = async (idToken) => {
    setErrorMessage('');
    setLoading(true);

    try {
      const response = await loginWithGoogle(idToken);

      if (!response.access || !response.refresh) {
        throw new Error(
          'The server did not return authentication tokens.'
        );
      }

      await saveTokens(response.access, response.refresh);

      console.log(
        'Google login successful for:',
        response.user?.email
      );

      router.replace('/discovery');
    } catch (error) {
      console.error('Google Sign-In error:', error);

      showError(
        'Google Sign-In Failed',
        error.message || 'Unable to sign in with Google.'
      );
    } finally {
      setLoading(false);
    }
  };

  // Initialize the Google button on web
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
          showError('Google Sign-In Failed', error.message);
        }
      }
    ).catch((error) => {
      if (active) {
        showError('Google Sign-In Failed', error.message);
      }
    });

    return () => {
      active = false;
      container?.replaceChildren();
    };
  }, []);

  // Native implementation remains available for future use
  const handleGoogleLogin = async () => {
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
        'Google Sign-In Failed',
        error.message || 'Unable to sign in with Google.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>StudyScotty</Text>

      <Text style={styles.subtitle}>Welcome Back!</Text>

      {errorMessage ? (
        <Text
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={styles.error}
        >
          {errorMessage}
        </Text>
      ) : null}

      <TextInput
        style={styles.input}
        placeholder="UCR Email"
        autoCapitalize="none"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
      />

      <TextInput
        style={styles.input}
        placeholder="Password"
        secureTextEntry
        value={password}
        onChangeText={setPassword}
      />

      <TouchableOpacity
        style={styles.button}
        onPress={handleLogin}
        disabled={loading}
      >
        <Text style={styles.buttonText}>
          {loading ? 'Logging In...' : 'Log In'}
        </Text>
      </TouchableOpacity>

      {GOOGLE_SIGN_IN_ENABLED_FOR_WEB() && (
        <View
          style={[
            styles.googleContainer,
            loading && styles.disabled,
          ]}
          pointerEvents={loading ? 'none' : 'auto'}
        >
          <div ref={googleButtonRef} />
        </View>
      )}

      {Platform.OS !== 'web' &&
        GoogleAuth.GOOGLE_SIGN_IN_ENABLED && (
          <TouchableOpacity
            style={styles.googleButton}
            onPress={handleGoogleLogin}
            disabled={loading}
          >
            <Text style={styles.googleButtonText}>
              {loading ? 'Please wait...' : 'Continue with Google'}
            </Text>
          </TouchableOpacity>
        )}

      <TouchableOpacity
        onPress={() => router.push('/signup')}
        disabled={loading}
      >
        <Text style={styles.link}>
          Don&apos;t have an account? Sign Up
        </Text>
      </TouchableOpacity>
    </View>
  );
}

function GOOGLE_SIGN_IN_ENABLED_FOR_WEB() {
  return (
    Platform.OS === 'web' &&
    GoogleAuth.GOOGLE_SIGN_IN_ENABLED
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
    fontSize: 36,
    fontWeight: 'bold',
    textAlign: 'center',
    color: '#2463a0',
    marginBottom: 10,
  },
  subtitle: {
    fontSize: 22,
    textAlign: 'center',
    marginBottom: 35,
  },
  error: {
    color: '#b42318',
    marginBottom: 16,
    fontSize: 15,
  },
  input: {
    borderWidth: 1,
    borderColor: '#CCCCCC',
    borderRadius: 10,
    padding: 15,
    marginBottom: 15,
    fontSize: 16,
  },
  button: {
    backgroundColor: '#2463a0',
    padding: 16,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 10,
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: 'bold',
  },
  googleContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
    minHeight: 44,
  },
  disabled: {
    opacity: 0.5,
  },
  googleButton: {
    backgroundColor: '#FFFFFF',
    padding: 16,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CCCCCC',
    alignItems: 'center',
    marginTop: 15,
  },
  googleButtonText: {
    color: '#2463a0',
    fontSize: 18,
    fontWeight: 'bold',
  },
  link: {
    color: '#2463a0',
    textAlign: 'center',
    marginTop: 25,
    fontSize: 15,
  },
});