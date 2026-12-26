import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { CardBridge, type CardReaderHandle, type CardReaderProps } from '@/lib/cardReader';

/** Site : la page de lecture est ouverte dans un cadre invisible, à la première photo seulement. */
export function CardReader({ ref, onPreparing }: CardReaderProps & { ref?: React.Ref<CardReaderHandle> }) {
  const [on, setOn] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const [bridge] = useState(() => new CardBridge());

  useEffect(() => {
    const f = (e: MessageEvent) => {
      if (e.origin === window.location.origin && e.source === frame.current?.contentWindow) bridge.onReply(e.data);
    };
    window.addEventListener('message', f);
    return () => window.removeEventListener('message', f);
  }, [bridge]);

  useImperativeHandle(ref, () => ({
    async read(photo, side) {
      setOn(true);
      onPreparing(!bridge.isReady);
      try {
        return await bridge.read(photo, side, (r) => {
          onPreparing(false);
          frame.current?.contentWindow?.postMessage(r, window.location.origin);
        });
      } finally { onPreparing(false); }
    },
  }), [bridge, onPreparing]);

  return on ? <iframe ref={frame} src="/ocr/" title="" aria-hidden tabIndex={-1} style={{ position: 'absolute', width: 1, height: 1, border: 0, opacity: 0, pointerEvents: 'none' }} /> : null;
}
