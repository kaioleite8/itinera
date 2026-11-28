"use client";
import { lazy, Suspense, useEffect, useRef, useState, type ComponentProps } from 'react';

const TripMap = lazy(() => import('./trip-map'));
type MapProps = ComponentProps<typeof TripMap>;

export default function DeferredMap(props: MapProps) {
  const container = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (visible) return;
    if (!('IntersectionObserver' in window)) { setVisible(true); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setVisible(true); observer.disconnect(); }
    }, { rootMargin: '180px' });
    if (container.current) observer.observe(container.current);
    return () => observer.disconnect();
  }, [visible]);
  const placeholder = <div className="deferred-map-placeholder" role="status"><span>{visible ? 'Abrindo mapa…' : 'O mapa abre ao chegar aqui.'}</span>{!visible && <button className="button" onClick={() => setVisible(true)}>Abrir mapa agora</button>}</div>;
  return <div ref={container} className="deferred-map"><Suspense fallback={placeholder}>{visible ? <TripMap {...props} /> : placeholder}</Suspense></div>;
}
