import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { GiftIcon } from '@/components/FigmaIcons';
import { Chevron } from './CircleButtons';
import { PersonChip } from '@/components/PersonChip';
import { PressBtn } from '@/components/PressBtn';
import { RatPicker } from '@/components/RatPicker';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { fmt } from '@/utils/calculator';
import { selectionHaptic } from '@/utils/haptics';
import { FieldLabel } from './SectionLabel';
import { HelperText } from './HelperText';
import { Text } from './Text';

/**
 * "Was any of this a gift?" — some people are being treated, and others split their shares (e.g.
 * Mom and Laura cover Ruben's and Leidy's tickets). Hidden behind a toggle; collapsing it clears
 * the picks, so a hidden section never changes the split. Shared by trip expenses and itemized
 * bills so both pick gifts the same way.
 */
export function GiftPicker({ people, coverers = people, colorIndex, covered, coveredBy, onChange, defaultCoverer, preview, currency, style, bare, bubbles, helper }: {
  /** Everyone on the expense, by name. */
  people: string[];
  /** Everyone who could cover them — the whole group, on the expense or not. */
  coverers?: string[];
  /** Palette index for a person's chip / avatar. */
  colorIndex: (name: string) => number;
  covered: string[];
  coveredBy: string[];
  onChange: (covered: string[], coveredBy: string[]) => void;
  /** Picked as the one covering when the first person is treated (usually whoever paid). */
  defaultCoverer?: string | null;
  /** What everyone pays with the gift applied — shown once someone's covering. */
  preview?: { name: string; amount: number }[];
  currency?: string;
  style?: object;
  /** Shown open with no "was any of this a gift?" toggle, for when it's already its own sheet. */
  bare?: boolean;
  /** Rats as bubbles in place of chips, for when it's a pop-up of its own. */
  bubbles?: boolean;
  /** A line under the covering rats, once someone's picked (what it comes to). */
  helper?: string;
}) {
  // Also open whenever there are picks (e.g. an existing expense loaded after mount).
  const [openPicked, setOpen] = useState(false);
  const open = bare || openPicked || covered.length > 0;

  const toggleCovered = (name: string) => {
    selectionHaptic();
    const next = covered.includes(name) ? covered.filter((p) => p !== name) : [...covered, name];
    const stillCovering = coveredBy.filter((p) => !next.includes(p));
    // First person treated: start with whoever paid as the one covering, if they can be.
    if (next.length > 0 && stillCovering.length === 0 && defaultCoverer && coverers.includes(defaultCoverer) && !next.includes(defaultCoverer)) {
      onChange(next, [defaultCoverer]);
    } else {
      onChange(next, stillCovering);
    }
  };

  const toggleCoveredBy = (name: string) => {
    selectionHaptic();
    onChange(covered, coveredBy.includes(name) ? coveredBy.filter((p) => p !== name) : [...coveredBy, name]);
  };

  if (people.length === 0 || coverers.length < 2) return null;
  return (
    <View style={style}>
      {!bare && <PressBtn style={s.toggle} onPress={() => { selectionHaptic(); if (open) onChange([], []); setOpen(!open); }} activeOpacity={0.7} noShadow>
        {({ pressed }: { pressed: boolean }) => (
          <>
            <GiftIcon size={14} color={C.textSub} />
            <Text style={s.toggleText}>WAS ANY OF THIS A GIFT?</Text>
            <Chevron open={open} pressed={pressed} color={C.textSub} size="small" />
          </>
        )}
      </PressBtn>}
      {open && (
        <>
          <FieldLabel style={{ marginTop: bare ? 0 : 12 }}>{"WHO'S BEING TREATED?"}</FieldLabel>
          {bubbles
            ? <RatPicker rats={people.map((name) => ({ id: name, name, index: colorIndex(name) }))} selected={covered} onToggle={toggleCovered} />
            : (
              <View style={s.chips}>
                {people.map((name) => (
                  <PersonChip key={name} name={name} index={colorIndex(name)} selected={covered.includes(name)} onPress={() => toggleCovered(name)} />
                ))}
              </View>
            )}
          {covered.length > 0 && (
            <>
              <FieldLabel style={{ marginTop: Spacing.section }}>{"WHO'S COVERING THEM?"}</FieldLabel>
              {bubbles
                ? <RatPicker rats={coverers.filter((name) => !covered.includes(name)).map((name) => ({ id: name, name, index: colorIndex(name) }))} selected={coveredBy} onToggle={toggleCoveredBy} />
                : (
                  <View style={s.chips}>
                    {coverers.filter((name) => !covered.includes(name)).map((name) => (
                      <PersonChip key={name} name={name} index={colorIndex(name)} selected={coveredBy.includes(name)} onPress={() => toggleCoveredBy(name)} />
                    ))}
                  </View>
                )}
              {!!helper && coveredBy.length > 0 && <HelperText>{helper}</HelperText>}
              {!!preview?.length && coveredBy.length > 0 && (
                <>
                  <FieldLabel style={{ marginTop: 16 }}>WHAT EVERYONE OWES</FieldLabel>
                  <View style={s.list}>
                    {preview.map(({ name, amount }) => (
                      <View key={name} style={s.row}>
                        <Avatar name={name} index={colorIndex(name)} size={26} />
                        <View style={{ flex: 1 }}>
                          <Text style={s.name}>{name}</Text>
                          {coveredBy.includes(name) && (
                            <Text style={s.note} numberOfLines={1}>{`covering ${covered.join(' & ')}`}</Text>
                          )}
                        </View>
                        {covered.includes(name)
                          ? <GiftIcon size={16} color={C.text} />
                          : <Text style={s.amount}>{fmt(amount, currency)}</Text>}
                      </View>
                    ))}
                  </View>
                </>
              )}
            </>
          )}
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: 4 },
  toggleText: { ...Type.fieldLabel, color: C.textSub },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  list: { backgroundColor: C.card, borderRadius: 10, paddingVertical: 4, paddingHorizontal: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  name: { ...Type.bodySmall, color: C.text },
  note: { ...Type.caption, color: C.textSub },
  amount: { ...Type.bodySmall, fontFamily: 'Poppins_700Bold', color: C.text },
});
