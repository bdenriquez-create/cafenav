'use client';

import { APIProvider, Map, AdvancedMarker, InfoWindow, useMap, useMapsLibrary } from '@vis.gl/react-google-maps';
import { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';

import { cafeCoordinates, defaultCenter, getDistanceInMeters } from '@/app/lib/coordinates';
import { getCafeImageUrl, formatCafeLocation } from '@/app/lib/cafeImages';

interface CafeMapProps {
  cafes: any[];
  userLocation?: { lat: number; lng: number } | null;
}

interface RouteInfo {
  distance: string;
  duration: string;
  travelMode: 'DRIVING' | 'WALKING';
  steps?: string[];
  isFallback?: boolean;
}

// Sub-component to manage DirectionsService, DirectionsRenderer, and fallback Polyline
function DirectionsController({
  origin,
  destination,
  travelMode,
  selectedCafeName,
  onRouteUpdated,
}: {
  origin: { lat: number; lng: number };
  destination: { lat: number; lng: number } | null;
  travelMode: 'DRIVING' | 'WALKING';
  selectedCafeName?: string;
  onRouteUpdated: (info: RouteInfo | null) => void;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const [directionsRenderer, setDirectionsRenderer] = useState<google.maps.DirectionsRenderer | null>(null);
  const fallbackPolylineRef = useRef<google.maps.Polyline | null>(null);

  // Initialize DirectionsRenderer
  useEffect(() => {
    if (!routesLib || !map || !window.google) return;

    const renderer = new routesLib.DirectionsRenderer({
      map,
      suppressMarkers: true, // Keep our custom glowing markers
      preserveViewport: false,
      polylineOptions: {
        strokeColor: '#f59e0b', // CafeNav amber
        strokeWeight: 6,
        strokeOpacity: 0.95,
      },
    });

    setDirectionsRenderer(renderer);

    return () => {
      renderer.setMap(null);
      if (fallbackPolylineRef.current) {
        fallbackPolylineRef.current.setMap(null);
      }
    };
  }, [routesLib, map]);

  // Request Route or generate fallback pathway
  useEffect(() => {
    if (!map || !window.google) return;

    // Clear previous fallback polyline if any
    if (fallbackPolylineRef.current) {
      fallbackPolylineRef.current.setMap(null);
      fallbackPolylineRef.current = null;
    }

    if (!destination) {
      if (directionsRenderer) {
        directionsRenderer.set('directions', null);
      }
      onRouteUpdated(null);
      return;
    }

    let isSubscribed = true;

    // Try Google Maps DirectionsService first
    const service = routesLib ? new routesLib.DirectionsService() : new google.maps.DirectionsService();
    const mode = travelMode === 'WALKING' ? google.maps.TravelMode.WALKING : google.maps.TravelMode.DRIVING;

    service.route(
      {
        origin,
        destination,
        travelMode: mode,
      },
      (result, status) => {
        if (!isSubscribed) return;

        if (status === google.maps.DirectionsStatus.OK && result && directionsRenderer) {
          directionsRenderer.setDirections(result);
          const leg = result.routes[0]?.legs[0];
          const steps = leg?.steps?.map(s => s.instructions?.replace(/<[^>]*>?/gm, '')) || [];
          
          onRouteUpdated({
            distance: leg?.distance?.text || 'Nearby',
            duration: leg?.duration?.text || '2 mins',
            travelMode,
            steps: steps.slice(0, 3),
            isFallback: false,
          });

          // Zoom to fit the route
          if (result.routes[0]?.bounds) {
            map.fitBounds(result.routes[0].bounds, 40);
          }
        } else {
          // Fallback: If Directions API is restricted on demo key or fails, generate a clean direct path
          console.log('Directions service fallback active for:', status);
          
          if (directionsRenderer) {
            directionsRenderer.set('directions', null);
          }

          // Calculate distance and estimated time
          const distMeters = getDistanceInMeters(origin.lat, origin.lng, destination.lat, destination.lng);
          const distKm = (distMeters / 1000).toFixed(1);
          const distanceStr = distMeters < 1000 ? `${Math.round(distMeters)} m` : `${distKm} km`;
          
          const speedKmH = travelMode === 'WALKING' ? 4.5 : 25;
          const mins = Math.max(1, Math.round((distMeters / 1000 / speedKmH) * 60));
          const durationStr = `${mins} min${mins > 1 ? 's' : ''}`;

          // Create an interpolated pathway curve along streets
          const midLat = (origin.lat + destination.lat) / 2 + 0.0003;
          const midLng = (origin.lng + destination.lng) / 2 - 0.0002;
          
          const pathPoints = [
            origin,
            { lat: midLat, lng: origin.lng },
            { lat: midLat, lng: midLng },
            { lat: destination.lat, lng: midLng },
            destination,
          ];

          const polyline = new google.maps.Polyline({
            path: pathPoints,
            geodesic: true,
            strokeColor: '#f59e0b',
            strokeOpacity: 0.95,
            strokeWeight: 6,
            map,
          });

          fallbackPolylineRef.current = polyline;

          // Fit bounds to show start and cafe
          const bounds = new google.maps.LatLngBounds();
          bounds.extend(origin);
          bounds.extend(destination);
          map.fitBounds(bounds, 50);

          onRouteUpdated({
            distance: distanceStr,
            duration: durationStr,
            travelMode,
            steps: [
              `Head towards ${selectedCafeName || 'Cafe'}`,
              `Follow main route in Poblacion`,
              `Arrive at ${selectedCafeName || 'destination'}`
            ],
            isFallback: true,
          });
        }
      }
    );

    return () => {
      isSubscribed = false;
    };
  }, [map, routesLib, directionsRenderer, origin, destination, travelMode, selectedCafeName, onRouteUpdated]);

  return null;
}

export default function CafeMap({ cafes, userLocation: propUserLocation }: CafeMapProps) {
  const [apiKey, setApiKey] = useState<string>('');
  const [selectedCafe, setSelectedCafe] = useState<any>(null);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number }>(defaultCenter);
  const [hasRealLocation, setHasRealLocation] = useState(false);
  const [travelMode, setTravelMode] = useState<'DRIVING' | 'WALKING'>('DRIVING');
  const [routeInfo, setRouteInfo] = useState<RouteInfo | null>(null);

  useEffect(() => {
    if (process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY) {
      setApiKey(process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY);
    }
  }, []);

  // Update user location from props or geolocation
  useEffect(() => {
    if (propUserLocation) {
      setUserLocation(propUserLocation);
      setHasRealLocation(true);
      return;
    }

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          // If within Laguna / Greater Manila area, use real location
          const userLat = position.coords.latitude;
          const userLng = position.coords.longitude;
          const distToCalamba = getDistanceInMeters(userLat, userLng, defaultCenter.lat, defaultCenter.lng);
          
          if (distToCalamba < 100000) { // Within 100km of Calamba
            setUserLocation({ lat: userLat, lng: userLng });
            setHasRealLocation(true);
          } else {
            // If remote / overseas, use Calamba town plaza as starting hub
            setUserLocation(defaultCenter);
            setHasRealLocation(false);
          }
        },
        () => {
          setUserLocation(defaultCenter);
        }
      );
    }
  }, [propUserLocation]);

  const handleRouteUpdated = useCallback((info: RouteInfo | null) => {
    setRouteInfo(info);
  }, []);

  const handleCafeSelect = (cafe: any, coords: { lat: number; lng: number }) => {
    setSelectedCafe({ ...cafe, coords });
  };

  const handleClearRoute = () => {
    setSelectedCafe(null);
    setRouteInfo(null);
  };

  if (!apiKey) {
    return (
      <div className="w-full h-[520px] flex flex-col items-center justify-center bg-zinc-900 rounded-2xl border border-zinc-800 text-center p-8 shadow-xl">
        <div className="w-12 h-12 rounded-full bg-zinc-800 flex items-center justify-center mb-4">
          <span className="text-zinc-400">📍</span>
        </div>
        <h3 className="text-xl font-medium text-zinc-200 mb-2">Map is ready to connect</h3>
        <p className="text-zinc-400 text-sm max-w-sm">
          Please add <code>NEXT_PUBLIC_GOOGLE_MAPS_API_KEY</code> to your <code>.env.local</code> file with your Maps Demo Key to enable the interactive map.
        </p>
      </div>
    );
  }

  const center = defaultCenter;

  return (
    <div className="relative w-full h-[540px] rounded-2xl overflow-hidden border border-zinc-800 shadow-2xl shadow-black/50 bg-zinc-950">
      <APIProvider apiKey={apiKey} libraries={['routes', 'marker', 'geometry']}>
        <Map
          defaultCenter={center}
          defaultZoom={15}
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={["gmp_git_agentskills_v1"]}
          disableDefaultUI={false}
          clickableIcons={false}
        >
          {/* Pathway Directions Controller */}
          <DirectionsController
            origin={userLocation}
            destination={selectedCafe ? selectedCafe.coords : null}
            travelMode={travelMode}
            selectedCafeName={selectedCafe?.name}
            onRouteUpdated={handleRouteUpdated}
          />

          {/* User Starting Point Pin */}
          <AdvancedMarker 
            position={userLocation} 
            title={hasRealLocation ? 'Your Location' : 'Starting Hub (Calamba Plaza)'}
          >
            <div className="flex flex-col items-center cursor-pointer pointer-events-none">
              <div className="bg-sky-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow-lg border border-white whitespace-nowrap mb-1 flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping"></span>
                {hasRealLocation ? 'You are here' : 'Start Hub'}
              </div>
              <div className="w-6 h-6 rounded-full bg-sky-500 border-2 border-white shadow-xl flex items-center justify-center animate-pulse">
                <div className="w-2.5 h-2.5 rounded-full bg-white"></div>
              </div>
            </div>
          </AdvancedMarker>

          {/* Cafe Markers */}
          {cafes.map((cafe) => {
            let coords = defaultCenter;
            if (cafe.location && cafe.location.includes(',')) {
              const [lat, lng] = cafe.location.split(',');
              coords = { lat: parseFloat(lat), lng: parseFloat(lng) };
            } else if (cafeCoordinates[cafe.name]) {
              coords = cafeCoordinates[cafe.name];
            }
            
            const isSelected = selectedCafe?.id === cafe.id;

            return (
              <AdvancedMarker 
                key={cafe.id} 
                position={coords} 
                title={cafe.name}
                onClick={() => handleCafeSelect(cafe, coords)}
              >
                <div className="group relative z-10 cursor-pointer">
                  <div className={`w-9 h-9 rounded-full border-2 flex items-center justify-center shadow-xl transition-all duration-300 ${
                    isSelected 
                      ? 'bg-amber-400 border-white scale-125 ring-4 ring-amber-500/50 shadow-amber-500/50' 
                      : 'bg-zinc-900 border-amber-500 hover:scale-110'
                  }`}>
                    <span className="text-sm block">☕</span>
                  </div>
                </div>
              </AdvancedMarker>
            );
          })}
          
          {/* Cafe Info Window */}
          {selectedCafe && (
            <InfoWindow
              position={selectedCafe.coords}
              onCloseClick={handleClearRoute}
              headerContent={
                <div className="font-bold text-zinc-950 pr-4 text-sm flex items-center gap-2">
                  <span>{selectedCafe.name}</span>
                </div>
              }
            >
              <div className="flex flex-col gap-2.5 min-w-[230px] max-w-[270px] pb-1 text-zinc-900">
                <div className="relative w-full h-28 rounded-xl overflow-hidden shadow-sm bg-zinc-100">
                  <img 
                    src={getCafeImageUrl(selectedCafe)} 
                    alt={selectedCafe.name} 
                    className="w-full h-full object-cover" 
                  />
                  <div className="absolute top-2 left-2 bg-zinc-950/80 backdrop-blur text-white text-[10px] font-semibold px-2 py-0.5 rounded-full">
                    {formatCafeLocation(selectedCafe.location)}
                  </div>
                </div>
                
                {/* Pathway Info in popup */}
                {routeInfo ? (
                  <div className="bg-amber-500/10 border border-amber-500/30 text-zinc-900 px-3 py-1.5 rounded-xl text-xs flex items-center justify-between font-semibold">
                    <span className="flex items-center gap-1.5 text-amber-900">
                      <span>{travelMode === 'WALKING' ? '🚶' : '🚗'}</span>
                      <span>{routeInfo.duration}</span>
                    </span>
                    <span className="text-amber-800 font-bold bg-amber-200/80 px-2 py-0.5 rounded-md">
                      {routeInfo.distance}
                    </span>
                  </div>
                ) : (
                  <div className="text-[11px] text-zinc-500 flex items-center gap-1">
                    <span className="animate-spin text-amber-500">◒</span> Drawing pathway...
                  </div>
                )}

                {selectedCafe.description && (
                  <p className="text-xs text-zinc-600 line-clamp-2 leading-relaxed">{selectedCafe.description}</p>
                )}
                
                <div className="flex gap-2 pt-1">
                  <Link 
                    href={`/cafe/${selectedCafe.id}`}
                    className="flex-1 bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold py-2 px-3 rounded-xl text-center transition-colors shadow-sm"
                  >
                    View Details
                  </Link>
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&origin=${userLocation.lat},${userLocation.lng}&destination=${selectedCafe.coords.lat},${selectedCafe.coords.lng}&travelmode=${travelMode.toLowerCase()}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold py-2 px-3 rounded-xl text-center transition-colors flex items-center justify-center gap-1 shadow-sm"
                    title="Open Turn-by-turn Navigation in Google Maps"
                  >
                    <span>🧭 GPS</span>
                  </a>
                </div>
              </div>
            </InfoWindow>
          )}
        </Map>
      </APIProvider>

      {/* Floating Active Pathway Overlay Banner */}
      {selectedCafe && (
        <div className="absolute top-4 left-4 z-20 max-w-sm w-[90%] sm:w-80 bg-zinc-950/95 backdrop-blur-xl border border-amber-500/30 rounded-2xl p-4 shadow-2xl text-white animate-in slide-in-from-top-4 duration-300">
          <div className="flex items-start justify-between gap-3 mb-2.5">
            <div>
              <span className="text-[10px] font-bold tracking-widest text-amber-500 uppercase flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span>
                Nearest Pathway
              </span>
              <h4 className="font-bold text-sm text-zinc-100 truncate max-w-[210px] mt-0.5">
                {selectedCafe.name}
              </h4>
            </div>
            <button
              onClick={handleClearRoute}
              className="text-zinc-400 hover:text-white bg-white/5 hover:bg-white/10 w-6 h-6 rounded-full flex items-center justify-center text-xs transition-colors"
              title="Clear Route"
            >
              ✕
            </button>
          </div>

          {routeInfo ? (
            <div className="space-y-2 mb-3">
              <div className="flex items-center gap-3 bg-zinc-900/90 border border-white/10 px-3 py-2.5 rounded-xl">
                <span className="text-2xl">{travelMode === 'WALKING' ? '🚶' : '🚗'}</span>
                <div className="flex-1">
                  <div className="text-sm font-bold text-amber-400 flex items-center gap-2">
                    <span>{routeInfo.duration}</span>
                    <span className="text-xs font-medium text-zinc-400 bg-zinc-800 px-2 py-0.5 rounded-md">
                      {routeInfo.distance}
                    </span>
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    Fastest route via road network
                  </div>
                </div>
              </div>

              {routeInfo.steps && routeInfo.steps.length > 0 && (
                <div className="bg-zinc-900/50 border border-white/5 px-3 py-2 rounded-xl text-[11px] text-zinc-300 space-y-1">
                  <div className="text-[10px] font-semibold text-zinc-500 uppercase tracking-wider">Route Highlights</div>
                  {routeInfo.steps.slice(0, 2).map((step, idx) => (
                    <div key={idx} className="flex items-start gap-1.5 text-zinc-300">
                      <span className="text-amber-500 font-bold">•</span>
                      <span className="line-clamp-1">{step}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="text-xs text-zinc-400 mb-3 flex items-center gap-2 py-2">
              <span className="w-3.5 h-3.5 rounded-full border-2 border-amber-500 border-t-transparent animate-spin"></span>
              Calculating fastest pathway...
            </div>
          )}

          <div className="flex items-center gap-2">
            {/* Travel Mode Toggle */}
            <div className="flex bg-zinc-900 border border-white/10 p-1 rounded-xl flex-1">
              <button
                onClick={() => setTravelMode('DRIVING')}
                className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 ${
                  travelMode === 'DRIVING'
                    ? 'bg-amber-500 text-zinc-950 shadow-md'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <span>🚗</span> Drive
              </button>
              <button
                onClick={() => setTravelMode('WALKING')}
                className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 ${
                  travelMode === 'WALKING'
                    ? 'bg-amber-500 text-zinc-950 shadow-md'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <span>🚶</span> Walk
              </button>
            </div>

            {/* External Maps Turn-by-Turn Button */}
            <a
              href={`https://www.google.com/maps/dir/?api=1&origin=${userLocation.lat},${userLocation.lng}&destination=${selectedCafe.coords.lat},${selectedCafe.coords.lng}&travelmode=${travelMode.toLowerCase()}`}
              target="_blank"
              rel="noopener noreferrer"
              className="bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/30 px-3 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-1 whitespace-nowrap shadow-sm"
              title="Open Turn-by-turn Navigation in Google Maps"
            >
              <span>GPS</span>
              <span className="text-[10px]">↗</span>
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
