import { useEffect, useRef, useState } from 'react';
import { Keyboard, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppTitle } from '@/components/AppTitle';
import { Button, Divider, FieldLabel, Input, KeyboardAwareScrollView } from '@/components/design';
import { C } from '@/constants/colors';
import { InputMetrics, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { AppleLogoIcon, EyeIcon, EyeOffIcon, GoogleLogoIcon } from '@/components/FigmaIcons';
import { PressBtn } from '@/components/PressBtn';
import { type OAuthProvider, signInWithOAuth } from '@/lib/oauth';
import { supabase } from '@/lib/supabase';
import { errorMessage } from '@/utils/errors';
import { mediumHaptic, selectionHaptic } from '@/utils/haptics';
import { Text } from '@/components/design/Text';

const TITLE_REF = 100;

const OAUTH_ICONS: Record<OAuthProvider, React.ReactElement> = {
  google: <GoogleLogoIcon size={32} />,
  apple: <AppleLogoIcon size={32} />,
};

// The very first thing an unauthenticated user sees — rendered directly by the root layout in
// place of the app (not a routed/pushed screen), so there's nowhere to navigate "back" to.
// Signing in/up resolves via the auth-state listener in _layout.tsx, which swaps this out for
// the real app automatically.
// `preview` (TEMPORARY, from the Home screen's preview buttons): no account is touched — any of
// the sign-in buttons just moves on to the next screen.
export function AuthGate({ preview }: { preview?: () => void } = {}) {
  const { width } = useWindowDimensions();
  const formW = Math.min(width - Spacing.screen * 2, InputMetrics.formWidth);
  const [titleW, setTitleW] = useState(0);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [loadingAction, setLoadingAction] = useState<'signin' | 'signup' | OAuthProvider | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loading = loadingAction !== null;
  // Sign in / Sign up ride up with the fields while typing, so they sit the usual distance over the keyboard too (not the Apple / Google buttons).
  const buttonsRef = useRef<View>(null);

  const handleOAuth = async (provider: OAuthProvider) => {
    setError(null);
    if (preview) { mediumHaptic(); preview(); return; }
    setLoadingAction(provider);
    try {
      await signInWithOAuth(provider);
      mediumHaptic();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoadingAction(null);
    }
  };

  const handleAuth = async (mode: 'signin' | 'signup') => {
    if (preview) { mediumHaptic(); preview(); return; }
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) { setError('Enter an email and password.'); return; }
    setError(null);
    setLoadingAction(mode);
    try {
      if (mode === 'signup') {
        const { error: signUpError } = await supabase.auth.signUp({ email: trimmedEmail, password });
        if (signUpError) throw signUpError;
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({ email: trimmedEmail, password });
        if (signInError) throw signInError;
      }
      mediumHaptic();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoadingAction(null);
    }
  };

  return (
    <SafeAreaView style={s.safe}>
      <KeyboardAwareScrollView
        style={s.flex}
        contentContainerStyle={s.center}
        keepInView={buttonsRef}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
          <View style={s.content}>
            {/* "TAB RAT" and the cheese span exactly the form's width, so they sit flush with the fields:
                the title is measured once off-screen at a reference size, then scaled to fit. */}
            <View style={s.measure} pointerEvents="none" onLayout={(e) => setTitleW(e.nativeEvent.layout.width)}>
              <AppTitle size={TITLE_REF} />
            </View>
            <AppTitle size={titleW ? TITLE_REF * formW / titleW : formW / 5.1} style={s.appName} />

            <View style={s.form}>
              <View style={{ gap: 6 }}>
                <FieldLabel style={{ marginBottom: 0 }}>EMAIL</FieldLabel>
                <Input
                  value={email}
                  onChangeText={(t) => { setEmail(t); setError(null); }}
                  placeholder="you@example.com"
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  // iOS AutoFill's suggestion bar is what makes the keyboard slow to come up and
                  // jump when moving between these two fields, so it's switched off.
                  textContentType="none"
                  autoComplete="off"
                />
              </View>

              <View style={{ gap: 6, marginTop: 16 }}>
                <FieldLabel style={{ marginBottom: 0 }}>PASSWORD</FieldLabel>
                <View style={s.passwordWrap}>
                  <Input
                    value={password}
                    onChangeText={(t) => { setPassword(t); setError(null); }}
                    placeholder="••••••••"
                    secureTextEntry={!passwordVisible}
                    autoCapitalize="none"
                    autoCorrect={false}
                    textContentType="none"
                    autoComplete="off"
                    onSubmitEditing={() => handleAuth('signin')}
                    returnKeyType="done"
                    style={{ paddingRight: 44 }}
                  />
                  <PressBtn
                    style={s.passwordToggle}
                    onPress={() => setPasswordVisible((v) => !v)}
                    activeOpacity={0.6}
                    noShadow
                  >
                    {passwordVisible ? <EyeIcon size={17} /> : <EyeOffIcon size={17} />}
                  </PressBtn>
                </View>
              </View>

              {error && <Text style={s.errorText}>{error}</Text>}

              <View ref={buttonsRef} collapsable={false} style={s.authRow}>
                <Button
                  variant="secondary"
                  size="big"
                  label={loadingAction === 'signin' ? 'Please wait...' : 'Sign in'}
                  onPress={() => handleAuth('signin')}
                  disabled={loading}
                  style={{ flex: 1 }}
                />
                <Button
                  variant="black"
                  size="big"
                  label={loadingAction === 'signup' ? 'Please wait...' : 'Sign up'}
                  onPress={() => handleAuth('signup')}
                  disabled={loading}
                  style={{ flex: 1 }}
                />
              </View>

              <View style={s.dividerRow}>
                <Divider style={s.dividerLine} />
                <Text style={s.dividerText}>or continue with</Text>
                <Divider style={s.dividerLine} />
              </View>

              <View style={s.oauthRow}>
                {(['apple', 'google'] as const).map((provider) => (
                  <PressBtn
                    key={provider}
                    style={s.oauthCircleWrap}
                    onPress={() => { selectionHaptic(); handleOAuth(provider); }}
                    disabled={loading}
                    activeOpacity={0.75}
                    noShadow
                  >
                    <View style={[s.oauthCircle, loadingAction === provider && s.oauthCircleActive]}>
                      {OAUTH_ICONS[provider]}
                    </View>
                  </PressBtn>
                ))}
              </View>
            </View>
          </View>
      </KeyboardAwareScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  flex: { flex: 1 },
  center: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', width: '100%', paddingVertical: 40 },
  // The 24px inset lives on `content`, so it only affects the title and form.
  content: { width: '100%', alignItems: 'center', paddingHorizontal: Spacing.screen },
  appName: { marginBottom: 32 },
  measure: { position: 'absolute', opacity: 0, left: 0, top: 0 },
  form: { width: '100%', maxWidth: InputMetrics.formWidth },
  passwordWrap: { justifyContent: 'center' },
  passwordToggle: { position: 'absolute', right: 14, height: '100%', justifyContent: 'center' },
  authRow: { flexDirection: 'row', gap: 10, marginTop: 20 },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 20, marginBottom: 10 },
  dividerLine: { flex: 1 },
  dividerText: { ...Type.caption, color: C.textSub },
  // Transparent by default, filled solid only while active — yellow, and "active" means "this
  // provider's sign-in is in flight" rather than "selected."
  oauthRow: { flexDirection: 'row', justifyContent: 'center', gap: 16 },
  oauthCircleWrap: { alignItems: 'center', justifyContent: 'center' },
  oauthCircle: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: 'transparent' },
  oauthCircleActive: { backgroundColor: C.yellow },
  errorText: { ...Type.cardDesc, color: C.error, marginTop: 12 },
});
