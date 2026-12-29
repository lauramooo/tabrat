import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { CameraIcon, PEEKING_RAT, PeekingRatArt, PhotoIcon } from '@/components/FigmaIcons';
import { Button, Card, CloseButton, FieldLabel, FooterBar, Input, KeyboardAwareScrollView, RouteModal } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { supabase } from '@/lib/supabase';
import { errorMessage } from '@/utils/errors';
import { mediumHaptic, selectionHaptic } from '@/utils/haptics';

const MAX_LENGTH = 5000;
const MESSAGE_HEIGHT = 240;
// The pink banner at the top, with onboarding's peeking rat (PeekingRatArt) on its right, looking over
// the banner's bottom edge from inside it: the drawing is 623×467 and the edge goes at y=405, so the
// paws below that hang over it, as they hang over onboarding's name field.
const BANNER_HEIGHT = 120;
const BANNER_RAT_W = 150;
const BANNER_RAT_H = (BANNER_RAT_W * PEEKING_RAT.h) / PEEKING_RAT.w;
const BANNER_RAT_PAWS = (BANNER_RAT_H * (PEEKING_RAT.h - 405)) / PEEKING_RAT.h;
const SHOT_SIZE = 64;

/**
 * "Contact us", from the rat bubble on Home — a pop-up (RouteModal), like Profile beside it: an idea, a bug
 * or a question typed in (with a screenshot or photo, if there's one to show) without leaving the app. The
 * `contact` Edge Function keeps each one and emails it to us, with the sender's email to reply to.
 */
export default function ContactScreen() {
  const [message, setMessage] = useState('');
  const [shot, setShot] = useState<{ uri: string; base64: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A screenshot, or a photo of the problem: from the library, or taken there and then.
  const pickShot = async (from: 'camera' | 'library') => {
    selectionHaptic();
    if (from === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return;
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.5, base64: true };
    const result = from === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    const asset = result.canceled ? null : result.assets[0];
    if (asset?.base64) setShot({ uri: asset.uri, base64: asset.base64 });
  };

  const send = async () => {
    if (!message.trim()) return;
    setSending(true);
    setError(null);
    try {
      const { data, error: fnError } = await supabase.functions.invoke('contact', {
        body: { message: message.trim(), ...(shot ? { screenshot: shot.base64 } : {}) },
      });
      if (fnError) throw fnError;
      if (data?.error) throw new Error(data.error);
      mediumHaptic();
      setSent(true);
    } catch (e) {
      setError(errorMessage(e, 'Couldn’t send that. Check your connection and try again.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <RouteModal title={sent ? 'Thanks!' : 'Contact us'}>
      {(close) => (
      // Shrinks rather than fills, so the pop-up is as tall as the form and its button.
      <View style={{ flexShrink: 1 }}>
        <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
          {sent ? (
            <Text style={s.body}>{"We got your message, and we'll reply to your email if it needs an answer."}</Text>
          ) : (
            <>
              <Card row={false} radius={Radius.lg} style={s.banner}>
                <View pointerEvents="none" style={s.bannerRat}>
                  <PeekingRatArt width={BANNER_RAT_W} color={C.text} fillColor={C.bg} filled />
                </View>
                <Text style={s.bannerText}>{'Tell us\neverything'}</Text>
              </Card>

              <View style={s.field}>
                <FieldLabel style={s.label}>YOUR MESSAGE</FieldLabel>
                <Input value={message} onChangeText={(t) => { setMessage(t); setError(null); }}
                  placeholder="Write your message" multiline maxLength={MAX_LENGTH} returnKeyType="default"
                  style={s.message} />
                {/* Under the box: the screenshot on the left, lined up with the box's edge; on the right, how
                    much of the limit is used, counting up as it's typed, red once it's reached. */}
                <View style={s.underBox}>
                  {shot ? (
                    <View style={s.shot}>
                      <Image source={{ uri: shot.uri }} style={s.shotImage} accessibilityIgnoresInvertColors />
                      <View style={s.shotRemove}>
                        <CloseButton size="medium" restFill={C.white} accessibilityLabel="Remove screenshot"
                          onPress={() => { selectionHaptic(); setShot(null); }} />
                      </View>
                    </View>
                  ) : (
                    <View style={s.chips}>
                      <Button variant="secondary" size="small" label="Take photo" icon={<CameraIcon color={C.text} />} onPress={() => pickShot('camera')} />
                      <Button variant="secondary" size="small" label="Upload photo" icon={<PhotoIcon color={C.text} />} onPress={() => pickShot('library')} />
                    </View>
                  )}
                  <Text style={[s.count, message.length >= MAX_LENGTH && s.countFull]}>
                    {message.length.toLocaleString()}/{MAX_LENGTH.toLocaleString()}
                  </Text>
                </View>
              </View>
              {error && <Text style={s.error}>{error}</Text>}
            </>
          )}
        </KeyboardAwareScrollView>
        <FooterBar>
          {sent
            ? <Button variant="primary" size="big" label="Done" onPress={close} />
            : <Button variant="primary" size="big" label={sending ? 'Sending...' : 'Send message'}
                disabled={!message.trim()} onPress={sending ? undefined : send} />}
        </FooterBar>
      </View>
      )}
    </RouteModal>
  );
}

const s = StyleSheet.create({
  // The same as the app's other form pages (payment preferences, new trip, new home).
  content: { paddingHorizontal: Spacing.screen, paddingVertical: 20, paddingTop: 16, gap: Spacing.lg },
  body: { ...Type.bodySmall, color: C.textSub },
  banner: { height: BANNER_HEIGHT, backgroundColor: C.tripBg, justifyContent: 'center', padding: Spacing.lg },
  bannerRat: { position: 'absolute', right: Spacing.md, bottom: -BANNER_RAT_PAWS },
  bannerText: { ...Type.h2, color: C.text, lineHeight: 30 },
  field: { gap: Spacing.sm },
  // The field's own gap spaces it from the box.
  label: { marginBottom: 0 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, flexShrink: 1 },
  underBox: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: Spacing.sm },
  count: { ...Type.caption, color: C.textDim, marginLeft: 'auto' },
  countFull: { color: C.errorText },
  message: { height: MESSAGE_HEIGHT, paddingTop: Spacing.md, paddingBottom: Spacing.md, textAlignVertical: 'top' },
  shot: { marginTop: Spacing.sm, marginRight: Spacing.sm },
  shotImage: { width: SHOT_SIZE, height: SHOT_SIZE, borderRadius: Radius.sm, borderWidth: 1.5, borderColor: C.text },
  shotRemove: { position: 'absolute', top: -8, right: -8 },
  error: { ...Type.cardDesc, color: C.errorText },
});
