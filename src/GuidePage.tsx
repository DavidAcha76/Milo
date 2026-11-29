import { Pressable, StyleSheet, View, type PressableStateCallbackType } from 'react-native';
import { Glyph, ScreenHeading, ScreenIntro } from './belo/PraxisDashboard';
import { SafetyGuide } from './belo/SafetySteps';
import { Button, C, T, card, focusRing } from './ui';

const guide: [string, string, string, boolean?][] = [
  ['receive', 'Depósitos', 'Elegí la moneda y la red para consultar la dirección de depósito de tu cuenta.'],
  [
    'review',
    'Movimientos y comprobantes',
    'Buscá movimientos por moneda, fecha o referencia y abrí el comprobante que necesitás.',
  ],
  [
    'pay',
    'Transferencias',
    'Cotizá un envío a un belotag o mail, a un CVU, CBU o alias, o a una dirección cripto. Revisá el destino y los costos antes de aprobar.',
  ],
  [
    'swap',
    'Conversión de monedas',
    'Elegí el par de monedas y cotizá el cambio. Revisá cuánto sale de tu cuenta y cuánto vas a recibir.',
  ],
  ['pay', 'Retiros por Pix', 'Verificá la clave Pix y cotizá el retiro en reales antes de aprobarlo en belo.', true],
];

export default function GuidePage({
  desktop,
  onConsultor,
  onTool,
}: {
  desktop: boolean;
  onConsultor: () => void;
  onTool: (tool: string, pix?: boolean) => void;
}) {
  return (
    <>
      <ScreenHeading title="Guía" eyebrow={desktop ? null : 'Milo'} onBack={null} desktop={desktop} />
      <ScreenIntro icon="log" title="¿Qué podés hacer con belo?">
        Elegí una tarea para abrirla en el consultor de Milo.
      </ScreenIntro>
      <View style={[styles.cards, desktop && styles.desktopCards]}>
        {guide.map(([tool, title, description, pix], index) => (
          <Pressable
            key={title}
            accessibilityRole="button"
            accessibilityLabel={'Abrir ' + title}
            onPress={() => onTool(tool, pix)}
            style={({
              focused,
              pressed,
              hovered,
            }: PressableStateCallbackType & { focused?: boolean; hovered?: boolean }) => [
              card,
              styles.card,
              desktop && styles.desktopCard,
              hovered && { borderColor: C.mintLine },
              pressed && { opacity: 0.75 },
              focused && focusRing,
            ]}
          >
            <View style={styles.title}>
              <View style={styles.number}>
                <T size={12} weight="bold" color={C.green}>
                  {index + 1}
                </T>
              </View>
              <T accessibilityRole="header" size={15} weight="bold" style={styles.titleText}>
                {title}
              </T>
              <Glyph name="next" size={16} color={C.green} />
            </View>
            <T color={C.muted} size={14}>
              {description}
            </T>
          </Pressable>
        ))}
      </View>
      <SafetyGuide desktop={desktop} />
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
