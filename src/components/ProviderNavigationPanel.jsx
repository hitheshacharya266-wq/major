import { useEffect, useRef, useState } from 'react';
import { auth } from '../firebase/config';
import { subscribeToBookingTracking } from '../firebase/firestoreService';
import LiveTrackingMap from './LiveTrackingMap';
import { ExternalLink, MapPin, Navigation, Radio } from 'lucide-react';

const formatDistance = (meters) => {
    if (typeof meters !== 'number' || Number.isNaN(meters)) return null;
    if (meters < 1000) return `${Math.round(meters)} m`;
    return `${(meters / 1000).toFixed(1)} km`;
};

const formatDuration = (seconds) => {
    if (typeof seconds !== 'number' || Number.isNaN(seconds)) return null;
    const mins = Math.max(1, Math.round(seconds / 60));
    if (mins < 60) return `${mins} min`;
    const hrs = Math.floor(mins / 60);
    const rem = mins % 60;
    return rem > 0 ? `${hrs} hr ${rem} min` : `${hrs} hr`;
};

/**
 * Provider-side navigation & route panel.
 * Uses the exact same booking ID, destination coordinates, and tracking/{bookingId}
 * stream as CustomerTrackingPanel so both sides view the same live journey.
 */
const ProviderNavigationPanel = ({ booking, providerLivePosition, isSharingGps }) => {
    const [trackingDoc, setTrackingDoc] = useState(null);
    const destFromBooking =
        booking?.customerLocation ||
        (Number.isFinite(booking?.destinationLat) && Number.isFinite(booking?.destinationLng)
            ? { latitude: booking.destinationLat, longitude: booking.destinationLng }
            : null);

    const [resolvedDest, setResolvedDest] = useState(destFromBooking);
    const [routeInfo, setRouteInfo] = useState({
        available: false,
        distanceMeters: null,
        durationSeconds: null,
        routeCoordinates: null
    });

    const lastRouteFetchRef = useRef(0);

    useEffect(() => {
        if (!booking?.id) return () => {};
        const unsubscribe = subscribeToBookingTracking(
            booking.id,
            (data) => setTrackingDoc(data),
            () => {}
        );
        return () => unsubscribe();
    }, [booking?.id]);

    const currentProvLoc =
        providerLivePosition?.latitude && providerLivePosition?.longitude
            ? providerLivePosition
            : trackingDoc?.latitude && trackingDoc?.longitude
                ? { latitude: trackingDoc.latitude, longitude: trackingDoc.longitude }
                : null;

    useEffect(() => {
        const provLat = currentProvLoc?.latitude;
        const provLng = currentProvLoc?.longitude;
        const custLat = resolvedDest?.latitude;
        const custLng = resolvedDest?.longitude;

        if (
            typeof provLat !== 'number' ||
            typeof provLng !== 'number' ||
            typeof custLat !== 'number' ||
            typeof custLng !== 'number'
        ) {
            return;
        }

        const now = Date.now();
        if (now - lastRouteFetchRef.current < 15000) return;
        lastRouteFetchRef.current = now;

        let cancelled = false;
        const fetchRoute = async () => {
            try {
                const token = await auth.currentUser?.getIdToken();
                if (!token) return;

                const res = await fetch('/api/routes', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${token}`
                    },
                    body: JSON.stringify({
                        origin: { latitude: provLat, longitude: provLng },
                        destination: { latitude: custLat, longitude: custLng }
                    })
                });
                const data = await res.json().catch(() => ({ available: false }));
                if (!cancelled) {
                    setRouteInfo({
                        available: Boolean(data?.available),
                        distanceMeters: data?.distanceMeters ?? null,
                        durationSeconds: data?.durationSeconds ?? null,
                        routeCoordinates: Array.isArray(data?.routeCoordinates) ? data.routeCoordinates : null
                    });
                }
            } catch {
                if (!cancelled) {
                    setRouteInfo({
                        available: false,
                        distanceMeters: null,
                        durationSeconds: null,
                        routeCoordinates: null
                    });
                }
            }
        };

        fetchRoute();
        return () => {
            cancelled = true;
        };
    }, [
        currentProvLoc?.latitude,
        currentProvLoc?.longitude,
        resolvedDest?.latitude,
        resolvedDest?.longitude
    ]);

    if (!booking) return null;

    const distanceLabel = routeInfo.available ? formatDistance(routeInfo.distanceMeters) : null;
    const etaLabel = routeInfo.available ? formatDuration(routeInfo.durationSeconds) : null;

    const osmDirectionsUrl =
        resolvedDest?.latitude && resolvedDest?.longitude
            ? currentProvLoc?.latitude && currentProvLoc?.longitude
                ? `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${currentProvLoc.latitude}%2C${currentProvLoc.longitude}%3B${resolvedDest.latitude}%2C${resolvedDest.longitude}`
                : `https://www.openstreetmap.org/?mlat=${resolvedDest.latitude}&mlon=${resolvedDest.longitude}#map=16/${resolvedDest.latitude}/${resolvedDest.longitude}`
            : null;

    return (
        <div className="mt-4 bg-[#f8f9ff] rounded-2xl border border-[#006a69]/25 p-4 space-y-3 w-full">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-[#006a69] text-white flex items-center justify-center shrink-0">
                        {isSharingGps ? <Radio className="w-4 h-4 animate-pulse" /> : <Navigation className="w-4 h-4" />}
                    </div>
                    <div>
                        <p className="text-xs sm:text-sm font-extrabold text-[#0b1c30]">
                            Customer Destination &amp; Route
                        </p>
                        <p className="text-[11px] text-[#3d4949]">
                            {isSharingGps ? 'GPS sharing active' : 'Destination preview'}
                            {distanceLabel && etaLabel ? ` · ${distanceLabel} (${etaLabel})` : ''}
                        </p>
                    </div>
                </div>

                {osmDirectionsUrl && (
                    <a
                        href={osmDirectionsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#006a69]/30 text-[#006a69] font-bold text-xs rounded-xl hover:bg-[#e6f4f1] transition-colors"
                    >
                        <span>Open in Maps</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                )}
            </div>

            {!routeInfo.available && currentProvLoc && resolvedDest && (
                <p className="text-[11px] font-semibold text-[#3d4949]">
                    Route temporarily unavailable — showing destination pin and live GPS marker.
                </p>
            )}

            {booking.address && (
                <div className="flex items-start gap-2 text-xs text-[#0b1c30] bg-white px-3 py-2 rounded-xl border border-outline-variant/25">
                    <MapPin className="w-4 h-4 text-[#006c49] shrink-0 mt-0.5" />
                    <div>
                        <span className="font-semibold">{booking.address}</span>
                        {booking.landmark && (
                            <p className="text-[11px] text-[#6d7a79]">Landmark: {booking.landmark}</p>
                        )}
                    </div>
                </div>
            )}

            <LiveTrackingMap
                customerLocation={resolvedDest}
                customerAddress={booking.address}
                providerLocation={currentProvLoc}
                providerName="Your Location"
                routeCoordinates={routeInfo.routeCoordinates}
                onResolvedCustomerLocation={setResolvedDest}
            />
        </div>
    );
};

export default ProviderNavigationPanel;
