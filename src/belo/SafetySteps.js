import { StyleSheet, View } from 'react-native';
import { C, T, card } from '../ui';
import { moneyText } from './MovementViews';
import { SAFETY_STEPS, decisionSteps, stepsHeadline } from '../../shared/praxis-rules.mjs';

const stateNames = { passed: 'pasado', stopped: 'detenido', waiting: 'esperando', pending: 'no alcanzado' };
const headlineColor = { stopped: C.danger, waiting: C.green };

function Marker({ number, state }) {
  return (
    <View style={[styles.marker, styles[state]]}>
      <T size={12} weight="bold" color={state === 'pending' ? C.faint : state === 'stopped' ? C.danger : C.green}>
        {number}
      </T>
    </View>
  );
}

export function StepStrip({ entry, desktop = false }) {
  const steps = decisionSteps(entry, moneyText);
  const headline = stepsHeadline(steps);
  const focus = steps.find((step) => step.state === 'stopped' || step.state === 'waiting') ?? steps[steps.length - 1];
  const label = [
    headline,
    ...steps.map((step, index) => 'Paso ' + (index + 1) + ', ' + step.title + ': ' + stateNames[step.state]),
  ].join('. ');
  return (
    <View accessible accessibilityLabel={label} style={styles.strip}>
      <View style={styles.track}>
        {steps.map((step, index) => (
          <View key={step.id} style={styles.step}>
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
            {desktop ? (
              <T size={12} color={step.state === 'pending' ? C.faint : C.muted} style={styles.stepTitle}>
                {step.title}
              </T>
            ) : null}
          </View>
        ))}
      </View>
      <T size={14} weight="bold" color={headlineColor[focus.state] ?? C.ink}>
        {headline}
      </T>
      {focus.note ? (
        <T size={14} color={C.muted}>
          {focus.note}
        </T>
      ) : null}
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
          Toda operación pasa por estos cinco pasos. En el registro de decisiones ves en cuál se detuvo cada una.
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
  step: { flex: 1, alignItems: 'center', gap: 4 },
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
