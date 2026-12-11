import { useState, useEffect, useRef } from 'react';
import { auth } from '../firebase/config';
import { getProviderProfile, subscribeToBookingTracking } from '../firebase/firestoreService';
import { calculateDistanceMeters, formatBookingStatus, STATUS_STYLES } from '../utils/helpers';
import LiveTrackingMap from './LiveTrackingMap';
import ProviderAvatar from './ProviderAvatar';
import { AlertTriangle, BellRing, Clock, MapPin, Navigation, Phone, Radio } from 'lucide-react';
import toast from 'react-hot-toast';

const NEARBY_THRESHOLD_METERS = 500;

const formatDistance = (meters) => {
    if (typeof meters !== 'number' || Number.isNaN(meters)) return null;
    if (meters < 1000) return `${Math.round(meters)} m`;
    return `${(meters / 1000).toFixed(1)} km`;
};

const formatDuration = (seconds) => {
    if (typeof seconds !== 'number' || Number.isNaN(seconds)) return null;
    const mins = Math.max(1, Math.round(seconds / 60));
    if (mins < 60) return `${mins} minute${mins === 1 ? '' : 's'}`;
    const hrs = Math.floor(mins / 60);
    const rem = mins % 60;
    return rem > 0 ? `${hrs} hr ${rem} min` : `${hrs} hr`;
};

const formatUpdateTime = (ts) => {
    if (!ts) return 'Just now';
    const date = typeof ts.toDate === 'function' ? ts.toDate() : new Date(ts);
    if (Number.isNaN(date.getTime())) return 'Just now';
    return date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
};

const isValidPhone = (phone) => {
    if (!phone) return false;
    const digits = String(phone).replace(/[^\d+]/g, '');
    return digits.length >= 7;
};

/**
 * Customer-facing Zomato-style live service provider tracking section.
 * Subscribes to Firestore `tracking/{bookingId}` in real time, fetches road
 * route/ETA from `/api/routes`, and triggers a one-time nearby-arrival alert
 * when the provider comes within 500m of the booking destination.
 */
const CustomerTrackingPanel = ({ booking, currentUserId }) => {
    const [trackingData, setTrackingData] = useState(null);
    const [trackingLoading, setTrackingLoading] = useState(Boolean(booking?.id));
    const [trackingError, setTrackingError] = useState(null);
    const [providerProfile, setProviderProfile] = useState(null);

    const initialDest =
        booking?.customerLocation ||
        (Number.isFinite(booking?.destinationLat) && Number.isFinite(booking?.destinationLng)
            ? { latitude: booking.destinationLat, longitude: booking.destinationLng }
            : null);

    const [resolvedCustomerLocation, setResolvedCustomerLocation] = useState(initialDest);
    const [routeInfo, setRouteInfo] = useState({
        available: false,
        distanceMeters: null,
        durationSeconds: null,
        routeCoordinates: null
    });

    const nearbyStorageKey = booking?.id ? `servicehub_nearby_notified_${booking.id}` : null;
    const [nearbyNotified, setNearbyNotified] = useState(() => {
        if (!nearbyStorageKey || typeof window === 'undefined') return false;
        try {
            return window.localStorage.getItem(nearbyStorageKey) === '1';
        } catch {
            return false;
        }
    });

    const lastRouteFetchRef = useRef(0);
    const nearbyTriggeredRef = useRef(nearbyNotified);

    // Subscribe to real-time tracking updates for this booking
    useEffect(() => {
        if (!booking?.id) return () => {};
        const unsubscribe = subscribeToBookingTracking(
            booking.id,
            (data) => {
                setTrackingData(data);
                setTrackingLoading(false);
                setTrackingError(null);
            },
            (err) => {
                console.error('[CustomerTrackingPanel] Tracking subscription error:', err);
                setTrackingLoading(false);
                setTrackingError(
                    err?.code === 'permission-denied'
                        ? 'Unable to read live tracking due to Firestore permissions. Ensure updated firestore.rules are deployed.'
                        : (err?.message || 'Unable to connect to live tracking updates.')
                );
            }
        );
        return () => unsubscribe();
    }, [booking?.id]);

    // Fetch provider profile to check authorized contact number & avatar details
    useEffect(() => {
        if (!booking?.providerId) return;
        let mounted = true;
        getProviderProfile(booking.providerId)
            .then((prof) => {
                if (mounted && prof) setProviderProfile(prof);
            })
            .catch(() => {});
        return () => {
            mounted = false;
        };
    }, [booking?.providerId]);

    // Fetch road route & ETA from `/api/routes` (throttled to >= 15s)
    useEffect(() => {
        const provLat = trackingData?.latitude;
        const provLng = trackingData?.longitude;
        const custLat = resolvedCustomerLocation?.latitude;
        const custLng = resolvedCustomerLocation?.longitude;

        if (
            trackingData?.trackingStatus !== 'active' ||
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
        trackingData?.latitude,
        trackingData?.longitude,
        trackingData?.trackingStatus,
        resolvedCustomerLocation?.latitude,
        resolvedCustomerLocation?.longitude
    ]);

    // Nearby-arrival notification (500m radius, strictly once per booking for assigned customer)
    useEffect(() => {
        if (!booking?.id || currentUserId !== booking.userId) return;
        if (booking.status !== 'on_the_way' || trackingData?.trackingStatus !== 'active') return;
        if (nearbyTriggeredRef.current) return;

        const provLat = trackingData?.latitude;
        const provLng = trackingData?.longitude;
        const custLat = resolvedCustomerLocation?.latitude;
        const custLng = resolvedCustomerLocation?.longitude;

        if (
            !Number.isFinite(provLat) ||
            !Number.isFinite(provLng) ||
            !Number.isFinite(custLat) ||
            !Number.isFinite(custLng)
        ) {
            return;
        }

        const dist = calculateDistanceMeters(provLat, provLng, custLat, custLng);
        if (dist <= NEARBY_THRESHOLD_METERS) {
            nearbyTriggeredRef.current = true;
            if (nearbyStorageKey && typeof window !== 'undefined') {
                try {
                    window.localStorage.setItem(nearbyStorageKey, '1');
                } catch {
                    // Ignore storage quota errors
                }
            }

            const msg = 'Your service provider is nearby and will reach you soon.';
            toast.success(msg, { duration: 6000 });
            setTimeout(() => setNearbyNotified(true), 0);

            if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
                try {
                    new Notification('ServiceHub — Provider Nearby', { body: msg });
                } catch {
                    // Ignore browser notification errors
                }
            }
        }
    }, [
        booking?.id,
        booking?.userId,
        booking?.status,
        currentUserId,
        trackingData?.latitude,
        trackingData?.longitude,
        trackingData?.trackingStatus,
        resolvedCustomerLocation?.latitude,
        resolvedCustomerLocation?.longitude,
        nearbyStorageKey
    ]);

    if (!booking || booking.status !== 'on_the_way') {
        return null;
    }

    if (trackingError) {
        return (
            <section
                aria-label="Track Service Provider Error"
                className="bg-amber-50 rounded-3xl border border-amber-200 p-5 flex items-start gap-3 text-amber-900 w-full"
            >
                <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <div className="text-xs space-y-1">
                    <p className="font-extrabold text-sm">Live Tracking Unavailable</p>
                    <p className="font-medium leading-relaxed">{trackingError}</p>
                </div>
            </section>
        );
    }

    if (!trackingLoading && trackingData?.trackingStatus === 'stopped') {
        return null;
    }

    const providerDisplayName = booking.providerName || providerProfile?.name || 'Service Partner';
    const canCallProvider =
        Boolean(currentUserId) &&
        currentUserId === booking.userId &&
        isValidPhone(providerProfile?.phone);

    const distanceLabel = routeInfo.available ? formatDistance(routeInfo.distanceMeters) : null;
    const etaLabel = routeInfo.available ? formatDuration(routeInfo.durationSeconds) : null;

    return (
        <section
            aria-label="Track Service Provider"
            className="bg-white rounded-3xl border border-[#006a69]/25 shadow-sm overflow-hidden w-full"
        >
            {/* Header Bar */}
            <div className="bg-[#e6f4f1] px-4 sm:px-6 py-4 border-b border-[#006a69]/15 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-[#006a69] text-white flex items-center justify-center shrink-0">
                        <Radio className="w-4 h-4 animate-pulse" />
                    </div>
                    <div>
                        <h2 className="text-sm sm:text-base font-black text-[#0b1c30]">
                            {providerDisplayName} is on the way
                        </h2>
                        <p className="text-xs font-semibold text-[#006a69]">
                            {distanceLabel && etaLabel
                                ? `${distanceLabel} away · Approximately ${etaLabel} to reach you`
                                : 'Live GPS tracking active'}
                        </p>
                    </div>
                </div>
                <span className={`text-[11px] font-extrabold px-3 py-1 rounded-full uppercase tracking-wider ${STATUS_STYLES[booking.status] || ''}`}>
                    {formatBookingStatus(booking.status)}
                </span>
            </div>

            {nearbyNotified && (
                <div className="bg-emerald-50 border-b border-emerald-200 px-4 sm:px-6 py-3 flex items-center gap-2.5 text-xs font-extrabold text-[#006c49]">
                    <BellRing className="w-4 h-4 shrink-0" />
                    <span>Your service provider is nearby and will reach you soon.</span>
                </div>
            )}

            {/* Responsive Content: Map prominent on mobile, Side-by-side on desktop */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 p-4 sm:p-6 items-stretch">
                {/* Tracking Info & Booking Details (Below map on mobile, Left on desktop) */}
                <div className="lg:col-span-5 order-2 lg:order-1 min-w-0 flex flex-col justify-between gap-4 bg-[#f8f9ff] rounded-2xl p-4 sm:p-5 border border-outline-variant/25">
                    <div className="space-y-4">
                        {/* Provider Identity */}
                        <div className="flex items-center gap-3.5">
                            <ProviderAvatar
                                name={providerDisplayName}
                                gender={booking.gender || providerProfile?.gender}
                                category={booking.category || booking.serviceType || providerProfile?.category}
                                photoURL={booking.photoURL || providerProfile?.photoURL || providerProfile?.image}
                                size="md"
                                showCategoryBadge
                            />
                            <div className="min-w-0 flex-1">
                                <p className="font-black text-sm sm:text-base text-[#0b1c30] truncate">
                                    {providerDisplayName}
                                </p>
                                <p className="text-xs font-bold text-[#006a69] capitalize">
                                    {booking.category || booking.serviceType || providerProfile?.category || 'Service Professional'}
                                </p>
                            </div>
                        </div>

                        {/* Road Distance & ETA Metrics */}
                        {routeInfo.available && (etaLabel || distanceLabel) ? (
                            <div className="grid grid-cols-2 gap-3">
                                <div className="bg-white rounded-xl p-3 border border-[#006a69]/15">
                                    <p className="text-[11px] font-bold text-[#3d4949] uppercase tracking-wider">Est. Arrival</p>
                                    <p className="text-sm sm:text-base font-black text-[#006a69] mt-0.5">
                                        {etaLabel || '—'}
                                    </p>
                                </div>
                                <div className="bg-white rounded-xl p-3 border border-[#006c49]/15">
                                    <p className="text-[11px] font-bold text-[#3d4949] uppercase tracking-wider">Road Distance</p>
                                    <p className="text-sm sm:text-base font-black text-[#006c49] mt-0.5">
                                        {distanceLabel || '—'}
                                    </p>
                                </div>
                            </div>
                        ) : (
                            <div className="bg-white rounded-xl p-3 border border-outline-variant/30 flex items-center gap-2.5 text-xs font-semibold text-[#3d4949]">
                                <Navigation className="w-4 h-4 text-[#006a69] shrink-0" />
                                <span>Route temporarily unavailable — showing live GPS markers.</span>
                            </div>
                        )}

                        {/* Destination & Last Update */}
                        <div className="space-y-2 text-xs text-[#3d4949]">
                            {booking.address && (
                                <div className="flex items-start gap-2">
                                    <MapPin className="w-4 h-4 text-[#006c49] shrink-0 mt-0.5" />
                                    <div>
                                        <span className="font-medium text-[#0b1c30]">{booking.address}</span>
                                        {booking.landmark && (
                                            <p className="text-[11px] text-[#6d7a79]">Landmark: {booking.landmark}</p>
                                        )}
                                    </div>
                                </div>
                            )}
                            <div className="flex items-center gap-2">
                                <Clock className="w-4 h-4 text-[#006a69] shrink-0" />
                                <span>
                                    Last location update:{' '}
                                    <strong className="text-[#0b1c30]">{formatUpdateTime(trackingData?.updatedAt)}</strong>
                                </span>
                            </div>
                        </div>
                    </div>

                    {/* Authorized Call Provider Button */}
                    {canCallProvider && (
                        <a
                            href={`tel:${String(providerProfile.phone).replace(/\s+/g, '')}`}
                            className="w-full h-11 bg-[#006c49] hover:bg-[#00563a] text-white font-extrabold text-xs sm:text-sm rounded-xl flex items-center justify-center gap-2 transition-colors shadow-xs"
                        >
                            <Phone className="w-4 h-4" />
                            <span>Call Provider</span>
                        </a>
                    )}
                </div>

                {/* Interactive Leaflet + OpenStreetMap Map */}
                <div className="lg:col-span-7 order-1 lg:order-2 min-w-0 min-h-[300px]">
                    <LiveTrackingMap
                        customerLocation={resolvedCustomerLocation}
                        customerAddress={booking.address}
                        providerLocation={
                            typeof trackingData?.latitude === 'number' && typeof trackingData?.longitude === 'number'
                                ? {
                                    latitude: trackingData.latitude,
                                    longitude: trackingData.longitude,
                                    heading: trackingData.heading
                                }
                                : null
                        }
                        providerName={providerDisplayName}
                        routeCoordinates={routeInfo.routeCoordinates}
                        onResolvedCustomerLocation={setResolvedCustomerLocation}
                    />
                </div>
            </div>
        </section>
    );
};

export default CustomerTrackingPanel;
