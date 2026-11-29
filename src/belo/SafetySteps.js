import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, StyleSheet, View } from 'react-native';
import { C, T, card, focusRing } from '../ui';
import { SAFETY_STEPS, decisionSteps, stepsHeadline } from '../../shared/praxis-rules.mjs';

const stateNames = { passed: 'pasado', stopped: 'detenido', waiting: 'esperando', pending: 'no alcanzado' };

function Marker({ number, state }) {
  return (
    <View style={[styles.marker, styles[state]]}>
      <T size={12} weight="bold" color={state === 'pending' ? C.faint : state === 'stopped' ? C.danger : C.green}>
        {number}
      </T>
    </View>
  );
}

function StepDetail({ number, step, named }) {
  const shown = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let live = true;
    const appear = (reduce) => {
      if (!live) return;
      if (reduce) return shown.setValue(1);
      Animated.timing(shown, {
        toValue: 1,
        duration: 180,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: Platform.OS !== 'web',
      }).start();
    };
    // If the platform can't say, show the detail without motion rather than leave it hidden.
    AccessibilityInfo.isReduceMotionEnabled().then(appear, () => appear(true));
    return () => {
      live = false;
    };
  }, [shown]);
  const lift = shown.interpolate({ inputRange: [0, 1], outputRange: [4, 0] });
  return (
    <Animated.View style={[styles.detail, { opacity: shown, transform: [{ translateY: lift }] }]}>
      {named ? null : (
        <T size={14}>
          <T size={14} weight="medium">
            Paso {number} · {step.title}
          </T>
          <T size={14} color={step.state === 'stopped' ? C.danger : step.state === 'pending' ? C.faint : C.green}>
            {' · ' + stateNames[step.state]}
          </T>
        </T>
      )}
      <T size={14} color={C.muted}>
        {step.detail}
      </T>
    </Animated.View>
  );
}

export function StepStrip({ entry, desktop = false }) {
  const steps = decisionSteps(entry);
  const headline = stepsHeadline(steps);
  const stuck = steps.findIndex((step) => step.state === 'stopped' || step.state === 'waiting');
  const [open, setOpen] = useState(stuck < 0 ? null : stuck);
  const detailId = 'detalle-' + entry.id;
  return (
    <View style={styles.strip}>
      <View style={styles.track}>
        {steps.map((step, index) => (
          <Pressable
            key={step.id}
            accessibilityRole="button"
            accessibilityLabel={'Paso ' + (index + 1) + ', ' + step.title + ': ' + stateNames[step.state]}
            aria-expanded={open === index}
            aria-controls={detailId}
            onPress={() => setOpen(open === index ? null : index)}
            style={({ pressed, focused }) => [styles.step, focused && focusRing, pressed && styles.pressed]}
          >
            {index < steps.length - 1 ? (
              <View
                style={[
                  styles.connector,
                  {
                    backgroundColor: step.state === 'passed' && steps[index + 1].state === 'passed' ? C.green : C.line,
                  },
                ]}
              />
            ) : null}
            <Marker number={index + 1} state={step.state} />
            <View style={[styles.indicator, open === index && styles.indicatorOn]} />
            {desktop ? (
              <T size={12} color={step.state === 'pending' ? C.faint : C.muted} style={styles.stepTitle}>
                {step.title}
              </T>
            ) : null}
          </Pressable>
        ))}
      </View>
      <T size={14} weight="bold">
        {headline}
      </T>
      {/* Polite live region: a step opened later is read aloud; the one open on first render is not. */}
      <View id={detailId} aria-live="polite">
        {open !== null ? <StepDetail key={open} number={open + 1} step={steps[open]} named={open === stuck} /> : null}
      </View>
    </View>
  );
}

export function SafetyGuide({ desktop = false }) {
  return (
    <View style={[card, styles.guide, desktop && styles.desktopGuide]}>
      <View style={styles.guideCopy}>
        <T size={20} weight="bold" accessibilityRole="header">
          Cómo te protege Praxis
        </T>
        <T size={14} color={C.muted}>
          Toda operación pasa por estos cinco pasos. Las que llegan a tus reglas quedan en el registro de decisiones,
          con el paso en que se detuvieron.
        </T>
      </View>
      <View>
        {SAFETY_STEPS.map((step, index) => (
          <View key={step.id} style={styles.guideStep}>
            <View style={styles.rail}>
              <Marker number={index + 1} state="passed" />
              {index < SAFETY_STEPS.length - 1 ? <View style={styles.railLine} /> : null}
            </View>
            <View style={[styles.guideText, index < SAFETY_STEPS.length - 1 && styles.guideTextGap]}>
              <T size={16} weight="bold" accessibilityRole="header">
                {step.title}
              </T>
              <T size={14} color={C.muted}>
                {step.guarantee}
              </T>
              <T size={14} color={C.faint}>
                {step.stops}
              </T>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

const MARKER = 24;

const styles = StyleSheet.create({
  strip: { gap: 8, paddingVertical: 4 },
  track: { flexDirection: 'row' },
  step: { flex: 1, alignItems: 'center', gap: 4, minHeight: 44, paddingVertical: 2 },
  pressed: { opacity: 0.75 },
  indicator: { width: 16, height: 2, backgroundColor: 'transparent' },
  indicatorOn: { backgroundColor: C.ink },
  detail: { gap: 4, maxWidth: 640, padding: 12, borderRadius: 12, backgroundColor: C.paper },
  connector: { position: 'absolute', top: MARKER / 2 - 1, left: '50%', right: '-50%', height: 2 },
  marker: {
    width: MARKER,
    height: MARKER,
    borderRadius: MARKER / 2,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.surface,
  },
  passed: { backgroundColor: C.mintSoft, borderColor: C.mintLine },
  stopped: { borderColor: C.danger },
  waiting: { borderColor: C.green, borderStyle: 'dashed' },
  pending: { borderColor: C.line },
  stepTitle: { textAlign: 'center', paddingHorizontal: 4 },
  guide: { gap: 20 },
  desktopGuide: { padding: 24 },
  guideCopy: { gap: 4, maxWidth: 640 },
  guideStep: { flexDirection: 'row', gap: 12 },
  rail: { alignItems: 'center', width: MARKER },
  railLine: { flex: 1, width: 2, marginVertical: 4, backgroundColor: C.mintLine },
  guideText: { flex: 1, gap: 4, maxWidth: 640 },
  guideTextGap: { paddingBottom: 20 },
});
