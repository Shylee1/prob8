import React, { useEffect, useState } from 'react';
import { Compass, ExternalLink, Layers, MapPin } from 'lucide-react';
import { OpenMap } from './OpenMap';

interface StreetViewPanelProps {
  lat: number;
  lng: number;
  address: string;
  heightClass?: string;
}

export const StreetViewPanel: React.FC<StreetViewPanelProps> = ({
  lat,
  lng,
  address,
  heightClass = 'h-[320px] sm:h-[380px]',
}) => {
  const [resolvedPos, setResolvedPos] = useState<{ lat: number; lng: number }>({ lat, lng });
  const [layer, setLayer] = useState<'hybrid' | 'roadmap'>('roadmap');

  useEffect(() => {
    setResolvedPos({ lat, lng });
    if (!address.trim() || address.startsWith('GPS ')) return;
    let cancelled = false;
    fetch(`/api/geocode?q=${encodeURIComponent(address)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((geo: { lat?: number; lng?: number } | null) => {
        if (!cancelled && geo && typeof geo.lat === 'number' && typeof geo.lng === 'number') {
          if (Math.hypot(geo.lat - lat, geo.lng - lng) < 0.25) {
            setResolvedPos({ lat: geo.lat, lng: geo.lng });
          }
        }
      })
      .catch(() => {
        // Keep parcel coordinates cleanly
      });
    return () => {
      cancelled = true;
    };
  }, [lat, lng, address]);

  const mapillaryUrl = `https://www.mapillary.com/app/?lat=${resolvedPos.lat}&lng=${resolvedPos.lng}&z=18&focus=map`;
  const osmUrl = `https://www.openstreetmap.org/?mlat=${resolvedPos.lat}&mlon=${resolvedPos.lng}#map=19/${resolvedPos.lat}/${resolvedPos.lng}`;

  return (
    <div
      className={`relative w-full overflow-hidden rounded-xl border border-[#E2EBEB] dark:border-[#172A46] bg-slate-900 ${heightClass}`}
    >
      <OpenMap
        center={resolvedPos}
        zoom={19}
        mapMode={layer}
        markers={[
          {
            id: 'parcel-street-target',
            lat: resolvedPos.lat,
            lng: resolvedPos.lng,
            title: address,
            color: '#0B6B56',
            scale: 1.15,
          },
        ]}
        className="h-full w-full min-h-[240px]"
        ariaLabel={`OpenStreetMap Street and Parcel View for ${address}`}
      />

      <div className="absolute right-3 top-3 z-[400] flex items-center gap-1.5 rounded-xl bg-slate-950/85 p-1 text-white backdrop-blur-md border border-white/10">
        <button
          type="button"
          onClick={() => setLayer('roadmap')}
          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
            layer === 'roadmap' ? 'bg-[#0B6B56] text-white' : 'text-slate-300 hover:bg-white/10'
          }`}
        >
          <Compass className="h-3 w-3" />
          Street Map
        </button>
        <button
          type="button"
          onClick={() => setLayer('hybrid')}
          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
            layer === 'hybrid' ? 'bg-[#0B6B56] text-white' : 'text-slate-300 hover:bg-white/10'
          }`}
        >
          <Layers className="h-3 w-3" />
          Aerial Hybrid
        </button>
      </div>

      <div className="absolute inset-x-3 bottom-3 z-[400] flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-2 rounded-lg bg-slate-950/85 px-2.5 py-1.5 text-[11px] font-medium text-white backdrop-blur-md border border-white/10">
          <MapPin className="h-3 w-3 text-[#8DF4D6] shrink-0" />
          <span className="truncate max-w-[200px] sm:max-w-xs">{address}</span>
          <span className="font-mono text-slate-300">
            {resolvedPos.lat.toFixed(5)}, {resolvedPos.lng.toFixed(5)}
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          <a
            href={mapillaryUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-lg bg-[#0B6B56] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#085443] shadow-sm"
          >
            Mapillary Street Photos
            <ExternalLink className="h-3 w-3" />
          </a>
          <a
            href={osmUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-lg bg-slate-950/85 border border-white/15 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800"
          >
            OSM Parcel
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>
    </div>
  );
};
