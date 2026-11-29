import { StyleSheet, View } from 'react-native';
import { ScreenHeading, ScreenIntro } from './belo/PraxisDashboard';
import { SafetyGuide } from './belo/SafetySteps';
import { Button, C, T, card } from './ui';

const guide = [
  ['Saldos y depósitos', 'Consultá tus saldos por moneda y copiá la dirección de depósito de la red que vas a usar.'],
  [
    'Movimientos, contactos y alcancías',
    'Buscá movimientos por moneda o fecha, encontrá un contacto y revisá el saldo y el rendimiento de una alcancía.',
  ],
  [
    'Transferencias',
    'Cotizá un envío a un belotag o mail, a un CVU, CBU o alias, o a una dirección cripto. Revisá el destino y los costos antes de aprobar.',
  ],
  [
    'Conversión de monedas',
    'Elegí el par de monedas y cotizá el cambio. Revisá cuánto sale de tu cuenta y cuánto vas a recibir.',
  ],
  [
    'Retiros por Pix',
    'Verificá a quién pertenece la clave Pix y cotizá el retiro en reales antes de aprobarlo en belo.',
  ],
];

export default function GuidePage({ desktop, onConsultor }: { desktop: boolean; onConsultor: () => void }) {
  return (
    <>
      <ScreenHeading title="Guía" eyebrow={desktop ? null : 'Praxis'} onBack={null} desktop={desktop} />
      <ScreenIntro icon="log" title="¿Qué podés hacer con belo?">
        Encontrá estos recorridos en el consultor de Praxis.
      </ScreenIntro>
      <SafetyGuide desktop={desktop} />
      <View style={[styles.cards, desktop && styles.desktopCards]}>
        {guide.map(([title, description], index) => (
          <View key={title} style={[card, styles.card, desktop && styles.desktopCard]}>
            <View style={styles.title}>
              <View style={styles.number}>
                <T size={12} weight="bold" color={C.green}>
                  {index + 1}
                </T>
              </View>
              <T accessibilityRole="header" size={15} weight="bold" style={styles.titleText}>
                {title}
              </T>
            </View>
            <T color={C.muted} size={14}>
              {description}
            </T>
          </View>
        ))}
      </View>
      <View style={desktop ? styles.action : undefined}>
        <Button tone="secondary" onPress={onConsultor}>
          Ir al consultor
        </Button>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  cards: { gap: 15 },
  desktopCards: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  card: { gap: 7, padding: 16, borderRadius: 17 },
  desktopCard: { flexBasis: '48%', flexGrow: 1, padding: 20 },
  title: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  titleText: { flex: 1 },
  number: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: C.mintSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  action: { alignSelf: 'flex-start', minWidth: 240 },
});
