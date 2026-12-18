import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  Compass,
  ExternalLink,
  LocateFixed,
  MapPin,
  Navigation,
  Plus,
  Route,
  Trash2,
  UserPlus,
} from 'lucide-react';
import type { FieldRouteStop, PipelineDeal, PropertyRecord } from '../types';
import { formatCurrency, formatDateShort } from '../utils/formatters';
import { optimizeFieldRouteOrder } from '../utils/routeOptimizer';
import { OpenMap, type OpenMapMarker } from './OpenMap';

interface FieldRouteViewProps {
  stops: FieldRouteStop[];
  pipelineDeals: PipelineDeal[];
  searchedProperties: PropertyRecord[];
  onPinCurrentGps: (input: {
    lat: number;
    lng: number;
    accuracyMeters?: number;
    address: string;
    city: string;
    state: string;
    conditionTag: FieldRouteStop['conditionTag'];
    notes: string;
  }) => void;
  onAddPropertyStop: (property: PropertyRecord, conditionTag?: FieldRouteStop['conditionTag']) => void;
  onRemoveStop: (stopId: string) => void;
  onReorderStops?: (ordered: FieldRouteStop[]) => void;
  onQuickAddToPipeline: (stop: FieldRouteStop) => void;
  onQuickAddToCrm: (stop: FieldRouteStop) => void;
  onOpenDossier: (property: PropertyRecord) => void;
  onGoToDiscover: () => void;
}

const CONDITION_TAGS: FieldRouteStop['conditionTag'][] = [
  'Vacant / Overgrown',
  'Boarded / Distressed',
  'Probate Lead',
  'Follow-Up Needed',
];

function buildGoogleMapsNativeStopUrl(stop: FieldRouteStop): string {
  const fullAddr = stop.property
    ? `${stop.property.address}, ${stop.property.city}, ${stop.property.state} ${stop.property.zip}`
    : `${stop.address}, ${stop.city}, ${stop.state}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullAddr)}`;
}

function buildGoogleMapsMultiStopUrl(stops: FieldRouteStop[]): string {
  if (stops.length === 0) return 'https://www.google.com/maps';
  if (stops.length === 1) return buildGoogleMapsNativeStopUrl(stops[0]);
  const formatStop = (s: FieldRouteStop) =>
    s.property ? `${s.property.address}, ${s.property.city}, ${s.property.state} ${s.property.zip}` : `${s.lat},${s.lng}`;
  const destination = encodeURIComponent(formatStop(stops[stops.length - 1]));
  const waypoints = stops
    .slice(0, -1)
    .slice(0, 8)
    .map((s) => encodeURIComponent(formatStop(s)))
    .join('|');
  return `https://www.google.com/maps/dir/?api=1&destination=${destination}${waypoints ? `&waypoints=${waypoints}` : ''}`;
}

export const FieldRouteView: React.FC<FieldRouteViewProps> = ({
  stops,
  pipelineDeals,
  searchedProperties,
  onPinCurrentGps,
  onAddPropertyStop,
  onRemoveStop,
  onReorderStops,
  onQuickAddToPipeline,
  onQuickAddToCrm,
  onOpenDossier,
  onGoToDiscover,
}) => {
  const [selectedCondition, setSelectedCondition] =
    useState<FieldRouteStop['conditionTag']>('Vacant / Overgrown');
  const [quickNote, setQuickNote] = useState('');
  const [isLocating, setIsLocating] = useState(false);
  const [geoMessage, setGeoMessage] = useState<string | null>(null);
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [propertyToImportId, setPropertyToImportId] = useState('');

  const availableImports = useMemo(() => {
    const existingPropIds = new Set(stops.map((s) => s.property?.id).filter(Boolean));
    const combined = [...pipelineDeals.map((d) => d.property), ...searchedProperties];
    const seen = new Set<string>();
    return combined.filter((p) => {
      if (seen.has(p.id) || existingPropIds.has(p.id)) return false;
      seen.add(p.id);
      return true;
    });
  }, [stops, pipelineDeals, searchedProperties]);

  const selectedStop = useMemo(
    () => stops.find((s) => s.id === selectedStopId) ?? stops[0] ?? null,
    [stops, selectedStopId]
  );

  const mapCenter = useMemo(() => {
    if (selectedStop) return { lat: selectedStop.lat, lng: selectedStop.lng };
    return { lat: 39.8283, lng: -98.5795 };
  }, [selectedStop]);

  const nativeGoogleMapsUrl = useMemo(() => buildGoogleMapsMultiStopUrl(stops), [stops]);

  const routeMarkers: OpenMapMarker[] = useMemo(
    () =>
      stops.map((stop, idx) => {
        const isSel = selectedStop?.id === stop.id;
        return {
          id: stop.id,
          lat: stop.lat,
          lng: stop.lng,
          title: `Stop ${idx + 1}: ${stop.address}`,
          color: isSel ? '#B45309' : '#0B6B56',
          glyph: String(idx + 1),
          scale: isSel ? 1.2 : 1,
          onClick: () => setSelectedStopId(stop.id),
        };
      }),
    [stops, selectedStop?.id]
  );

  const routePolyline = useMemo(
    () => stops.map((s) => ({ lat: s.lat, lng: s.lng })),
    [stops]
  );

  const handleDrivePinGps = () => {
    setGeoMessage(null);
    if (!navigator.geolocation) {
      setGeoMessage('GPS geolocation unavailable on this device.');
      return;
    }
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const accuracy = Math.round(pos.coords.accuracy || 15);
        let address = `Pinned ${lat.toFixed(4)}, ${lng.toFixed(4)}`;
        let city = 'Field Pin';
        let state = 'US';

        try {
          const resp = await fetch(`/api/geocode?lat=${lat}&lng=${lng}`);
          if (resp.ok) {
            const geo = (await resp.json()) as { city?: string; state?: string };
            if (geo.city) city = geo.city;
            if (geo.state) state = geo.state;
            address = `GPS Pin near ${city}, ${state}`;
          }
        } catch {
          // Keep raw coordinates label cleanly
        }

        onPinCurrentGps({
          lat,
          lng,
          accuracyMeters: accuracy,
          address,
          city,
          state,
          conditionTag: selectedCondition,
          notes: quickNote.trim() || `Driving-for-Dollars capture (${selectedCondition})`,
        });
        setQuickNote('');
        setIsLocating(false);
        setGeoMessage(`Logged GPS stop (${lat}, ${lng}) ±${accuracy}m`);
      },
      () => {
        setIsLocating(false);
        setGeoMessage('Location permission denied. Enable GPS to log live driving pins.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 md:px-6 py-6 space-y-5">
      <div className="rounded-2xl border border-[#E2EBEB] dark:border-[#172A46] bg-white dark:bg-[#08101C] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Navigation className="h-5 w-5 text-[#0B6B56] dark:text-[#8DF4D6]" />
              Field Driving Pins ({stops.length} {stops.length === 1 ? 'Stop' : 'Stops'})
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pin distressed properties on the go or launch the address directly inside Google Maps on your device for directions.
            </p>
          </div>

          {stops.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
              {stops.length > 1 && onReorderStops && (
                <button
                  type="button"
                  onClick={() => {
                    const { ordered, totalDistanceMiles } = optimizeFieldRouteOrder(stops);
                    onReorderStops(ordered);
                    setGeoMessage(`Sorted ${ordered.length} stops (~${totalDistanceMiles} mi shortest loop).`);
                  }}
                  className="inline-flex shrink-0 h-10 items-center gap-2 rounded-xl border border-[#E2EBEB] dark:border-[#172A46] bg-white dark:bg-[#050911] px-4 text-xs font-semibold text-slate-800 dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Route className="h-4 w-4 text-[#0B6B56] dark:text-[#8DF4D6]" />
                  Optimize Order
                </button>
              )}
              <a
                href={nativeGoogleMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 h-10 items-center gap-2 rounded-xl bg-[#08101C] dark:bg-[#4ECBA8] dark:text-[#050911] px-4 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
              >
                <ExternalLink className="h-4 w-4" />
                Open in Google Maps
              </a>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center border-t border-slate-100 dark:border-slate-800 pt-3">
          <div className="md:col-span-3">
            <label htmlFor="drive-condition" className="sr-only">Condition Tag</label>
            <select
              id="drive-condition"
              value={selectedCondition}
              onChange={(e) => setSelectedCondition(e.target.value as FieldRouteStop['conditionTag'])}
              className="w-full h-11 rounded-xl border border-[#E2EBEB] dark:border-[#172A46] bg-white dark:bg-[#050911] px-3 text-xs font-semibold text-slate-900 dark:text-white"
            >
              {CONDITION_TAGS.map((tag) => (
                <option key={tag} value={tag}>{tag}</option>
              ))}
            </select>
          </div>
          <div className="md:col-span-5">
            <input
              type="text"
              aria-label="Quick driving field note"
              value={quickNote}
              onChange={(e) => setQuickNote(e.target.value)}
              placeholder="Optional note (e.g., tarp on roof, tall grass, probate notice)..."
              className="w-full h-11 rounded-xl border border-[#E2EBEB] dark:border-[#172A46] bg-white dark:bg-[#050911] px-3 text-xs text-slate-900 dark:text-white"
            />
          </div>
          <div className="md:col-span-4 flex gap-2">
            <button
              type="button"
              onClick={handleDrivePinGps}
              disabled={isLocating}
              className="flex-1 inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#0B6B56] px-4 text-xs font-semibold text-white hover:bg-[#085443] disabled:opacity-60"
            >
              <LocateFixed className={`h-4 w-4 ${isLocating ? 'animate-pulse' : ''}`} />
              {isLocating ? 'Locking GPS...' : 'Pin Current GPS Location'}
            </button>
          </div>
        </div>

        {availableImports.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 dark:border-slate-800 pt-3">
            <select
              aria-label="Import searched or pipeline property to field route"
              value={propertyToImportId}
              onChange={(e) => setPropertyToImportId(e.target.value)}
              className="flex-1 min-w-[200px] h-9 rounded-xl border border-[#E2EBEB] dark:border-[#172A46] bg-white dark:bg-[#050911] px-3 text-xs text-slate-900 dark:text-white"
            >
              <option value="">Add parcel from Discover or Pipeline...</option>
              {availableImports.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.address}, {p.city}, {p.state}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!propertyToImportId}
              onClick={() => {
                const found = availableImports.find((p) => p.id === propertyToImportId);
                if (found) {
                  onAddPropertyStop(found, selectedCondition);
                  setPropertyToImportId('');
                }
              }}
              className="inline-flex h-9 items-center gap-1 rounded-xl border border-[#E2EBEB] dark:border-[#172A46] px-3.5 text-xs font-semibold text-slate-800 dark:text-white disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Stop
            </button>
          </div>
        )}

        {geoMessage && (
          <p className="text-xs font-semibold text-[#0B6B56] dark:text-[#8DF4D6]">{geoMessage}</p>
        )}
      </div>

      {stops.length === 0 ? (
        <div className="mx-auto max-w-2xl py-12 px-4 text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 bg-white/70 dark:bg-[#08101C]/70">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0B6B56]/10 dark:bg-[#4ECBA8]/15 text-[#0B6B56] dark:text-[#8DF4D6]">
            <MapPin className="h-7 w-7" />
          </div>
          <h2 className="mt-4 font-display text-xl font-bold text-slate-900 dark:text-white">
            Your Field Driving List is Empty
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Tap <strong>Pin Current GPS Location</strong> while driving or import parcels from Discover/Pipeline, then launch Google Maps natively when ready to drive.
          </p>
          <button
            type="button"
            onClick={onGoToDiscover}
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-[#08101C] dark:bg-[#4ECBA8] dark:text-[#050911] px-4 text-xs font-semibold text-white"
          >
            <Compass className="h-4 w-4" />
            Browse Nationwide Probate Parcels
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-3">
            {stops.map((stop, idx) => {
              const isSelected = selectedStop?.id === stop.id;
              return (
                <article
                  key={stop.id}
                  onClick={() => setSelectedStopId(stop.id)}
                  className={`cursor-pointer rounded-2xl border bg-white dark:bg-[#08101C] p-4 space-y-3 transition-all ${
                    isSelected
                      ? 'border-[#0B6B56] ring-2 ring-[#0B6B56]/20'
                      : 'border-[#E2EBEB] dark:border-[#172A46]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono text-[11px] font-bold text-[#0B6B56] dark:text-[#8DF4D6]">
                        STOP {idx + 1} · {stop.conditionTag}
                      </p>
                      <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white truncate">
                        {stop.address}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {stop.city}, {stop.state} · Logged {formatDateShort(stop.visitedAt)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveStop(stop.id);
                      }}
                      aria-label={`Remove stop ${stop.address}`}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  {stop.notes && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-[#050911] rounded-lg px-2.5 py-1.5">
                      {stop.notes}
                    </p>
                  )}

                  <div className="flex items-center gap-2 overflow-x-auto border-t border-slate-100 dark:border-slate-800 pt-2.5 pb-0.5">
                    <a
                      href={buildGoogleMapsNativeStopUrl(stop)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex shrink-0 h-8 items-center gap-1 rounded-lg bg-slate-900 dark:bg-slate-800 px-2.5 text-[11px] font-semibold text-white hover:bg-slate-700 whitespace-nowrap"
                    >
                      <ExternalLink className="h-3 w-3" />
                      Google Maps
                    </a>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onQuickAddToPipeline(stop);
                      }}
                      className="inline-flex shrink-0 h-8 items-center gap-1 rounded-lg bg-[#0B6B56] px-2.5 text-[11px] font-semibold text-white hover:bg-[#085443] whitespace-nowrap"
                    >
                      <Briefcase className="h-3 w-3" />
                      + Pipeline
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onQuickAddToCrm(stop);
                      }}
                      className="inline-flex shrink-0 h-8 items-center gap-1 rounded-lg border border-[#E2EBEB] dark:border-[#172A46] px-2.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap"
                    >
                      <UserPlus className="h-3 w-3" />
                      + CRM
                    </button>
                    {stop.property && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (stop.property) onOpenDossier(stop.property);
                        }}
                        className="shrink-0 ml-auto text-[11px] font-semibold text-[#0B6B56] dark:text-[#8DF4D6] hover:underline whitespace-nowrap"
                      >
                        Dossier ({formatCurrency(stop.property.avmValue)})
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          <div className="relative lg:col-span-7 min-h-[420px] lg:min-h-[580px] overflow-hidden rounded-2xl border border-[#E2EBEB] dark:border-[#172A46] bg-slate-900">
            <OpenMap
              center={mapCenter}
              zoom={stops.length > 1 ? 11 : 14}
              mapMode="roadmap"
              markers={routeMarkers}
              polyline={routePolyline}
              fitToMarkers={stops.length > 0}
              maxFitZoom={15}
              className="h-full w-full min-h-[420px] lg:min-h-[580px]"
              ariaLabel="Field Pins Map View"
            />

            {selectedStop && (
              <div className="absolute left-3 bottom-7 z-[450] w-[260px] rounded-xl border border-[#E2EBEB] dark:border-[#172A46] bg-white dark:bg-[#08101C] p-3 text-slate-900 dark:text-white shadow-xl space-y-2">
                <div>
                  <p className="font-display text-xs font-bold truncate">{selectedStop.address}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{selectedStop.conditionTag}</p>
                </div>
                <div className="flex gap-1.5 overflow-x-auto">
                  <a
                    href={buildGoogleMapsNativeStopUrl(selectedStop)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-900 dark:bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-700"
                  >
                    Google Maps <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => onQuickAddToPipeline(selectedStop)}
                    className="shrink-0 rounded-lg bg-[#0B6B56] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#085443]"
                  >
                    + Pipeline
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
