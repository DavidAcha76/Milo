import { Component, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, C, T, card } from './ui';

type Props = { children: ReactNode; resetKey: string; onHome: () => void };
type State = { error: Error | null; resetKey: string };

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, resetKey: this.props.resetKey };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  static getDerivedStateFromProps(props: Props, state: State) {
    return props.resetKey === state.resetKey ? null : { error: null, resetKey: props.resetKey };
  }

  componentDidCatch(error: Error) {
    console.error('Praxis screen failed', error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <View style={[card, styles.box]} accessibilityRole="alert">
        <T size={18} weight="bold">
          Algo salió mal en esta pantalla
        </T>
        <T color={C.muted} size={14}>
          Tus datos y tus operaciones no se perdieron. Podés reintentar o volver al inicio.
        </T>
        <Button onPress={() => this.setState({ error: null })}>Reintentar</Button>
        <Button tone="outline" onPress={this.props.onHome}>
          Ir a Cuenta
        </Button>
      </View>
    );
  }
}

const styles = StyleSheet.create({ box: { gap: 12 } });
