import React, { createContext, useContext, useEffect, useRef } from 'react';
import { View } from 'react-native';

/** @type {React.Context<{ scroll: React.RefObject<any>, content: React.RefObject<any> }>} */
export const ScrollContext = createContext({ scroll: { current: null }, content: { current: null } });

export function Reveal({ on, children, offset = 12 }) {
  const { scroll, content } = useContext(ScrollContext);
  const self = useRef(null);
  const seen = useRef(on);
  useEffect(() => {
    const previous = seen.current;
    seen.current = on;
    if (!on || on === previous) return;
    const frame = requestAnimationFrame(() => {
      if (!self.current || !content.current || !scroll.current) return;
      self.current.measureLayout(
        content.current,
        (_x, y) => {
          scroll.current?.scrollTo({ y: Math.max(0, y - offset), animated: true });
        },
        () => {},
      );
    });
    return () => cancelAnimationFrame(frame);
  }, [on]);
  if (React.Children.toArray(children).length === 0) return null;
  return (
    <View ref={self} collapsable={false}>
      {children}
    </View>
  );
}
