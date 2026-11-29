import { useState } from 'react';
import { Platform, StyleSheet, TextInput, View } from 'react-native';
import { ScreenHeading, ScreenIntro } from './belo/PraxisDashboard';
import { Button, C, T, card, inputStyle } from './ui';
import type { useBeloConnection } from './useBeloConnection';

type Connection = ReturnType<typeof useBeloConnection>;

function PasteLogin({ connection }: { connection: Connection }) {
  const [callback, setCallback] = useState('');
  return (
    <View style={[card, styles.panel, styles.paste]}>
      <T accessibilityRole="header" size={16} weight="bold">
        Último paso
      </T>
      <T color={C.muted} size={14}>
        Abrimos belo en otra pestaña. Después de entrar, esa pestaña va a mostrar un error de conexión: es lo esperado.
        Copiá la dirección completa de esa pestaña (empieza con http://127.0.0.1) y pegala acá.
      </T>
      <TextInput
        accessibilityLabel="Dirección de la pestaña de belo"
        value={callback}
        onChangeText={setCallback}
        placeholder="http://127.0.0.1:8765/praxis/callback?code=…"
        placeholderTextColor={C.faint}
        autoCapitalize="none"
        autoCorrect={false}
        style={inputStyle}
      />
      <Button disabled={connection.busy || !callback.trim()} onPress={() => void connection.completePaste(callback)}>
        {connection.busy ? 'Conectando…' : 'Completar conexión'}
      </Button>
      <Button small tone="ghost" onPress={connection.cancelPaste}>
        Cancelar
      </Button>
    </View>
  );
}

export default function ConnectionPage({
  connection,
  onConsultor,
  onForgotten,
  desktop,
}: {
  connection: Connection;
  onConsultor: () => void;
  onForgotten: () => void;
  desktop: boolean;
}) {
  const [showTools, setShowTools] = useState(false);
  const [confirmForget, setConfirmForget] = useState(false);
  const { connected, busy, loadingSession, notice, catalog, catalogError, awaitingPaste } = connection;
  const toolCount = catalog
    ? `${catalog.length} ${catalog.length === 1 ? 'herramienta disponible' : 'herramientas disponibles'} en el conector.`
    : null;
  return (
    <>
      <ScreenHeading title="Conexión" eyebrow={desktop ? null : 'Praxis'} onBack={null} desktop={desktop} />
      <ScreenIntro icon="connection" title={connected ? 'Tu cuenta está conectada' : 'Conectá tu cuenta de belo'}>
        {connected
          ? 'Abrí el consultor para ver tus movimientos, recibir fondos y revisar tus metas.'
          : 'Usá el mail de tu cuenta de belo para vincularla con Praxis.'}
      </ScreenIntro>
      <View style={[card, styles.panel]}>
        <View style={styles.sectionHeader}>
          <T accessibilityRole="header" size={16} weight="bold">
            Cuenta belo
          </T>
          <T
            size={12}
            weight="bold"
            color={connected ? C.darkInk : C.muted}
            style={[styles.status, connected && styles.statusConnected]}
            accessibilityLiveRegion="polite"
          >
            {loadingSession ? 'Cargando' : connected ? 'Conectada' : 'Sin conectar'}
          </T>
        </View>
        <T color={C.muted} size={14}>
          {connected
            ? 'Podés cerrar la sesión de belo en este dispositivo cuando quieras.'
            : 'Iniciá sesión en belo con Google o con un código por correo.'}
        </T>
        <Button disabled={busy || loadingSession} onPress={() => void connection.toggleConnection()}>
          {busy
            ? connected
              ? 'Desconectando…'
              : 'Conectando…'
            : connected
              ? 'Desconectar cuenta'
              : 'Continuar con belo'}
        </Button>
        {connected ? (
          <Button tone="secondary" onPress={onConsultor}>
            Abrir consultor
          </Button>
        ) : (
          <Button
            tone="outline"
            disabled={busy || loadingSession}
            onPress={() => void connection.toggleConnection(true)}
          >
            Conectar con permisos para operar
          </Button>
        )}
        {notice && (
          <T color={C.danger} size={14} accessibilityLiveRegion="polite">
            {notice}
          </T>
        )}
      </View>
      {awaitingPaste && !connected && <PasteLogin connection={connection} />}
      {connected ? (
        <View style={[card, styles.panel]}>
          <T accessibilityRole="header" size={16} weight="bold">
            Herramientas
          </T>
          <T color={C.muted} size={14} accessibilityLiveRegion="polite">
            {catalogError ?? toolCount ?? 'Consultando las herramientas habilitadas…'}
          </T>
          {catalogError && (
            <Button small tone="outline" onPress={connection.reloadCatalog}>
              Actualizar catálogo
            </Button>
          )}
          {!!catalog?.length && (
            <>
              <Button small tone="outline" onPress={() => setShowTools(!showTools)}>
                {showTools ? 'Ocultar catálogo' : 'Ver catálogo'}
              </Button>
              {showTools &&
                catalog.map((tool) => (
                  <T key={tool.name} size={13}>
                    {tool.name}
                  </T>
                ))}
            </>
          )}
        </View>
      ) : (
        <T color={C.muted} size={13}>
          Necesitás una cuenta verificada y habilitada por belo para acceder al MCP.
        </T>
      )}
      {(connected || Platform.OS !== 'web') && (
        <View style={[card, styles.panel]}>
          <T accessibilityRole="header" size={16} weight="bold">
            Tus datos en Praxis
          </T>
          <T color={C.muted} size={14}>
            Tus reglas, metas, planes y el registro de operaciones quedan guardados para tu cuenta. Podés borrarlos
            cuando quieras. Tu dinero y tus movimientos en belo no cambian.
          </T>
          {confirmForget ? (
            <>
              <T size={14} weight="bold" color={C.danger}>
                ¿Seguro? Esto no se puede deshacer.
              </T>
              <Button
                tone="outline"
                disabled={busy}
                onPress={() => {
                  setConfirmForget(false);
                  void connection.forgetData().then(onForgotten);
                }}
              >
                Sí, borrar mis datos
              </Button>
              <Button small tone="ghost" onPress={() => setConfirmForget(false)}>
                Cancelar
              </Button>
            </>
          ) : (
            <Button small tone="outline" onPress={() => setConfirmForget(true)}>
              Borrar mis datos guardados
            </Button>
          )}
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 11, borderRadius: 17 },
  paste: { borderColor: C.mintLine },
  sectionHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  status: { backgroundColor: C.soft, borderRadius: 7, paddingHorizontal: 8, paddingVertical: 3 },
  statusConnected: { backgroundColor: C.mint },
});
